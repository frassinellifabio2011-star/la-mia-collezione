// Fiera senza rete: prima di partire scarichiamo tutto quello che serve sul telefono.
// - i set che collezioni (carte e dati), quelli della lista e dei desideri
// - prezzi freschi delle carte che potresti comprare (lista, desideri, mancanti dei tuoi set)
// - le immagini (restano nella memoria dell'app) e le impronte per riconoscere le carte dalla foto
// - il lettore del testo delle carte
import { db, getMeta, setMeta, type CardRec } from '../db'
import { loadSetCards, refreshCard } from './catalog'
import { warmOcr } from './recognize'
import { warmPrints } from './visual'

export interface FairReady {
  at: number
  sets: number
  cards: number
  images: number
  prices: number
}
export const loadFairReady = () => getMeta<FairReady>('fairReady')

async function pool<T>(items: T[], size: number, fn: (x: T) => Promise<unknown>, onDone?: (d: number) => void) {
  let i = 0
  let done = 0
  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, async () => {
      while (i < items.length) {
        const x = items[i++]
        await fn(x).catch(() => {})
        onDone?.(++done)
      }
    }),
  )
}

export async function prepareFair(onStep: (text: string, pct: number) => void): Promise<FairReady> {
  // 1. i set: quelli che collezioni, più quelli della lista per la fiera e dei desideri
  onStep('Scarico i set…', 0.02)
  const owned = (await db.owned.toArray()).filter((o) => o.total > 0 && o.game !== 'custom')
  const wishes = await db.wishlist.toArray()
  let listKeys: string[] = []
  try {
    listKeys = (JSON.parse(localStorage.getItem('fair-list') ?? 'null')?.items ?? []).map((i: { key: string }) => i.key)
  } catch {
    /* niente lista */
  }
  const listCards = (await db.cards.bulkGet(listKeys)).filter(Boolean) as CardRec[]
  const setKeys = [...new Set([...owned.map((o) => o.setKey), ...wishes.map((w) => w.setKey), ...listCards.map((c) => c.setKey)])].filter((k) => !k.startsWith('custom:'))
  await pool(setKeys, 3, (k) => loadSetCards(k), (d) => onStep(`Scarico i set… ${d}/${setKeys.length}`, 0.02 + 0.18 * (d / setKeys.length)))
  const cards = setKeys.length ? await db.cards.where('setKey').anyOf(setKeys).toArray() : []

  // 2. prezzi freschi delle carte che potresti comprare (al massimo 600, prima lista e desideri)
  const ownedKeys = new Set(owned.map((o) => o.cardKey))
  const buy = [...new Set([...listKeys, ...wishes.map((w) => w.cardKey), ...cards.filter((c) => !ownedKeys.has(c.key)).map((c) => c.key)])].slice(0, 600)
  await pool(buy, 6, (k) => refreshCard(k), (d) => onStep(`Aggiorno i prezzi… ${d}/${buy.length}`, 0.2 + 0.3 * (d / buy.length)))

  // 3. immagini: scaricate una volta, l'app le tiene in memoria (anche senza rete)
  const imgs = [...new Set(cards.flatMap((c) => [c.img].filter(Boolean) as string[]))].slice(0, 5000)
  await pool(imgs, 8, (u) => fetch(u, { mode: 'cors' }), (d) => d % 20 === 0 && onStep(`Scarico le immagini… ${d}/${imgs.length}`, 0.5 + 0.25 * (d / imgs.length)))

  // 4. impronte per riconoscere le carte dalla foto senza rete
  await warmPrints(cards, (d, t) => d % 40 === 0 && onStep(`Preparo il riconoscimento… ${d}/${t}`, 0.75 + 0.2 * (d / t)))

  // 5. il lettore del testo
  onStep('Preparo il lettore del numero…', 0.96)
  await warmOcr().catch(() => {})

  const ready: FairReady = { at: Date.now(), sets: setKeys.length, cards: cards.length, images: imgs.length, prices: buy.length }
  await setMeta('fairReady', ready)
  onStep('Pronta', 1)
  return ready
}
