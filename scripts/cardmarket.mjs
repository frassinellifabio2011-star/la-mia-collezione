// Ogni notte (GitHub Actions, insieme all'Oracolo): scarica il listino prezzi ufficiale di Cardmarket
// (gratuito, aggiornato ogni notte) e l'elenco delle carte Pokémon, e li divide per espansione nel ramo "dati":
//   cardmarket/idx.json        da quale espansione viene ogni prodotto (a blocchi, per stare leggero)
//   cardmarket/e/<id>.json     le carte di un'espansione con nome e prezzi
//   cardmarket/sigillati.json  i prodotti sigillati (buste, box, display…) con i prezzi
// L'app scarica solo le espansioni delle carte che le servono (i file di Cardmarket non si possono leggere dal telefono).
// Prova: OUT=/tmp/dati node scripts/cardmarket.mjs
import { mkdir, writeFile, rm } from 'node:fs/promises'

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
await writeFile(`${dir}/sigillati.json`, JSON.stringify({ at, rows: sealedRows }))
console.log(`Cardmarket: ${sealedRows.length} prodotti sigillati con prezzo su ${sealed.products.length}`)
