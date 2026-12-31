// «Venduta» e il suo annullo: tutto o niente, in una sola scrittura. I calcoli: soldCore.ts
import { db, type OwnedRec } from '../db'
import { deleteExtra, getExtra, listExtras, putExtra } from './extras'
import { loadFlips, type Flip } from './flip'
import { today } from './investCore'
import { closeGroup, getGroup, groupName, newId, pieces, saveGroup, type GroupItem } from './sellGroups'
import type { Platform } from './sell'
import { deleteShipment, saveShipment } from './shipments'
import { giveBack, leftOver, regroup, share, takeCopies, type Sold, type Taken } from './soldCore'
import { mainLang } from './value'
import { copiesOf } from './copies'

export * from './soldCore'
const KEY = (id: string) => `x:sold:${id}`

export const SOLD_WHERE = ['Vinted', 'Cardmarket', 'eBay', 'Di persona'] as const
export type SoldWhere = (typeof SOLD_WHERE)[number]
const PLATFORM: Record<string, Platform> = { Vinted: 'vinted', Cardmarket: 'cardmarket', eBay: 'ebay' }

export const getSold = (id: string) => getExtra<Sold>(KEY(id))
export const loadSold = async () => (await listExtras<Sold>('x:sold:')).map((x) => x.v).filter((s) => s?.items).sort((a, b) => b.ts - a.ts)
export const openFlips = async () => (await loadFlips()).filter((f) => f.bought && !f.sold)

export class NotThere extends Error {
  item: GroupItem
  constructor(item: GroupItem) {
    super(item.name)
    this.item = item
  }
}

export interface SellInput {
  group: string
  items: string[] // cosa hai venduto, tra gli articoli del gruppo
  got: number
  where: SoldWhere
  ship: boolean
  by?: number // da spedire entro
  flips: Record<string, string> // carta comprata per rivendere → articolo
}

const TABLES = () => [db.owned, db.cards, db.meta, db.shipments]

/** Segna la vendita. Se una copia non c'è più si ferma prima di cambiare qualsiasi cosa (NotThere) */
export async function sellGroup(x: SellInput): Promise<string> {
  return db.transaction('rw', TABLES(), async () => {
    const g = await getGroup(x.group)
    const items = g?.items.filter((i) => x.items.includes(i.id)) ?? []
    if (!g || !items.length) throw new Error('gruppo già chiuso')
    const id = newId()
    const ts = Date.now()
    const at = today()
    const flips = (await openFlips()).filter((f) => items.some((i) => i.id === x.flips[f.id]))
    const single = pieces(items) === 1 && !!PLATFORM[x.where]
    const parts = share(x.got, items.map((i) => (i.price ?? i.min ?? 0) * i.n))
    const taken: Taken[] = []
    const sales: string[] = []
    const made: string[] = []
    const resold: Sold['resold'] = []
    for (const [n, i] of items.entries()) {
      let ref = 0
      if (i.k) {
        const [o, card] = [await db.owned.get(i.k), await db.cards.get(i.k)]
        const t = o && i.copy ? takeCopies(o, i.copy, i.n) : undefined
        if (!o || !t) throw new NotThere(i)
        // solo una carta venduta da sola insegna a che prezzo vendi: nei lotti c'è lo sconto
        if (single && card) ref = copiesOf(card, o).find((c) => c.id === i.copy)?.price ?? 0
        await db.owned.put({ ...t.owned, updatedAt: ts })
        taken.push(t.taken)
      }
      // le carte comprate per rivendere si chiudono con la loro parte; il resto conta come vendita normale
      const mine = flips.filter((f) => x.flips[f.id] === i.id).slice(0, i.n)
      const each = share(parts[n], Array.from({ length: i.n }, () => 1))
      for (const f of mine) {
        await putExtra<Flip>(`x:flip:${f.id}`, { ...f, got: each.shift()!, sold: at, soldTs: ts })
        resold.push({ id: f.id, name: f.name })
      }
      const got = Math.round(each.reduce((a, b) => a + b, 0) * 100) / 100
      if (!each.length) continue
      if (ref > 0) {
        const s = { id: newId(), key: i.k!, name: i.name, got, ref, l: i.l ?? mainLang(), f: 2 as const, at, platform: PLATFORM[x.where] }
        await putExtra(`x:sale:${s.id}`, s)
        sales.push(s.id)
      } else {
        const f: Flip = { id: newId(), name: i.name, n: each.length, got, sold: at, soldTs: ts }
        await putExtra(`x:flip:${f.id}`, f)
        made.push(f.id)
      }
    }
    const title = groupName({ items, name: items.length === g.items.length ? g.name : undefined })
    const ship = x.ship ? await saveShipment({ direction: 'out', title, platform: x.where === 'Di persona' ? 'Altro' : x.where, amount: x.got, status: 0, by: x.by }) : undefined
    await putExtra<Sold>(KEY(id), { id, at, ts, got: x.got, where: x.where, title, items, group: g, taken, sales, flips: made, resold, ship })
    const rest = leftOver(g, x.items)
    if (rest) await saveGroup(rest)
    else await closeGroup(g.id)
    return id
  })
}

/** Annulla: le copie tornano, il gruppo si riapre, spariscono incasso e spedizione. Restituisce il gruppo */
export async function undoSold(id: string): Promise<string | undefined> {
  return db.transaction('rw', TABLES(), async () => {
    const s = await getSold(id)
    if (!s) return undefined
    for (const t of s.taken) {
      const card = await db.cards.get(t.k)
      const o: OwnedRec | undefined = (await db.owned.get(t.k)) ?? (card && { cardKey: t.k, setKey: card.setKey, game: card.game, qty: {}, total: 0, updatedAt: 0 })
      if (o) await db.owned.put({ ...giveBack(o, t), updatedAt: Date.now() })
    }
    for (const x of s.sales) await deleteExtra(`x:sale:${x}`)
    for (const x of s.flips) await deleteExtra(`x:flip:${x}`)
    for (const { id: f } of s.resold) {
      const now = await getExtra<Flip>(`x:flip:${f}`)
      if (now) await putExtra<Flip>(`x:flip:${f}`, { id: now.id, name: now.name, n: now.n, paid: now.paid, bought: now.bought, boughtTs: now.boughtTs })
    }
    if (s.ship && (await db.shipments.get(s.ship))) await deleteShipment(s.ship)
    await saveGroup(regroup(await getGroup(s.group.id), s))
    await deleteExtra(KEY(id))
    return s.group.id
  })
}
