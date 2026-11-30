// Raccoglitori fisici: dai set che contengono, calcoliamo pagina e tasca di ogni carta.
import { useLiveQuery } from 'dexie-react-hooks'
import { addTombstones, db, type BinderRec, type CardRec } from '../db'

export interface Spot {
  binder: string // chiave del raccoglitore
  binderName: string
  page: number // 1…
  pocket: number // 1…
  row: number
  col: number
}
export interface Slot {
  card: CardRec
  owned: boolean
  page: number
  pocket: number
}
export interface Layout {
  binder: BinderRec
  slots: Slot[]
  usedPages: number
  overflow: number // carte che non ci stanno
  setStarts: { setKey: string; page: number }[]
}

export const COLS: Record<BinderRec['pockets'], number> = { 4: 2, 9: 3, 12: 3, 16: 4 }
export const uid = () => Math.random().toString(36).slice(2, 10)

/** Dispone le carte nel raccoglitore, set dopo set */
export function layout(binder: BinderRec, cardsBySet: Map<string, CardRec[]>, ownedKeys: Set<string>): Layout {
  const P = binder.pockets
  const slots: Slot[] = []
  const setStarts: Layout['setStarts'] = []
  let i = 0
  for (const setKey of binder.sets) {
    const cards = (cardsBySet.get(setKey) ?? []).filter((c) => binder.reserve || ownedKeys.has(c.key))
    if (!cards.length) continue
    if (binder.newPage && i % P) i += P - (i % P)
    setStarts.push({ setKey, page: Math.floor(i / P) + 1 })
    for (const card of cards) {
      slots.push({ card, owned: ownedKeys.has(card.key), page: Math.floor(i / P) + 1, pocket: (i % P) + 1 })
      i++
    }
  }
  const usedPages = Math.ceil(i / P)
  const capacity = binder.pages * P
  return { binder, slots, usedPages, overflow: Math.max(0, slots.length - capacity), setStarts }
}

/** Tutti i raccoglitori già disposti, con le carte dei loro set */
export function useBinderLayouts() {
  return useLiveQuery(async () => {
    const binders = (await db.binders.toArray()).sort((a, b) => a.name.localeCompare(b.name))
    const setKeys = [...new Set(binders.flatMap((b) => b.sets))]
    const cards = setKeys.length ? await db.cards.where('setKey').anyOf(setKeys).toArray() : []
    const bySet = new Map<string, CardRec[]>()
    for (const c of cards.sort((a, b) => a.idx - b.idx)) bySet.set(c.setKey, [...(bySet.get(c.setKey) ?? []), c])
    const owned = new Set((await db.owned.where('setKey').anyOf(setKeys).toArray()).filter((o) => o.total > 0).map((o) => o.cardKey))
    const sets = new Map((await db.sets.bulkGet(setKeys)).filter(Boolean).map((s) => [s!.key, s!]))
    return { layouts: binders.map((b) => layout(b, bySet, owned)), sets, missingSets: setKeys.filter((k) => !bySet.has(k)) }
  })
}

/** Dove va (o dove si trova) una carta nei raccoglitori */
export function spotsFor(layouts: Layout[] | undefined, cardKey: string): Spot[] {
  const out: Spot[] = []
  for (const l of layouts ?? []) {
    const s = l.slots.find((x) => x.card.key === cardKey)
    if (!s) continue
    const cols = COLS[l.binder.pockets]
    out.push({ binder: l.binder.key, binderName: l.binder.name, page: s.page, pocket: s.pocket, row: Math.ceil(s.pocket / cols), col: ((s.pocket - 1) % cols) + 1 })
  }
  return out
}

export const spotText = (s: Spot) => `${s.binderName} · pagina ${s.page}, tasca ${s.pocket} (riga ${s.row}, colonna ${s.col})`

export async function saveBinder(b: Omit<BinderRec, 'key' | 'updatedAt'> & { key?: string }) {
  const rec: BinderRec = { ...b, key: b.key ?? `binder:${uid()}`, updatedAt: Date.now() }
  await db.binders.put(rec)
  return rec.key
}
export async function deleteBinder(key: string) {
  await db.binders.delete(key)
  await addTombstones([key])
}
