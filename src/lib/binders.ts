// Raccoglitori fisici: dai set che contengono, calcoliamo pagina e tasca di ogni carta.
import { useLiveQuery } from 'dexie-react-hooks'
import { addTombstones, db, type BinderRec, type CardRec, type OwnedRec } from '../db'

export interface Spot {
  binder: string // chiave del raccoglitore
  binderName: string
  page: number // 1…
  pocket: number // 1…
  row: number
  col: number
  over?: boolean
}
export interface Slot {
  card: CardRec
  owned: boolean
  wish?: boolean // dalla lista dei desideri
  page: number
  pocket: number
  over?: boolean // cel sovrapposta alla carta che sta già nella tasca
}
export interface Layout {
  binder: BinderRec
  slots: Slot[]
  usedPages: number
  overflow: number // carte che non ci stanno
  setStarts: { setKey: string; page: number }[]
}

export const COLS: Record<BinderRec['pockets'], number> = { 4: 2, 9: 3, 12: 3, 16: 4 }
/** Colori della copertina, come le finiture dei raccoglitori veri */
export const COVERS: { id: string; label: string; c: string }[] = [
  { id: 'nero', label: 'Nero', c: '#1b1d22' },
  { id: 'rosso', label: 'Rosso', c: '#7a1f24' },
  { id: 'blu', label: 'Blu', c: '#1d3461' },
  { id: 'verde', label: 'Verde', c: '#1f4d3a' },
  { id: 'marrone', label: 'Cuoio', c: '#5a3a22' },
  { id: 'grigio', label: 'Grigio', c: '#4a4f58' },
]
export const coverColor = (id?: string) => COVERS.find((x) => x.id === id)?.c ?? COVERS[0].c
/** Chiave della sezione desideri in setStarts */
export const WISH_SECTION = '__desideri'
export const uid = () => Math.random().toString(36).slice(2, 10)

/** "12b" → base "12", strato "b" (le cel a strati: la b va sopra la a) */
export function layerOf(num: string): { base: string; layer: string } | undefined {
  const m = num.trim().match(/^(.*\d)\s*([a-z])$/i)
  return m ? { base: m[1].toUpperCase(), layer: m[2].toLowerCase() } : undefined
}

/** Dispone le carte nel raccoglitore, set dopo set */
export function layout(binder: BinderRec, cardsBySet: Map<string, CardRec[]>, ownedKeys: Set<string>, wishCards: CardRec[] = []): Layout {
  const P = binder.pockets
  const slots: Slot[] = []
  const setStarts: Layout['setStarts'] = []
  let i = 0
  for (const setKey of binder.sets) {
    const cards = (cardsBySet.get(setKey) ?? []).filter((c) => binder.reserve || ownedKeys.has(c.key))
    if (!cards.length) continue
    if (binder.newPage && i % P) i += P - (i % P)
    setStarts.push({ setKey, page: Math.floor(i / P) + 1 })
    // cel a strati: le carte "1b", "1c"… vanno nella tasca di "1a" (o di "1"), sopra
    const baseSlot = new Map<string, Slot>()
    for (const card of cards) {
      const l = binder.stack ? layerOf(card.num) : undefined
      const under = l && l.layer !== 'a' ? baseSlot.get(l.base) : undefined
      if (under) {
        slots.push({ card, owned: ownedKeys.has(card.key), page: under.page, pocket: under.pocket, over: true })
        continue
      }
      const slot: Slot = { card, owned: ownedKeys.has(card.key), page: Math.floor(i / P) + 1, pocket: (i % P) + 1 }
      slots.push(slot)
      if (binder.stack) baseSlot.set(l ? l.base : card.num.trim().toUpperCase(), slot)
      i++
    }
  }
  // sezione desideri: le carte che cerchi e non hai, se non hanno già un posto nei set
  if (binder.wishes) {
    const placed = new Set(slots.map((s) => s.card.key))
    const wishes = wishCards.filter((c) => !ownedKeys.has(c.key) && !placed.has(c.key))
    if (wishes.length) {
      if (i % P) i += P - (i % P)
      setStarts.push({ setKey: WISH_SECTION, page: Math.floor(i / P) + 1 })
      for (const card of wishes) {
        slots.push({ card, owned: false, wish: true, page: Math.floor(i / P) + 1, pocket: (i % P) + 1 })
        i++
      }
    }
  }
  const usedPages = Math.ceil(i / P)
  const capacity = binder.pages * P
  return { binder, slots, usedPages, overflow: Math.max(0, i - capacity), setStarts }
}

/** Tutti i raccoglitori già disposti, con le carte dei loro set */
export function useBinderLayouts() {
  return useLiveQuery(async () => {
    const binders = (await db.binders.toArray()).sort((a, b) => a.name.localeCompare(b.name))
    const setKeys = [...new Set(binders.flatMap((b) => b.sets))]
    const cards = setKeys.length ? await db.cards.where('setKey').anyOf(setKeys).toArray() : []
    const bySet = new Map<string, CardRec[]>()
    for (const c of cards.sort((a, b) => a.idx - b.idx)) bySet.set(c.setKey, [...(bySet.get(c.setKey) ?? []), c])
    const ownedRecs = (await db.owned.where('setKey').anyOf(setKeys).toArray()).filter((o) => o.total > 0)
    const owned = new Set(ownedRecs.map((o) => o.cardKey))
    const ownedMap = new Map<string, OwnedRec>(ownedRecs.map((o) => [o.cardKey, o]))
    const sets = new Map((await db.sets.bulkGet(setKeys)).filter(Boolean).map((s) => [s!.key, s!]))
    // desideri: la carta del catalogo se c'è, altrimenti i dati salvati nel desiderio
    let wishCards: CardRec[] = []
    if (binders.some((b) => b.wishes)) {
      const wishes = await db.wishlist.orderBy('addedAt').toArray()
      const cards = await db.cards.bulkGet(wishes.map((w) => w.cardKey))
      const wOwned = await db.owned.bulkGet(wishes.map((w) => w.cardKey))
      wOwned.forEach((o) => o && o.total > 0 && owned.add(o.cardKey))
      wishCards = wishes.map(
        (w, i) => cards[i] ?? ({ key: w.cardKey, setKey: w.setKey, game: 'custom', name: w.name, num: w.num, img: w.img, imgAlt: w.imgAlt, idx: i } as unknown as CardRec),
      )
    }
    return { layouts: binders.map((b) => layout(b, bySet, owned, wishCards)), sets, ownedMap, missingSets: setKeys.filter((k) => !bySet.has(k)) }
  })
}

/** Dove va (o dove si trova) una carta nei raccoglitori */
export function spotsFor(layouts: Layout[] | undefined, cardKey: string): Spot[] {
  const out: Spot[] = []
  for (const l of layouts ?? []) {
    const s = l.slots.find((x) => x.card.key === cardKey)
    if (!s) continue
    const cols = COLS[l.binder.pockets]
    out.push({ binder: l.binder.key, binderName: l.binder.name, page: s.page, pocket: s.pocket, row: Math.ceil(s.pocket / cols), col: ((s.pocket - 1) % cols) + 1, over: s.over })
  }
  return out
}

export const spotText = (s: Spot) =>
  `${s.binderName} · pagina ${s.page}, tasca ${s.pocket} (riga ${s.row}, colonna ${s.col})${s.over ? ', sovrapposta alla carta di quella tasca' : ''}`

export async function saveBinder(b: Omit<BinderRec, 'key' | 'updatedAt'> & { key?: string }) {
  const rec: BinderRec = { ...b, key: b.key ?? `binder:${uid()}`, updatedAt: Date.now() }
  await db.binders.put(rec)
  return rec.key
}
export async function deleteBinder(key: string) {
  await db.binders.delete(key)
  await addTombstones([key])
}
