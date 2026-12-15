// Unione di due copie della collezione (questo dispositivo + Google Drive).
// Funzione "pura": niente database né rete, così si può collaudare da sola.
//
// Regole:
// - per ogni oggetto vince la modifica più recente (carta per carta, pezzo per pezzo)
// - le "lapidi" ricordano cosa è stato cancellato: un oggetto cancellato dopo
//   la sua ultima modifica non ricompare
// - i dati del catalogo (carte e set di Pokémon/Magic) non hanno data: se ce li
//   hai già teniamo i tuoi, altrimenti prendiamo quelli dell'altro dispositivo
import type { BinderRec, CardRec, MovieRec, OwnedRec, SetRec, ShipmentRec, UniqueRec, WishRec } from '../db'
import type { HistoryPoint } from '../lib/stats'

export interface Snapshot {
  app: 'la-mia-collezione'
  v: 2
  at: number // quando è stata creata questa copia
  device: string
  sets: SetRec[]
  cards: CardRec[]
  owned: OwnedRec[]
  uniques: UniqueRec[]
  wishlist: WishRec[]
  movies?: MovieRec[]
  shipments?: ShipmentRec[]
  binders?: BinderRec[]
  extras?: { key: string; v: unknown; at: number }[] // temi, lista fiera, etichette NFC…
  tombstones: Record<string, number>
  history: HistoryPoint[]
  images: string[] // chiavi delle foto usate
}

type Tombs = Record<string, number>

/** Unisce due elenchi: per ogni chiave vince il più recente, poi si applicano le lapidi */
export function mergeRecords<T>(
  local: T[],
  remote: T[],
  key: (r: T) => string,
  time: (r: T) => number,
  tombs: Tombs,
  tombKey: (r: T) => string[] = (r) => [key(r)],
): T[] {
  const out = new Map<string, T>()
  for (const r of local) out.set(key(r), r)
  for (const r of remote) {
    const k = key(r)
    const l = out.get(k)
    // a parità di data teniamo la copia locale
    if (!l || time(r) > time(l)) out.set(k, r)
  }
  return [...out.values()].filter((r) => !tombKey(r).some((t) => (tombs[t] ?? 0) >= time(r) && tombs[t] != null))
}

export function mergeTombstones(a: Tombs, b: Tombs): Tombs {
  const out: Tombs = { ...a }
  for (const [k, t] of Object.entries(b)) out[k] = Math.max(out[k] ?? 0, t)
  return out
}

export function mergeHistory(a: HistoryPoint[], b: HistoryPoint[]): HistoryPoint[] {
  const byDay = new Map<string, HistoryPoint>()
  for (const p of [...a, ...b]) {
    const cur = byDay.get(p.d)
    if (!cur || (p.t ?? 0) > (cur.t ?? 0)) byDay.set(p.d, p)
  }
  return [...byDay.values()].sort((x, y) => x.d.localeCompare(y.d)).slice(-730)
}

const userTime = (r: { userAt?: number }) => r.userAt ?? 0

// i prezzi di mercato li aggiorna ogni dispositivo per conto suo: tra due copie della stessa carta
// vince quella aggiornata più di recente, indipendentemente da chi ha cambiato nome, foto o prezzo a mano
const PRICE_FIELDS = ['prices', 'prints', 'priceAt', 'cmId', 'usd', 'us', 'priceV', 'priceSrc', 'marketUrl', 'market', 'cmFixed', 'cmName', 'priceNote'] as const
export function freshestPrices(merged: CardRec[], ...sources: CardRec[][]): CardRec[] {
  const best = new Map<string, CardRec>()
  for (const list of sources) for (const c of list) if ((c.priceAt ?? 0) > (best.get(c.key)?.priceAt ?? 0)) best.set(c.key, c)
  return merged.map((c) => {
    const b = best.get(c.key)
    if (!b || (b.priceAt ?? 0) <= (c.priceAt ?? 0)) return c
    const out = { ...c } as Record<string, unknown>
    for (const f of PRICE_FIELDS) out[f] = b[f]
    return out as unknown as CardRec
  })
}

export function mergeSnapshots(local: Snapshot, remote: Snapshot | null): Snapshot {
  if (!remote) return local
  const tombs = mergeTombstones(local.tombstones, remote.tombstones)

  const sets = mergeRecords(local.sets, remote.sets, (s) => s.key, userTime, tombs, (s) => (s.game === 'custom' ? [s.key] : []))
  const setKeys = new Set(sets.map((s) => s.key))

  // le carte personalizzate cancellate (o del set cancellato) spariscono
  const cards = freshestPrices(
    mergeRecords(local.cards, remote.cards, (c) => c.key, userTime, tombs, (c) => (c.game === 'custom' ? [c.key, c.setKey] : [])).filter(
      (c) => c.game !== 'custom' || setKeys.has(c.setKey),
    ),
    local.cards,
    remote.cards,
  )

  const owned = mergeRecords(
    local.owned,
    remote.owned,
    (o) => o.cardKey,
    (o) => o.updatedAt ?? 0,
    tombs,
    (o) => (o.game === 'custom' ? [o.cardKey, o.setKey] : []),
  )

  const uniques = mergeRecords(local.uniques, remote.uniques, (u) => u.key, (u) => u.updatedAt ?? u.createdAt, tombs)
  const wishlist = mergeRecords(local.wishlist, remote.wishlist, (w) => w.key, (w) => w.updatedAt, tombs, (w) => [`wish:${w.key}`])
  const movies = mergeRecords(local.movies ?? [], remote.movies ?? [], (m) => m.key, (m) => m.updatedAt, tombs)
  const shipments = mergeRecords(local.shipments ?? [], remote.shipments ?? [], (s) => s.key, (s) => s.updatedAt, tombs)
  const binders = mergeRecords(local.binders ?? [], remote.binders ?? [], (b) => b.key, (b) => b.updatedAt, tombs)
  const extras = mergeRecords(local.extras ?? [], remote.extras ?? [], (x) => x.key, (x) => x.at, tombs)

  // foto usate da ciò che è rimasto
  const images = new Set<string>()
  for (const u of uniques) u.photos.forEach((p) => images.add(p))
  for (const m of movies) m.photos.forEach((p) => images.add(p))
  for (const c of cards) {
    if (c.photoKey) images.add(c.photoKey)
    else if (c.hasPhoto) images.add(c.key)
  }

  return {
    app: 'la-mia-collezione',
    v: 2,
    at: Math.max(local.at, remote.at),
    device: local.device,
    sets,
    cards,
    owned,
    uniques,
    wishlist,
    movies,
    shipments,
    binders,
    extras,
    tombstones: tombs,
    history: mergeHistory(local.history, remote.history),
    images: [...images],
  }
}
