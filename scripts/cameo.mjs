// Carte dove compare un Pokémon senza essere nel nome («cameo»).
// Fonte: «RotomAmiti's Cameo Pokémon Card Database», foglio Google pubblico tenuto a mano dai collezionisti.
// Lo scarica scheda per scheda, collega ogni riga alla carta di TCGdex (inglese) e scrive dati/cameo/cameo.json.
// Le righe che non si collegano (carte giganti, solo giapponesi) restano, senza id.
// Prova: OUT=/tmp/dati node scripts/cameo.mjs
import { mkdir, writeFile } from 'node:fs/promises'
import { tcgdexFetch } from './tcgdex-fetch.mjs'
import { findCard, parseTab, relatedSets, setIndex, normSet } from './cameo-core.mjs'

const OUT = process.env.OUT ?? 'dati'
const SHEET = '18nIkOgqQrHZTz0TrH_gL1e1nL1RcHiCmPF5finAjToY'
// schede Gen 1 … Gen 9 (la scheda "Trainers", con i personaggi umani, per ora no)
const TABS = ['0', '2112540589', '1642805847', '623394955', '907311085', '1750206679', '2096460131', '692781906', '1784063283']
const API = 'https://api.tcgdex.net/v2/en'

async function json(url, tries = 3) {
  for (let i = 1; ; i++) {
    try {
      const r = await tcgdexFetch(url)
      if (r.ok) return await r.json()
      if (r.status === 404) return undefined
      throw new Error(`HTTP ${r.status}`)
    } catch (e) {
      if (i >= tries) throw e
      await new Promise((ok) => setTimeout(ok, 1500 * i))
    }
  }
}

const rows = []
for (const gid of TABS) {
  const r = await fetch(`https://docs.google.com/spreadsheets/d/${SHEET}/export?format=csv&gid=${gid}`)
  if (!r.ok) throw new Error(`foglio cameo: scheda ${gid} HTTP ${r.status}`)
  const csv = await r.text()
  if (!/^Ndex,/i.test(csv)) continue // non è una scheda di Pokémon
  rows.push(...parseTab(csv))
}
if (rows.length < 1000) throw new Error(`foglio cameo: solo ${rows.length} righe, qualcosa non va`)

const setCards = new Map()
const allSets = await json(`${API}/sets`)
const idx = setIndex(allSets)
const cardsOf = async (id) => {
  if (!setCards.has(id)) setCards.set(id, (await json(`${API}/sets/${encodeURIComponent(id)}`).catch(() => undefined))?.cards ?? [])
  return setCards.get(id)
}
let linked = 0
const byDex = new Map()
for (const row of rows) {
  const setId = idx.get(normSet(row.set))
  let id = ''
  let img = ''
  if (setId) {
    let c = findCard(await cardsOf(setId), row.num, row.card)
    // non c'è nell'espansione: forse è in una sua galleria (GG61, TG11, SV88…)
    for (const rel of c ? [] : relatedSets(allSets, setId)) {
      c = findCard(await cardsOf(rel), row.num, row.card)
      if (c) break
    }
    if (c) {
      id = c.id
      img = (c.image ?? '').replace('https://assets.tcgdex.net/', '')
      linked++
    }
  }
  if (!byDex.has(row.dex)) byDex.set(row.dex, { dex: row.dex, name: row.poke, cards: [] })
  // [id TCGdex | '', nome carta (inglese), espansione (inglese), numero, nota, immagine]
  byDex.get(row.dex).cards.push([id, row.card, row.set, row.num, row.note, img])
}
const out = { at: new Date().toISOString().slice(0, 10), src: `https://docs.google.com/spreadsheets/d/${SHEET}`, p: [...byDex.values()].sort((a, b) => a.dex - b.dex) }
await mkdir(`${OUT}/cameo`, { recursive: true })
await writeFile(`${OUT}/cameo/cameo.json`, JSON.stringify(out))
console.log(`Cameo: ${rows.length} righe, ${byDex.size} Pokémon, ${linked} collegate a TCGdex (${Math.round((linked / rows.length) * 100)}%)`)
