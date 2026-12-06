// Mazzi da costruire (GitHub Actions, .github/workflows/oracolo.yml, dopo l'Oracolo).
// Pokémon: i mazzi dei tornei Standard delle ultime due settimane su Limitless (API pubblica, 50 richieste ogni 5 minuti),
//   raggruppati per archetipo; per ognuno una lista vera (la meglio piazzata) con le carte collegate a TCGdex.
// Magic: i mazzi Commander ufficiali da MTGJSON, con i prezzi Cardmarket presi da Scryfall.
// L'app confronta queste liste con le carte che hai (sul telefono, niente dati tuoi escono).
// Uso: OUT=cartella node scripts/mazzi.mjs   (SOLO=pokemon o SOLO=magic per farne uno)
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { tcgdexFetch } from './tcgdex-fetch.mjs'

const OUT = (process.env.OUT || 'dati') + '/mazzi'
const ONLY = process.env.SOLO
const DAY = 86400000
const UA = { 'User-Agent': 'LaMiaCollezione/1.0', Accept: 'application/json' }
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const readJson = async (f, def) => (existsSync(f) ? JSON.parse(await readFile(f, 'utf8')) : def)
async function getJson(url, opts = {}, tries = 5) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = url.includes('tcgdex') ? await tcgdexFetch(url) : await fetch(url, { headers: UA, ...opts })
      if (r.ok) return await r.json()
      if (r.status === 404) return undefined
      if (r.status === 429) await wait(30000)
    } catch {
      /* si riprova */
    }
    await wait(800 * (i + 1))
  }
  return undefined
}
const round = (x) => (x ? Math.round(x * 100) / 100 : 0)
await mkdir(OUT, { recursive: true })

// ================= Pokémon =================
async function pokemon() {
  const LT = 'https://play.limitlesstcg.com/api'
  const since = Date.now() - 14 * DAY
  const list = (await getJson(`${LT}/tournaments?game=PTCG&format=STANDARD&limit=200`)) ?? []
  const tours = list.filter((t) => new Date(t.date).getTime() >= since && t.players >= 32)
  console.log(`Tornei Standard (≥32 giocatori, ultime 2 settimane): ${tours.length}`)
  const decks = new Map() // archetipo → { name, n, recent, old, best }
  let players = 0
  let recentPlayers = 0
  for (const t of tours) {
    await wait(6500) // resta sotto le 50 richieste ogni 5 minuti
    const st = (await getJson(`${LT}/tournaments/${t.id}/standings`)) ?? []
    const recent = Date.now() - new Date(t.date).getTime() < 7 * DAY
    for (const p of st) {
      if (!p.deck?.id || p.deck.id === 'other' || !p.decklist) continue
      players++
      if (recent) recentPlayers++
      const d = decks.get(p.deck.id) ?? { id: p.deck.id, name: p.deck.name, icons: p.deck.icons ?? [], n: 0, recent: 0, best: undefined }
      d.n++
      if (recent) d.recent++
      // la lista che rappresenta l'archetipo: miglior piazzamento nel torneo più grande
      const score = (p.placing ? 1 / p.placing : 0) * Math.log(t.players) + (p.record?.wins ?? 0) * 0.01
      if (!d.best || score > d.best.score) d.best = { score, list: p.decklist, placing: p.placing, tour: t.name, players: t.players, date: t.date.slice(0, 10) }
      decks.set(p.deck.id, d)
    }
  }
  const top = [...decks.values()].filter((d) => d.n >= 5).sort((a, b) => b.n - a.n).slice(0, 24)
  console.log(`Archetipi: ${decks.size}, tengo i ${top.length} più giocati su ${players} liste`)

  // collegamento a TCGdex: sigla del set → id del set, poi numero → id della carta
  const setsByCode = new Map()
  for (const s of (await getJson('https://api.tcgdex.net/v2/en/sets')) ?? []) {
    /* le sigle sono nei dettagli del set: si leggono solo quelli che servono */
    setsByCode.set(s.id, s)
  }
  const codeToSet = new Map()
  const setCards = new Map()
  async function setOf(code) {
    if (codeToSet.has(code)) return codeToSet.get(code)
    codeToSet.set(code, undefined)
    // le serie recenti prima: è lì che stanno le carte giocate in Standard
    for (const id of [...setsByCode.keys()].filter((x) => /^(me|sv)/.test(x)).reverse()) {
      if (!setCards.has(id)) {
        const s = await getJson(`https://api.tcgdex.net/v2/en/sets/${encodeURIComponent(id)}`)
        setCards.set(id, s)
        if (s?.abbreviation?.official && !codeToSet.get(s.abbreviation.official)) codeToSet.set(s.abbreviation.official, id)
      }
      if (codeToSet.get(code)) break
    }
    return codeToSet.get(code)
  }
  const byName = new Map()
  async function printsOf(name) {
    if (!byName.has(name)) {
      const r = (await getJson(`https://api.tcgdex.net/v2/en/cards?name=eq:${encodeURIComponent(name)}`)) ?? []
      byName.set(name, r.map((c) => c.id).filter((id) => !id.startsWith('tk-')))
    }
    return byName.get(name)
  }
  const cardInfo = new Map()
  async function info(id) {
    if (!cardInfo.has(id)) {
      const c = await getJson(`https://api.tcgdex.net/v2/en/cards/${encodeURIComponent(id)}`)
      const cm = c?.pricing?.cardmarket
      const tp = c?.pricing?.tcgplayer
      const usd = tp && Object.values(tp).find((v) => v && typeof v === 'object' && v.marketPrice)?.marketPrice
      cardInfo.set(id, { img: c?.image, eur: round(cm?.trend || cm?.avg || (usd ? usd * 0.92 : 0)) })
    }
    return cardInfo.get(id)
  }
  const BASIC = /^(Grass|Fire|Water|Lightning|Psychic|Fighting|Darkness|Metal|Fairy) Energy$/

  const out = []
  for (const d of top) {
    const cards = []
    for (const [kind, rows] of [['p', d.best.list.pokemon], ['t', d.best.list.trainer], ['e', d.best.list.energy]]) {
      for (const r of rows ?? []) {
        const basic = kind === 'e' && BASIC.test(r.name)
        const setId = await setOf(r.set)
        const s = setId && setCards.get(setId)
        const printed = s?.cards?.find((c) => Number(c.localId) === Number(r.number) || c.localId === r.number)?.id
        // le ristampe valgono uguale: tutte le carte con lo stesso nome inglese
        const ids = basic ? [] : [...new Set([...(printed ? [printed] : []), ...(await printsOf(r.name))])]
        const i = printed ? await info(printed) : ids[0] ? await info(ids[0]) : { eur: 0 }
        cards.push({ k: kind, c: r.count, n: r.name, s: `${r.set} ${r.number}`, id: printed ?? ids[0] ?? null, ids, eur: i.eur, img: i.img ?? null, b: basic ? 1 : undefined })
      }
    }
    const share = d.n / players
    const shareRecent = recentPlayers ? d.recent / recentPlayers : share
    const old = players - recentPlayers ? (d.n - d.recent) / (players - recentPlayers) : share
    out.push({
      id: d.id,
      name: d.name,
      share: round(share * 100) / 100,
      trend: shareRecent > old * 1.25 ? 'su' : shareRecent < old * 0.8 ? 'giu' : 'stabile',
      from: { tour: d.best.tour, placing: d.best.placing, players: d.best.players, date: d.best.date },
      cards,
    })
    console.log(`  ${d.name}: ${(share * 100).toFixed(1)}%, ${cards.reduce((a, c) => a + c.c, 0)} carte`)
  }
  await writeFile(OUT + '/pokemon.json', JSON.stringify({ v: 1, at: new Date().toISOString(), lists: players, tournaments: tours.length, decks: out }))
}

// ================= Magic =================
async function magic() {
  const prev = await readJson(OUT + '/magic.json', undefined)
  // i mazzi ufficiali cambiano di rado: una volta a settimana basta
  if (prev && Date.now() - new Date(prev.at).getTime() < 6 * DAY && !process.env.SOLO) return console.log('Magic: già aggiornato questa settimana')
  const all = ((await getJson('https://mtgjson.com/api/v5/DeckList.json'))?.data ?? []).filter(
    (d) => d.type === 'Commander Deck' && !/collector|display/i.test(d.name),
  )
  all.sort((a, b) => b.releaseDate.localeCompare(a.releaseDate))
  console.log(`Mazzi Commander: ${all.length}`)
  const cards = new Map() // oracleId → { n, sid }
  const decks = []
  let k = 0
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      while (k < all.length) {
        const meta = all[k++]
        const d = (await getJson(`https://mtgjson.com/api/v5/decks/${meta.fileName}.json`))?.data
        if (!d) continue
        const rows = []
        for (const c of [...(d.commander ?? []), ...(d.mainBoard ?? [])]) {
          const o = c.identifiers?.scryfallOracleId
          if (!o) continue
          if (!cards.has(o)) cards.set(o, { n: c.name, sid: c.identifiers.scryfallId, set: (c.setCode ?? '').toLowerCase() })
          const basic = /^Basic Land/.test(c.type ?? '')
          rows.push([o, c.count ?? 1, basic ? 1 : 0])
        }
        const cmd = d.commander?.[0]
        decks.push({ code: meta.code, file: meta.fileName, name: meta.name, date: meta.releaseDate, commander: cmd?.name ?? null, img: cmd?.identifiers?.scryfallId ?? null, cards: rows })
      }
    }),
  )
  // prezzi europei da Scryfall (75 carte per richiesta)
  const ids = [...cards.values()].map((c) => c.sid).filter(Boolean)
  const eur = new Map()
  for (let i = 0; i < ids.length; i += 75) {
    const body = JSON.stringify({ identifiers: ids.slice(i, i + 75).map((id) => ({ id })) })
    const r = await getJson('https://api.scryfall.com/cards/collection', { method: 'POST', headers: { ...UA, 'Content-Type': 'application/json' }, body })
    for (const c of r?.data ?? []) eur.set(c.oracle_id, round(Number(c.prices?.eur || c.prices?.eur_foil || 0) || Number(c.prices?.usd || 0) * 0.92))
    await wait(120)
  }
  // un elenco unico di carte, i mazzi le richiamano per posizione
  const index = new Map([...cards.keys()].map((o, i) => [o, i]))
  const list = [...cards.entries()].map(([o, c]) => [o, c.n, eur.get(o) ?? 0, c.sid, c.set])
  decks.sort((a, b) => b.date.localeCompare(a.date))
  for (const d of decks) d.cards = d.cards.map(([o, n, b]) => [index.get(o), n, b])
  await writeFile(OUT + '/magic.json', JSON.stringify({ v: 1, at: new Date().toISOString(), cards: list, decks }))
  console.log(`Magic: ${decks.length} mazzi, ${list.length} carte diverse`)
}

if (ONLY !== 'magic') await pokemon()
if (ONLY !== 'pokemon') await magic()
