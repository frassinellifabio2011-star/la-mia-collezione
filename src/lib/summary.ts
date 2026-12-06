import { useLiveQuery } from 'dexie-react-hooks'
import { db, type CardRec, type OwnedRec, type SetRec } from '../db'
import { movieValue } from './movies'
import { uniqueValue } from './uniques'
import { ownedValue } from './value'

export interface SetSummary {
  set: SetRec
  unique: number // carte diverse possedute
  copies: number
  value: number
  dupes: number // copie in più (da scambiare/vendere)
  updatedAt: number // ultima modifica (per "In corso")
}

/** Riepilogo dell'intera collezione, aggiornato in tempo reale */
// l'ultimo riepilogo resta in memoria: tornando su una pagina, i numeri ci sono già
let lastSummary: Summary | undefined
export type Summary = Awaited<ReturnType<typeof computeSummary>>

export function useCollectionSummary() {
  return useLiveQuery(
    async () => {
      lastSummary = await computeSummary()
      return lastSummary
    },
    [],
    lastSummary,
  )
}

async function computeSummary() {
  {
    const owned = await db.owned.toArray()
    const cards = await db.cards.bulkGet(owned.map((o) => o.cardKey))
    const customSets = await db.sets.where('game').equals('custom').toArray()
    const setKeys = [...new Set([...owned.filter((o) => o.total > 0).map((o) => o.setKey), ...customSets.map((s) => s.key)])]
    const sets = (await db.sets.bulkGet(setKeys)).filter(Boolean) as SetRec[]
    const bySet = new Map<string, SetSummary>(sets.map((s) => [s.key, { set: s, unique: 0, copies: 0, value: 0, dupes: 0, updatedAt: 0 }]))
    owned.forEach((o, i) => {
      const s = bySet.get(o.setKey)
      if (!s || o.total <= 0) return
      s.unique++
      s.copies += o.total
      s.dupes += o.total - 1
      s.value += ownedValue(cards[i], o)
      s.updatedAt = Math.max(s.updatedAt, o.updatedAt ?? 0)
    })
    const list = [...bySet.values()].sort((a, b) => b.value - a.value || a.set.name.localeCompare(b.set.name))
    const uniques = await db.uniques.orderBy('createdAt').reverse().toArray()
    const uniquesValue = uniques.reduce((a, u) => a + uniqueValue(u), 0)
    const movies = await db.movies.orderBy('addedAt').reverse().toArray()
    const moviesValue = movies.reduce((a, m) => a + movieValue(m), 0)
    const shipments = await db.shipments.toArray()
    return {
      sets: list,
      uniques,
      uniquesValue,
      movies,
      moviesValue,
      shipments,
      unique: list.reduce((a, s) => a + s.unique, 0),
      copies: list.reduce((a, s) => a + s.copies, 0),
      value: list.reduce((a, s) => a + s.value, 0) + uniquesValue + moviesValue,
      dupes: list.reduce((a, s) => a + s.dupes, 0),
    }
  }
}

/** Carte e possedute di un set */
export function useSetData(setKey: string) {
  return useLiveQuery(async () => {
    const [set, cards, owned] = await Promise.all([
      db.sets.get(setKey),
      db.cards.where('setKey').equals(setKey).sortBy('idx'),
      db.owned.where('setKey').equals(setKey).toArray(),
    ])
    return { set, cards: cards as CardRec[], owned: new Map<string, OwnedRec>(owned.map((o) => [o.cardKey, o])) }
  }, [setKey])
}
