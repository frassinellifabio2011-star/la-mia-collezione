// Ogni notte (GitHub Actions, insieme all'Oracolo): scarica il listino prezzi ufficiale di Cardmarket
// (gratuito, aggiornato ogni notte) e l'elenco delle carte Pokémon, e li divide per espansione nel ramo "dati":
//   cardmarket/idx.json        da quale espansione viene ogni prodotto (a blocchi, per stare leggero)
//   cardmarket/e/<id>.json     le carte di un'espansione con nome e prezzi
//   cardmarket/sigillati.json  i prodotti sigillati (buste, box, display…) con i prezzi
// L'app scarica solo le espansioni delle carte che le servono (i file di Cardmarket non si possono leggere dal telefono).
// Prova: OUT=/tmp/dati node scripts/cardmarket.mjs
import { mkdir, writeFile, rm, readFile } from 'node:fs/promises'

const OUT = process.env.OUT ?? 'dati'
const BASE = 'https://downloads.s3.cardmarket.com/productCatalog'
const get = async (path) => {
  const r = await fetch(`${BASE}/${path}`)
  if (!r.ok) throw new Error(`${path}: ${r.status}`)
  return r.json()
}

const [guide, list, sealed] = await Promise.all([get('priceGuide/price_guide_6.json'), get('productList/products_singles_6.json'), get('productList/products_nonsingles_6.json')])
const prices = new Map(guide.priceGuides.map((p) => [p.idProduct, p]))
const n = (v) => (typeof v === 'number' && v > 0 ? v : null)

// da quanti giorni le medie delle vendite (settimana e mese) sono ferme: vuol dire che la carta quasi non si vende.
// Sta fuori da cardmarket/, che viene rifatta da zero ogni notte: { c: { prodotto: [medie, giorno del cambio] }, h: le reverse }
const today = String(guide.createdAt).slice(0, 10)
let still = { c: {}, h: {} }
try {
  still = JSON.parse(await readFile(`${OUT}/cm-ferme.json`, 'utf8'))
} catch {
  /* prima notte */
}
const nextStill = { c: {}, h: {} }
function stillDays(which, id, a7, a30) {
  if (Math.max(a7 ?? 0, a30 ?? 0) < 0.5) return null
  const key = `${a7 ?? ''}/${a30 ?? ''}`
  const old = still[which]?.[id]
  const since = old?.[0] === key ? old[1] : today
  nextStill[which][id] = [key, since]
  return Math.round((Date.parse(today) - Date.parse(since)) / 86400000) || null
}

const byExp = new Map()
for (const p of list.products) {
  const g = prices.get(p.idProduct) ?? {}
  const row = [
    p.idProduct,
    p.name,
    n(g.trend),
    n(g.avg1),
    n(g.avg7),
    n(g.avg30),
    n(g.low),
    n(g.avg),
    n(g['trend-holo']),
    n(g['avg1-holo']),
    n(g['avg7-holo']),
    n(g['avg30-holo']),
    n(g['low-holo']),
    n(g['avg-holo']),
    stillDays('c', p.idProduct, n(g.avg7), n(g.avg30)),
    stillDays('h', p.idProduct, n(g['avg7-holo']), n(g['avg30-holo'])),
  ]
  if (!byExp.has(p.idExpansion)) byExp.set(p.idExpansion, [])
  byExp.get(p.idExpansion).push(row)
}

// indice: prodotti in ordine, a blocchi consecutivi della stessa espansione → [primo prodotto, espansione]
const sorted = list.products.map((p) => [p.idProduct, p.idExpansion]).sort((a, b) => a[0] - b[0])
const runs = []
for (const [id, exp] of sorted) if (!runs.length || runs[runs.length - 1][1] !== exp) runs.push([id, exp])

const dir = `${OUT}/cardmarket`
await rm(dir, { recursive: true, force: true })
await mkdir(`${dir}/e`, { recursive: true })
const at = guide.createdAt
await writeFile(`${OUT}/cm-ferme.json`, JSON.stringify(nextStill))
await writeFile(`${dir}/idx.json`, JSON.stringify({ at, runs }))
for (const [exp, rows] of byExp) await writeFile(`${dir}/e/${exp}.json`, JSON.stringify({ at, rows }))
console.log(`Cardmarket: listino del ${at}, ${list.products.length} carte in ${byExp.size} espansioni, indice di ${runs.length} blocchi`)

// sigillati: [id, nome, tipo, espansione, tendenza, media 30 giorni, prezzo più basso, media 7 giorni]
// solo i prodotti con un prezzo (gli altri non si possono valutare)
const sealedRows = []
for (const p of sealed.products) {
  const g = prices.get(p.idProduct) ?? {}
  if (!n(g.trend) && !n(g.avg30) && !n(g.low)) continue
  const cat = String(p.categoryName ?? '').replace(/^Pokémon /, '')
  sealedRows.push([p.idProduct, p.name, cat, p.idExpansion, n(g.trend), n(g.avg30), n(g.low), n(g.avg7)])
}
// stesso prodotto su TCGplayer (dallo storico settimanale): per la foto e per i prezzi passati americani.
// Ogni riga riceve [8] = prodotto TCGplayer e [9] = set (TCGdex), se il nome corrisponde.
try {
  const tcg = JSON.parse(await readFile(`${OUT}/storico/indice.json`, 'utf8')).map?.sealed ?? {}
  const key = (s) => {
    let x = s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    x = x.replace(/\((\d+ boosters?|exclusive)\)/g, ' ').replace(/[’']/g, '').replace(/&/g, ' and ')
    x = x.replace(/\bfestival\b/g, 'fest').replace(/\bpokemon center\b/g, 'pc').replace(/\bbooster pack\b/g, 'booster').replace(/\betb\b/g, 'elite trainer box')
    x = x.replace(/\b\d+ (?=(elite trainer box|booster box|sleeved booster|booster bundle)\b.*\bcase\b)/g, '')
    x = x.replace(/^(xy|sm|swsh|sv|me|bw|dp|hgss)\s*[:-]?\s+/, '').replace(/\bpokemon\b|\btcg\b|\bthe\b/g, ' ').replace(/[^a-z0-9]+/g, ' ')
    return x.trim().split(' ').filter(Boolean)
  }
  const exact = new Map()
  const all = []
  // prima i giapponesi, poi gli inglesi: a parità di nome vince il prodotto inglese
  const entries = Object.entries(tcg).sort((a, b) => (b[1][2] ?? 0) - (a[1][2] ?? 0))
  for (const [pid, [set, name, jp]] of entries) {
    const k = key(name)
    exact.set(k.join(' '), [Number(pid), set])
    all.push([Number(pid), set, new Set(k), k.join(' '), k.filter((t) => /\d/.test(t)).sort().join(), jp ? 0 : 0.001])
  }
  const multi = /\b(case|display)\b/
  let found = 0
  for (const r of sealedRows) {
    const k = key(r[1])
    const j = k.join(' ')
    let hit = exact.get(j)
    if (!hit) {
      const a = new Set(k)
      const digits = k.filter((t) => /\d/.test(t)).sort().join()
      let best = 0
      for (const [pid, set, b, bj, bd, bonus] of all) {
        if (bd !== digits || multi.test(j) !== multi.test(bj) || /\bcase\b/.test(j) !== /\bcase\b/.test(bj)) continue
        let inter = 0
        for (const t of a) if (b.has(t)) inter++
        const sim = inter / (a.size + b.size - inter) + bonus
        if (sim > best) [best, hit] = [sim, [pid, set]]
      }
      if (best < 0.8) hit = undefined
    }
    if (hit) {
      r.push(hit[0], hit[1])
      found++
    }
  }
  console.log(`Sigillati collegati a TCGplayer: ${found}`)
} catch {
  console.log('Storico TCGplayer non disponibile: sigillati senza foto per oggi')
}
await writeFile(`${dir}/sigillati.json`, JSON.stringify({ at, rows: sealedRows }))
console.log(`Cardmarket: ${sealedRows.length} prodotti sigillati con prezzo su ${sealed.products.length}`)

// storico dei sigillati, un prezzo (tendenza) al giorno per prodotto, diviso per espansione.
// Sta in una cartella a parte perché cardmarket/ viene rifatta da zero ogni notte. Teniamo 3 anni.
const day = String(at).slice(0, 10)
const hdir = `${OUT}/sig-storico`
await mkdir(hdir, { recursive: true })
const byExpS = new Map()
for (const r of sealedRows) {
  // stesso prezzo che mostra l'app (lib/sealed.ts sealedPrice): media del mese, mai troppo sopra l'offerta più bassa
  const base = r[5] ?? r[7] ?? r[4]
  const v = base == null ? r[6] : r[6] != null ? Math.round(Math.min(base, r[6] * 1.3) * 100) / 100 : base
  if (v) (byExpS.get(r[3]) ?? byExpS.set(r[3], []).get(r[3])).push([r[0], v])
}
for (const [exp, rows] of byExpS) {
  const f = `${hdir}/${exp}.json`
  let h = { d: [], c: {} }
  try {
    h = JSON.parse(await readFile(f, 'utf8'))
  } catch {
    /* primo giorno */
  }
  if (h.d.includes(day)) continue
  h.d.push(day)
  const k = h.d.length - 1
  for (const [id, v] of rows) (h.c[id] ??= Array(k).fill(null))[k] = v
  for (const arr of Object.values(h.c)) while (arr.length < h.d.length) arr.push(null)
  if (h.d.length > 1100) {
    const cut = h.d.length - 1100
    h.d = h.d.slice(cut)
    for (const id of Object.keys(h.c)) h.c[id] = h.c[id].slice(cut)
  }
  await writeFile(f, JSON.stringify(h))
}
console.log(`Storico sigillati: giorno ${day}, ${byExpS.size} espansioni`)

// possibile ristampa: in una settimana molti prodotti dello stesso set scendono insieme.
// Si guarda il prezzo di oggi contro quello di 6-8 giorni fa; l'allarme resta visibile 3 settimane.
const rfile = `${hdir}/ristampe.json`
let rist = {}
try {
  rist = JSON.parse(await readFile(rfile, 'utf8'))
} catch {
  /* primo giorno */
}
const old = (d) => (Date.parse(day) - Date.parse(d)) / 86400000
for (const [e, v] of Object.entries(rist)) if (old(v.at) > 21) delete rist[e]
for (const exp of byExpS.keys()) {
  let h
  try {
    h = JSON.parse(await readFile(`${hdir}/${exp}.json`, 'utf8'))
  } catch {
    continue
  }
  const k = h.d.length - 1
  const w = h.d.findLastIndex((d) => old(d) >= 6 && old(d) <= 8)
  if (w < 0 || h.d[k] !== day) continue
  const ch = []
  for (const arr of Object.values(h.c)) if (arr[k] && arr[w] && arr[w] >= 5) ch.push(arr[k] / arr[w] - 1)
  const down = ch.filter((x) => x <= -0.08)
  if (ch.length >= 4 && down.length >= 4 && down.length >= ch.length * 0.5) {
    const pct = Math.round((down.reduce((a, b) => a + b, 0) / down.length) * 100)
    if (pct <= -10 && (!rist[exp] || old(rist[exp].at) > 7)) rist[exp] = { at: day, n: down.length, pct }
  }
}
await writeFile(rfile, JSON.stringify(rist))
console.log(`Possibili ristampe: ${Object.keys(rist).length}`)
