import type { CardRec, CopyLot, Game, OwnedRec, Variant } from '../db'
import { enPrice, eraOf, isWestKey, langFactor, langPrice, maybeNoIt, NOTHING, type CardLang } from './langPriceCore.ts'
import { seenNm, seenOf } from './seenCore.ts'

export const VARIANTS: Record<Game, Variant[]> = {
  pokemon: ['normal', 'reverse', 'holo'],
  magic: ['normal', 'foil'],
  custom: ['normal'],
}

export const VARIANT_LABEL: Record<Variant, string> = {
  normal: 'Normale',
  reverse: 'Reverse',
  holo: 'Holo',
  foil: 'Foil',
}

export const GAME_LABEL: Record<Game, string> = {
  pokemon: 'Pokémon',
  magic: 'Magic',
  custom: 'Le mie serie',
}

/** Le versioni che esistono davvero (es. il Charizard del set base è solo Holo) */
function realVariants(card: CardRec): Variant[] {
  const all = VARIANTS[card.game]
  const real = card.variants?.length ? all.filter((v) => card.variants!.includes(v)) : []
  return real.length ? real : all
}

/** Versioni da mostrare: quelle vere, più quelle di cui hai già copie (per non perderle) */
export function variantsOf(card: CardRec, owned?: OwnedRec): Variant[] {
  const real = realVariants(card)
  return VARIANTS[card.game].filter((v) => real.includes(v) || (owned?.qty[v] ?? 0) > 0)
}

/** La versione giusta al posto di una che non esiste (Normale → Holo, Reverse ↔ Holo) */
export function fitVariant(card: CardRec, v: Variant): Variant {
  const real = realVariants(card)
  if (real.includes(v)) return v
  // carta holo con la sua reverse: quella «normale» è la holo, non la reverse
  if (v === 'normal' && real.includes('holo')) return 'holo'
  if (v === 'holo' && real.includes('reverse')) return 'reverse'
  if (v === 'reverse' && real.includes('holo')) return 'holo'
  return real[0]
}

// ---------- lingua: ogni carta occidentale ha un prezzo italiano (stimato) e uno inglese ----------
const LANG_KEY = 'main-lang'
let mode: CardLang | 'raw' = globalThis.localStorage?.getItem?.(LANG_KEY) === 'EN' ? 'EN' : 'IT'
let plain = false // conti del 15/12/2026: inglese = listino, senza il prezzo americano (serve allo storico)
/** Lingua principale: quella dei totali, dei consigli e delle copie di cui non hai segnato la lingua */
export const mainLang = (): CardLang => (mode === 'EN' ? 'EN' : 'IT')
export const saveMainLang = (l: CardLang) => localStorage.setItem(LANG_KEY, l)
/** Fa un conto (subito, senza attese) come se la lingua principale fosse un'altra; 'raw' = i prezzi di prima, senza lingua */
export function atLang<T>(m: CardLang | 'raw', fn: () => T, noUs = false): T {
  const old = [mode, plain] as const
  mode = m
  plain = noUs
  try {
    return fn()
  } finally {
    ;[mode, plain] = old
  }
}

/** Carta Pokémon occidentale (non giapponese): ha i due prezzi */
export const isWest = (card: CardRec) => card.game === 'pokemon' && isWestKey(`pokemon:${card.apiId ?? ''}`)

/** La lingua di una copia senza lingua: la principale, ma inglese nei set forse mai usciti in italiano */
export const mainOf = (card: CardRec): CardLang => (maybeNoIt(card.apiId) ? 'EN' : mainLang())

/** Prezzo Cardmarket di partenza, senza lingua e senza prezzo manuale (per storico, medie e Oracolo) */
export const rawPrice = (card: CardRec, variant: Variant = 'normal'): number | undefined => card.prices?.[variant] ?? card.prices?.[fitVariant(card, variant)] ?? card.prices?.normal

/** Un prezzo inglese della carta portato nella lingua chiesta (o principale) */
export function inLang(card: CardRec, p: number, lang?: string): number {
  if (mode === 'raw' || !isWest(card)) return p
  return langPrice(p, (lang ?? mainOf(card)) === 'IT' ? 'IT' : 'EN')
}

/** Prezzo americano in euro di quella versione (copie inglesi Near Mint) */
export function usOf(card: CardRec, variant: Variant = 'normal'): number | undefined {
  const v = fitVariant(card, variant)
  const any = card.usd ? card.usd * 0.93 : undefined
  // il catalogo segna «normale» anche rare che esistono solo holo: vale il prezzo della carta così com'è stampata
  return card.us ? (card.us[v] ?? (v === 'reverse' ? undefined : any)) : any
}

/** Prezzo di una copia inglese Near Mint (senza contare il prezzo scritto da te) */
export function enOf(card: CardRec, variant: Variant = 'normal'): number | undefined {
  const raw = rawPrice(card, variant)
  if (raw == null || mode === 'raw' || plain || !isWest(card)) return raw
  return enPrice(raw, usOf(card, variant), card.apiId, card.priceSrc === 'tcgplayer', fitVariant(card, variant) === 'reverse')
}
/** La stessa stima senza le correzioni imparate dai prezzi visti: serve per imparare */
export function baseEn(card: CardRec, variant: Variant = 'normal'): number | undefined {
  const raw = rawPrice(card, variant)
  return raw == null || !isWest(card) ? undefined : enPrice(raw, usOf(card, variant), card.apiId, card.priceSrc === 'tcgplayer', fitVariant(card, variant) === 'reverse', NOTHING)
}
/** Il prezzo Near Mint visto da te (o ricavato dall'altra lingua), se vale ancora */
export const seenPrice = (card: CardRec, variant: Variant = 'normal', lang?: string) =>
  mode === 'raw' || plain || !isWest(card) ? undefined : seenNm(card.key, fitVariant(card, variant), (lang ?? mainOf(card)) === 'IT' ? 'IT' : 'EN')
/** Prezzo di mercato nella lingua chiesta o principale, senza contare quello scritto da te */
export function marketPrice(card: CardRec, variant: Variant = 'normal', lang?: string): number | undefined {
  const seen = seenPrice(card, variant, lang)
  if (seen) return seen.p
  const p = enOf(card, variant)
  return p == null ? undefined : inLang(card, p, lang)
}
/** Il listino Cardmarket di questa carta è pieno di copie rovinate: il prezzo inglese viene da quello americano */
export function fromUs(card: CardRec): boolean {
  if (!isWest(card) || eraOf(card.apiId) === 'new') return false
  const v = fitVariant(card, 'normal')
  const raw = rawPrice(card, v)
  const en = enOf(card, v)
  return card.priceSrc === 'tcgplayer' || (!!raw && !!en && en >= 1 && (en / raw > 1.4 || en / raw < 0.7))
}

/** Per quanto moltiplicare medie e storico della carta, per portarli nella lingua principale */
export function kOf(card: CardRec | undefined): number {
  if (!card || mode === 'raw' || !isWest(card)) return 1
  const v = fitVariant(card, 'normal')
  const raw = rawPrice(card, v)
  const en = enOf(card, v)
  return raw && en ? (en / raw) * langFactor(en, mainOf(card)) : 1
}
const times = <T extends number | undefined>(x: T, k: number) => (x == null ? x : Math.round(x * k * 100) / 100) as T
/** Medie di mercato nella lingua principale, senza il minimo (è di una lingua qualsiasi). Niente medie se il listino non è attendibile */
export function marketOf(card: CardRec): CardRec['market'] {
  const m = card.market
  if (!m || !isWest(card)) return m
  if (fromUs(card)) return undefined
  const k = kOf(card)
  return { ...m, trend: times(m.trend, k), low: undefined, avg1: times(m.avg1, k), avg7: times(m.avg7, k), avg30: times(m.avg30, k) }
}
/** Storico dei prezzi nella lingua principale (vuoto se il listino non è attendibile: salterebbe a ogni vendita di una copia rovinata) */
export function histOf(card: CardRec | undefined, pts: { d: string; p: number }[] | undefined) {
  if (card && fromUs(card)) return []
  const k = kOf(card)
  return k === 1 ? pts : pts?.map((x) => ({ d: x.d, p: times(x.p, k) }))
}

/** Prezzo di una copia di quella variante, nella lingua chiesta o in quella principale (il prezzo manuale vince sempre) */
export function priceFor(card: CardRec | undefined, variant: Variant = 'normal', lang?: string): number | undefined {
  if (!card) return undefined
  return card.manualPrice ?? marketPrice(card, variant, lang)
}

/** I due prezzi di una carta occidentale; undefined = la carta ha un prezzo solo (Magic, giapponesi, prezzo scritto da te) */
export function pairOf(card: CardRec | undefined, variant: Variant = 'normal', print?: number): { IT: number; EN: number } | undefined {
  if (!card || card.manualPrice != null || !isWest(card)) return undefined
  if (print != null) return { IT: langPrice(print, 'IT'), EN: print }
  const IT = marketPrice(card, variant, 'IT')
  const EN = marketPrice(card, variant, 'EN')
  return IT == null || EN == null ? undefined : { IT, EN }
}

/**
 * Un prezzo di mercato salvato con i conti di prima (acquisti e vendite), riportato a quelli di oggi.
 * l = lingua salvata con il prezzo, manca nei primi (prezzo unico del listino)
 */
export function restate(card: CardRec | undefined, p: number, l?: string): number {
  if (!card || card.manualPrice != null || !isWest(card)) return p
  const raw = rawPrice(card, fitVariant(card, 'normal'))
  const en = enOf(card, fitVariant(card, 'normal'))
  const now = en && inLang(card, en, l)
  if (!raw || !now) return p
  return Math.round(p * (now / (l ? langPrice(raw, l === 'IT' ? 'IT' : 'EN') : raw)) * 100) / 100
}

// ---------- prime edizioni ----------
// Cardmarket (e TCGdex) hanno un prodotto solo per la prima edizione e quella normale: il suo prezzo non è della prima
// edizione, che di solito vale di più. Controllato il 30/12/2026 su tutte le 938 prime edizioni dei set WotC.
// Finché non lo scrivi tu, il prezzo «non è disponibile» e la copia non conta nel valore.
let oldFirstEd = false
/** Fa un conto come prima del 30/12/2026, quando valevano come la carta normale (serve al grafico del valore) */
export function withOldFirstEd<T>(fn: () => T): T {
  oldFirstEd = true
  try {
    return fn()
  } finally {
    oldFirstEd = false
  }
}
const FIRST_ED_SET = /^(base[1235]|gym[12]|neo[1-4])-/
type Print = NonNullable<CardRec['prints']>[number]
export const isFirstEdPrint = (card: CardRec, p?: Print) => p?.tag === '1ª ed.' && isWest(card)
/** Copia segnata «Prima edizione» senza un valore scritto da te */
export const lotNoPrice = (card: CardRec, lot: CopyLot) =>
  !oldFirstEd && !!lot.firstEd && lot.value == null && card.manualPrice == null && isWest(card) && FIRST_ED_SET.test(card.apiId)
/** Prezzo di una stampa speciale nella lingua principale; undefined = non si sa */
export function printPrice(card: CardRec, p?: Print): number | undefined {
  if (card.manualPrice != null) return card.manualPrice
  if (!oldFirstEd && isFirstEdPrint(card, p)) return undefined
  return (p?.price != null ? inLang(card, p.price) : undefined) ?? priceFor(card, p?.base ?? 'normal')
}
/** Quante copie possedute sono prime edizioni senza prezzo */
export function noPriceCount(card: CardRec | undefined, owned: OwnedRec | undefined): number {
  if (!card || !owned || card.manualPrice != null || oldFirstEd) return 0
  let n = 0
  for (const [v, q] of Object.entries(owned.qty)) {
    let rest = q ?? 0
    for (const lot of owned.lots ?? []) {
      if (lot.variant !== v) continue
      const k = Math.min(lot.n, rest)
      rest -= k
      if (lotNoPrice(card, lot)) n += k
    }
  }
  for (const [id, q] of Object.entries(owned.prints ?? {})) if (isFirstEdPrint(card, card.prints?.find((p) => p.id === id))) n += q ?? 0
  return n
}

/** Valore di tutte le copie possedute di una carta (le copie con un valore proprio, es. gradate, contano a parte) */
export function ownedValue(card: CardRec | undefined, owned: OwnedRec | undefined): number {
  if (!card || !owned) return 0
  let tot = 0
  for (const [v, q] of Object.entries(owned.qty)) {
    let rest = q ?? 0
    for (const lot of owned.lots ?? []) {
      if (lot.variant !== v) continue
      const each = lotValue(card, lot)
      if (each == null) continue
      const n = Math.min(lot.n, rest)
      tot += n * each
      rest -= n
    }
    tot += rest * (priceFor(card, v as Variant) ?? 0)
  }
  // stampe speciali: ognuna col suo prezzo (se manca, quello della versione di partenza; le prime edizioni non contano)
  for (const [id, n] of Object.entries(owned.prints ?? {})) {
    const pr = card.prints?.find((p) => p.id === id)
    tot += (n ?? 0) * (printPrice(card, pr) ?? 0)
  }
  return tot
}

/** Valore senza sconti per le condizioni (per mostrare quanto si toglie) */
export function fullValue(card: CardRec | undefined, owned: OwnedRec | undefined): number {
  if (!card || !owned) return 0
  return ownedValue(card, { ...owned, lots: owned.lots?.map((l) => (l.value != null ? l : { ...l, cond: undefined })) })
}

export const LANGS = ['IT', 'EN', 'JP', 'DE', 'FR', 'ES', 'PT', 'KO', 'ZH']
/** Condizioni come su Cardmarket */
export const CONDS: { id: string; label: string }[] = [
  { id: 'MT', label: 'Mint' },
  { id: 'NM', label: 'Near Mint' },
  { id: 'EX', label: 'Excellent' },
  { id: 'GD', label: 'Good' },
  { id: 'LP', label: 'Light Played' },
  { id: 'PL', label: 'Played' },
  { id: 'PO', label: 'Poor' },
]
/** Sconto sul prezzo di mercato (Near Mint) per le copie rovinate; si cambia in Impostazioni */
export const COND_OFF_DEFAULT: Record<string, number> = { MT: 0, NM: 0, EX: 0.15, GD: 0.25, LP: 0.4, PL: 0.6, PO: 0.8 }
const COND_KEY = 'cond-off'
let condOff: Record<string, number> = { ...COND_OFF_DEFAULT }
try {
  condOff = { ...COND_OFF_DEFAULT, ...JSON.parse(globalThis.localStorage?.getItem(COND_KEY) ?? '{}') }
} catch {
  /* valori di partenza */
}
export const getCondOff = () => ({ ...condOff })
export function setCondOff(next: Record<string, number>) {
  condOff = { ...COND_OFF_DEFAULT, ...next }
  localStorage.setItem(COND_KEY, JSON.stringify(condOff))
  window.dispatchEvent(new Event('condoffchange'))
}
/** Quanto vale una copia in quelle condizioni rispetto a una Near Mint (1 = uguale) */
export const condFactor = (cond?: string) => 1 - Math.min(1, Math.max(0, condOff[cond ?? ''] ?? 0))

/**
 * Valore di una copia di un gruppo: il tuo valore (es. gradate) vince; altrimenti il prezzo di mercato
 * nella sua lingua, scontato per le condizioni. undefined = conta come una copia qualsiasi (prezzo pieno).
 * Se la carta ha un prezzo scritto da te, niente sconto. 0 = prima edizione senza prezzo (lotNoPrice).
 */
export function lotValue(card: CardRec, lot: CopyLot): number | undefined {
  if (lot.value != null) return lot.value
  if (card.manualPrice != null) return undefined
  if (lotNoPrice(card, lot)) return 0
  // prezzo visto proprio per quella condizione: niente sconto calcolato
  if (lot.cond && isWest(card) && mode !== 'raw' && !plain) {
    const s = seenOf(card.key, fitVariant(card, lot.variant), (lot.lang ?? mainOf(card)) === 'IT' ? 'IT' : 'EN', lot.cond)
    if (s) return s.p
  }
  const p = priceFor(card, lot.variant, lot.lang)
  if (condFactor(lot.cond) === 1 && p === priceFor(card, lot.variant)) return undefined
  return p == null ? undefined : Math.round(p * condFactor(lot.cond) * 100) / 100
}

export const GRADERS = ['PSA', 'CGC', 'BGS', 'SGC', 'Altro']

const fmt = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' })
export const euro = (n: number | undefined) => (n == null ? '—' : fmt.format(n))

export function timeAgo(ts?: number) {
  if (!ts) return 'mai'
  const min = Math.round((Date.now() - ts) / 60000)
  if (min < 1) return 'adesso'
  if (min < 60) return `${min} min fa`
  const h = Math.round(min / 60)
  if (h < 24) return `${h} h fa`
  const d = Math.round(h / 24)
  return d === 1 ? 'ieri' : `${d} giorni fa`
}
