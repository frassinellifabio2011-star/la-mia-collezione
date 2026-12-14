// Carte giapponesi (ogni notte, nel workflow oracolo.yml → ramo dati, cartella oriente/).
// - Giapponesi: catalogo "Pokemon Japan" di TCGplayer tramite TCGCSV (gratuito): tutte le carte, con foto,
//   nome inglese, numero, rarità e prezzo di mercato americano in dollari.
// File: oriente/idx.json (elenco dei set), oriente/cerca.json (nomi per la ricerca), oriente/jp/<gruppo>.json
import { mkdir, writeFile } from 'node:fs/promises'

const OUT = `${process.env.OUT || 'dati'}/oriente`
const CSV = 'https://tcgcsv.com/tcgplayer/85'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function getJson(url, tries = 5) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': 'LaMiaCollezione/1.0' } })
      if (r.ok) return await r.json()
      if (r.status === 404) return undefined
    } catch {
      /* si riprova */
    }
    await sleep(500 * (i + 1))
  }
  return undefined
}

async function pool(items, n, fn) {
  let i = 0
  await Promise.all(Array.from({ length: n }, async () => {
    while (i < items.length) await fn(items[i++])
  }))
}

await mkdir(`${OUT}/jp`, { recursive: true })
const idx = { at: Date.now(), jp: [] }

// ---------- giapponesi ----------
const groups = (await getJson(`${CSV}/groups`))?.results ?? []
const r2 = (n) => (n == null ? undefined : Math.round(n * 100) / 100)
const SUB = { Normal: 'n', Holofoil: 'h', 'Reverse Holofoil': 'r', '1st Edition': 'f', '1st Edition Holofoil': 'f', Unlimited: 'n', 'Unlimited Holofoil': 'h' }
let nCards = 0
// indice per la ricerca: nomi una volta sola, poi [gruppo, prodotto, nome, numero]
const names = new Map()
const find = []
await pool(groups, 6, async (g) => {
  const prods = (await getJson(`${CSV}/${g.groupId}/products`))?.results ?? []
  const singles = prods.filter((p) => (p.extendedData ?? []).some((e) => e.name === 'Number'))
  if (!singles.length) return
  const prices = (await getJson(`${CSV}/${g.groupId}/prices`))?.results ?? []
  const pr = new Map()
  for (const p of prices) {
    const k = SUB[p.subTypeName] ?? 'n'
    const v = r2(p.marketPrice ?? p.midPrice)
    if (v == null) continue
    const o = pr.get(p.productId) ?? {}
    if (o[k] == null) o[k] = v
    pr.set(p.productId, o)
  }
  const cards = singles.map((p) => {
    const ext = Object.fromEntries(p.extendedData.map((e) => [e.name, e.value]))
    // "Charizard ex - 201/165" → "Charizard ex"
    const name = p.name.replace(/\s+-\s+[^-]*\d[^-]*$/, '').trim()
    return [p.productId, name, String(ext.Number), ext.Rarity ?? '', ext.CardType ?? '', pr.get(p.productId) ?? {}]
  })
  const num = (s) => parseInt(String(s).replace(/^\D+/, ''), 10) || 0
  cards.sort((a, b) => num(a[2]) - num(b[2]) || a[2].localeCompare(b[2]))
  // il numero stampato dopo la barra (es. 165 di 201/165)
  const tot = cards.map((c) => Number(/\/(\d+)/.exec(c[2])?.[1])).filter(Boolean)
  const official = tot.length ? tot.sort((a, b) => tot.filter((x) => x === b).length - tot.filter((x) => x === a).length)[0] : cards.length
  const name = g.name.replace(/^[A-Za-z0-9.\-+ ]{1,12}:\s*/, '')
  idx.jp.push([g.groupId, name, g.abbreviation || '', (g.publishedOn || '').slice(0, 10), cards.length, official])
  await writeFile(`${OUT}/jp/${g.groupId}.json`, JSON.stringify(cards))
  for (const c of cards) {
    if (!names.has(c[1])) names.set(c[1], names.size)
    find.push([g.groupId, c[0], names.get(c[1]), c[2].split('/')[0]])
  }
  nCards += cards.length
})
idx.jp.sort((a, b) => b[3].localeCompare(a[3]))
console.log(`Giapponesi: ${idx.jp.length} set, ${nCards} carte`)

await writeFile(`${OUT}/idx.json`, JSON.stringify(idx))
await writeFile(`${OUT}/cerca.json`, JSON.stringify({ n: [...names.keys()], c: find }))
