// Posizioni fisiche usate finora (raccoglitori, scatole…), per suggerirle mentre scrivi.
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db'

export function useLocations() {
  return useLiveQuery(async () => {
    const set = new Set<string>()
    await db.owned.each((o) => {
      if (o.location) set.add(o.location)
      o.lots?.forEach((l) => l.location && set.add(l.location))
    })
    await db.movies.each((m) => m.location && set.add(m.location))
    await db.uniques.each((u) => u.location && set.add(u.location))
    return [...set].sort((a, b) => a.localeCompare(b, 'it'))
  }) ?? []
}

/** Elenco <datalist> condiviso: basta aggiungere list="posizioni" a un campo */
export const LOCATIONS_LIST_ID = 'posizioni'
