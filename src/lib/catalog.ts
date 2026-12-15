// Operazioni sul catalogo e sulla collezione.
import { addTombstones, db, getMeta, setMeta, type CardRec, type CopyLot, type Game, type OwnedRec, type SetRec, type Variant } from '../db'
import { showToast, haptic } from './toast'
import { fitVariant, VARIANT_LABEL, VARIANTS } from './value'
import { fetchMagicCardDetails, fetchMagicSetCards, fetchMagicSets } from '../sources/magic'
import { CARDS_V, fetchPokemonCardDetails, fetchPokemonSetCards, fetchPokemonSets, isPocketSetId, marketOf, PRICE_V, pricesFromCm, usdPrices } from '../sources/pokemon'
import { cardmarketFor } from './cardmarket'
import { fetchJpCardDetails, fetchJpSetCards, fetchJpSets, isJpSetId } from '../sources/pokemonJp'

const WEEK = 7 * 24 * 3600 * 1000
const DAY = 24 * 3600 * 1000

/** Scarica (se serve) l'elenco dei set di un gioco */
export async function ensureSetList(game: Exclude<Game, 'custom'>, force = false) {
  const metaKey = `setlist5:${game}` // "3": anche i set che esistono solo in inglese · "4"-"5": anche i giapponesi, per epoca
  const last = await getMeta<number>(metaKey)
  if (!force && last && Date.now() - last < WEEK) return
  const fresh =
    game === 'pokemon'
      ? // giapponesi in coda: se il loro elenco non arriva, restano quelli già salvati
        [...(await fetchPokemonSets()), ...(await fetchJpSets().catch(() => [] as SetRec[]))]
      : await fetchMagicSets()
  const existing = await db.sets.bulkGet(fresh.map((s) => s.key))
  const merged = fresh.map((s, i) => {
    const old = existing[i]
    if (!old?.loadedAt) return s
    // manteniamo i dettagli già scaricati del set
    return { ...s, loadedAt: old.loadedAt, cardsV: old.cardsV, code: old.code ?? s.code, releaseDate: old.releaseDate ?? s.releaseDate, total: Math.max(s.total, old.total) }
  })
  await db.sets.bulkPut(merged)
  await setMeta(metaKey, Date.now())
}

/** Toglie dal telefono i set di Pokémon TCG Pocket (solo digitale) e le loro carte, tranne quelle che risultano tue */
export async function removePocketSets() {
  const pocket = (await db.sets.where('game').equals('pokemon').toArray()).filter((s) => s.serieId === 'tcgp' || isPocketSetId(s.id))
  if (!pocket.length) return 0
  const keys = pocket.map((s) => s.key)
  const owned = new Set((await db.owned.where('setKey').anyOf(keys).toArray()).filter((o) => o.total > 0).map((o) => o.setKey))
  const gone = keys.filter((k) => !owned.has(k))
  await db.transaction('rw', db.sets, db.cards, async () => {
    await db.cards.where('setKey').anyOf(gone).delete()
    await db.sets.bulkDelete(gone)
  })
  return gone.length
}

/** Scarica le carte di un set (una volta sola, poi restano offline) */
export async function loadSetCards(setKey: string, force = false) {
  let set = await db.sets.get(setKey)
  const game = setKey.split(':')[0]
  if (!set && (game === 'pokemon' || game === 'magic')) {
    // set aperto da un link diretto: scarichiamo prima l'elenco dei set
    await ensureSetList(game, true)
    set = await db.sets.get(setKey)
  }
  if (!set || set.game === 'custom') return
  // i set Pokémon scaricati prima delle carte inglesi di riserva si riscaricano una volta
  const jp = set.game === 'pokemon' && isJpSetId(set.id)
  const stale = set.game === 'pokemon' && !jp && (set.cardsV ?? 1) < CARDS_V
  if (set.loadedAt && !force && !stale) return
  const res = jp ? await fetchJpSetCards(set, await usdRate()) : set.game === 'pokemon' ? await fetchPokemonSetCards(set) : await fetchMagicSetCards(set)
  const old = await db.cards.bulkGet(res.cards.map((c) => c.key))
  const cards = res.cards.map((c, i) => {
    const o = old[i]
    if (!o) return c
    return {
      ...c,
      prices: c.prices && Object.values(c.prices).some((v) => v != null) ? c.prices : o.prices,
      priceAt: c.priceAt ?? o.priceAt,
      rarity: c.rarity ?? o.rarity,
      manualPrice: o.manualPrice,
      userAt: o.userAt,
      market: c.market ?? o.market,
      variants: c.variants ?? o.variants,
      prints: c.prints ?? o.prints,
      cmId: o.cmId,
      usd: o.usd,
      priceSrc: o.priceSrc,
      priceV: o.priceV,
      // nome e numero cambiati a mano restano
      name: o.userAt ? o.name : c.name,
    }
  })
  await db.transaction('rw', db.cards, db.sets, async () => {
    await db.cards.bulkPut(cards)
    await db.sets.update(setKey, { ...res.set, loadedAt: Date.now() })
  })
  const byKey = new Map(cards.map((c) => [c.key, c]))
  for (const o of await db.owned.where('setKey').equals(setKey).toArray()) {
    const c = byKey.get(o.cardKey)
    if (c) await fixOwnedVariants(c)
  }
  if (set.game === 'magic') {
    const mine = new Set([
      ...(await db.owned.where('setKey').equals(setKey).primaryKeys()),
      ...(await db.wishlist.where('setKey').equals(setKey).primaryKeys()),
    ] as string[])
    for (const c of cards) {
      const p = c.prices?.normal ?? c.prices?.foil
      if (mine.has(c.key) && p != null) await recordPrice(c.key, p)
    }
  }
}

/** Cambio dollaro → euro (BCE, aggiornato una volta al giorno) */
let rateMem: number | undefined
export async function usdRate(): Promise<number> {
  if (rateMem) return rateMem
  const saved = await getMeta<{ r: number; at: number }>('usdEur')
  if (saved && Date.now() - saved.at < DAY) return (rateMem = saved.r)
  try {
    const res = await fetch('https://api.frankfurter.dev/v1/latest?from=USD&to=EUR')
    const r = (await res.json())?.rates?.EUR
    if (typeof r === 'number' && r > 0.5 && r < 1.5) {
      await setMeta('usdEur', { r, at: Date.now() })
      return (rateMem = r)
    }
  } catch {
    /* offline: va bene il cambio salvato o quello di riserva */
  }
  return saved?.r ?? 0.92
}

async function cardDetails(card: CardRec): Promise<Partial<CardRec>> {
  if (card.game === 'pokemon' && isJpSetId(card.setKey.slice(8))) return fetchJpCardDetails(card, await usdRate())
  if (card.game === 'pokemon') {
    const rate = await usdRate()
    const { link, ...upd } = await fetchPokemonCardDetails(card, rate)
    // listino Cardmarket ufficiale di stanotte: controlla che la carta sia collegata al suo prodotto
    const cm = await cardmarketFor(card, upd.cmId, link, upd.usd ? upd.usd * rate : undefined, PRICE_V).catch(() => undefined)
    if (cm?.id && !cm.wrong && cm.fields) {
      const { prices, note } = pricesFromCm(cm.fields, upd.variants ?? [])
      if (Object.keys(prices).length) {
        // collegamento corretto: i prezzi delle stampe speciali di TCGdex vengono dal prodotto sbagliato
        const prints = cm.fixed ? upd.prints?.map((p) => ({ ...p, price: undefined })) : upd.prints
        return { ...upd, prints, cmId: cm.id, cmFixed: cm.fixed || undefined, cmName: cm.name ? baseCmName(cm.name) : undefined, prices, market: marketOf(cm.fields), priceSrc: undefined, priceNote: note }
      }
    }
    if (cm?.wrong && upd.usd) return { ...upd, prices: usdPrices(upd.variants, upd.usd, rate), market: undefined, priceSrc: 'tcgplayer', priceNote: undefined }
    if (cm) return upd
    // listino non disponibile: un'altra carta dello stesso set (più comune) usa già lo stesso prodotto
    // Cardmarket: il prezzo è il suo, non di questa carta → usiamo TCGplayer
    if (upd.cmId && upd.usd && upd.priceSrc !== 'tcgplayer') {
      const twin = (await db.cards.where('setKey').equals(card.setKey).toArray()).some((c) => c.key !== card.key && c.cmId === upd.cmId && c.idx < card.idx)
      if (twin) return { ...upd, prices: usdPrices(upd.variants, upd.usd, rate), market: undefined, priceSrc: 'tcgplayer', priceNote: undefined }
    }
    return upd
  }
  if (card.game === 'magic') return fetchMagicCardDetails(card)
  return {}
}

/** "Charizard ex [Brave Wing | Explosive Vortex]" → "Charizard ex" (per cercarlo su Cardmarket) */
const baseCmName = (n: string) => n.replace(/\s*\[.*$/, '').trim()

/** Aggiorna prezzo e dettagli di una carta (se più vecchi di un giorno, o se forzato) */
export async function refreshCard(cardKey: string, force = false, maxAge = DAY) {
  const card = await db.cards.get(cardKey)
  if (!card || card.game === 'custom') return
  if (!force && card.priceAt && card.variants && (card.game !== 'pokemon' || (card.priceV ?? 0) >= PRICE_V) && Date.now() - card.priceAt < maxAge) return
  const upd = await cardDetails(card)
  // cambia la fonte del prezzo: lo storico vecchio era di un'altra carta, si ricomincia
  // (anche quando il collegamento a Cardmarket è stato corretto: lo storico era del prodotto sbagliato)
  if (card.game === 'pokemon' && card.priceAt && ((card.priceSrc ?? '') !== (upd.priceSrc ?? '') || (!!card.cmId && !!upd.cmId && card.cmId !== upd.cmId) || (!!upd.cmFixed && (card.priceV ?? 0) < 6))) await db.prices.delete(cardKey)
  await db.cards.update(cardKey, upd)
  if (upd.variants) await fixOwnedVariants({ ...card, ...upd })
  const p = upd.prices?.normal ?? Object.values(upd.prices ?? {}).find((x) => x != null)
  if (p != null) await recordPrice(cardKey, p)
}

/** Aggiunge il prezzo di oggi allo storico della carta (uno al giorno) */
export async function recordPrice(cardKey: string, p: number) {
  const d = new Date().toLocaleDateString('sv-SE')
  const h = (await db.prices.get(cardKey)) ?? { key: cardKey, points: [] }
  const last = h.points[h.points.length - 1]
  if (last?.d === d) last.p = p
  else h.points.push({ d, p })
  h.points = h.points.slice(-365)
  await db.prices.put(h)
}

/** Aggiorna i prezzi delle carte possedute di un set */
export async function refreshSetPrices(setKey: string, onProgress?: (done: number, tot: number) => void) {
  const set = await db.sets.get(setKey)
  if (!set || set.game === 'custom') return
  if (set.game === 'magic') {
    // Scryfall restituisce i prezzi insieme alle carte: basta riscaricare il set
    onProgress?.(0, 1)
    await loadSetCards(setKey, true)
    onProgress?.(1, 1)
    return
  }
  const owned = await db.owned.where('setKey').equals(setKey).toArray()
  const keys = owned.filter((o) => o.total > 0).map((o) => o.cardKey)
  await runPool(keys, 4, (k) => refreshCard(k, true), onProgress)
}

/** Aggiorna i prezzi di tutta la collezione */
export async function refreshAllPrices(onProgress?: (done: number, tot: number) => void) {
  const owned = await db.owned.toArray()
  const magicSets = [...new Set(owned.filter((o) => o.game === 'magic').map((o) => o.setKey))]
  const pokeKeys = owned.filter((o) => o.game === 'pokemon' && o.total > 0).map((o) => o.cardKey)
  const jobs: (() => Promise<unknown>)[] = [
    ...magicSets.map((s) => () => loadSetCards(s, true)),
    ...pokeKeys.map((k) => () => refreshCard(k, true)),
  ]
  await runPool(jobs, 4, (j) => j(), onProgress)
  await setMeta('pricesAllAt', Date.now())
}

async function runPool<T>(items: T[], size: number, fn: (x: T) => Promise<unknown>, onProgress?: (d: number, t: number) => void) {
  let i = 0
  let done = 0
  onProgress?.(0, items.length)
  const worker = async () => {
    while (i < items.length) {
      const item = items[i++]
      try {
        await fn(item)
      } catch (e) {
        console.warn(e)
      }
      onProgress?.(++done, items.length)
    }
  }
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, worker))
}

/**
 * Copie segnate in una versione che non esiste (es. Charizard set base "Normale")
 * spostate in quella giusta (Holo), con i loro dettagli
 */
export async function fixOwnedVariants(card: CardRec) {
  if (!card.variants?.length) return
  await db.transaction('rw', db.owned, async () => {
    const o = await db.owned.get(card.key)
    if (!o) return
    const qty: OwnedRec['qty'] = {}
    let moved = false
    for (const v of VARIANTS[card.game]) {
      const n = o.qty[v] ?? 0
      if (!n) continue
      const to = fitVariant(card, v)
      if (to !== v) moved = true
      qty[to] = (qty[to] ?? 0) + n
    }
    if (!moved) return
    const lots = o.lots?.map((l) => ({ ...l, variant: fitVariant(card, l.variant) }))
    await db.owned.put({ ...o, qty, lots, updatedAt: Date.now() })
  })
}

/** Copie delle stampe speciali (prima edizione, timbri…): contano nel totale */
export const printCopies = (o?: { prints?: Record<string, number> }) => Object.values(o?.prints ?? {}).reduce((a, b) => a + (b ?? 0), 0)

/** Aggiunge/toglie copie di una stampa speciale */
export async function changePrint(card: CardRec, printId: string, delta: number) {
  await db.transaction('rw', db.owned, async () => {
    const o = await db.owned.get(card.key)
    const prints = { ...(o?.prints ?? {}) }
    prints[printId] = Math.max(0, (prints[printId] ?? 0) + delta)
    if (!prints[printId]) delete prints[printId]
    const qty = o?.qty ?? {}
    const total = Object.values(qty).reduce((a, b) => a + (b ?? 0), 0) + printCopies({ prints })
    await db.owned.put({ ...o, cardKey: card.key, setKey: card.setKey, game: card.game, qty, prints: Object.keys(prints).length ? prints : undefined, total, updatedAt: Date.now() })
  })
  askPersistentStorage()
}

/** Aggiunge/toglie copie di una carta; restituisce la versione usata davvero */
export async function changeQty(card: CardRec, variant: Variant, delta: number): Promise<Variant> {
  const fresh = (await db.cards.get(card.key)) ?? card
  await db.transaction('rw', db.owned, async () => {
    const o = await db.owned.get(card.key)
    // una versione che non esiste (es. "Normale" per una carta solo Holo) diventa quella giusta
    if (delta > 0 || !(o?.qty[variant] ?? 0)) variant = fitVariant(fresh, variant)
    const qty = { ...(o?.qty ?? {}) }
    qty[variant] = Math.max(0, (qty[variant] ?? 0) + delta)
    if (!qty[variant]) delete qty[variant]
    const total = Object.values(qty).reduce((a, b) => a + (b ?? 0), 0) + printCopies(o)
    const lots = fitLots(o?.lots, qty)
    // anche a zero copie teniamo il record: serve alla sincronizzazione per sapere
    // che l'hai tolta (e quando), così l'altro dispositivo non la fa ricomparire
    await db.owned.put({
      ...o,
      cardKey: card.key,
      setKey: card.setKey,
      game: card.game,
      qty,
      total,
      lots,
      updatedAt: Date.now(),
    })
  })
  askPersistentStorage()
  if (delta > 0 && (await db.wishlist.get(card.key))) {
    await db.wishlist.delete(card.key)
    await addTombstones([`wish:${card.key}`])
  }
  // appena aggiungi una carta senza prezzo, lo scarichiamo in sottofondo
  if (delta > 0 && card.game !== 'custom' && !card.priceAt) queuePriceFetch(card.key)
  return variant
}

const priceQueue: string[] = []
const queued = new Set<string>()
let priceWorkers = 0
function queuePriceFetch(cardKey: string) {
  if (queued.has(cardKey)) return
  queued.add(cardKey)
  priceQueue.push(cardKey)
  while (priceWorkers < 3 && priceQueue.length) {
    priceWorkers++
    ;(async () => {
      while (priceQueue.length) {
        const k = priceQueue.shift()!
        await refreshCard(k).catch(() => queued.delete(k))
      }
      priceWorkers--
    })()
  }
}

export async function updateOwnedInfo(card: CardRec, info: { paid?: number; notes?: string }) {
  const o = await db.owned.get(card.key)
  await db.owned.put({
    cardKey: card.key,
    setKey: card.setKey,
    game: card.game,
    qty: o?.qty ?? {},
    total: o?.total ?? 0,
    ...o,
    ...info,
    updatedAt: Date.now(),
  })
}

let persistAsked = false
/** Chiede al browser di non cancellare mai i dati dell'app */
function askPersistentStorage() {
  if (persistAsked) return
  persistAsked = true
  navigator.storage?.persist?.().catch(() => {})
}

// ---------- Set personalizzati (es. Tomodachi Press) ----------

const uid = () => Math.random().toString(36).slice(2, 10)

export async function createCustomSet(input: {
  name: string
  publisher?: string
  releaseDate?: string
  entries: { num: string; name: string }[]
}): Promise<string> {
  const id = uid()
  const key = `custom:${id}`
  const set: SetRec = {
    key,
    game: 'custom',
    id,
    name: input.name.trim(),
    publisher: input.publisher?.trim() || undefined,
    releaseDate: input.releaseDate || undefined,
    total: input.entries.length,
    order: Date.now(),
    loadedAt: Date.now(),
    userAt: Date.now(),
  }
  const cards: CardRec[] = input.entries.map((e, idx) => ({
    key: `${key}-${uid()}`,
    game: 'custom',
    setKey: key,
    apiId: '',
    num: e.num,
    idx,
    name: e.name,
    userAt: Date.now(),
  }))
  await db.transaction('rw', db.sets, db.cards, async () => {
    await db.sets.add(set)
    await db.cards.bulkAdd(cards)
  })
  return key
}

export async function addCustomCard(setKey: string, entry: { num: string; name: string }) {
  const cards = await db.cards.where('setKey').equals(setKey).toArray()
  const idx = cards.reduce((m, c) => Math.max(m, c.idx), -1) + 1
  const now = Date.now()
  await db.cards.add({ key: `${setKey}-${uid()}`, game: 'custom', setKey, apiId: '', num: entry.num, idx, name: entry.name, userAt: now })
  await db.sets.update(setKey, { total: cards.length + 1, userAt: now })
}

export async function deleteCustomCard(card: CardRec) {
  await db.transaction('rw', db.cards, db.owned, db.images, db.sets, async () => {
    await db.cards.delete(card.key)
    await db.owned.delete(card.key)
    const photos = [card.key, card.photoKey].filter(Boolean) as string[]
    await db.images.bulkDelete(photos)
    const n = await db.cards.where('setKey').equals(card.setKey).count()
    await db.sets.update(card.setKey, { total: n, userAt: Date.now() })
  })
  await addTombstones([card.key, ...(card.photoKey ? [card.photoKey] : [])])
}

/** Modifica fatta da te su una carta (nome, numero, prezzo manuale): la segniamo per la sincronizzazione */
export async function updateCardByUser(key: string, changes: Partial<CardRec>) {
  await db.cards.update(key, { ...changes, userAt: Date.now() })
}

export async function deleteCustomSet(setKey: string) {
  const removed: string[] = []
  await db.transaction('rw', db.cards, db.owned, db.images, db.sets, async () => {
    const cards = await db.cards.where('setKey').equals(setKey).toArray()
    const keys = cards.map((c) => c.key)
    const photos = cards.map((c) => c.photoKey).filter(Boolean) as string[]
    await db.images.bulkDelete([...keys, ...photos])
    await db.owned.where('setKey').equals(setKey).delete()
    await db.cards.bulkDelete(keys)
    await db.sets.delete(setKey)
    removed.push(setKey, ...keys, ...photos)
  })
  await addTombstones(removed)
}

/** Toglie dalla collezione tutte le carte di un set (a zero copie, vedi changeQty) */
export async function clearSetCollection(setKey: string) {
  const now = Date.now()
  await db.owned.where('setKey').equals(setKey).modify({ qty: {}, total: 0, updatedAt: now })
}

/**
 * Trasforma un elenco incollato in voci di checklist.
 * Accetta righe tipo "12 Nome carta", "12. Nome", "12 - Nome" oppure solo "Nome".
 */
export function parseChecklist(text: string, count: number): { num: string; name: string }[] {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
  if (lines.length === 0) {
    return Array.from({ length: count }, (_, i) => ({ num: String(i + 1), name: `Carta ${i + 1}` }))
  }
  return lines.map((l, i) => {
    const m = l.match(/^([A-Za-z]{0,4}\d+[A-Za-z]?)\s*[.)\-–:]?\s+(.+)$/)
    return m ? { num: m[1], name: m[2] } : { num: String(i + 1), name: l }
  })
}

// ---------- Inserimento rapido ----------

/** Normalizza un numero di carta: "005" → "5", "TG05" → "tg5" */
export function normNum(n: string) {
  return n.trim().toLowerCase().replace(/\s+/g, '').replace(/0*(\d+)/g, '$1')
}

/** Aggiunge una copia con vibrazione e notifica "Annulla" */
export async function quickAdd(card: CardRec, variant: Variant = 'normal') {
  const used = await changeQty(card, variant, 1)
  haptic()
  const v = used === 'normal' ? '' : ` · ${VARIANT_LABEL[used]}`
  showToast(`${card.num} ${card.name} +1${v}`, { undo: () => changeQty(card, used, -1) })
}

// ---------- dettagli delle copie e posizione ----------

/** I gruppi di dettagli non possono descrivere più copie di quelle che hai */
export function fitLots(lots: CopyLot[] | undefined, qty: OwnedRec['qty']): CopyLot[] | undefined {
  if (!lots?.length) return lots
  const left: Partial<Record<Variant, number>> = { ...qty }
  const out: CopyLot[] = []
  for (const l of lots) {
    const n = Math.min(l.n, left[l.variant] ?? 0)
    if (n > 0) {
      out.push(n === l.n ? l : { ...l, n })
      left[l.variant] = (left[l.variant] ?? 0) - n
    }
  }
  return out
}

async function putOwned(card: CardRec, change: (o: OwnedRec) => OwnedRec) {
  await db.transaction('rw', db.owned, async () => {
    const o = (await db.owned.get(card.key)) ?? { cardKey: card.key, setKey: card.setKey, game: card.game, qty: {}, total: 0, updatedAt: 0 }
    await db.owned.put({ ...change(o), updatedAt: Date.now() })
  })
}

/** Aggiunge o modifica un gruppo di copie con dettagli */
export async function saveLot(card: CardRec, lot: CopyLot) {
  await putOwned(card, (o) => {
    const lots = (o.lots ?? []).filter((l) => l.id !== lot.id)
    // se descrivi più copie di quelle che hai, le aggiungiamo alla collezione
    const assigned = lots.filter((l) => l.variant === lot.variant).reduce((a, l) => a + l.n, 0) + lot.n
    const qty = { ...o.qty }
    if ((qty[lot.variant] ?? 0) < assigned) qty[lot.variant] = assigned
    const total = Object.values(qty).reduce((a, b) => a + (b ?? 0), 0) + printCopies(o)
    return { ...o, qty, total, lots: [...lots, lot] }
  })
}

export async function deleteLot(card: CardRec, id: string) {
  await putOwned(card, (o) => ({ ...o, lots: (o.lots ?? []).filter((l) => l.id !== id) }))
}

export async function setCardLocation(card: CardRec, location?: string) {
  await putOwned(card, (o) => ({ ...o, location: location?.trim() || undefined }))
}

/** Mette tutte le carte possedute di un set nella stessa posizione */
export async function setSetLocation(setKey: string, location: string) {
  const now = Date.now()
  await db.owned
    .where('setKey')
    .equals(setKey)
    .filter((o) => o.total > 0)
    .modify({ location: location.trim() || undefined, updatedAt: now })
}

export const newLotId = () => Math.random().toString(36).slice(2, 9)
