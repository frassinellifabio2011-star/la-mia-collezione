// Prezzi aggiornati da soli, in sottofondo, senza dover aprire le carte.
// - All'apertura dell'app: tutte le carte che hai e quelle nei desideri, prima le più vecchie.
// - Quando apri un set: tutte le carte di quel set passano davanti (così vedi i prezzi nell'elenco).
// Un prezzo vale un giorno; si lavora solo con l'app aperta e la connessione attiva.
import { useSyncExternalStore } from 'react'
import { db, type CardRec } from '../db'
import { loadSetCards, refreshCard } from './catalog'
import { marketOf, PRICE_V, pricesFromCm } from '../sources/pokemon'
import { getMeta, setMeta } from '../db'
import { expansion, expansionOf, listDate, pairsOf } from './cardmarket'
import { rowFields, stablePrice, type CmRow } from './cmCore'

const DAY = 24 * 3600 * 1000
/**
 * Ogni quanto aggiornare il prezzo di una carta: le care e quelle che cerchi più spesso,
 * quelle da pochi centesimi meno (il loro prezzo cambia poco e conta poco).
 */
export function priceTTL(c: CardRec, wished = false) {
  const p = c.prices ? Math.max(0, ...Object.values(c.prices).filter((x): x is number => x != null)) : 0
  if (wished || p >= 20) return 12 * 3600 * 1000
  if (p >= 2) return DAY
  if (p >= 0.3) return 3 * DAY
  return 7 * DAY
}
// senza l'elenco delle versioni la carta va riscaricata comunque (una volta sola)
const fresh = (c: CardRec, wished = false) =>
  !!c.variants && (c.game !== 'pokemon' || (c.priceV ?? 0) >= PRICE_V) && (c.manualPrice != null || (c.priceAt != null && Date.now() - c.priceAt < priceTTL(c, wished)))
const ttlOf = new Map<string, number>()

// ---------- stato, per la barra "Aggiorno i prezzi…" ----------
interface Status {
  running: boolean
  done: number
  total: number
}
let status: Status = { running: false, done: 0, total: 0 }
const subs = new Set<() => void>()
const set = (s: Partial<Status>) => {
  status = { ...status, ...s }
  subs.forEach((f) => f())
}
export function usePriceStatus() {
  return useSyncExternalStore(
    (f) => {
      subs.add(f)
      return () => subs.delete(f)
    },
    () => status,
  )
}

// ---------- la coda ----------
const queue: string[] = [] // carte Pokémon da aggiornare una a una
const queued = new Set<string>()
const magicSets: string[] = [] // i set Magic si aggiornano in blocco (Scryfall dà i prezzi con le carte)
let working = false

function push(keys: string[], front = false) {
  const fresh = keys.filter((k) => !queued.has(k))
  fresh.forEach((k) => queued.add(k))
  if (front) queue.unshift(...fresh)
  else queue.push(...fresh)
  set({ total: status.total + fresh.length })
}

async function run() {
  if (working) return
  working = true
  set({ running: true })
  const worker = async () => {
    while (queue.length || magicSets.length) {
      // in pausa con l'app in sottofondo o senza rete
      while (document.visibilityState === 'hidden' || !navigator.onLine) await new Promise((r) => setTimeout(r, 3000))
      const ms = magicSets.shift()
      if (ms) {
        await loadSetCards(ms, true).catch(() => {})
        continue
      }
      const key = queue.shift()
      if (!key) break
      queued.delete(key)
      await refreshCard(key, false, ttlOf.get(key) ?? DAY).catch(() => {}) // salta da sola le carte ancora fresche
      set({ done: status.done + 1 })
    }
  }
  await Promise.all(Array.from({ length: 6 }, worker))
  working = false
  set({ running: false, done: 0, total: 0 })
}

/**
 * Listino di stanotte: tutte le carte Pokémon che hai e i desideri prendono il prezzo di oggi in una volta sola,
 * senza chiederle una a una (bastano i file delle loro espansioni Cardmarket). Una volta per ogni listino nuovo.
 */
export async function applyNightList() {
  const at = await listDate()
  if (!at || (await getMeta<string>('cmBulkAt')) === at) return 0
  const keys = [...new Set([...(await db.owned.toArray()).filter((o) => o.total > 0 && o.game === 'pokemon').map((o) => o.cardKey), ...(await db.wishlist.toArray()).map((w) => w.cardKey).filter((k) => k.startsWith('pokemon:'))])]
  const cards = (await db.cards.bulkGet(keys)).filter((c): c is CardRec => !!c && !!c.cmId && !!c.variants && c.priceSrc !== 'tcgplayer' && (c.priceV ?? 0) >= PRICE_V && !c.apiId.startsWith('jp-'))
  const rowOf = async (id: number): Promise<CmRow | undefined> => {
    const e = await expansionOf(id)
    return e ? (await expansion(e))?.find((r) => r[0] === id) : undefined
  }
  let n = 0
  const today = new Date().toLocaleDateString('sv-SE')
  for (let i = 0; i < cards.length; i += 60) {
    const batch = cards.slice(i, i + 60)
    const ups = (
      await Promise.all(
        batch.map(async (c) => {
          const pair = (await pairsOf(c.apiId.slice(0, c.apiId.lastIndexOf('-'))))?.[c.apiId]
          // abbinamento cambiato: la carta va riscaricata per intero, con lo storico da rifare
          if (pair != null && pair !== c.cmId) return { c, up: { priceV: 0 } as Partial<CardRec>, p: undefined }
          const row = await rowOf(c.cmId!)
          if (!row) return undefined
          const f = rowFields(row)
          const { prices, note } = pricesFromCm(f, c.variants ?? [])
          if (!Object.keys(prices).length) return undefined
          const prints = c.prints && (await Promise.all(c.prints.map(async (p) => ({ ...p, price: p.cm && p.price != null ? (stablePrice(rowFields((await rowOf(p.cm)) ?? row)).price ?? p.price) : p.price }))))
          return { c, up: { prices, prints, market: marketOf(f), priceNote: note, priceAt: Date.now() } as Partial<CardRec>, p: prices.normal ?? Object.values(prices).find((x) => x != null) }
        }),
      )
    ).filter((x) => !!x)
    await db.transaction('rw', db.cards, db.prices, async () => {
      const hist = await db.prices.bulkGet(ups.map((u) => u.c.key))
      for (const [j, u] of ups.entries()) {
        await db.cards.update(u.c.key, u.up)
        if (u.p == null) continue
        const points = (hist[j]?.points ?? []).filter((x) => x.d !== today)
        await db.prices.put({ key: u.c.key, points: [...points, { d: today, p: u.p }].slice(-365) })
        n++
      }
    })
  }
  await setMeta('cmBulkAt', at)
  return n
}

/** Tutte le carte che hai e quelle nei desideri, dalla più vecchia */
export async function refreshCollectionInBackground() {
  await applyNightList().catch(() => 0)
  const owned = (await db.owned.toArray()).filter((o) => o.total > 0 && o.game !== 'custom')
  const wishes = (await db.wishlist.toArray()).filter((w) => !w.cardKey.startsWith('custom:'))
  const keys = [...new Set([...owned.map((o) => o.cardKey), ...wishes.map((w) => w.cardKey)])]
  const wishedKeys = new Set(wishes.map((w) => w.cardKey))
  const cards = (await db.cards.bulkGet(keys)).filter((c): c is CardRec => !!c && !fresh(c, wishedKeys.has(c.key)))
  cards.forEach((c) => ttlOf.set(c.key, priceTTL(c, wishedKeys.has(c.key))))
  // Magic: un set intero alla volta
  for (const s of new Set(cards.filter((c) => c.game === 'magic').map((c) => c.setKey))) if (!magicSets.includes(s)) magicSets.push(s)
  // prima le più "in ritardo" rispetto alla loro frequenza, a parità le più care
  const late = (c: CardRec) => (Date.now() - (c.priceAt ?? 0)) / priceTTL(c, wishedKeys.has(c.key))
  const poke = cards.filter((c) => c.game === 'pokemon').sort((a, b) => late(b) - late(a))
  push(poke.map((c) => c.key))
  if (queue.length || magicSets.length) void run()
}

/** Apri un set: le sue carte (anche quelle che non hai) passano davanti */
export async function refreshSetInBackground(setKey: string) {
  const cards = await db.cards.where('setKey').equals(setKey).toArray()
  const stale = cards.filter((c) => c.game === 'pokemon' && !fresh(c))
  stale.forEach((c) => ttlOf.set(c.key, priceTTL(c)))
  if (!stale.length) return
  // prima quelle che hai, poi le altre, in ordine di numero
  const owned = new Set(((await db.owned.where('setKey').equals(setKey).toArray()).filter((o) => o.total > 0)).map((o) => o.cardKey))
  stale.sort((a, b) => Number(owned.has(b.key)) - Number(owned.has(a.key)) || a.idx - b.idx)
  // toglie dalla coda e rimette davanti
  for (const c of stale) {
    const i = queue.indexOf(c.key)
    if (i >= 0) {
      queue.splice(i, 1)
      queued.delete(c.key)
      set({ total: status.total - 1 })
    }
  }
  push(
    stale.map((c) => c.key),
    true,
  )
  void run()
}

/** All'avvio e poi ogni 6 ore, finché l'app resta aperta */
export function startAutoPrices() {
  setTimeout(() => void refreshCollectionInBackground(), 6000)
  setInterval(() => void refreshCollectionInBackground(), 6 * 3600 * 1000)
}
