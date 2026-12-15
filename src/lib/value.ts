import type { CardRec, CopyLot, Game, OwnedRec, Variant } from '../db'
import { isWestKey, langFactor, langPrice, type CardLang } from './langPriceCore.ts'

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
  if (v === 'holo' && real.includes('reverse')) return 'reverse'
  if (v === 'reverse' && real.includes('holo')) return 'holo'
  return real[0]
}

// ---------- lingua: ogni carta occidentale ha un prezzo italiano (stimato) e uno inglese ----------
const LANG_KEY = 'main-lang'
let mode: CardLang | 'raw' = globalThis.localStorage?.getItem?.(LANG_KEY) === 'EN' ? 'EN' : 'IT'
/** Lingua principale: quella dei totali, dei consigli e delle copie di cui non hai segnato la lingua */
export const mainLang = (): CardLang => (mode === 'EN' ? 'EN' : 'IT')
export const saveMainLang = (l: CardLang) => localStorage.setItem(LANG_KEY, l)
/** Fa un conto (subito, senza attese) come se la lingua principale fosse un'altra; 'raw' = i prezzi di prima, senza lingua */
export function atLang<T>(m: CardLang | 'raw', fn: () => T): T {
  const old = mode
  mode = m
  try {
    return fn()
  } finally {
    mode = old
  }
}

/** Carta Pokémon occidentale (non giapponese): ha i due prezzi */
export const isWest = (card: CardRec) => card.game === 'pokemon' && isWestKey(`pokemon:${card.apiId ?? ''}`)

/** Un prezzo Cardmarket della carta nella lingua chiesta (o principale). Le carte uscite solo in inglese restano inglesi */
export function inLang(card: CardRec, p: number, lang?: string): number {
  if (mode === 'raw' || !isWest(card) || card.lang === 'en') return p
  return langPrice(p, (lang ?? mode) === 'IT' ? 'IT' : 'EN')
}

/** Prezzo Cardmarket di partenza, senza lingua e senza prezzo manuale (per storico, medie e Oracolo) */
export const rawPrice = (card: CardRec, variant: Variant = 'normal'): number | undefined => card.prices?.[variant] ?? card.prices?.[fitVariant(card, variant)] ?? card.prices?.normal

/** Per quanto moltiplicare medie e storico della carta, per portarli nella lingua principale */
export function kOf(card: CardRec | undefined): number {
  const p = card && rawPrice(card, fitVariant(card, 'normal'))
  return !p || mode === 'raw' || !isWest(card) || card.lang === 'en' ? 1 : langFactor(p, mode)
}
const times = <T extends number | undefined>(x: T, k: number) => (x == null ? x : Math.round(x * k * 100) / 100) as T
/** Medie di mercato nella lingua principale. Il minimo c'è solo dove il prezzo non è stimato: quello di Cardmarket è di una lingua qualsiasi */
export function marketOf(card: CardRec): CardRec['market'] {
  const m = card.market
  if (!m || !isWest(card)) return m
  const k = kOf(card)
  return { ...m, trend: times(m.trend, k), low: undefined, avg1: times(m.avg1, k), avg7: times(m.avg7, k), avg30: times(m.avg30, k) }
}
/** Storico dei prezzi nella lingua principale */
export function histOf(card: CardRec | undefined, pts: { d: string; p: number }[] | undefined) {
  const k = kOf(card)
  return k === 1 ? pts : pts?.map((x) => ({ d: x.d, p: times(x.p, k) }))
}

/** Prezzo di una copia di quella variante, nella lingua chiesta o in quella principale (il prezzo manuale vince sempre) */
export function priceFor(card: CardRec | undefined, variant: Variant = 'normal', lang?: string): number | undefined {
  if (!card) return undefined
  if (card.manualPrice != null) return card.manualPrice
  const p = rawPrice(card, variant)
  return p == null ? undefined : inLang(card, p, lang)
}

/** I due prezzi di una carta occidentale; undefined = la carta ha un prezzo solo (Magic, giapponesi, prezzo scritto da te) */
export function pairOf(card: CardRec | undefined, variant: Variant = 'normal', raw = card && rawPrice(card, variant)): { IT?: number; EN?: number } | undefined {
  if (!card || raw == null || card.manualPrice != null || !isWest(card)) return undefined
  return card.lang === 'en' ? { EN: raw } : { IT: langPrice(raw, 'IT'), EN: raw }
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
  // stampe speciali: ognuna col suo prezzo (se manca, quello della versione di partenza)
  for (const [id, n] of Object.entries(owned.prints ?? {})) {
    const pr = card.prints?.find((p) => p.id === id)
    tot += (n ?? 0) * (card.manualPrice ?? (pr?.price != null ? inLang(card, pr.price) : undefined) ?? priceFor(card, pr?.base ?? 'normal') ?? 0)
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
 * Se la carta ha un prezzo scritto da te, niente sconto.
 */
export function lotValue(card: CardRec, lot: CopyLot): number | undefined {
  if (lot.value != null) return lot.value
  if (card.manualPrice != null) return undefined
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
