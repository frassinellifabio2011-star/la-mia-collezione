// I gruppi in vendita: record sincronizzati "x:sell:<id>". I calcoli: sellGroupCore.ts
import { db, type CardRec, type OwnedRec, type SetRec } from '../db'
import { copiesOf, type Copy } from './copies'
import { deleteExtra, getExtra, listExtras, putExtra } from './extras'
import { startPrice, withPrice, type GroupItem, type SellGroup } from './sellGroupCore'

export * from './sellGroupCore'
const KEY = (id: string) => `x:sell:${id}`
export const newId = () => Math.random().toString(36).slice(2, 10)

export const loadGroups = async () => (await listExtras<SellGroup>('x:sell:')).map((x) => x.v).filter((g) => g?.items).sort((a, b) => b.at - a.at)
export const getGroup = (id: string) => getExtra<SellGroup>(KEY(id))
export const saveGroup = (g: SellGroup) => putExtra(KEY(g.id), g)
export const closeGroup = (id: string) => deleteExtra(KEY(id))
/** Cambia il gruppo partendo da com'è adesso: due tocchi vicini non si cancellano a vicenda */
export const editGroup = (id: string, fn: (g: SellGroup) => SellGroup) =>
  db.transaction('rw', db.meta, async () => {
    const g = await getGroup(id)
    if (g) await saveGroup(fn(g))
  })

/** Quante copie di ogni tipo hai adesso, per le carte dei gruppi */
export async function haveOf(groups: SellGroup[]) {
  const keys = [...new Set(groups.flatMap((g) => g.items).flatMap((x) => (x.k ? [x.k] : [])))]
  const cards = await db.cards.bulkGet(keys)
  const owned = await db.owned.bulkGet(keys)
  const have = new Map<string, number>()
  keys.forEach((k, i) => {
    if (cards[i] && owned[i]) for (const c of copiesOf(cards[i], owned[i])) have.set(`${k}#${c.id}`, c.n)
  })
  return (k: string, copy: string) => have.get(`${k}#${copy}`) ?? 0
}

export interface Mine {
  card: CardRec
  owned: OwnedRec
  set?: SetRec
  copy: Copy
}
export async function myCopies(): Promise<Mine[]> {
  const owned = (await db.owned.toArray()).filter((o) => o.total > 0)
  const cards = await db.cards.bulkGet(owned.map((o) => o.cardKey))
  const sets = new Map((await db.sets.toArray()).map((s) => [s.key, s]))
  return owned
    .flatMap((o, i) => (cards[i] ? copiesOf(cards[i], o).map((copy) => ({ card: cards[i]!, owned: o, set: sets.get(o.setKey), copy })) : []))
    .sort((a, b) => (b.copy.price ?? 0) - (a.copy.price ?? 0))
}

export function itemOf({ card, set, copy }: Mine): GroupItem {
  const num = set?.official && /^\d+$/.test(card.num) ? `${card.num}/${set.official}` : card.num
  const extra = [copy.grade, copy.fe ? '1ª edizione' : '', copy.prLabel].filter(Boolean).join(', ') || undefined
  return withPrice({ id: newId(), k: card.key, copy: copy.id, v: copy.v, l: copy.l, c: copy.c, extra, name: card.name, sub: [set?.name, num].filter(Boolean).join(' '), n: 1 }, startPrice(copy.price))
}
