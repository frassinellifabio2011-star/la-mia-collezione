// Registro degli acquisti (record "x:acq:", sincronizzati come gli altri extra)
import { db, type CardRec } from '../db'
import { updateOwnedInfo } from './catalog'
import { deleteExtra, listExtras, putExtra } from './extras'
import type { Purchase, Where } from './purchasesCore'
import { isWestKey, langPrice } from './langPriceCore'
import { mainLang, priceFor } from './value'

const PREFIX = 'x:acq:'
const today = () => new Date().toLocaleDateString('sv-SE')
const r2 = (x: number) => Math.round(x * 100) / 100

/** Segna un acquisto: lo salva col prezzo di mercato di oggi e lo aggiunge al "pagata in totale" della carta */
export async function addPurchase(card: CardRec, paid: number, where: Where, n = 1, day = today(), lang: string = mainLang()) {
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
  const m = priceFor(card, 'normal', lang)
  const rec: Purchase = { id, k: card.key, n, p: r2(paid), w: where, d: day, ...(m && m > 0 ? { m: r2(m), l: lang } : {}) }
  await putExtra(PREFIX + id, rec)
  const owned = await db.owned.get(card.key)
  await updateOwnedInfo(card, { paid: r2((owned?.paid ?? 0) + paid) })
  return rec
}

/** Gli acquisti di prima della divisione per lingua avevano il prezzo unico: li riportiamo nella lingua principale */
const inMain = (x: Purchase): Purchase => (x.m && !x.l && isWestKey(x.k) ? { ...x, m: langPrice(x.m, mainLang()) } : x)

export async function listPurchases(): Promise<Purchase[]> {
  return (await listExtras<Purchase>(PREFIX)).map((x) => x.v).filter((x) => x?.k).map(inMain)
}

export const removePurchase = (id: string) => deleteExtra(PREFIX + id)
