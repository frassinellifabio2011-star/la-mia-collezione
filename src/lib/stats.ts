// Statistiche e storico del valore della collezione.
import { useLiveQuery } from 'dexie-react-hooks'
import { db, getMeta, setMeta, type CardRec, type Game, type SetRec } from '../db'
import { movieValue } from './movies'
import { uniqueValue } from './uniques'
import { ownedValue, priceFor } from './value'

/** Un punto dello storico: valore della collezione in un giorno */
export interface HistoryPoint {
  d: string // AAAA-MM-GG
  v: number // valore in €
  n: number // copie
  t: number // quando è stato registrato (serve alla sincronizzazione)
}

const today = () => new Date().toLocaleDateString('sv-SE') // formato AAAA-MM-GG

/** Salva il valore di oggi (uno per giorno: l'ultimo vince) */
export async function recordSnapshot(v: number, n: number) {
  if (n === 0 && v === 0) return
  const h = (await getMeta<HistoryPoint[]>('history')) ?? []
  const d = today()
  const last = h[h.length - 1]
  const point = { d, v: Math.round(v * 100) / 100, n, t: Date.now() }
  if (last?.d === d) {
    if (last.v === point.v && last.n === point.n) return
    h[h.length - 1] = point
  } else h.push(point)
  await setMeta('history', h.slice(-730)) // due anni bastano
}

export function useHistory() {
  return useLiveQuery(async () => (await getMeta<HistoryPoint[]>('history')) ?? [])
}

export interface StatsData {
  value: number
  copies: number
  unique: number
  spent: number // quanto hai speso (dove l'hai segnato)
  spentValue: number // valore attuale di ciò di cui conosci il prezzo pagato
  dupesValue: number
  byGroup: { id: Game | 'uniques' | 'movies'; label: string; value: number }[]
  top: { card: CardRec; set?: SetRec; qty: number; value: number; each?: number }[]
  near: { set: SetRec; have: number; total: number; missing: number; missingCost: number }[]
}

// L'ultimo calcolo resta in memoria (e sul telefono): la pagina compare subito, poi si aggiorna da sola
const CACHE_KEY = 'stats-cache'
let cached: StatsData | undefined
function readCache() {
  if (cached) return cached
  try {
    const raw = localStorage.getItem(CACHE_KEY)
    if (raw) cached = JSON.parse(raw) as StatsData
  } catch {
    /* cache rovinata: si ricalcola */
  }
  return cached
}

export function useStats(): StatsData | undefined {
  return useLiveQuery(computeStats, [], readCache())
}

let saveTimer: ReturnType<typeof setTimeout> | undefined
async function computeStats(): Promise<StatsData> {
  const data = await computeStatsNow()
  cached = data
  // si salva al massimo ogni 2 secondi, anche mentre i prezzi arrivano uno dopo l'altro
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(data))
    } catch {
      /* spazio pieno: pazienza */
    }
  }, 2000)
  return data
}

async function computeStatsNow(): Promise<StatsData> {
  {
    const owned = (await db.owned.toArray()).filter((o) => o.total > 0)
    const cards = await db.cards.bulkGet(owned.map((o) => o.cardKey))
    const sets = new Map((await db.sets.bulkGet([...new Set(owned.map((o) => o.setKey))])).filter(Boolean).map((s) => [s!.key, s!]))
    const uniques = await db.uniques.toArray()

    const groups: Record<string, number> = { pokemon: 0, magic: 0, custom: 0 }
    let value = 0
    let copies = 0
    let spent = 0
    let spentValue = 0
    let dupesValue = 0
    const top: StatsData['top'] = []
    const perSet = new Map<string, number>()

    owned.forEach((o, i) => {
      const card = cards[i]
      const v = ownedValue(card, o)
      value += v
      copies += o.total
      groups[o.game] += v
      perSet.set(o.setKey, (perSet.get(o.setKey) ?? 0) + 1)
      const each = priceFor(card)
      if (o.total > 1 && each) dupesValue += each * (o.total - 1)
      if (o.paid != null) {
        spent += o.paid
        spentValue += v
      }
      if (card && v > 0) top.push({ card, set: sets.get(o.setKey), qty: o.total, value: v, each })
    })
    const uniquesValue = uniques.reduce((a, u) => a + uniqueValue(u), 0)
    for (const u of uniques) {
      if (u.paid != null) {
        spent += u.paid
        spentValue += uniqueValue(u)
      }
    }
    value += uniquesValue
    const movies = await db.movies.toArray()
    const moviesValue = movies.reduce((a, m) => a + movieValue(m), 0)
    value += moviesValue
    for (const m of movies) {
      if (m.paid != null) {
        spent += m.paid
        spentValue += movieValue(m)
      }
    }

    // set più vicini al completamento: prima si scelgono i 6 migliori, poi si leggono solo le loro carte (una lettura sola)
    const ownedKeys = new Set(owned.map((o) => o.cardKey))
    const best = [...perSet]
      .map(([setKey, have]) => ({ set: sets.get(setKey), have }))
      .filter((x): x is { set: SetRec; have: number } => !!x.set?.total)
      .sort((a, b) => b.have / b.set.total - a.have / a.set.total)
      .slice(0, 6)
    const costBySet = new Map<string, number>()
    if (best.length)
      await db.cards
        .where('setKey')
        .anyOf(best.map((b) => b.set.key))
        .each((c) => {
          if (!ownedKeys.has(c.key)) costBySet.set(c.setKey, (costBySet.get(c.setKey) ?? 0) + (priceFor(c) ?? 0))
        })
    const near: StatsData['near'] = best.map(({ set, have }) => ({
      set,
      have,
      total: set.total,
      missing: Math.max(0, set.total - have),
      missingCost: costBySet.get(set.key) ?? 0,
    }))

    return {
      value,
      copies,
      unique: owned.length,
      spent,
      spentValue,
      dupesValue,
      byGroup: [
        { id: 'pokemon' as const, label: 'Pokémon', value: groups.pokemon },
        { id: 'magic' as const, label: 'Magic', value: groups.magic },
        { id: 'custom' as const, label: 'Le mie serie', value: groups.custom },
        { id: 'uniques' as const, label: 'Pezzi unici', value: uniquesValue },
        { id: 'movies' as const, label: 'Blu-ray', value: moviesValue },
      ]
        .filter((g) => g.value > 0)
        .sort((a, b) => b.value - a.value),
      top: top.sort((a, b) => b.value - a.value).slice(0, 10),
      near,
    }
  }
}
