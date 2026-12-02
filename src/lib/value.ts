import type { CardRec, Game, OwnedRec, Variant } from '../db'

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
      if (lot.variant !== v || lot.value == null) continue
      const n = Math.min(lot.n, rest)
      tot += n * lot.value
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
