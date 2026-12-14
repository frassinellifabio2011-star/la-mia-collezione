// Prezzi delle carte gradate (idea 51), ogni mattina dopo gli avvisi (prezzi.yml).
// 1. legge dal Firebase le carte da chiedere di ogni telefono (campo "gr": le gradate e quelle richieste)
// 2. per quelle non aggiornate da 7 giorni chiede a Pokémon Price Tracker le vendite per casa e voto
//    (piano gratuito: 100 crediti al giorno, 2 per carta → al massimo 45 carte a notte)
// 3. salva i risultati in "gradate/{carta}" (non leggibile dalle app) e copia nel documento di ogni telefono
//    solo le sue carte (campo "grp"). I dati non vengono pubblicati altrove (licenza di Pokémon Price Tracker).
//
// Segreti: FIREBASE_SERVICE_ACCOUNT, PPT_API_KEY (chiave gratuita di pokemonpricetracker.com)
import admin from 'firebase-admin'

const KEY = process.env.PPT_API_KEY
if (!KEY) {
  console.log('Gradate: manca PPT_API_KEY, salto')
  process.exit(0)
}
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT || '{}')) })
const fs = admin.firestore()
const API = 'https://www.pokemonpricetracker.com/api/v2'
const DAY = 86400000
const MAX = 45
const today = new Date().toISOString().slice(0, 10)
const docId = (k) => k.replace(/\//g, '__')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const norm = (s) =>
  String(s ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
const numOnly = (n) => String(n ?? '').split('/')[0].replace(/^0+(?=\d)/, '').toLowerCase()

const users = (await fs.collection('users').get()).docs.map((d) => ({ ref: d.ref, gr: d.get('gr') ?? [] }))
const wanted = new Map()
for (const u of users) for (const c of u.gr) if (c?.k) wanted.set(c.k, c)
console.log(`Gradate: ${wanted.size} carte richieste da ${users.filter((u) => u.gr.length).length} telefoni`)

const cache = new Map()
const refs = [...wanted.keys()].map((k) => fs.collection('gradate').doc(docId(k)))
for (let i = 0; i < refs.length; i += 300) for (const d of await fs.getAll(...refs.slice(i, i + 300))) if (d.exists) cache.set(d.id, d.data())

let left = 100
let asked = 0
async function lookup(search, tcg) {
  // carte giapponesi: per codice TCGplayer, nel catalogo giapponese
  const q = tcg ? `tcgPlayerId=${tcg}&language=japanese` : `search=${encodeURIComponent(search)}&limit=1`
  const r = await fetch(`${API}/cards?${q}&includeEbay=true`, { headers: { Authorization: `Bearer ${KEY}` } })
  const rem = Number(r.headers.get('x-ratelimit-daily-remaining'))
  if (Number.isFinite(rem)) left = rem
  if (r.status === 429) {
    left = 0
    return undefined
  }
  if (!r.ok) throw new Error(`PPT ${r.status}`)
  const j = await r.json()
  return Array.isArray(j.data) ? j.data[0] : j.data
}

function toRec(card) {
  const by = card?.ebay?.salesByGrade ?? {}
  const g = {}
  for (const [k, v] of Object.entries(by)) {
    const m = Number(v?.medianPrice ?? v?.median ?? v?.averagePrice)
    if (m > 0) g[k] = { m: Math.round(m * 100) / 100, c: Number(v.count ?? 0), d: v.lastSaleDate ? String(v.lastSaleDate).slice(0, 10) : undefined }
  }
  const raw = Number(card?.prices?.market ?? card?.prices?.mid ?? 0) || undefined
  return { at: today, raw, g, id: card?.tcgPlayerId ?? null, name: card?.name ?? null, set: card?.setName ?? null }
}

/** La carta trovata è quella giusta: stesso numero e il nome (o la sua prima parola) uguale */
const same = (card, c) => card && numOnly(card.cardNumber) === numOnly(c.num) && norm(card.name).split(' ')[0] === norm(c.name).split(' ')[0]

const todo = [...wanted.values()]
  .filter((c) => {
    const old = cache.get(docId(c.k))
    return !old || Date.now() - Date.parse(old.at) > (old.miss ? 30 : 7) * DAY
  })
  .sort((a, b) => (cache.has(docId(a.k)) ? 1 : 0) - (cache.has(docId(b.k)) ? 1 : 0)) // prima quelle mai chieste

for (const c of todo) {
  if (asked >= MAX || left < 4) break
  try {
    const tries = [`${c.name} ${c.num}${c.tot ? `/${c.tot}` : ''}`, `${norm(c.name).split(' ')[0]} ${c.num}${c.tot ? `/${c.tot}` : ''}`]
    let found
    if (c.t) {
      asked++
      const card = await lookup('', c.t)
      if (card && String(card.tcgPlayerId ?? c.t) === String(c.t)) found = card
      tries.length = 0
    }
    for (const q of tries) {
      asked++
      const card = await lookup(q)
      if (same(card, c)) {
        found = card
        break
      }
      if (left < 4) break
      await sleep(1200)
    }
    const rec = found ? toRec(found) : { at: today, miss: true }
    cache.set(docId(c.k), rec)
    await fs.collection('gradate').doc(docId(c.k)).set(rec)
    console.log(`  ${c.name} ${c.num}: ${found ? `${Object.keys(rec.g).length} voti` : 'non trovata'}`)
  } catch (e) {
    console.log(`  ${c.name} ${c.num}: errore ${e.message}`)
  }
  await sleep(1200)
}
console.log(`Gradate: ${asked} richieste, crediti rimasti ${left}`)

// a ogni telefono le sue carte (anche vuoto: così l'app sa che il servizio è attivo)
for (const u of users) {
  const grp = {}
  for (const c of u.gr) {
    const r = cache.get(docId(c.k))
    if (r) grp[docId(c.k)] = r.miss ? { at: r.at, miss: true } : { at: r.at, raw: r.raw ?? null, g: r.g }
  }
  await u.ref.update({ grp })
}
