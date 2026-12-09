// «Stesso disegno, altri set» e «uguale per giocare» (GitHub Actions, ogni notte, dopo le impronte).
// Per le carte Pokémon del catalogo TCGdex (inglese) con lo stesso nome trova:
//   - quelle con lo stesso disegno (impronte del disegno molto simili, vedi scripts/gemelle-core.mjs)
//   - quelle uguali per giocare (stesso nome e stesso testo: attacchi, abilità, effetto)
// e per ognuna il segno di regolamento, se è valida in Standard/Expanded e il prezzo di Cardmarket di stanotte.
// Le schede delle carte (testo, validità, prodotto Cardmarket) si scaricano una volta e si rinfrescano a rotazione.
// Uscita (ramo "dati"): gemelle/v1/gemelle.json per l'app, gemelle/v1/schede.json (memoria del lavoro)
// Prova: OUT=/tmp/dati node scripts/gemelle.mjs   (servono le impronte in OUT/impronte/v1)
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { cheapestEur, groupsOf, playSig, SAME_ART } from './gemelle-core.mjs'

const ROOT = process.env.OUT || 'dati'
const OUT = path.join(ROOT, 'gemelle', 'v1')
const REFRESH = Number(process.env.REFRESH || 2500) // schede già note da riguardare ogni notte (cambi di validità)
const MINUTES = Number(process.env.MINUTES || 40)
const API = 'https://api.tcgdex.net/v2/en'
const IMG = 'https://assets.tcgdex.net/en/'
const started = Date.now()
const today = new Date().toISOString().slice(0, 10)
fs.mkdirSync(OUT, { recursive: true })

const get = async (url, tries = 3) => {
  for (let i = 0; ; i++) {
    const r = await fetch(url).catch(() => undefined)
    if (r?.ok) return r.json()
    if (i >= tries || r?.status === 404) throw new Error(`${r?.status ?? 'rete'} ${url}`)
    await new Promise((res) => setTimeout(res, 2000 * (i + 1)))
  }
}
const hash = (s) => crypto.createHash('sha1').update(s).digest('base64url').slice(0, 10)

// ---------- catalogo e gruppi per nome ----------
const list = (await get(`${API}/cards`)).filter((c) => !/^[A-Z]/.test(c.id) && !c.id.startsWith('tcgp'))
const byName = new Map()
for (const c of list) {
  const k = c.name.toLowerCase()
  if (!byName.has(k)) byName.set(k, [])
  byName.get(k).push(c)
}
const multi = [...byName.values()].filter((g) => g.length > 1)
const wanted = multi.flat()
console.log(`Carte: ${list.length}, con lo stesso nome di un'altra: ${wanted.length}`)

// ---------- schede (testo, validità, prodotto Cardmarket), a pezzi ----------
const schedeFile = path.join(OUT, 'schede.json')
const mem = fs.existsSync(schedeFile) ? JSON.parse(fs.readFileSync(schedeFile, 'utf8')) : { cards: {}, sets: {} }
const missing = wanted.filter((c) => !mem.cards[c.id])
const old = wanted
  .filter((c) => mem.cards[c.id])
  .sort((a, b) => (mem.cards[a.id][4] < mem.cards[b.id][4] ? -1 : 1))
  .slice(0, REFRESH)
const todo = [...missing, ...old]
let fetched = 0
let failed = 0
const work = async () => {
  while (todo.length && Date.now() - started < MINUTES * 60e3) {
    const c = todo.shift()
    try {
      const d = await get(`${API}/cards/${encodeURIComponent(c.id)}`)
      const bits = (d.legal?.standard ? 1 : 0) | (d.legal?.expanded ? 2 : 0)
      mem.cards[c.id] = [hash(playSig(d)), d.regulationMark && d.regulationMark !== 'None' ? d.regulationMark : '', bits, d.pricing?.cardmarket?.idProduct ?? 0, today, cheapestEur(d.pricing?.cardmarket)]
      fetched++
    } catch {
      failed++
    }
  }
}
await Promise.all(Array.from({ length: 8 }, work))
console.log(`Schede scaricate: ${fetched} (nuove da fare ${missing.length}), non riuscite: ${failed}, rimaste: ${todo.length}`)

// sigle dei set (PAF, SVI…) per scriverle come sulle carte
const setIds = [...new Set(wanted.map((c) => c.id.slice(0, c.id.lastIndexOf('-'))))]
for (const s of setIds.filter((s) => mem.sets[s] === undefined)) {
  try {
    const d = await get(`${API}/sets/${encodeURIComponent(s)}`)
    mem.sets[s] = d.abbreviation?.official ?? ''
  } catch {
    // riprova la notte dopo
  }
}
fs.writeFileSync(schedeFile, JSON.stringify(mem))

// ---------- prezzi di stanotte (listino ufficiale di Cardmarket) ----------
let guide = new Map()
try {
  const g = await get('https://downloads.s3.cardmarket.com/productCatalog/priceGuide/price_guide_6.json')
  guide = new Map(g.priceGuides.map((p) => [p.idProduct, p]))
} catch (e) {
  console.log('Listino Cardmarket non scaricato, uso i prezzi delle schede:', e.message)
}
const eurOf = (id) => {
  const m = mem.cards[id]
  if (!m) return null
  const g = m[3] ? cheapestEur(guide.get(m[3])) : null
  return g ?? m[5] ?? null
}

// ---------- stesso disegno: impronte ----------
const impDir = path.join(ROOT, 'impronte', 'v1')
const artPairs = []
if (fs.existsSync(path.join(impDir, 'impronte.bin'))) {
  const carte = JSON.parse(fs.readFileSync(path.join(impDir, 'carte.json'), 'utf8'))
  const buf = fs.readFileSync(path.join(impDir, 'impronte.bin'))
  const v = new Int8Array(buf.buffer, buf.byteOffset, buf.length)
  const D = 384
  const row = new Map(carte.map(([s, n], i) => [`${s}-${n}`, i]))
  const norm = (i) => {
    let s = 0
    for (let k = 0; k < D; k++) s += v[i * D + k] ** 2
    return Math.sqrt(s)
  }
  for (const g of multi) {
    const idx = g.map((c) => [c.id, row.get(c.id)]).filter(([, i]) => i !== undefined)
    const ns = idx.map(([, i]) => norm(i))
    for (let a = 0; a < idx.length; a++)
      for (let b = a + 1; b < idx.length; b++) {
        let s = 0
        const ia = idx[a][1] * D
        const ib = idx[b][1] * D
        for (let k = 0; k < D; k++) s += v[ia + k] * v[ib + k]
        if (s / (ns[a] * ns[b]) >= SAME_ART) artPairs.push([idx[a][0], idx[b][0]])
      }
  }
} else console.log('Impronte non trovate: niente «stesso disegno»')
const arts = groupsOf(artPairs)

// ---------- uguali per giocare: stesso nome e stesso testo ----------
const plays = []
for (const g of multi) {
  const bySig = new Map()
  for (const c of g) {
    const m = mem.cards[c.id]
    if (!m) continue
    if (!bySig.has(m[0])) bySig.set(m[0], [])
    bySig.get(m[0]).push(c.id)
  }
  for (const ids of bySig.values()) if (ids.length > 1) plays.push(ids)
}

// ---------- file per l'app ----------
const img = new Map(list.map((c) => [c.id, c.image?.startsWith(IMG) ? c.image.slice(IMG.length) : (c.image ?? '')]))
const cards = {}
const put = (id, slot, gi) => {
  if (!cards[id]) {
    const m = mem.cards[id]
    cards[id] = [eurOf(id), m?.[1] ?? '', m?.[2] ?? 0, -1, -1, img.get(id) ?? '']
  }
  cards[id][slot] = gi
}
arts.forEach((g, gi) => g.forEach((id) => put(id, 3, gi)))
plays.forEach((g, gi) => g.forEach((id) => put(id, 4, gi)))
const sets = {}
for (const id of Object.keys(cards)) {
  const s = id.slice(0, id.lastIndexOf('-'))
  if (mem.sets[s]) sets[s] = mem.sets[s]
}
const out = { v: 1, updated: today, img: IMG, sets, cards, arts, plays }
fs.writeFileSync(path.join(OUT, 'gemelle.json'), JSON.stringify(out))
console.log(`Stesso disegno: ${arts.length} gruppi; uguali per giocare: ${plays.length} gruppi; carte nel file: ${Object.keys(cards).length}`)
