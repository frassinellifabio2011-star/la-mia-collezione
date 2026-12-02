// Fotografia della collezione locale e applicazione di una copia unita.
import { db, getMeta, setMeta, type CardRec, type SetRec } from '../db'
import type { HistoryPoint } from '../lib/stats'
import type { Snapshot } from './merge'

export function deviceName() {
  let d = localStorage.getItem('deviceId')
  if (!d) {
    const kind = /Android|iPhone|iPad/i.test(navigator.userAgent) ? 'telefono' : 'pc'
    d = `${kind}-${Math.random().toString(36).slice(2, 6)}`
    localStorage.setItem('deviceId', d)
  }
  return d
}

/** Tutto ciò che serve a ricostruire la collezione su un altro dispositivo */
export async function buildSnapshot(): Promise<Snapshot> {
  const owned = await db.owned.toArray()
  const uniques = await db.uniques.toArray()
  const wishlist = await db.wishlist.toArray()
  const movies = await db.movies.toArray()
  const shipments = await db.shipments.toArray()
  const binders = await db.binders.toArray()
  const extras = (await db.meta.where('key').startsWith('x:').toArray()).map((r) => ({ key: r.key, ...(r.value as { v: unknown; at: number }) }))
  const customSets = await db.sets.where('game').equals('custom').toArray()
  const ownedSetKeys = [...new Set(owned.filter((o) => o.total > 0).map((o) => o.setKey))]
  const catalogSets = (await db.sets.bulkGet(ownedSetKeys)).filter((s): s is SetRec => !!s && s.game !== 'custom')

  // carte: tutte le personalizzate + quelle che possiedi/desideri + quelle che hai modificato
  const wanted = new Set([...owned.filter((o) => o.total > 0).map((o) => o.cardKey), ...wishlist.map((w) => w.cardKey)])
  const customCards = await db.cards.where('setKey').anyOf(customSets.map((s) => s.key)).toArray()
  const listed = (await db.cards.bulkGet([...wanted])).filter(Boolean) as CardRec[]
  const edited = await db.cards.filter((c) => c.userAt != null && c.game !== 'custom').toArray()
  const cards = new Map<string, CardRec>()
  for (const c of [...customCards, ...listed, ...edited]) cards.set(c.key, c)

  const images = new Set<string>()
  uniques.forEach((u) => u.photos.forEach((p) => images.add(p)))
  movies.forEach((m) => m.photos.forEach((p) => images.add(p)))
  for (const c of cards.values()) {
    if (c.photoKey) images.add(c.photoKey)
    else if (c.hasPhoto) images.add(c.key)
  }

  return {
    app: 'la-mia-collezione',
    v: 2,
    at: Date.now(),
    device: deviceName(),
    sets: [...customSets, ...catalogSets],
    cards: [...cards.values()],
    owned,
    uniques,
    wishlist,
    movies,
    shipments,
    binders,
    extras,
    tombstones: (await getMeta<Record<string, number>>('tombstones')) ?? {},
    history: (await getMeta<HistoryPoint[]>('history')) ?? [],
    images: [...images],
  }
}

/** Scrive nel database locale la copia unita (aggiunge, aggiorna e toglie ciò che serve) */
export async function applySnapshot(local: Snapshot, merged: Snapshot) {
  const gone = <T,>(before: T[], after: T[], key: (r: T) => string) => {
    const keep = new Set(after.map(key))
    return before.map(key).filter((k) => !keep.has(k))
  }
  const changed = <T,>(before: T[], after: T[], key: (r: T) => string) => {
    const old = new Map(before.map((r) => [key(r), JSON.stringify(r)]))
    return after.filter((r) => old.get(key(r)) !== JSON.stringify(r))
  }

  await db.transaction('rw', [db.sets, db.cards, db.owned, db.uniques, db.wishlist, db.movies, db.shipments, db.binders, db.images, db.meta], async () => {
    // set e carte del catalogo già presenti in locale non vanno sovrascritti con dati più vecchi
    const setsToPut = changed(local.sets, merged.sets, (s) => s.key)
    for (const s of setsToPut) {
      const cur = await db.sets.get(s.key)
      if (s.game === 'custom' || !cur) await db.sets.put(s.game === 'custom' ? s : { ...s, loadedAt: undefined })
    }
    await db.sets.bulkDelete(gone(local.sets, merged.sets, (s) => s.key).filter((k) => k.startsWith('custom:')))

    const cardsToPut = changed(local.cards, merged.cards, (c) => c.key)
    for (const c of cardsToPut) {
      const cur = await db.cards.get(c.key)
      // per il catalogo prendiamo solo le tue modifiche (prezzo manuale), non i dati di mercato vecchi
      if (cur && c.game !== 'custom') await db.cards.put({ ...cur, manualPrice: c.manualPrice, userAt: c.userAt })
      else await db.cards.put(c)
    }
    await db.cards.bulkDelete(gone(local.cards, merged.cards, (c) => c.key).filter((k) => k.startsWith('custom:')))

    await db.owned.bulkPut(changed(local.owned, merged.owned, (o) => o.cardKey))
    await db.owned.bulkDelete(gone(local.owned, merged.owned, (o) => o.cardKey))
    await db.uniques.bulkPut(changed(local.uniques, merged.uniques, (u) => u.key))
    await db.uniques.bulkDelete(gone(local.uniques, merged.uniques, (u) => u.key))
    await db.wishlist.bulkPut(changed(local.wishlist, merged.wishlist, (w) => w.key))
    await db.wishlist.bulkDelete(gone(local.wishlist, merged.wishlist, (w) => w.key))
    const lm = local.movies ?? [], mm = merged.movies ?? []
    await db.movies.bulkPut(changed(lm, mm, (m) => m.key))
    await db.movies.bulkDelete(gone(lm, mm, (m) => m.key))
    const ls = local.shipments ?? [], ms = merged.shipments ?? []
    await db.shipments.bulkPut(changed(ls, ms, (s) => s.key))
    await db.shipments.bulkDelete(gone(ls, ms, (s) => s.key))
    const lb = local.binders ?? [], mb = merged.binders ?? []
    await db.binders.bulkPut(changed(lb, mb, (b) => b.key))
    await db.binders.bulkDelete(gone(lb, mb, (b) => b.key))
    const lx = local.extras ?? [], mx = merged.extras ?? []
    await db.meta.bulkPut(changed(lx, mx, (x) => x.key).map((x) => ({ key: x.key, value: { v: x.v, at: x.at } })))
    await db.meta.bulkDelete(gone(lx, mx, (x) => x.key))
    // foto non più usate da nessuno
    await db.images.bulkDelete(gone(local.images.map((k) => ({ k })), merged.images.map((k) => ({ k })), (r) => r.k))

    await setMeta('tombstones', merged.tombstones)
    await setMeta('history', merged.history)
  })
}
