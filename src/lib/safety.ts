// Copie di sicurezza automatiche.
// - Sul telefono: una copia al giorno, teniamo le ultime 7 (contro errori: "Svuota", importazioni
//   sbagliate, una sincronizzazione andata storta).
// - Su Google Drive (se collegato): una copia a settimana, teniamo le ultime 8 (contro la perdita
//   del telefono). Le salva la sincronizzazione, vedi sync.ts.
// Da qualsiasi copia si torna indietro con un tocco.
import Dexie, { type EntityTable } from 'dexie'
import { getMeta, setMeta } from '../db'
import { applySnapshot, buildSnapshot } from '../sync/snapshot'
import type { Snapshot } from '../sync/merge'
import { extrasAfterRestore } from './backupCore'

export interface CopyRec {
  id: string // giorno, es. "2026-12-01"
  at: number
  summary: string // "2.284 carte · 3 Blu-ray"
  data: string // la collezione (JSON)
}

// database separato: se quello principale si rovina, le copie restano
class CopiesDB extends Dexie {
  copies!: EntityTable<CopyRec, 'id'>
  constructor() {
    super('la-mia-collezione-copie')
    this.version(1).stores({ copies: 'id, at' })
  }
}
export const copiesDb = new CopiesDB()

export const LOCAL_KEEP = 7
export const DRIVE_KEEP = 8

const day = (t = Date.now()) => new Date(t).toLocaleDateString('sv-SE')

export function summarize(s: Pick<Snapshot, 'owned' | 'movies' | 'uniques'>) {
  const cards = s.owned.reduce((a, o) => a + (o.total ?? 0), 0)
  const parts = [`${cards.toLocaleString('it-IT')} carte`]
  if (s.movies?.length) parts.push(`${s.movies.length} Blu-ray`)
  if (s.uniques?.length) parts.push(`${s.uniques.length} pezzi unici`)
  return parts.join(' · ')
}

/** Una copia al giorno, la prima volta che apri l'app. Le copie vuote non sostituiscono quelle piene. */
export async function dailyCopy() {
  try {
    const id = day()
    if (await copiesDb.copies.get(id)) return
    const snap = await buildSnapshot()
    const empty = snap.owned.length === 0 && snap.uniques.length === 0 && !snap.movies?.length
    if (empty) return // una collezione vuota non serve salvarla (e non deve spingere via le copie buone)
    await copiesDb.copies.put({ id, at: Date.now(), summary: summarize(snap), data: JSON.stringify(snap) })
    const all = await copiesDb.copies.orderBy('at').reverse().toArray()
    await copiesDb.copies.bulkDelete(all.slice(LOCAL_KEEP).map((c) => c.id))
  } catch {
    /* spazio finito o database bloccato: riproviamo alla prossima apertura */
  }
}

export async function listLocalCopies() {
  return copiesDb.copies.orderBy('at').reverse().toArray()
}

/**
 * Riporta la collezione com'era nella copia.
 * Tutto ciò che torna riceve la data di adesso, e ciò che non c'era nella copia riceve una "lapide":
 * così la sincronizzazione porta lo stesso stato anche sull'altro dispositivo, invece di annullarlo.
 */
export async function restoreSnapshot(copy: Snapshot) {
  const local = await buildSnapshot()
  const now = Date.now()
  // rivendite, vendite, prezzi visti…: data di adesso e lapidi, come il resto (le copie vecchie possono non averli)
  const x = extrasAfterRestore(local.extras ?? [], copy.extras, local.tombstones, now)
  const tombs: Record<string, number> = x.tombs
  const back = new Set<string>()
  const keep = <T,>(list: T[] | undefined, key: (r: T) => string, stamp: (r: T) => T) =>
    (list ?? []).map((r) => {
      back.add(key(r))
      return stamp(r)
    })

  const restored: Snapshot = {
    ...copy,
    at: now,
    device: local.device,
    sets: copy.sets.map((s) => (s.game === 'custom' ? { ...s, userAt: now } : s)),
    cards: copy.cards.map((c) => (c.game === 'custom' || c.userAt != null ? { ...c, userAt: now } : c)),
    owned: keep(copy.owned, (o) => o.cardKey, (o) => ({ ...o, updatedAt: now })),
    uniques: keep(copy.uniques, (u) => u.key, (u) => ({ ...u, updatedAt: now })),
    wishlist: keep(copy.wishlist, (w) => `wish:${w.key}`, (w) => ({ ...w, updatedAt: now })),
    movies: keep(copy.movies, (m) => m.key, (m) => ({ ...m, updatedAt: now })),
    shipments: keep(copy.shipments, (s) => s.key, (s) => ({ ...s, updatedAt: now })),
    binders: keep(copy.binders, (b) => b.key, (b) => ({ ...b, updatedAt: now })),
    extras: x.extras,
    history: local.history.length > copy.history.length ? local.history : copy.history,
  }
  for (const s of restored.sets) if (s.game === 'custom') back.add(s.key)
  for (const c of restored.cards) if (c.game === 'custom') back.add(c.key)
  // ciò che torna non deve restare "cancellato"
  for (const k of back) delete tombs[k]
  for (const k of copy.images) delete tombs[k]
  // ciò che c'è ora ma non nella copia: lapide, così sparisce anche dall'altro dispositivo
  const later = now + 1
  for (const u of local.uniques) if (!back.has(u.key)) tombs[u.key] = later
  for (const w of local.wishlist) if (!back.has(`wish:${w.key}`)) tombs[`wish:${w.key}`] = later
  for (const m of local.movies ?? []) if (!back.has(m.key)) tombs[m.key] = later
  for (const s of local.shipments ?? []) if (!back.has(s.key)) tombs[s.key] = later
  for (const b of local.binders ?? []) if (!back.has(b.key)) tombs[b.key] = later
  for (const s of local.sets) if (s.game === 'custom' && !back.has(s.key)) tombs[s.key] = later
  // le carte aggiunte dopo la copia: quantità a zero (così l'altro dispositivo le azzera)
  for (const o of local.owned) if (!back.has(o.cardKey)) restored.owned.push({ ...o, qty: {}, total: 0, lots: undefined, updatedAt: later })
  restored.tombstones = tombs

  // prima di toccare qualcosa, una copia di com'è adesso: anche il ripristino si può annullare
  await copiesDb.copies.put({ id: `prima-del-ripristino-${now}`, at: now, summary: summarize(local), data: JSON.stringify(local) })
  await applySnapshot(local, restored)
  await setMeta('tombstones', tombs)
  await setMeta('lastRestore', now)
}

/** Quando è stata salvata l'ultima copia settimanale su Drive */
export async function driveCopyDue() {
  const last = (await getMeta<number>('lastDriveCopy')) ?? 0
  return Date.now() - last > 7 * 86400000
}
export const driveCopyName = () => `copia-${day()}.json`
export const isDriveCopy = (name: string) => /^copia-\d{4}-\d{2}-\d{2}\.json$/.test(name)
