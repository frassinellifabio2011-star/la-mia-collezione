// Ricerca di una carta in tutti i set: prima nella collezione, poi online.
import { db, type CardRec, type Game, type OwnedRec, type UniqueRec } from '../db'
import { ensureSetList, loadSetCards } from './catalog'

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

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')

export function matches(text: string | undefined, q: string) {
  return !!text && norm(text).includes(norm(q))
}

/** Cerca tra le carte che possiedi, nei tuoi set personalizzati e nei pezzi unici */
export async function searchLocal(q: string) {
  const owned = (await db.owned.toArray()).filter((o) => o.total > 0)
  const ownedCards = (await db.cards.bulkGet(owned.map((o) => o.cardKey))).filter(Boolean) as CardRec[]
  const mine = ownedCards.filter((c) => matches(c.name, q))
  const mineKeys = new Set(mine.map((c) => c.key))
  const custom = (await db.cards.filter((c) => c.game === 'custom' && !mineKeys.has(c.key) && matches(c.name, q)).toArray()).slice(0, 60)
  const uniques = await db.uniques
    .filter((u: UniqueRec) => [u.title, u.artist, u.baseCard, u.franchise, u.notes].some((t) => matches(t, q)))
    .toArray()
  const movies = await db.movies.filter((m) => [m.title, m.director, m.ean, m.notes].some((t) => matches(t, q))).toArray()
  const setKeys = [...new Set([...mine, ...custom].map((c) => c.setKey))]
  const sets = await db.sets.bulkGet(setKeys)
  const setNames = new Map(sets.filter(Boolean).map((s) => [s!.key, s!.name]))
  return { mine, custom, uniques, movies, setNames }
}

export async function searchPokemon(q: string): Promise<SearchHit[]> {
  await ensureSetList('pokemon')
  const res = await fetch(`https://api.tcgdex.net/v2/it/cards?name=${encodeURIComponent(q)}`)
  if (!res.ok) throw new Error('TCGdex non risponde')
  const list: { id: string; localId: string; name: string; image?: string }[] = await res.json()
  const sets = new Map((await db.sets.where('game').equals('pokemon').toArray()).map((s) => [s.id, s]))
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
      }
    })
    .sort((a, b) => b.order - a.order)
    .slice(0, 150)
}

export async function searchMagic(q: string): Promise<SearchHit[]> {
  await ensureSetList('magic')
  const url = `https://api.scryfall.com/cards/search?q=${encodeURIComponent(q)}&unique=prints&order=released`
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
