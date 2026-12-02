// Pokémon: dati in italiano da TCGdex (https://tcgdex.dev), gratuito.
// I prezzi arrivano da Cardmarket (in €) tramite TCGdex.
import type { CardRec, PrintRec, SetRec, Variant } from '../db'

const API = 'https://api.tcgdex.net/v2/it'
const ASSETS = 'https://assets.tcgdex.net'

async function get<T>(path: string): Promise<T> {
  const res = await fetch(API + path)
  if (!res.ok) throw new Error(`TCGdex: errore ${res.status}`)
  return res.json()
}

interface TSetBrief {
  id: string
  name: string
  logo?: string
  symbol?: string
  cardCount: { total: number; official: number }
}
interface TSerie {
  id: string
  name: string
  releaseDate?: string
  sets: TSetBrief[]
}

/**
 * Pokémon TCG Pocket (il gioco solo digitale): non si collezionano carte vere, le teniamo fuori.
 * Su TCGdex sono la serie "tcgp" e sono gli unici set con la sigla che comincia in maiuscolo (A1, A2b, P-A, B2…).
 */
export const isPocketSetId = (id: string) => /^[A-Z]/.test(id)

export async function fetchPokemonSets(): Promise<SetRec[]> {
  const series = await get<{ id: string }[]>('/series')
  const details = await Promise.all(series.map((s) => get<TSerie>(`/series/${encodeURIComponent(s.id)}`)))
  const out: SetRec[] = []
  let order = 0
  for (const serie of details) {
    if (serie.id === 'tcgp') continue
    for (const s of serie.sets ?? []) {
      if (isPocketSetId(s.id)) continue
      out.push({
        key: `pokemon:${s.id}`,
        game: 'pokemon',
        id: s.id,
        name: s.name.trim(),
        total: s.cardCount?.total ?? 0,
        official: s.cardCount?.official,
        logo: s.logo ? `${s.logo}.webp` : undefined,
        symbol: s.symbol ? `${s.symbol}.webp` : undefined,
        serieId: serie.id,
        serieName: serie.name,
        releaseDate: serie.releaseDate,
        order: order++,
      })
    }
  }
  return out
}

interface TSetFull {
  id: string
  name: string
  releaseDate?: string
  serie?: { id: string; name: string }
  abbreviation?: { official?: string }
  cardCount: { total: number; official: number }
  cards: { id: string; localId: string; name: string; image?: string }[]
}

export async function fetchPokemonSetCards(set: SetRec): Promise<{ set: Partial<SetRec>; cards: CardRec[] }> {
  const s = await get<TSetFull>(`/sets/${encodeURIComponent(set.id)}`)
  const serieId = s.serie?.id ?? set.serieId ?? ''
  const cards: CardRec[] = s.cards.map((c, idx) => ({
    key: `pokemon:${c.id}`,
    game: 'pokemon',
    setKey: set.key,
    apiId: c.id,
    num: c.localId,
    idx,
    name: c.name,
    img: c.image ? `${c.image}/low.webp` : undefined,
    imgLarge: c.image ? `${c.image}/high.webp` : undefined,
    // se manca l'immagine italiana proviamo quella inglese
    imgAlt: `${ASSETS}/en/${serieId}/${s.id}/${c.localId}/low.webp`,
  }))
  return {
    set: {
      releaseDate: s.releaseDate ?? set.releaseDate,
      code: s.abbreviation?.official,
      serieId,
      serieName: s.serie?.name ?? set.serieName,
      total: Math.max(s.cardCount?.total ?? 0, cards.length),
    },
    cards,
  }
}

interface TCardFull {
  rarity?: string
  variants?: { normal?: boolean; reverse?: boolean; holo?: boolean }
  variants_detailed?: { type?: string; subtype?: string; size?: string; stamp?: string[]; variantId?: string; pricing?: { cardmarket?: Record<string, number | null> | null } }[]
  illustrator?: string
  pricing?: {
    cardmarket?: Record<string, number | string | null | undefined>
    tcgplayer?: Record<string, { marketPrice?: number | null; midPrice?: number | null } | string | null>
  }
}

/** Sale quando cambia il modo di calcolare i prezzi: le carte già scaricate vengono riaggiornate */
export const PRICE_V = 3 // 3: anche le stampe speciali

const STAMP_LABEL: Record<string, string> = {
  '1a edizione': '1ª edizione',
  '1st edition': '1ª edizione',
  'pokemon-together': 'timbro Pokémon Together',
  snowflake: 'timbro fiocco di neve',
  prerelease: 'timbro prerelease',
  staff: 'timbro staff',
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** Le stampe speciali della carta: tutto quello che non è la versione normale, reverse o holo "di serie" */
export function printsOf(list: TCardFull['variants_detailed']): PrintRec[] {
  const out: PrintRec[] = []
  const seen = new Set<string>()
  for (const v of list ?? []) {
    const stamps = (v.stamp ?? []).map((x) => STAMP_LABEL[x.toLowerCase()] ?? `timbro ${x.replace(/-/g, ' ')}`)
    const sub = v.subtype && v.subtype !== 'illimitato' ? v.subtype : ''
    const big = v.size && v.size !== 'Standard' ? v.size : ''
    if (!stamps.length && !sub && !big) continue
    const label = cap([...stamps.filter((x) => x === '1ª edizione'), sub, ...stamps.filter((x) => x !== '1ª edizione'), big].filter(Boolean).join(' · '))
    if (seen.has(label)) continue
    seen.add(label)
    const cm = v.pricing?.cardmarket ?? undefined
    const price = cm ? (num(cm.trend) ?? num(cm.avg30) ?? num(cm.avg)) : undefined
    const type = (v.type ?? '').toLowerCase()
    out.push({
      id: v.variantId ?? label,
      label,
      tag: stamps.includes('1ª edizione') ? '1ª ed.' : big ? big : stamps.length ? 'timbro' : sub === 'senza ombra' ? 'senza ombra' : 'variante',
      base: type.startsWith('rev') ? 'reverse' : type.startsWith('olo') || type === 'holo' ? 'holo' : 'normal',
      price,
    })
  }
  return out
}

/** Prezzo TCGplayer (USA, in dollari) della carta così com'è stampata */
function usdOf(tp: NonNullable<TCardFull['pricing']>['tcgplayer']): number | undefined {
  if (!tp) return undefined
  for (const k of ['holofoil', 'normal', 'unlimitedHolofoil', '1stEditionHolofoil', 'reverseHolofoil']) {
    const o = tp[k]
    if (o && typeof o === 'object') {
      const v = num(o.marketPrice) ?? num(o.midPrice)
      if (v) return v
    }
  }
  return undefined
}

/**
 * Il prezzo Cardmarket è sbagliato? TCGdex a volte collega più carte dello stesso set
 * allo stesso prodotto Cardmarket (es. i tre Mega Rayquaza-ex di Dominio Delta tutti a 2 €).
 * Lo capiamo se TCGplayer dice che la carta vale molto di più (oltre 4 volte).
 */
export function cardmarketLooksWrong(eurCm: number | undefined, usd: number | undefined, rate: number) {
  if (!usd) return false
  if (!eurCm) return true
  return (usd * rate) / eurCm > 4 && usd * rate > 3
}

/** Prezzi in € presi da TCGplayer, per tutte le versioni che esistono */
export function usdPrices(variants: Variant[] | undefined, usd: number, rate: number): Partial<Record<Variant, number>> {
  const eur = Math.round(usd * rate * 100) / 100
  const vs: Variant[] = variants?.length ? variants : ['normal', 'reverse', 'holo']
  return Object.fromEntries(vs.map((v) => [v, eur]))
}

const num = (v: unknown) => (typeof v === 'number' && v > 0 ? v : undefined)

/** Scarica rarità e prezzi Cardmarket di una singola carta */
export async function fetchPokemonCardDetails(card: CardRec, rate = 0.92): Promise<Partial<CardRec>> {
  const c = await get<TCardFull>(`/cards/${encodeURIComponent(card.apiId)}`)
  const cm = c.pricing?.cardmarket
  // versioni stampate davvero (vuoto = TCGdex non lo sa)
  const variants = (['normal', 'reverse', 'holo'] as const).filter((v) => c.variants?.[v])
  const known = variants.length > 0
  const prices: Partial<Record<Variant, number>> = {}
  if (cm) {
    // su Cardmarket il prezzo "base" è quello della carta così com'è stampata (holo se è una holo);
    // i campi "-holo" sono quelli della versione reverse
    const base = num(cm.trend) ?? num(cm.avg30) ?? num(cm.avg)
    const rev = num(cm['trend-holo']) ?? num(cm['avg30-holo']) ?? num(cm['avg-holo'])
    if (base && (!known || variants.includes('normal'))) prices.normal = base
    if (base && (!known || variants.includes('holo'))) prices.holo = known ? base : (rev ?? base)
    if ((rev ?? base) && (!known || variants.includes('reverse'))) prices.reverse = rev ?? base
  }
  const usd = usdOf(c.pricing?.tcgplayer)
  const cmId = num(cm?.idProduct)
  const base = cm ? (num(cm.trend) ?? num(cm.avg30) ?? num(cm.avg)) : undefined
  if (cardmarketLooksWrong(base, usd, rate)) {
    return { rarity: c.rarity, variants, prints: printsOf(c.variants_detailed), prices: usdPrices(variants, usd!, rate), market: undefined, cmId, usd, priceSrc: 'tcgplayer', priceV: PRICE_V, priceAt: Date.now(), ...(c.illustrator ? { artist: c.illustrator } : {}) }
  }
  const market = cm ? { low: num(cm.low), avg1: num(cm.avg1), avg7: num(cm.avg7), avg30: num(cm.avg30) } : undefined
  return { rarity: c.rarity, variants, prints: printsOf(c.variants_detailed), prices, market, cmId, usd, priceSrc: undefined, priceV: PRICE_V, priceAt: Date.now(), ...(c.illustrator ? { artist: c.illustrator } : {}) }
}
