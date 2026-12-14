// Oracolo 2 (GitHub Actions, dopo scripts/storico.mjs): impara dallo storico settimanale, si mette alla prova
// sul passato (pagella) e scrive la previsione di ogni carta dentro il file del suo set.
// Uso: OUT=cartella node --experimental-strip-types scripts/oracolo2.mjs
import { readFile, writeFile, readdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { adviceOf, cls2, contrib2, feat2, fit2, HORIZONS, judge2, numKey, pred2, shown2, verdict2 } from '../src/lib/oracle2.ts'
import { buyProb, buyStat, trainBuy } from '../src/lib/oracle2Buy.ts'
import { SIG_DOWN, SIG_UP, signals } from '../src/lib/oracle2Signals.ts'

const DIR = (process.env.OUT || 'dati') + '/storico'
const WEEK = 7 * 86400000
const SAMPLE = Number(process.env.CAMPIONE || 0.35) // quota di esempi tenuti per imparare (memoria)
const MIN_PRICE = 1 // sotto 1 $ i prezzi sono rumore

const readJson = async (f, def) => (existsSync(f) ? JSON.parse(await readFile(f, 'utf8')) : def)
const meta = await readJson(DIR + '/indice.json', undefined)
if (!meta?.weeks?.length) {
  console.log('Oracolo 2: storico vuoto')
  process.exit(0)
}
const weeks = [...meta.weeks].sort()
const W = weeks.length
const wIdx = new Map(weeks.map((d, i) => [d, i]))
const ms = (d) => new Date(d + 'T12:00:00Z').getTime()
const rel = meta.map.rel ?? {}
const jrel = meta.map.jrel ?? {}
const releases = Object.values(rel).map(ms).sort((a, b) => a - b)
const sinceNew = weeks.map((d) => {
  const t = ms(d)
  const last = releases.filter((r) => r <= t).pop()
  return last ? (t - last) / WEEK : 52
})

// ---------- serie allineate alle settimane ----------
const sets = []
// carte giapponesi: l'Oracolo impara dalle occidentali e prova lo stesso modello sullo storico giapponese
const jsets = []
for (const f of await readdir(DIR + '/set')) {
  const id = f.replace(/\.json$/, '')
  const jp = id.startsWith('jp-')
  const s = await readJson(`${DIR}/set/${f}`)
  const cols = s.d.map((d) => wIdx.get(d))
  const cards = []
  for (const [num, arr] of Object.entries(s.c)) {
    const p = new Array(W).fill(null)
    arr.forEach((v, k) => cols[k] != null && v > 0 && (p[cols[k]] = v))
    cards.push({ num, p, cls: cls2(s.r[num]) })
  }
  ;(jp ? jsets : sets).push({ id, file: f, raw: s, cards, rel: jp ? jrel[id] : rel[id] })
}
// andamento di ogni set, settimana per settimana: mediana delle variazioni a 4 settimane
for (const s of [...sets, ...jsets]) {
  s.m = new Array(W).fill(0)
  for (let w = 4; w < W; w++) {
    const xs = []
    for (const c of s.cards) if (c.p[w] >= MIN_PRICE && c.p[w - 4] > 0) xs.push(Math.log(c.p[w] / c.p[w - 4]))
    xs.sort((a, b) => a - b)
    s.m[w] = xs.length >= 5 ? xs[xs.length >> 1] : 0
  }
}
const featAt = (s, c, w) => {
  if (!(c.p[w] >= MIN_PRICE)) return undefined
  const ageW = s.rel ? (ms(weeks[w]) - ms(s.rel)) / WEEK : 104
  if (ageW < 0) return undefined
  return feat2({ ageW, p: c.p.slice(Math.max(0, w - 14), w + 1), cls: c.cls, setM: s.m[w], month: new Date(ms(weeks[w])).getUTCMonth() + 1, sinceNewW: sinceNew[w] })
}
const near = (p, w) => p[w] ?? p[w - 1] ?? p[w + 1] ?? null

// ---------- esempi: settimana → (caratteristiche, variazioni dopo 4/8/13 settimane) ----------
let seed = 7
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
const ex = [] // { w, f, y: [y4,y8,y13], cls, s, c }
for (const s of sets)
  for (const c of s.cards)
    for (let w = 13; w < W; w++) {
      if (rnd() > SAMPLE) continue
      const f = featAt(s, c, w)
      if (!f) continue
      const y = HORIZONS.map((h) => {
        const v = w + h < W ? near(c.p, w + h) : null
        return v > 0 ? Math.log(v / c.p[w]) : null
      })
      ex.push({ w, f, y, cls: c.cls, c })
    }
const exJ = []
for (const s of jsets)
  for (const c of s.cards)
    for (let w = 13; w < W; w++) {
      if (rnd() > SAMPLE) continue
      const f = featAt(s, c, w)
      if (!f) continue
      const y = HORIZONS.map((h) => {
        const v = w + h < W ? near(c.p, w + h) : null
        return v > 0 ? Math.log(v / c.p[w]) : null
      })
      exJ.push({ w, f, y, cls: c.cls, c })
    }
console.log(`Oracolo 2: ${W} settimane, ${sets.length} set, ${ex.length} esempi (giapponesi: ${jsets.length} set, ${exJ.length} esempi)`)
if (ex.length < 5000) {
  console.log('Oracolo 2: troppi pochi esempi, salto')
  process.exit(0)
}
const fitH = (rows, hi) => {
  const r = rows.filter((e) => e.y[hi] != null && Math.abs(e.y[hi]) < 1.5)
  return fit2(r.map((e) => e.f), r.map((e) => e.y[hi]))
}

// ---------- verifica a ritroso: allenato solo su quello che si sapeva, controllato dopo ----------
const tests = [] // { e, raw: [p4,p8,p13], future: prezzi delle 13 settimane dopo }
const testsJ = [] // le stesse prove sulle carte giapponesi
const first = Math.max(26, W - 13 - 78)
for (let cut = first; cut <= W - 13; cut += 2) {
  // per l'orizzonte h si usano solo esempi già "chiusi" prima della settimana di prova
  const train = HORIZONS.map((h) => ex.filter((e) => e.w + h <= cut))
  if (train[2].length < 2000) continue
  const models = HORIZONS.map((h, hi) => fitH(train[hi], hi))
  for (const e of ex) if (e.w === cut) tests.push({ e, raw: models.map((m) => pred2(m, e.f)), future: e.c.p.slice(cut, cut + 14) })
  // giapponesi: un modello imparato dal loro storico (se ce n'è abbastanza), altrimenti quello occidentale
  const trainJ = HORIZONS.map((h) => exJ.filter((e) => e.w + h <= cut))
  const modelsJ = trainJ[2].length >= 2000 ? HORIZONS.map((h, hi) => fitH(trainJ[hi], hi)) : models
  for (const e of exJ) if (e.w === cut) testsJ.push({ e, raw: modelsJ.map((m) => pred2(m, e.f)), future: e.c.p.slice(cut, cut + 14) })
}
// taratura: quanto della previsione si è dimostrato vero (0 = niente, la previsione viene spenta)
const r3 = (x) => Math.round(x * 1000) / 1000
const calOf = (tt) => {
const cal = {}
HORIZONS.forEach((h, hi) => {
  const xs = tt.filter((t) => t.e.y[hi] != null)
  const sxy = xs.reduce((a, t) => a + t.raw[hi] * t.e.y[hi], 0)
  const sxx = xs.reduce((a, t) => a + t.raw[hi] ** 2, 0)
  let b = sxx ? Math.max(0, Math.min(1, sxy / sxx)) : 0
  // tenuta solo se migliora davvero l'errore rispetto a "resta uguale"
  const err = xs.reduce((a, t) => a + Math.abs(t.e.y[hi] - b * t.raw[hi]), 0)
  const err0 = xs.reduce((a, t) => a + Math.abs(t.e.y[hi]), 0)
  if (!(err < err0 * 0.995)) b = 0
  cal[h] = r3(b)
})
return cal
}
const cal = calOf(tests)
// giapponesi: taratura propria quando le prove bastano (lo storico giapponese si riempie qualche settimana per notte)
const nJ = testsJ.filter((t) => t.e.y[2] != null).length
const calJ = nJ >= 300 ? calOf(testsJ) : cal
console.log(`Taratura giapponesi: ${JSON.stringify(calJ)} su ${nJ} prove${nJ < 300 ? ' (poche: uso quella occidentale)' : ''}`)
console.log(`Taratura (quanto vale la previsione): ${JSON.stringify(cal)} su ${tests.length} prove`)
const calib = (raw) => raw.map((v, hi) => v * cal[HORIZONS[hi]])

// fasce oneste, discese tipiche e pagella dei verdetti tarati
const res = HORIZONS.map(() => ({}))
const dips = {}
const pag = {}
for (const t of tests) {
  const pr = calib(t.raw)
  const { e } = t
  pr.forEach((p, hi) => {
    if (e.y[hi] == null) return
    for (const k of [e.cls, 'all']) (res[hi][k] ??= []).push(e.y[hi] - p)
  })
  const after = t.future.slice(1).filter((x) => x > 0)
  if (after.length >= 6) for (const k of [e.cls, 'all']) (dips[k] ??= []).push(Math.log(Math.min(...after) / t.future[0]) - Math.min(0, ...pr))
  const { v } = verdict2(pr)
  const ok = judge2(v, t.future)
  if (ok == null || e.y[2] == null) continue
  for (const k of [e.cls, 'all']) {
    const p = (pag[k] ??= { n: 0, right: 0, e: 0, e0: 0, byVerdict: {} })
    p.n++
    if (ok) p.right++
    p.e += Math.abs(e.y[2] - pr[2])
    p.e0 += Math.abs(e.y[2])
    const b = (p.byVerdict[v] ??= [0, 0])
    b[1]++
    if (ok) b[0]++
  }
}
const q = (xs, p) => {
  const i = (xs.length - 1) * p
  return xs[Math.floor(i)] + (xs[Math.ceil(i)] - xs[Math.floor(i)]) * (i - Math.floor(i))
}
const band = {}
HORIZONS.forEach((h, hi) => {
  band[h] = {}
  for (const [k, xs] of Object.entries(res[hi])) {
    if (xs.length < 50) continue
    xs.sort((a, b) => a - b)
    band[h][k] = [0.1, 0.25, 0.75, 0.9].map((p) => r3(q(xs, p)))
  }
})
// discesa che capita una volta su due (e una su tre) nelle 13 settimane dopo: il prezzo obiettivo realistico
const dip = {}
for (const [k, xs] of Object.entries(dips)) if (xs.length >= 50) {
  xs.sort((a, b) => a - b)
  dip[k] = [r3(q(xs, 0.33)), r3(q(xs, 0.5))]
}
const pagella = {}
for (const [k, p] of Object.entries(pag)) pagella[k] = { n: p.n, right: p.right, skill: r3(1 - p.e / (p.e0 || 1)), byVerdict: p.byVerdict }
// pagella delle giapponesi: quante volte il verdetto (sale, scende, stabile) è stato giusto
const pagJ = { n: 0, right: 0 }
for (const t of testsJ) {
  const pr = t.raw.map((v, hi) => v * calJ[HORIZONS[hi]])
  const ok = judge2(verdict2(pr).v, t.future)
  if (ok == null || t.e.y[2] == null) continue
  pagJ.n++
  if (ok) pagJ.right++
}
if (pagJ.n) console.log(`Pagella giapponesi: ${pagJ.right} giusti su ${pagJ.n} (${Math.round((pagJ.right / pagJ.n) * 100)}%)`)
const a = pagella.all
console.log(`Pagella: ${a ? `${a.right} giusti su ${a.n} (${Math.round((a.right / a.n) * 100)}%), bravura ${a.skill}` : 'niente'}`)
for (const [k, p] of Object.entries(pagella)) console.log(`  ${k}: ${Math.round((p.right / p.n) * 100)}% su ${p.n} · ${JSON.stringify(p.byVerdict)}`)

// ---------- "compra adesso?": alberi di decisione con più indizi ----------
// Misurato sullo storico (dicembre 2026): tra le carte che il modello indica di più, salgono davvero 8 su 10,
// contro 5,5 su 10 a caso; per le illustration rare non trova segnale e quindi lì tace.
const LOG = Math.log
const SAMPLE_B = Number(process.env.CAMPIONE_COMPRA || 0.25)
const BUY_THR = 0.65
// "aspetta" con gli stessi alberi: acceso solo dove ci prende almeno 2 volte su 3 (comuni 61-63%: no; illustrazioni 70-72%: sì; misurato il 10 dicembre 2026)
const WAIT_THR = 0.7
const CLS_ORDER = ['base', 'doppia', 'ultra', 'ir', 'sir', 'iper']
for (const s of [...sets, ...jsets]) {
  s.med = new Array(W).fill(null)
  s.m13 = new Array(W).fill(0)
  s.priced = new Array(W).fill(0)
  for (let w = 0; w < W; w++) {
    const xs = s.cards.map((c) => c.p[w]).filter((v) => v >= MIN_PRICE).sort((a, b) => a - b)
    s.priced[w] = xs.length
    s.med[w] = xs.length >= 5 ? xs[xs.length >> 1] : null
    if (w >= 13) {
      const ch = []
      for (const c of s.cards) if (c.p[w] >= MIN_PRICE && c.p[w - 13] > 0) ch.push(LOG(c.p[w] / c.p[w - 13]))
      ch.sort((a, b) => a - b)
      s.m13[w] = ch.length >= 5 ? ch[ch.length >> 1] : 0
    }
  }
}
// ---------- motivi: per ogni situazione, quante carte sono poi salite o scese (13 settimane dopo) ----------
const ageOf = (s, w) => (s.rel ? (ms(weeks[w]) - ms(s.rel)) / WEEK : 104)
const sigIn = (s, c, w) => {
  const now = c.p[w]
  return {
    p: c.p.slice(Math.max(0, w - 55), w + 1),
    ageW: ageOf(s, w),
    setM13: s.m13[w],
    sinceNewW: sinceNew[w],
    rankIn: s.cards.filter((x) => x.p[w] > now).length / Math.max(1, s.priced[w]),
  }
}
const sig = { base: {}, s: {} }
{
  let seedS = 5
  const rndS = () => ((seedS = (seedS * 16807) % 2147483647) / 2147483647)
  const SAMPLE_S = Number(process.env.CAMPIONE_MOTIVI || 0.3)
  const add = (r, k, up, down) => {
    const x = (r[k] ??= [0, 0, 0])
    x[0]++
    x[1] += up
    x[2] += down
  }
  for (const s of sets)
    for (const c of s.cards)
      for (let w = 13; w < W - 13; w++) {
        if (!(c.p[w] >= MIN_PRICE) || rndS() > SAMPLE_S || ageOf(s, w) < 0) continue
        const v = near(c.p, w + 13)
        if (!(v > 0)) continue
        const up = v / c.p[w] >= SIG_UP ? 1 : 0
        const down = v / c.p[w] <= SIG_DOWN ? 1 : 0
        add(sig.base, 'all', up, down)
        add(sig.base, c.cls, up, down)
        for (const id of Object.keys(signals(sigIn(s, c, w)))) {
          const r = (sig.s[id] ??= {})
          add(r, 'all', up, down)
          add(r, c.cls, up, down)
        }
      }
  const b = sig.base.all
  console.log(`Motivi: ${b[0]} casi, di solito salgono ${Math.round((b[1] / b[0]) * 100)}% e scendono ${Math.round((b[2] / b[0]) * 100)}%`)
  for (const [id, r] of Object.entries(sig.s)) {
    const x = r.all
    console.log(`  ${id}: ${x[0]} casi, salite ${Math.round((x[1] / x[0]) * 100)}%, scese ${Math.round((x[2] / x[0]) * 100)}%`)
  }
}

/** Gli indizi del modello "compra": quelli dell'Oracolo più forma del grafico e posto della carta nel set */
function featBuy(s, c, w) {
  const base = featAt(s, c, w)
  if (!base) return undefined
  const p = c.p
  const now = p[w]
  const win = p.slice(Math.max(0, w - 13), w + 1).filter((v) => v > 0)
  const mx = Math.max(...win)
  const mn = Math.min(...win)
  const p1 = p[w - 1] ?? p[w - 2]
  const p26 = p[w - 26] ?? p[w - 27] ?? null
  let peak = 0
  for (let k = 0; k < win.length; k++) if (win[k] === mx) peak = win.length - 1 - k
  const pts = []
  for (let k = Math.max(0, w - 13); k <= w; k++) if (p[k] > 0) pts.push([k - w, LOG(p[k])])
  const mxk = pts.reduce((a, q) => a + q[0], 0) / pts.length
  const myk = pts.reduce((a, q) => a + q[1], 0) / pts.length
  const slope = pts.reduce((a, q) => a + (q[0] - mxk) * (q[1] - myk), 0) / (pts.reduce((a, q) => a + (q[0] - mxk) ** 2, 0) || 1)
  const med = s.med[w]
  const rankIn = s.cards.filter((x) => x.p[w] > now).length / Math.max(1, s.priced[w])
  return [
    ...base,
    p1 ? LOG(now / p1) : 0, // ultima settimana
    LOG(now / mx), // quanto sotto il massimo dei 3 mesi
    LOG(now / mn), // quanto sopra il minimo
    peak, // settimane dal massimo
    slope * 13, // pendenza dei 3 mesi
    p26 ? Math.max(-2, Math.min(2, LOG(now / p26))) : 0, // 6 mesi
    med ? LOG(now / med) : 0, // rispetto alla carta "media" del set
    rankIn, // posto nel set (0 = la più cara)
    LOG(1 + s.priced[w]), // carte del set con un prezzo
    s.m13[w], // andamento del set in 3 mesi
    CLS_ORDER.indexOf(c.cls),
  ]
}
let seedB = 11
const rndB = () => ((seedB = (seedB * 16807) % 2147483647) / 2147483647)
const EXB = []
for (const s of sets)
  for (const c of s.cards)
    for (let w = 13; w < W - 13; w++) {
      if (rndB() > SAMPLE_B) continue
      const f = featBuy(s, c, w)
      if (!f) continue
      const real = c.p.slice(w, w + 14)
      const lab = judge2('compra', real)
      if (lab == null) continue
      EXB.push({ w, f, lab: lab ? 1 : 0, wait: judge2('aspetta', real) ? 1 : 0, cls: c.cls })
    }
let buy
let buyModel
let wait
let waitModel
let advice
const asWait = (rows) => rows.map((e) => ({ f: e.f, lab: e.wait }))
if (EXB.length >= 20000) {
  // verifica a ritroso: allenato solo su quello che si sapeva, controllato sulle 8 settimane dopo
  const resB = []
  for (let cut = Math.max(26, W - 13 - 60); cut < W - 13; cut += 8) {
    const train = EXB.filter((e) => e.w + 13 <= cut)
    const test = EXB.filter((e) => e.w >= cut && e.w < cut + 8)
    if (train.length < 5000 || !test.length) continue
    const m = trainBuy(train)
    const mw = trainBuy(asWait(train))
    const lin = HORIZONS.map((h, hi) => fitH(ex.filter((e) => e.w + h <= cut), hi))
    const nf = lin[0].mean.length // i primi indizi sono quelli dell'Oracolo
    for (const e of test) {
      const ft = e.f.slice(0, nf)
      resB.push({ cls: e.cls, lab: e.lab, wait: e.wait, p: buyProb(m, e.f), pw: buyProb(mw, e.f), pr: lin.map((r, hi) => pred2(r, ft) * cal[HORIZONS[hi]]) })
    }
  }
  const cls = { all: buyStat(resB, BUY_THR) }
  for (const k of CLS_ORDER) cls[k] = buyStat(resB.filter((x) => x.cls === k), BUY_THR)
  buy = { thr: BUY_THR, cls, weeks: Math.min(60, W - 13 - 26) }
  for (const [k, b] of Object.entries(cls)) console.log(`  compra ${k}: ${b.on ? 'ATTIVO' : 'spento'}, giusto ${Math.round(b.prec * 100)}% su ${b.n} (a caso ${Math.round(b.base * 100)}%)`)
  buyModel = trainBuy(EXB)
  const clsW = {}
  for (const k of CLS_ORDER) {
    const b = buyStat(resB.filter((x) => x.cls === k).map((x) => ({ p: x.pw, lab: x.wait })), WAIT_THR)
    clsW[k] = { ...b, on: b.on && b.prec >= 0.66 }
    console.log(`  aspetta ${k}: ${clsW[k].on ? 'ATTIVO' : 'spento'}, giusto ${Math.round(b.prec * 100)}% su ${b.n} (a caso ${Math.round(b.base * 100)}%)`)
  }
  wait = { thr: WAIT_THR, cls: clsW, weeks: buy.weeks }
  if (Object.values(clsW).some((b) => b.on)) waitModel = trainBuy(asWait(EXB))
  // pagella dei consigli che l'app mostra davvero
  advice = adviceOf(resB.map((x) => ({ cls: x.cls, v: shown2(x.pr, x.cls, { buy, wait }, x.p, x.pw), buyOk: x.lab, waitOk: x.wait })))
  console.log(`Consigli: dati ${advice.given} su ${advice.tot} · ${JSON.stringify(advice.cls)}`)
}

// ---------- modello finale e previsioni di oggi, nel file di ogni set ----------
const final = Object.fromEntries(HORIZONS.map((h, hi) => [h, fitH(ex, hi)]))
const setM = {}
const sx = {} // per ogni set: andamento a 3 mesi ed età oggi (per i motivi nell'app)
let predicted = 0
const toBuy = [] // carte che oggi conviene comprare, da tutti i set (per la pagina "Da comprare ora")
const pctW = (x) => Math.round(Math.abs(Math.expm1(x)) * 100)
/** motivi in parole semplici, dai fatti dello storico */
function whyBuy(s, c, w) {
  const p = c.p
  const now = p[w]
  const win = p.slice(Math.max(0, w - 13), w + 1).filter((v) => v > 0)
  const mx = Math.max(...win)
  const mn = Math.min(...win)
  const p26 = p[w - 26] ?? p[w - 27]
  const out = []
  if (now / mx < 0.85) out.push([1 - now / mx, `${pctW(LOG(now / mx))}% sotto il massimo di 3 mesi`])
  if (s.m13[w] > 0.04) out.push([s.m13[w], 'tutto il set sta salendo'])
  if (mx / mn < 1.12) out.push([0.08, 'prezzo fermo da 3 mesi'])
  if (p26 && now / p26 > 1.1 && mx / mn < 1.3) out.push([LOG(now / p26) * 0.6, 'sale piano da mesi'])
  if (!out.length) out.push([0, 'come carte salite in passato'])
  return out
    .sort((a, b) => b[0] - a[0])
    .slice(0, 2)
    .map((x) => x[1])
    .join(', ')
}
for (const s of sets) {
  const w = W - 1
  setM[s.id] = r3(s.m[w])
  sx[s.id] = [r3(s.m13[w]), Math.round(ageOf(s, w))]
  const f = {}
  for (const c of s.cards) {
    const ft = featAt(s, c, w) ?? (c.p[w - 1] ? featAt(s, { ...c, p: [...c.p.slice(0, w), c.p[w - 1]] }, w) : undefined)
    if (!ft) continue
    const pr = HORIZONS.map((h) => r3(pred2(final[h], ft) * cal[h]))
    // i tre motivi più forti della previsione a 13 settimane: indice della caratteristica e peso
    const top = contrib2(final[13], ft)
      .map((v, j) => [j, r3(v)])
      .filter(([, v]) => Math.abs(v) >= 0.01)
      .sort((x, y) => Math.abs(y[1]) - Math.abs(x[1]))
      .slice(0, 3)
    // probabilità che comprare oggi sia giusto (solo dove il segnale ha superato la verifica)
    const onB = buyModel && buy.cls[c.cls]?.on
    const onW = waitModel && wait.cls[c.cls]?.on
    const fb = onB || onW ? featBuy(s, c, w) : undefined
    const pb = fb && onB ? r3(buyProb(buyModel, fb)) : null
    const pa = fb && onW ? r3(buyProb(waitModel, fb)) : null
    f[numKey(c.num)] = [...pr, top.flat(), pb, pa]
    if (buy && shown2(pr, c.cls, { buy, wait }, pb, pa) === 'compra' && c.p[w] >= 5) toBuy.push({ set: s.id, num: numKey(c.num), p: pb, usd: c.p[w], p13: pr[2], why: whyBuy(s, c, w) })
    predicted++
  }
  s.raw.f = f
  s.raw.at = weeks[W - 1]
  s.raw.v = 2 // previsioni con anche il segnale "aspetta"
  await writeFile(`${DIR}/set/${s.file}`, JSON.stringify(s.raw))
}
// giapponesi: modello e taratura propri, niente segnale "compra" (non è stato verificato su di loro)
const nJ13 = exJ.filter((e) => e.y[2] != null).length
const finalJ = nJ13 >= 2000 ? Object.fromEntries(HORIZONS.map((h, hi) => [h, fitH(exJ, hi)])) : final
console.log(`Giapponesi: ${nJ13 >= 2000 ? 'modello proprio' : 'modello occidentale'} (${nJ13} esempi)`)
for (const s of jsets) {
  const w = W - 1
  setM[s.id] = r3(s.m[w])
  sx[s.id] = [r3(s.m13[w]), Math.round(ageOf(s, w))]
  const f = {}
  for (const c of s.cards) {
    const ft = featAt(s, c, w) ?? (c.p[w - 1] ? featAt(s, { ...c, p: [...c.p.slice(0, w), c.p[w - 1]] }, w) : undefined)
    if (!ft) continue
    const pr = HORIZONS.map((h) => r3(pred2(finalJ[h], ft) * calJ[h]))
    const top = contrib2(finalJ[13], ft)
      .map((v, j) => [j, r3(v)])
      .filter(([, v]) => Math.abs(v) >= 0.01)
      .sort((x, y) => Math.abs(y[1]) - Math.abs(x[1]))
      .slice(0, 3)
    f[c.num] = [...pr, top.flat(), null, null]
    predicted++
  }
  s.raw.f = f
  s.raw.at = weeks[W - 1]
  s.raw.v = 2
  await writeFile(`${DIR}/set/${s.file}`, JSON.stringify(s.raw))
}
const model = { v: 3, calJ, pagJ, updated: weeks[W - 1], weeks: W, from: weeks[0], cards: predicted, pairs: ex.length, tests: tests.length, cal, h: final, band, dip, pagella, setM, sig, sx, sinceNewW: Math.round(sinceNew[W - 1]), ...(buy ? { buy, wait, advice } : {}) }
await writeFile(DIR + '/modello.json', JSON.stringify(model))

// ---------- "Da comprare ora": le più probabili, con nome e immagine (TCGdex, prima in italiano) ----------
toBuy.sort((a, b) => b.p - a.p || b.usd - a.usd)
const best = toBuy.slice(0, 150)
const cat = {}
/** JSON da TCGdex, con tre tentativi (di notte la rete a volte si blocca per qualche secondo) */
async function tcgdex(path) {
  for (let k = 0; k < 3; k++) {
    try {
      const r = await fetch(`https://api.tcgdex.net/v2/${path}`)
      if (r.status === 404) return undefined
      if (r.ok) return await r.json()
    } catch {
      /* riprova */
    }
    await new Promise((ok) => setTimeout(ok, 2000 * (k + 1)))
  }
  return undefined
}
async function setCards(id) {
  for (const lang of ['it', 'en']) {
    const j = await tcgdex(`${lang}/sets/${encodeURIComponent(id)}`)
    if (j?.cards?.length) return { name: j.name, cards: new Map(j.cards.map((c) => [numKey(c.localId), c])) }
  }
  return undefined
}
for (const id of new Set(best.map((x) => x.set))) cat[id] = await setCards(id)
const missing = Object.values(cat).filter((x) => !x).length
if (missing) console.log(`Oracolo 2: ${missing} set senza nomi da TCGdex`)
// prezzo Cardmarket di oggi (versione normale, come nell'app): la tendenza, se non è saltata rispetto alla media del mese
async function cmEur(id) {
  try {
    const cm = (await tcgdex(`en/cards/${encodeURIComponent(id)}`))?.pricing?.cardmarket
    if (!cm) return undefined
    const ref = cm.avg30 ?? cm.avg7
    const t = cm.trend
    const v = t > 0 && (!ref || (t / ref > 0.6 && t / ref < 1.6)) ? t : (cm.avg7 ?? cm.avg30 ?? t)
    return v > 0 ? Math.round(v * 100) / 100 : undefined
  } catch {
    return undefined
  }
}
const rows = []
for (const x of best) {
  const s = cat[x.set]
  const c = s?.cards.get(x.num)
  if (c) rows.push([c.id, c.name, s.name, c.image ?? '', x.p, r3(x.usd), x.p13, x.why])
}
const eurs = []
for (let i = 0; i < rows.length; i += 8) eurs.push(...(await Promise.all(rows.slice(i, i + 8).map((r) => cmEur(r[0])))))
// sotto 2 € non vale la pena (spese di spedizione): restano fuori
// collegamento a Cardmarket chiaramente sbagliato (prezzo lontanissimo da quello americano): meglio nessun prezzo
const sane = (eur, usd) => (eur != null && eur < usd * 4 && eur > usd * 0.12 ? eur : null)
const list = rows.map((r, i) => [...r, sane(eurs[i], r[5])]).filter((r) => r[8] == null || r[8] >= 2)
await writeFile(DIR + '/compra.json', JSON.stringify({ at: weeks[W - 1], thr: buy?.thr, tot: toBuy.length, list }))
console.log(`Oracolo 2: da comprare ora ${toBuy.length} carte (sopra 5 $), ${list.length} nella lista`)
console.log(`Oracolo 2: previsioni per ${predicted} carte`)
