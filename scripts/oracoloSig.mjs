// Oracolo dei sigillati (idea 59): impara dallo storico settimanale americano dei sigillati (storico/sigillati/)
// se un prodotto salirà di almeno il 5% nei prossimi 3 mesi (13 settimane), e si mette alla prova sugli
// ultimi 6 mesi che non ha mai visto. Se la prova va male, non dà consigli (ok: false).
// Uscita: sig-storico/oracolo.json → { ok, score, base, picks, thr, q, items: { prodottoTCGplayer: [probabilità 0-100, motivi] } }
// Uso: OUT=dati node scripts/oracoloSig.mjs
import { existsSync } from 'node:fs'
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'

const OUT = process.env.OUT || 'dati'
const DIR = `${OUT}/storico/sigillati`
const H = 13 // settimane avanti
const GAIN = Math.log(1.05)
const TEST = 26 // settimane di prova

const KINDS = ['busta', 'box', 'etb', 'bundle', 'tin', 'altro']
const kindOf = (n) => {
  n = n.toLowerCase()
  if (/elite trainer box/.test(n)) return 'etb'
  if (/booster bundle/.test(n)) return 'bundle'
  if (/booster box|booster display/.test(n)) return 'box'
  if (/\btin\b/.test(n)) return 'tin'
  if (/booster( pack)?$|sleeved booster|blister/.test(n)) return 'busta'
  return 'altro'
}
const KIND_IT = { busta: 'Le buste', box: 'I box', etb: 'Gli Elite Trainer Box', bundle: 'I bundle', tin: 'Le tin', altro: 'I prodotti' }

// ---------- 1. serie settimanali ----------
if (!existsSync(DIR)) {
  console.log('Oracolo sigillati: storico non ancora disponibile')
  process.exit(0)
}
const series = [] // { id, set, kind, d: [date], p: [price|null] }
for (const f of await readdir(DIR)) {
  if (!f.endsWith('.json')) continue
  const j = JSON.parse(await readFile(`${DIR}/${f}`, 'utf8'))
  const set = f.replace(/\.json$/, '')
  for (const [id, arr] of Object.entries(j.c)) {
    const name = j.n?.[id] ?? ''
    if (/\bcase\b/i.test(name)) continue // le casse da 6-10 pezzi seguono il prodotto singolo
    series.push({ id, set, kind: kindOf(name), d: j.d, p: arr })
  }
}
const allDates = [...new Set(series.flatMap((s) => s.d))].sort()
console.log(`Oracolo sigillati: ${series.length} prodotti, ${allDates.length} settimane`)
if (allDates.length < H + TEST + 20) {
  await save({ ok: false, why: 'storico troppo corto', weeks: allDates.length })
  process.exit(0)
}
const idx = new Map(allDates.map((d, i) => [d, i]))
// prezzi allineati alle settimane comuni
for (const s of series) {
  const a = Array(allDates.length).fill(null)
  s.d.forEach((d, k) => s.p[k] != null && s.p[k] > 0 && (a[idx.get(d)] = s.p[k]))
  s.a = a
}
// prima settimana con un prezzo, per set (circa l'uscita)
const firstOfSet = new Map()
for (const s of series) {
  const f = s.a.findIndex((x) => x != null)
  if (f >= 0 && (!firstOfSet.has(s.set) || f < firstOfSet.get(s.set))) firstOfSet.set(s.set, f)
}

const back = (a, t, k) => {
  for (let j = t - k; j >= Math.max(0, t - k - 2); j--) if (a[j] != null) return a[j]
  return null
}
// andamento a 4 settimane degli altri prodotti dello stesso set
const bySet = new Map()
for (const s of series) (bySet.get(s.set) ?? bySet.set(s.set, []).get(s.set)).push(s)
const sibCache = new Map()
function sib4(set, t, self) {
  const k = `${set}|${t}`
  let xs = sibCache.get(k)
  if (!xs) {
    xs = []
    for (const s of bySet.get(set)) {
      const now = s.a[t]
      const was = back(s.a, t, 4)
      if (now && was) xs.push([s.id, Math.log(now / was)])
    }
    sibCache.set(k, xs)
  }
  const o = xs.filter(([id]) => id !== self).map(([, v]) => v).sort((a, b) => a - b)
  return o.length ? o[o.length >> 1] : 0
}

function feats(s, t) {
  const now = s.a[t]
  if (!now) return undefined
  const p4 = back(s.a, t, 4)
  const p13 = back(s.a, t, 13)
  let max = 0
  for (let j = 0; j <= t; j++) if (s.a[j] != null && s.a[j] > max) max = s.a[j]
  const age = (t - (firstOfSet.get(s.set) ?? t)) / 52
  const m4 = p4 ? Math.log(now / p4) : 0
  const m13 = p13 ? Math.log(now / p13) : 0
  const dd = Math.log(now / max)
  const sb = sib4(s.set, t, s.id)
  const x = [1, m4, m13, dd, Math.min(age, 4), Math.min(age, 4) ** 2, sb, Math.log(now) / 5, p13 ? 0 : 1, ...KINDS.map((k) => (s.kind === k ? 1 : 0))]
  return { x, m13, sb, age, now, hasM13: !!p13 }
}

// ---------- 2. esempi ----------
const last = allDates.length - 1
const split = last - H - TEST
const train = [],
  test = []
for (const s of series) {
  for (let t = 13; t + H <= last; t++) {
    const f = feats(s, t)
    const fut = s.a[t + H]
    if (!f || !fut || f.now < 3) continue
    const r = Math.log(fut / f.now)
    const ex = { x: f.x, y: r > GAIN ? 1 : 0, r }
    ;(t <= split ? train : test).push(ex)
  }
}
console.log(`Esempi: ${train.length} per imparare, ${test.length} per la prova`)
if (train.length < 500 || test.length < 200) {
  await save({ ok: false, why: 'pochi esempi', weeks: allDates.length })
  process.exit(0)
}

// ---------- 3. regressione logistica (discesa del gradiente, con un po' di freno) ----------
const sigm = (z) => 1 / (1 + Math.exp(-z))
function fit(rows) {
  const n = rows[0].x.length
  // normalizzazione delle colonne (tranne la costante)
  const mu = Array(n).fill(0),
    sd = Array(n).fill(1)
  for (let j = 1; j < n; j++) {
    const v = rows.map((r) => r.x[j])
    mu[j] = v.reduce((a, b) => a + b, 0) / v.length
    sd[j] = Math.sqrt(v.reduce((a, b) => a + (b - mu[j]) ** 2, 0) / v.length) || 1
  }
  const z = (x) => x.map((v, j) => (j ? (v - mu[j]) / sd[j] : 1))
  const X = rows.map((r) => z(r.x))
  const w = Array(n).fill(0)
  for (let it = 0; it < 400; it++) {
    const g = Array(n).fill(0)
    for (let i = 0; i < X.length; i++) {
      const e = sigm(X[i].reduce((a, v, j) => a + v * w[j], 0)) - rows[i].y
      for (let j = 0; j < n; j++) g[j] += e * X[i][j]
    }
    for (let j = 0; j < n; j++) w[j] -= 0.5 * (g[j] / X.length + (j ? 0.01 * w[j] : 0))
  }
  return (x) => sigm(z(x).reduce((a, v, j) => a + v * w[j], 0))
}

// al massimo 60.000 esempi per imparare (scelti a passo fisso: sempre gli stessi)
const thin = (rows, max) => (rows.length <= max ? rows : rows.filter((_, i) => i % Math.ceil(rows.length / max) === 0))
const model = fit(thin(train, 60000))
const scored = test.map((r) => ({ ...r, p: model(r.x) })).sort((a, b) => b.p - a.p)
const base = test.reduce((a, r) => a + r.y, 0) / test.length
// soglia: la più bassa che tiene la precisione alta, con almeno 60 consigli nella prova
let best = { prec: 0, thr: 1, picks: 0 }
for (const thr of [0.5, 0.55, 0.6, 0.65, 0.7, 0.75, 0.8, 0.85, 0.9]) {
  const picks = scored.filter((r) => r.p >= thr)
  if (picks.length < 60) continue
  const prec = picks.reduce((a, r) => a + r.y, 0) / picks.length
  if (prec > best.prec + 0.01) best = { prec, thr, picks: picks.length }
}
const ok = best.picks > 0 && best.prec >= 0.6 && best.prec - base >= 0.05
console.log(`Prova: ${best.picks} consigli «compra», giusti ${Math.round(best.prec * 100)}% (a caso ${Math.round(base * 100)}%), soglia ${best.thr} → ${ok ? 'OK' : 'non abbastanza bravo'}`)

// quanto sono saliti davvero i prodotti consigliati nella prova (per la forchetta di prezzo)
const rs = scored.filter((r) => r.p >= best.thr).map((r) => r.r).sort((a, b) => a - b)
const q = (k) => (rs.length ? Math.round(rs[Math.floor(k * (rs.length - 1))] * 1000) / 1000 : 0)

// ---------- 4. consigli di oggi (modello rifatto con tutti gli esempi) ----------
const final = fit(thin([...train, ...test], 60000))
const items = {}
for (const s of series) {
  // prezzo recente (al massimo 3 settimane fa)
  let t = last
  while (t > last - 3 && s.a[t] == null) t--
  const f = feats(s, t)
  if (!f || f.now < 3) continue
  const p = final(f.x)
  const why = []
  const months = Math.round(f.age * 12)
  if (['etb', 'bundle', 'box'].includes(s.kind) && months >= 5 && months <= 14) why.push(`${KIND_IT[s.kind]} di un set escono dai negozi dopo circa 9-12 mesi: questo set è al mese ${months}.`)
  else if (months >= 14) why.push(`Il set è uscito da più di ${Math.floor(months / 12) >= 2 ? `${Math.floor(months / 12)} anni` : 'un anno'}: le ristampe ormai sono rare.`)
  if (f.hasM13 && f.m13 <= -0.08) why.push(`Negli ultimi 3 mesi è sceso del ${Math.round((1 - Math.exp(f.m13)) * 100)}%: dopo un calo così spesso risale.`)
  if (f.hasM13 && f.m13 >= 0.08) why.push(`Negli ultimi 3 mesi è già salito del ${Math.round((Math.exp(f.m13) - 1) * 100)}%.`)
  if (f.sb >= 0.03) why.push('Gli altri prodotti dello stesso set stanno salendo.')
  if (f.sb <= -0.03) why.push('Gli altri prodotti dello stesso set stanno scendendo.')
  items[s.id] = [Math.round(p * 100), why.slice(0, 3)]
}

await save({ ok, score: Math.round(best.prec * 100), base: Math.round(base * 100), picks: best.picks, thr: Math.round(best.thr * 100), q: [q(0.25), q(0.5), q(0.75)], weeks: allDates.length, items })
console.log(`Oracolo sigillati: ${Object.keys(items).length} prodotti valutati`)

async function save(o) {
  await mkdir(`${OUT}/sig-storico`, { recursive: true })
  await writeFile(`${OUT}/sig-storico/oracolo.json`, JSON.stringify({ at: new Date().toISOString().slice(0, 10), h: H, ...o }))
}
