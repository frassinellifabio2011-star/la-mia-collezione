// Registro degli acquisti (record "x:acq:", sincronizzati come gli altri extra)
import { db, type CardRec } from '../db'
import { updateOwnedInfo } from './catalog'
import { deleteExtra, listExtras, putExtra } from './extras'
import type { Purchase, Where } from './purchasesCore'
import { mainLang, priceFor, restate } from './value'

const PREFIX = 'x:acq:'
const today = () => new Date().toLocaleDateString('sv-SE')
const r2 = (x: number) => Math.round(x * 100) / 100

/** Segna un acquisto: lo salva col prezzo di mercato di oggi e lo aggiunge al "pagata in totale" della carta */
export async function addPurchase(card: CardRec, paid: number, where: Where, n = 1, day = today(), lang: string = mainLang()) {
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
  const m = priceFor(card, 'normal', lang)
  const rec: Purchase = { id, k: card.key, n, p: r2(paid), w: where, d: day, ...(m && m > 0 ? { m: r2(m), l: lang, f: 2 } : {}) }
  await putExtra(PREFIX + id, rec)
  const owned = await db.owned.get(card.key)
  await updateOwnedInfo(card, { paid: r2((owned?.paid ?? 0) + paid) })
  return rec
}

export async function listPurchases(): Promise<Purchase[]> {
  const list = (await listExtras<Purchase>(PREFIX)).map((x) => x.v).filter((x) => x?.k)
  const old = list.filter((x) => x.m && !x.f)
  if (!old.length) return list
  // acquisti salvati con i conti di prima (prezzo unico del listino): si confrontano con quelli di oggi
  const cards = new Map((await db.cards.bulkGet(old.map((x) => x.k))).filter((c) => !!c).map((c) => [c!.key, c!]))
  return list.map((x) => (x.m && !x.f ? { ...x, m: restate(cards.get(x.k), x.m, x.l) } : x))
}

export const removePurchase = (id: string) => deleteExtra(PREFIX + id)
