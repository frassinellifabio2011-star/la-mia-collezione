// Pezzi unici: sketch card, alterazioni, custom, artist proof e altri esemplari irripetibili.
import { addTombstones, db, type UniqueKind, type UniqueRec } from '../db'
import { resizeImage } from './image'

export const KIND_LABEL: Record<UniqueKind, string> = {
  sketch: 'Sketch card',
  alterazione: 'Alterazione',
  custom: 'Custom',
  artistproof: 'Artist proof',
  sigillato: 'Sigillato',
  altro: 'Altro',
}

const uid = () => Math.random().toString(36).slice(2, 10)

/** Le foto dei pezzi unici le teniamo più grandi: si devono vedere i dettagli del disegno */
export async function savePhoto(file: Blob): Promise<string> {
  const blob = await resizeImage(file, 1400)
  const key = `photo:${uid()}`
  await db.images.put({ key, blob })
  return key
}

export async function saveUnique(data: Omit<UniqueRec, 'key' | 'createdAt'> & { key?: string; createdAt?: number }) {
  const key = data.key ?? `unique:${uid()}`
  const old = data.key ? await db.uniques.get(data.key) : undefined
  // il modulo non conosce collegamento al listino, codice a barre e investimento: restano quelli di prima
  const keep: Partial<UniqueRec> = old ? { cmId: old.cmId, cmCat: old.cmCat, ean: old.ean, priceAt: old.priceAt, inv: old.inv, valueManual: old.valueManual } : {}
  // valore cambiato a mano su un sigillato collegato al listino: da ora resta il tuo
  if (old?.cmId && data.value !== old.value) keep.valueManual = data.value != null ? true : undefined
  const rec: UniqueRec = { ...keep, ...data, key, createdAt: data.createdAt ?? old?.createdAt ?? Date.now(), updatedAt: Date.now() }
  for (const k of Object.keys(rec) as (keyof UniqueRec)[]) if (rec[k] === undefined) delete rec[k]
  await db.transaction('rw', db.uniques, db.images, async () => {
    // elimina le foto tolte durante la modifica
    const removed = (old?.photos ?? []).filter((p) => !rec.photos.includes(p))
    if (removed.length) await db.images.bulkDelete(removed)
    await db.uniques.put(rec)
  })
  await addTombstones((old?.photos ?? []).filter((p) => !rec.photos.includes(p)))
  navigator.storage?.persist?.().catch(() => {})
  return key
}

export async function deleteUnique(key: string) {
  const u = await db.uniques.get(key)
  await db.transaction('rw', db.uniques, db.images, async () => {
    if (u) await db.images.bulkDelete(u.photos)
    await db.uniques.delete(key)
  })
  await addTombstones([key, ...(u?.photos ?? [])])
}

/** Valore di un pezzo unico: stima se c'è, altrimenti quanto l'hai pagato */
export const uniqueValue = (u: UniqueRec) => (u.value ?? u.paid ?? 0) * (u.qty ?? 1)
