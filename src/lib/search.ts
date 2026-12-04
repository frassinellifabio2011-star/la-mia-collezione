// Ricerca di una carta in tutti i set: prima nella collezione, poi online.
import { db, type CardRec, type Game, type OwnedRec, type UniqueRec } from '../db'
import { ensureSetList, loadSetCards } from './catalog'
import { fuzzyMatches, parseQuery, scoreText } from './fuzzy'
import { isPocketSetId } from '../sources/pokemon'

export interface SearchHit {
  key: string // stessa chiave che avrà la carta nel database
  setKey: string
  game: Game
  name: string
  num: string
  img?: string
  imgAlt?: string
  setName?: string
}

// ricerca tollerante: errori di battitura, numeri delle carte, punteggio per l'ordine (lib/fuzzy)
export function matches(text: string | undefined, q: string) {
  return fuzzyMatches(text, q)
}

/** Cerca tra le carte che possiedi, nei tuoi set personalizzati e nei pezzi unici */
export async function searchLocal(q: string) {
  const pq = parseQuery(q)
  const owned = (await db.owned.toArray()).filter((o) => o.total > 0)
  const ownedCards = (await db.cards.bulkGet(owned.map((o) => o.cardKey))).filter(Boolean) as CardRec[]
  const setsAll = new Map((await db.sets.toArray()).map((s) => [s.key, s]))
  const cardScore = (c: CardRec) => {
    const set = setsAll.get(c.setKey)
    // anche il nome o la sigla del set aiutano ("charizard 151", "pikachu svp")
    return Math.max(scoreText(pq, c.name, c.num, set?.official), scoreText(pq, `${c.name} ${set?.name ?? ''} ${set?.code ?? ''}`, c.num, set?.official) * 0.9)
  }
  const byScore = <T,>(xs: { x: T; s: number }[]) => xs.filter((r) => r.s > 0).sort((a, b) => b.s - a.s).map((r) => r.x)
  const mine = byScore(ownedCards.map((c) => ({ x: c, s: cardScore(c) })))
  const mineKeys = new Set(mine.map((c) => c.key))
  const customAll = await db.cards.filter((c) => c.game === 'custom' && !mineKeys.has(c.key)).toArray()
  const custom = byScore(customAll.map((c) => ({ x: c, s: cardScore(c) }))).slice(0, 60)
  const uniques = byScore((await db.uniques.toArray()).map((u: UniqueRec) => ({ x: u, s: Math.max(...[u.title, u.artist, u.baseCard, u.franchise, u.notes].map((t) => scoreText(pq, t))) })))
  const movies = byScore((await db.movies.toArray()).map((m) => ({ x: m, s: Math.max(...[m.title, m.director, m.ean, m.notes].map((t) => scoreText(pq, t))) })))
  const setNames = new Map([...mine, ...custom].map((c) => [c.setKey, setsAll.get(c.setKey)?.name ?? '']))
  return { mine, custom, uniques, movies, setNames }
}

export async function searchPokemon(q: string): Promise<SearchHit[]> {
  await ensureSetList('pokemon')
  const pq = parseQuery(q)
  const sets = new Map((await db.sets.where('game').equals('pokemon').toArray()).map((s) => [s.id, s]))
  type TCard = { id: string; localId: string; name: string; image?: string }
  const one = async (lang: 'it' | 'en', name: string): Promise<TCard[]> => {
    const res = await fetch(`https://api.tcgdex.net/v2/${lang}/cards?name=${encodeURIComponent(name)}`)
    if (!res.ok) throw new Error('TCGdex non risponde')
    return res.json()
  }
  // catalogo italiano, più le carte che esistono solo in quello inglese (set mai usciti in italiano o incompleti)
  const ask = async (name: string): Promise<TCard[]> => {
    const [it, en] = await Promise.all([one('it', name), one('en', name).catch(() => [] as TCard[])])
    const seen = new Set(it.map((c) => c.id))
    return [...it, ...en.filter((c) => !seen.has(c.id))]
  }
  const name = pq.words.join(' ')
  if (!name) return []
  let list = await ask(name)
  // niente risultati? forse c'è un errore di battitura: chiediamo l'inizio della parola più lunga e scegliamo noi
  if (!list.length) {
    const longest = [...pq.words].sort((a, b) => b.length - a.length)[0]
    if (longest.length >= 5) list = await ask(longest.slice(0, 4))
  }
  return list
    .map((c) => {
      const setId = c.id.slice(0, c.id.length - c.localId.length - 1)
      const set = sets.get(setId)
      return {
        key: `pokemon:${c.id}`,
        setKey: `pokemon:${setId}`,
        game: 'pokemon' as const,
        name: c.name,
        num: c.localId,
        img: c.image ? `${c.image}/low.webp` : undefined,
        imgAlt: set?.serieId ? `https://assets.tcgdex.net/en/${set.serieId}/${setId}/${c.localId}/low.webp` : undefined,
        setName: set?.name ?? setId,
        order: set?.order ?? -1,
        score: scoreText(pq, c.name, c.localId, set?.official),
        pocket: isPocketSetId(setId),
      }
    })
    // niente carte di Pokémon TCG Pocket (solo digitale)
    .filter((h) => h.score > 0 && !h.pocket)
    // prima i più somiglianti, poi i set più recenti
    .sort((a, b) => b.score - a.score || b.order - a.order)
    .slice(0, 150)
}

export async function searchMagic(q: string): Promise<SearchHit[]> {
  await ensureSetList('magic')
  // "nome 123" → numero di collezione (sintassi di Scryfall)
  const pq = parseQuery(q)
  const sq = [pq.words.join(' '), ...pq.nums.filter((n) => /^\d+$/.test(n)).map((n) => `cn:${n.replace(/^0+(?=\d)/, '')}`)].filter(Boolean).join(' ')
  if (!sq) return []
  const url = `https://api.scryfall.com/cards/search?q=${encodeURIComponent(sq)}&unique=prints&order=released`
  const res = await fetch(url, { headers: { Accept: 'application/json' } })
  if (res.status === 404) return [] // nessun risultato
  if (!res.ok) throw new Error('Scryfall non risponde')
  const data: {
    data: {
      id: string
      name: string
      printed_name?: string
      set: string
      set_name: string
      collector_number: string
      image_uris?: { small: string }
      card_faces?: { image_uris?: { small: string } }[]
      digital?: boolean
    }[]
  } = await res.json()
  return data.data
    .filter((c) => !c.digital)
    .map((c) => ({
      key: `magic:${c.id}`,
      setKey: `magic:${c.set}`,
      game: 'magic' as const,
      name: c.printed_name ?? c.name,
      num: c.collector_number,
      img: (c.image_uris ?? c.card_faces?.[0]?.image_uris)?.small,
      setName: c.set_name,
    }))
}

/** Prima di aprire un risultato online scarichiamo il suo set (poi resta offline) */
export async function prepareHit(hit: SearchHit) {
  await loadSetCards(hit.setKey)
  return !!(await db.cards.get(hit.key))
}

export async function ownedMap(): Promise<Map<string, OwnedRec>> {
  return new Map((await db.owned.toArray()).map((o) => [o.cardKey, o]))
}

/** Senza rete: cerca in tutte le carte dei set già scaricati sul telefono (non solo in quelle che hai) */
export async function searchCatalogLocal(q: string, max = 40): Promise<SearchHit[]> {
  const pq = parseQuery(q)
  const sets = new Map((await db.sets.toArray()).map((s) => [s.key, s]))
  const out: (SearchHit & { score: number })[] = []
  await db.cards.each((c) => {
    if (c.game === 'custom') return
    const set = sets.get(c.setKey)
    const score = scoreText(pq, c.name, c.num, set?.official)
    if (score > 0) out.push({ key: c.key, setKey: c.setKey, game: c.game, name: c.name, num: c.num, img: c.img, imgAlt: c.imgAlt, setName: set?.name, score })
  })
  return out.sort((a, b) => b.score - a.score).slice(0, max)
}
