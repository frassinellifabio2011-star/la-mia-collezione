// Backup della collezione su file (da salvare su Drive, PC, ecc.)
import { db, getMeta, setMeta, type BinderRec, type CardRec, type MovieRec, type OwnedRec, type SetRec, type ShipmentRec, type UniqueRec, type WishRec } from '../db'
import { mergeHistory } from '../sync/merge'
import { restoreExtras, type BackupExtra } from './backupCore'
import { listExtras } from './extras'
import { blobToDataUrl, dataUrlToBlob } from './image'
import type { HistoryPoint } from './stats'

interface BackupFile {
  app: 'collefabione'
  version: 1
  exportedAt: string
  sets: SetRec[]
  cards: CardRec[]
  owned: OwnedRec[]
  uniques?: UniqueRec[]
  wishlist?: WishRec[]
  movies?: MovieRec[]
  shipments?: ShipmentRec[]
  binders?: BinderRec[]
  // mancano nei file di prima del 30/12/2026
  extras?: BackupExtra[] // rivendite, prezzi visti, obiettivi, strategie, temi…
  history?: HistoryPoint[] // il grafico del valore
  images: { key: string; data: string }[]
}

export async function exportBackup(): Promise<{ blob: Blob; filename: string; count: number }> {
  const owned = await db.owned.toArray()
  const customSets = await db.sets.where('game').equals('custom').toArray()
  const setKeys = new Set([...owned.map((o) => o.setKey), ...customSets.map((s) => s.key)])
  const sets = (await db.sets.bulkGet([...setKeys])).filter(Boolean) as SetRec[]
  const cards = await db.cards.where('setKey').anyOf([...setKeys]).toArray()
  const uniques = await db.uniques.toArray()
  const wishlist = await db.wishlist.toArray()
  const movies = await db.movies.toArray()
  const shipments = await db.shipments.toArray()
  const binders = await db.binders.toArray()
  const imgs = await db.images.toArray()
  const images = await Promise.all(imgs.map(async (i) => ({ key: i.key, data: await blobToDataUrl(i.blob) })))
  const data: BackupFile = {
    app: 'collefabione',
    version: 1,
    exportedAt: new Date().toISOString(),
    sets,
    cards,
    owned,
    uniques,
    wishlist,
    movies,
    shipments,
    binders,
    extras: await listExtras('x:'),
    history: (await getMeta<HistoryPoint[]>('history')) ?? [],
    images,
  }
  const date = new Date().toISOString().slice(0, 10)
  await setMeta('lastBackup', Date.now())
  return {
    blob: new Blob([JSON.stringify(data)], { type: 'application/json' }),
    filename: `la-mia-collezione-backup-${date}.json`,
    count: owned.reduce((a, o) => a + o.total, 0),
  }
}

/** Rimette i dati del file. partial = file vecchio, senza rivendite e prezzi visti: quelli di qui non si toccano */
export async function importBackup(file: File, mode: 'replace' | 'merge'): Promise<{ count: number; partial: boolean }> {
  const data = JSON.parse(await file.text()) as BackupFile
  if (data.app !== 'collefabione') throw new Error('Questo file non è un backup di La Mia Collezione')
  const images = await Promise.all(data.images.map(async (i) => ({ key: i.key, blob: await dataUrlToBlob(i.data) })))
  await db.transaction('rw', [db.sets, db.cards, db.owned, db.images, db.uniques, db.wishlist, db.movies, db.shipments, db.binders, db.meta], async () => {
    if (mode === 'replace') {
      await db.owned.clear()
      await db.uniques.clear()
      await db.wishlist.clear()
      await db.movies.clear()
      await db.shipments.clear()
      await db.binders.clear()
      await db.images.clear()
      await db.sets.where('game').equals('custom').delete()
    }
    await db.sets.bulkPut(data.sets)
    await db.cards.bulkPut(data.cards)
    await db.owned.bulkPut(data.owned)
    await db.images.bulkPut(images)
    await db.uniques.bulkPut(data.uniques ?? [])
    await db.wishlist.bulkPut(data.wishlist ?? [])
    await db.movies.bulkPut(data.movies ?? [])
    await db.shipments.bulkPut(data.shipments ?? [])
    await db.binders.bulkPut(data.binders ?? [])
    const x = restoreExtras(await listExtras('x:'), data.extras, mode, (await getMeta<Record<string, number>>('tombstones')) ?? {}, Date.now())
    await db.meta.bulkPut(x.put.map(({ key, v, at }) => ({ key, value: { v, at } })))
    await db.meta.bulkDelete(x.del)
    await setMeta('tombstones', x.tombs)
    if (Array.isArray(data.history)) await setMeta('history', mergeHistory((await getMeta<HistoryPoint[]>('history')) ?? [], data.history))
  })
  return { count: data.owned.reduce((a, o) => a + o.total, 0), partial: !Array.isArray(data.extras) }
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}
