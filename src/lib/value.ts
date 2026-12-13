import type { CardRec, CopyLot, Game, OwnedRec, Variant } from '../db'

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

/** Prezzo di una copia di quella variante (il prezzo manuale vince sempre) */
export function priceFor(card: CardRec | undefined, variant: Variant = 'normal'): number | undefined {
  if (!card) return undefined
  if (card.manualPrice != null) return card.manualPrice
  return card.prices?.[variant] ?? card.prices?.[fitVariant(card, variant)] ?? card.prices?.normal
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
    tot += (n ?? 0) * (card.manualPrice ?? pr?.price ?? priceFor(card, pr?.base ?? 'normal') ?? 0)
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
 * scontato per le condizioni. undefined = conta come una copia qualsiasi (prezzo pieno).
 * Se la carta ha un prezzo scritto da te, niente sconto.
 */
export function lotValue(card: CardRec, lot: CopyLot): number | undefined {
  if (lot.value != null) return lot.value
  if (card.manualPrice != null || condFactor(lot.cond) === 1) return undefined
  const p = priceFor(card, lot.variant)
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
