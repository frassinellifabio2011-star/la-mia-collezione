// Lista dei desideri: carte che cerchi, con il prezzo a cui le compreresti.
import { useLiveQuery } from 'dexie-react-hooks'
import { addTombstones, db, type CardRec, type WishRec } from '../db'
import { refreshCard } from './catalog'
import { priceFor } from './value'

/** Dopo una modifica ai desideri, aggiorna il tuo Firebase (per avvisi e affari su eBay), una volta sola */
let syncTimer: ReturnType<typeof setTimeout> | undefined
function syncWatchSoon() {
  clearTimeout(syncTimer)
  syncTimer = setTimeout(() => {
    if (navigator.onLine) import('./alerts').then((m) => m.pushWatch()).catch(() => {})
  }, 4000)
}

export async function addWish(card: CardRec, targetPrice?: number) {
  const set = await db.sets.get(card.setKey)
  const now = Date.now()
  await db.wishlist.put({
    key: card.key,
    cardKey: card.key,
    setKey: card.setKey,
    name: card.name,
    num: card.num,
    img: card.img,
    imgAlt: card.imgAlt,
    setName: set?.name,
    targetPrice,
    addedAt: now,
    updatedAt: now,
  })
  syncWatchSoon()
}

export async function updateWish(key: string, changes: Partial<WishRec>) {
  await db.wishlist.update(key, { ...changes, updatedAt: Date.now() })
  syncWatchSoon()
}

export async function removeWish(key: string) {
  await db.wishlist.delete(key)
  await addTombstones([`wish:${key}`])
  syncWatchSoon()
}

export function useWish(cardKey: string) {
  return useLiveQuery(() => db.wishlist.get(cardKey), [cardKey])
}

export interface WishView {
  wish: WishRec
  card?: CardRec
  price?: number
  owned: number
  /** quanto manca al prezzo obiettivo (negativo = sotto l'obiettivo, un affare) */
  diff?: number
  below: boolean
}

/** Desideri con prezzo attuale e confronto con il prezzo obiettivo */
export function useWishlist() {
  return useLiveQuery(async () => {
    const wishes = await db.wishlist.orderBy('addedAt').reverse().toArray()
    const cards = await db.cards.bulkGet(wishes.map((w) => w.cardKey))
    const owned = await db.owned.bulkGet(wishes.map((w) => w.cardKey))
    const list: WishView[] = wishes.map((wish, i) => {
      const card = cards[i]
      const price = priceFor(card)
      const diff = price != null && wish.targetPrice != null ? price - wish.targetPrice : undefined
      return { wish, card, price, owned: owned[i]?.total ?? 0, diff, below: diff != null && diff <= 0 }
    })
    // prima gli affari, poi quelli più vicini al tuo prezzo
    list.sort((a, b) => Number(b.below) - Number(a.below) || (a.diff ?? Infinity) - (b.diff ?? Infinity))
    return list
  })
}

/** Aggiorna i prezzi di tutte le carte desiderate */
export async function refreshWishPrices(onProgress?: (d: number, t: number) => void) {
  const wishes = await db.wishlist.toArray()
  let done = 0
  for (const w of wishes) {
    try {
      await refreshCard(w.cardKey, true)
    } catch {
      /* offline o carta non trovata */
    }
    onProgress?.(++done, wishes.length)
  }
}
