// Oracolo dei set — raccolta di ogni giorno (GitHub Actions, .github/workflows/oracolo.yml).
// 1. elenco dei set Pokémon da Spada e Scudo in poi (TCGdex), con data di uscita
// 2. prezzi Cardmarket di oggi delle carte di valore (le comuni una volta a settimana)
// 3. li aggiunge allo storico (un file per set) e ricostruisce il modello (src/lib/oracle.ts)
// Tutto finisce nel ramo "dati" del repository, che l'app legge da raw.githubusercontent.com.
// Uso: OUT=cartella node --experimental-strip-types scripts/oracolo.mjs
import { mkdir, readFile, readdir, unlink, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { buildDay, buildModel, predict28, rarityClass, score } from '../src/lib/oracle.ts'
import { tcgdexFetch } from './tcgdex-fetch.mjs'

const OUT = (process.env.OUT || 'dati') + '/oracolo'
const API = 'https://api.tcgdex.net/v2/it'
const SERIES = ['swsh', 'sv', 'me']
const SKIP = /(^|\.)(swshp|svp|mep|sve|mee)$|p$/ // promo ed energie: niente data di uscita unica
const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Rome' })
const DAY = 86400000
const KEEP_DAYS = 800
const sundays = new Date().getDay() === 0 || process.env.TUTTE === '1'

let errors = 0
// tanti tentativi brevi: TCGdex ha più server e a volte uno risponde male (es. certificato scaduto)
async function get(path, tries = 8) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await tcgdexFetch(API + path)
      if (r.ok) return await r.json()
      if (r.status === 404) return undefined
      if (errors++ < 5) console.log(`  TCGdex ${path}: ${r.status}`)
    } catch (e) {
      if (errors++ < 5) console.log(`  TCGdex ${path}: ${e.cause?.code ?? e.name ?? e.message}`)
    }
    await new Promise((res) => setTimeout(res, 250 * (i + 1)))
  }
  return undefined
}
async function pool(items, size, fn) {
  let i = 0
  await Promise.all(Array.from({ length: size }, async () => { while (i < items.length) { const x = items[i++]; await fn(x) } }))
}
const readJson = async (f, def) => (existsSync(f) ? JSON.parse(await readFile(f, 'utf8')) : def)
const pos = (x) => (typeof x === 'number' && x > 0 ? Math.round(x * 100) / 100 : null)

await mkdir(OUT + '/storia', { recursive: true })
const catalog = await readJson(OUT + '/catalogo.json', { sets: {}, cards: {} })

// ---------- 1. set ----------
const sets = []
for (const s of SERIES) {
  const serie = await get(`/series/${s}`)
  for (const b of serie?.sets ?? []) if (!SKIP.test(b.id)) sets.push(b.id)
}
await pool(sets, 4, async (id) => {
  if (catalog.sets[id]?.cards) return
  const s = await get(`/sets/${encodeURIComponent(id)}`)
  if (!s?.releaseDate) return
  catalog.sets[id] = { name: s.name, release: s.releaseDate, code: s.abbreviation?.official ?? null, cards: s.cards.map((c) => c.id) }
})
// set appena usciti: l'elenco delle carte può ancora crescere
for (const [id, s] of Object.entries(catalog.sets)) if (Date.now() - new Date(s.release).getTime() < 60 * DAY) {
  const f = await get(`/sets/${encodeURIComponent(id)}`)
  if (f?.cards) s.cards = f.cards.map((c) => c.id)
}
console.log(`Set seguiti: ${Object.keys(catalog.sets).length}`)

// ---------- 2. prezzi di oggi ----------
const todo = []
for (const s of Object.values(catalog.sets)) for (const id of s.cards) {
  const known = catalog.cards[id]
  // le comuni (o rarità sconosciute) solo la domenica; le carte mai viste sempre (serve la rarità)
  if (!known || sundays || (known.c && known.c !== 'base')) todo.push(id)
}
const prices = new Map()
await pool(todo, 8, async (id) => {
  const c = await get(`/cards/${encodeURIComponent(id)}`)
  if (!c) return
  catalog.cards[id] = { r: c.rarity ?? null, c: rarityClass(c.rarity) ?? null }
  const cm = c.pricing?.cardmarket
  if (cm) prices.set(id, { t: pos(cm.trend), a7: pos(cm.avg7), a30: pos(cm.avg30) })
})
console.log(`Carte controllate oggi: ${todo.length}, con prezzo: ${prices.size}`)
// TCGdex non raggiungibile: meglio non scrivere niente che rovinare lo storico con un giorno vuoto
if (prices.size < 100) {
  console.log('Troppi pochi prezzi: TCGdex non risponde bene oggi. Non salvo niente, riprovo domani.')
  process.exit(1)
}

// ---------- 3. storico e campioni per il modello ----------
const samples = []
let historyDays = 0
for (const [setId, s] of Object.entries(catalog.sets)) {
  const file = `${OUT}/storia/${setId}.json`
  const h = await readJson(file, { d: [], t: {}, a7: {} })
  let col = h.d.indexOf(today)
  if (col < 0) {
    h.d.push(today)
    col = h.d.length - 1
    for (const k of Object.keys(h.t)) h.t[k].push(null)
    for (const k of Object.keys(h.a7)) h.a7[k].push(null)
  }
  const age = Math.round((new Date(today).getTime() - new Date(s.release).getTime()) / DAY)
  for (const id of s.cards) {
    const p = prices.get(id)
    if (!p) continue
    for (const [key, v] of [['t', p.t], ['a7', p.a7]]) {
      h[key][id] ??= new Array(h.d.length).fill(null)
      h[key][id][col] = v
    }
    const cls = catalog.cards[id]?.c
    if (!cls || !(p.a7 >= 1)) continue
    // storico vero: variazione della media a 7 giorni su 28 (o 7) giorni
    const back = (n) => {
      const j = h.d.indexOf(new Date(new Date(today).getTime() - n * DAY).toLocaleDateString('sv-SE'))
      return j >= 0 ? h.a7[id]?.[j] : null
    }
    const old28 = back(28)
    const old7 = back(7)
    if (old28 > 0) samples.push({ cls, age: age - 14, d: Math.log(p.a7 / old28) / 28, span: 28, set: setId })
    else {
      if (old7 > 0) samples.push({ cls, age: age - 3.5, d: Math.log(p.a7 / old7) / 7, span: 7, set: setId })
      // dal primo giorno: media 7 giorni contro media 30 giorni (centri distanti ~11,5 giorni)
      if (p.a30 >= 1 && age >= 12) samples.push({ cls, age: age - 9, d: Math.log(p.a7 / p.a30) / 11.5, span: 11.5, set: setId })
    }
  }
  // tiene al massimo KEEP_DAYS giorni
  if (h.d.length > KEEP_DAYS) {
    const cut = h.d.length - KEEP_DAYS
    h.d = h.d.slice(cut)
    for (const key of ['t', 'a7']) for (const k of Object.keys(h[key])) h[key][k] = h[key][k].slice(cut)
  }
  historyDays = Math.max(historyDays, h.d.length)
  await writeFile(file, JSON.stringify(h))
}

// riassunto di oggi, insieme a quelli dei giorni prima (massimo ~2 anni)
const days = await readJson(OUT + '/giorni.json', {})
days[today] = buildDay(samples)
for (const d of Object.keys(days).sort().slice(0, -KEEP_DAYS)) delete days[d]
await writeFile(OUT + '/giorni.json', JSON.stringify(days))
let model = { ...buildModel(days, historyDays, today), sets: Object.keys(catalog.sets).length }

// ---------- verifica: le previsioni di 28 giorni fa contro i prezzi di oggi ----------
await mkdir(OUT + '/previsioni', { recursive: true })
const verifica = await readJson(OUT + '/verifica.json', {})
const ago28 = new Date(new Date(today).getTime() - 28 * DAY).toLocaleDateString('sv-SE')
const old = await readJson(`${OUT}/previsioni/${ago28}.json`, null)
if (old) {
  const pairs = []
  for (const [id, [then, pred]] of Object.entries(old)) {
    const now = prices.get(id)?.a7
    if (now > 0 && then > 0) pairs.push({ pred, real: Math.log(now / then) })
  }
  if (pairs.length) verifica[ago28] = score(pairs)
}
for (const d of Object.keys(verifica).sort().slice(0, -60)) delete verifica[d]
await writeFile(OUT + '/verifica.json', JSON.stringify(verifica))
// ultime 30 verifiche, pesate per numero di previsioni
const recent = Object.values(verifica).slice(-30)
const N = recent.reduce((a, v) => a + v.n, 0)
if (N) {
  const HN = recent.reduce((a, v) => a + v.hitN, 0)
  model.accuracy = {
    n: N,
    skill: Math.round((recent.reduce((a, v) => a + v.skill * v.n, 0) / N) * 1000) / 1000,
    hit: HN ? Math.round((recent.reduce((a, v) => a + v.hit * v.hitN, 0) / HN) * 1000) / 1000 : 0,
    hitN: HN,
  }
}

// previsioni di oggi, da verificare tra 28 giorni
const todayPred = {}
for (const [setId, s] of Object.entries(catalog.sets)) {
  const age = Math.round((new Date(today).getTime() - new Date(s.release).getTime()) / DAY)
  for (const id of s.cards) {
    const p = prices.get(id)
    const cls = catalog.cards[id]?.c
    if (!p || !cls || !(p.a7 >= 1)) continue
    todayPred[id] = [p.a7, Math.round(predict28(model, { price: p.a7, age, cls, set: setId }) * 10000) / 10000]
  }
}
await writeFile(`${OUT}/previsioni/${today}.json`, JSON.stringify(todayPred))
for (const f of await readdir(OUT + '/previsioni')) if (f.replace('.json', '') < new Date(new Date(today).getTime() - 40 * DAY).toLocaleDateString('sv-SE')) await unlink(`${OUT}/previsioni/${f}`)
await writeFile(`${OUT}/modello.json`, JSON.stringify(model))
await writeFile(`${OUT}/catalogo.json`, JSON.stringify(catalog))
console.log(`Verifica: ${model.accuracy ? `${model.accuracy.n} previsioni, bravura ${model.accuracy.skill}, direzione giusta ${Math.round(model.accuracy.hit * 100)}%` : 'parte tra 28 giorni'}`)
console.log(`Modello: ${model.cards} misure, ${historyDays} giorni di storico, mercato ${(Math.expm1(model.market * 30) * 100).toFixed(1)}% al mese`)
for (const [c, d] of Object.entries(model.cls)) console.log(`  ${c}: ${d.map((x) => x[0]).join(' ')}`)
