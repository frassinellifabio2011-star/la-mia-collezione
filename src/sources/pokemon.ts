// Pokémon: dati in italiano da TCGdex (https://tcgdex.dev), gratuito.
// I prezzi arrivano da Cardmarket (in €) tramite TCGdex.
import type { CardRec, PrintRec, SetRec, Variant } from '../db'
import { stablePrice, type CardForLink, type CmFields, type PriceNote } from '../lib/cmCore.ts'

const API = 'https://api.tcgdex.net/v2'
const ASSETS = 'https://assets.tcgdex.net'

/** Prima il catalogo italiano; quello inglese copre set e carte che in italiano mancano */
async function get<T>(path: string, lang: 'it' | 'en' = 'it'): Promise<T> {
  const res = await fetch(`${API}/${lang}${path}`)
  if (!res.ok) throw new Error(`TCGdex: errore ${res.status}`)
  return res.json()
}
async function getOrNull<T>(path: string, lang: 'it' | 'en'): Promise<T | null> {
  const res = await fetch(`${API}/${lang}${path}`)
  if (res.status === 404) return null
  if (!res.ok) throw new Error(`TCGdex: errore ${res.status}`)
  return res.json()
}

/** Versione dell'elenco carte dei set: se sale, i set già scaricati si riscaricano una volta */
export const CARDS_V = 2 // 2: carte mancanti in italiano prese dal catalogo inglese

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
  const series = async (lang: 'it' | 'en') => {
    const list = await get<{ id: string }[]>('/series', lang)
    return Promise.all(list.filter((x) => x.id !== 'tcgp').map((x) => get<TSerie>(`/series/${encodeURIComponent(x.id)}`, lang)))
  }
  const [it, en] = await Promise.all([series('it'), series('en').catch(() => [] as TSerie[])])
  // set italiani per sigla, e nome italiano della serie
  const itSet = new Map<string, TSetBrief>()
  const itSerie = new Map<string, TSerie>()
  for (const serie of it) {
    itSerie.set(serie.id, serie)
    for (const st of serie.sets ?? []) itSet.set(st.id, st)
  }
  const out: SetRec[] = []
  const seen = new Set<string>()
  let order = 0
  const push = (serie: TSerie, st: TSetBrief, enOnly: boolean) => {
    if (isPocketSetId(st.id) || seen.has(st.id)) return
    seen.add(st.id)
    const ser = itSerie.get(serie.id) ?? serie
    out.push({
      key: `pokemon:${st.id}`,
      game: 'pokemon',
      id: st.id,
      name: st.name.trim(),
      total: st.cardCount?.total ?? 0,
      official: st.cardCount?.official,
      logo: st.logo ? `${st.logo}.webp` : undefined,
      symbol: st.symbol ? `${st.symbol}.webp` : undefined,
      serieId: serie.id,
      serieName: ser.name,
      releaseDate: ser.releaseDate ?? serie.releaseDate,
      enOnly: enOnly || undefined,
      order: order++,
    })
  }
  // l'ordine e l'elenco completo vengono dal catalogo inglese, nomi e loghi italiani dove ci sono
  for (const serie of en) {
    for (const st of serie.sets ?? []) {
      const itv = itSet.get(st.id)
      if (itv) push(serie, { ...itv, cardCount: { total: Math.max(itv.cardCount?.total ?? 0, st.cardCount?.total ?? 0), official: itv.cardCount?.official ?? st.cardCount?.official } }, false)
      else push(serie, st, true)
    }
  }
  // set che esistono solo in italiano (o catalogo inglese irraggiungibile)
  for (const serie of it) for (const st of serie.sets ?? []) push(serie, st, false)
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
  const path = `/sets/${encodeURIComponent(set.id)}`
  const [it, en] = await Promise.all([getOrNull<TSetFull>(path, 'it'), getOrNull<TSetFull>(path, 'en').catch(() => null)])
  const s = it ?? en
  if (!s) throw new Error('TCGdex: set non trovato')
  const serieId = s.serie?.id ?? en?.serie?.id ?? set.serieId ?? ''
  const itById = new Map((it?.cards ?? []).map((c) => [c.id, c]))
  // elenco completo: l'inglese, se ha più carte; ogni carta in italiano quando esiste
  const base = en && en.cards.length > (it?.cards.length ?? 0) ? en.cards : (it ?? en)!.cards
  const extra = it && base !== it.cards ? it.cards.filter((c) => !base.some((b) => b.id === c.id)) : []
  const list = [...base, ...extra]
  const cards: CardRec[] = list.map((c, idx) => {
    const itc = itById.get(c.id)
    const src = itc ?? c
    const lang = itc ? 'it' : 'en'
    return {
      key: `pokemon:${c.id}`,
      game: 'pokemon',
      setKey: set.key,
      apiId: c.id,
      num: src.localId,
      idx,
      name: src.name,
      lang: lang === 'en' ? 'en' : undefined,
      img: src.image ? `${src.image}/low.webp` : undefined,
      imgLarge: src.image ? `${src.image}/high.webp` : undefined,
      // se manca l'immagine italiana proviamo quella inglese
      imgAlt: `${ASSETS}/en/${serieId}/${s.id}/${src.localId}/low.webp`,
    }
  })
  return {
    set: {
      releaseDate: it?.releaseDate ?? en?.releaseDate ?? set.releaseDate,
      code: it?.abbreviation?.official ?? en?.abbreviation?.official,
      serieId,
      serieName: set.serieName ?? s.serie?.name,
      total: Math.max(it?.cardCount?.total ?? 0, en?.cardCount?.total ?? 0, cards.length),
      enOnly: it ? undefined : true,
      cardsV: CARDS_V,
    },
    cards,
  }
}

interface TCardFull {
  name?: string
  attacks?: { name?: string }[]
  abilities?: { name?: string }[]
  rarity?: string
  variants?: { normal?: boolean; reverse?: boolean; holo?: boolean }
  variants_detailed?: { type?: string; subtype?: string; size?: string; stamp?: string[]; variantId?: string; thirdParty?: { cardmarket?: number }; pricing?: { cardmarket?: Record<string, number | null> | null } }[]
  illustrator?: string
  pricing?: {
    cardmarket?: Record<string, number | string | null | undefined>
    tcgplayer?: Record<string, { marketPrice?: number | null; midPrice?: number | null } | string | null>
  }
}

/** Sale quando cambia il modo di calcolare i prezzi: le carte già scaricate vengono riaggiornate */
export const PRICE_V = 7 // 7: prezzo americano di ogni versione, per le carte vecchie · 6: abbinamenti Cardmarket fatti set per set, prezzo più vicino alle vendite · 3: anche le stampe speciali · 4: listino Cardmarket ufficiale, collegamenti controllati, prezzo stabile · 5: niente finta stampa "Standard"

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
    const stamps = (v.stamp ?? []).map((x) => STAMP_LABEL[x.toLowerCase()] ?? STAMP_LABEL[x.toLowerCase().replace(/-/g, ' ')] ?? `timbro ${x.replace(/-/g, ' ')}`)
    const sub = v.subtype && !['illimitato', 'unlimited'].includes(v.subtype.toLowerCase()) ? v.subtype : ''
    const big = v.size && v.size.toLowerCase() !== 'standard' ? v.size : '' // "standard" (anche minuscolo) = carta normale
    if (!stamps.length && !sub && !big) continue
    const label = cap([...stamps.filter((x) => x === '1ª edizione'), sub, ...stamps.filter((x) => x !== '1ª edizione'), big].filter(Boolean).join(' · '))
    if (seen.has(label)) continue
    seen.add(label)
    const cm = v.pricing?.cardmarket ?? undefined
    const price = cm ? stablePrice(cm).price : undefined
    const type = (v.type ?? '').toLowerCase()
    out.push({
      id: v.variantId ?? label,
      label,
      tag: stamps.includes('1ª edizione') ? '1ª ed.' : big ? big : stamps.length ? 'timbro' : sub === 'senza ombra' ? 'senza ombra' : 'variante',
      base: type.startsWith('rev') ? 'reverse' : type.startsWith('olo') || type === 'holo' ? 'holo' : 'normal',
      price,
      cm: v.thirdParty?.cardmarket,
    })
  }
  return out
}

const US_KEYS: Record<Variant | 'any', string[]> = {
  holo: ['holofoil', 'unlimited-holofoil', 'unlimitedHolofoil', '1st-edition-holofoil', '1stEditionHolofoil'],
  normal: ['normal', 'unlimited', '1st-edition', '1stEdition'],
  reverse: ['reverse-holofoil', 'reverseHolofoil'],
  foil: [],
  any: ['holofoil', 'normal', 'unlimited-holofoil', 'unlimited', 'unlimitedHolofoil', '1st-edition-holofoil', '1st-edition', '1stEditionHolofoil', 'reverse-holofoil', 'reverseHolofoil'],
}
/** Prezzo TCGplayer (USA, in dollari) di una versione, o della carta così com'è stampata */
export function usdOf(tp: NonNullable<TCardFull['pricing']>['tcgplayer'], version: Variant | 'any' = 'any'): number | undefined {
  if (!tp) return undefined
  for (const k of US_KEYS[version]) {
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

/** Rarità del catalogo inglese → come le scrive quello italiano (per Oracolo, tabelle e filtri) */
const RARITY_IT: Record<string, string> = {
  common: 'Comune',
  uncommon: 'Non comune',
  rare: 'Rara',
  'holo rare': 'Olografica Rara',
  'rare holo': 'Olografica Rara',
  'holo rare v': 'Olografica Rara V',
  'holo rare vmax': 'Olografica Rara VMAX',
  'holo rare vstar': 'Olografica Rara VSTAR',
  'double rare': 'Rara doppia',
  'ultra rare': 'Ultrarara',
  'illustration rare': 'Rara illustrazione',
  'special illustration rare': 'Rara illustrazione speciale',
  'hyper rare': 'Rara iper',
  'mega hyper rare': 'Mega Iper Raro',
  'secret rare': 'Segreto rara',
  'black white rare': 'Rara Bianco e Nero',
  'full art trainer': "Allenatore d'arte completa",
  'ace spec rare': 'rara ASSO TATTICO',
  'radiant rare': 'Rara Lucente',
  'shiny ultra rare': 'ultrarara cromatica',
  none: 'Nessuna',
}
export const rarityIt = (r?: string) => (r ? (RARITY_IT[r.toLowerCase()] ?? r) : r)

const num = (v: unknown) => (typeof v === 'number' && v > 0 ? v : undefined)

/**
 * Prezzi per versione dai campi Cardmarket (di TCGdex o del listino ufficiale):
 * il prezzo "base" è quello della carta così com'è stampata (holo se è una holo);
 * i campi "-holo" sono quelli della versione reverse
 */
export function pricesFromCm(cm: CmFields | undefined, variants: Variant[]): { prices: Partial<Record<Variant, number>>; note?: PriceNote } {
  const known = variants.length > 0
  const prices: Partial<Record<Variant, number>> = {}
  if (!cm) return { prices }
  const b = stablePrice(cm)
  const r = stablePrice(cm, true)
  const base = b.price
  const rev = r.price
  if (base && (!known || variants.includes('normal'))) prices.normal = base
  if (base && (!known || variants.includes('holo'))) prices.holo = known ? base : (rev ?? base)
  if ((rev ?? base) && (!known || variants.includes('reverse'))) prices.reverse = rev ?? base
  return { prices, note: b.note }
}

export const marketOf = (cm: CmFields | undefined) => (cm ? { trend: num(cm.trend), low: num(cm.low), avg1: num(cm.avg1), avg7: num(cm.avg7), avg30: num(cm.avg30) } : undefined)

export type PokemonDetails = Partial<CardRec> & {
  link: CardForLink // nome e attacchi in inglese, per controllare il prodotto Cardmarket
}

/** Scarica rarità e prezzi Cardmarket di una singola carta */
export async function fetchPokemonCardDetails(card: CardRec, rate = 0.92): Promise<PokemonDetails> {
  const path = `/cards/${encodeURIComponent(card.apiId)}`
  // carte che in italiano non ci sono: dettagli dal catalogo inglese.
  // Il catalogo inglese serve comunque: nomi e attacchi come li scrive Cardmarket
  const enP = getOrNull<TCardFull>(path, 'en').catch(() => null)
  const c = card.lang === 'en' ? await get<TCardFull>(path, 'en') : ((await getOrNull<TCardFull>(path, 'it')) ?? (await get<TCardFull>(path, 'en')))
  const en = (await enP) ?? c
  const link: CardForLink = { name: en.name ?? card.name, attacks: [...(en.attacks ?? []), ...(en.abilities ?? [])].map((a) => a.name ?? '').filter(Boolean) }
  const cm = c.pricing?.cardmarket ?? en.pricing?.cardmarket
  // versioni stampate davvero (vuoto = TCGdex non lo sa)
  const variants = (['normal', 'reverse', 'holo'] as const).filter((v) => c.variants?.[v])
  const { prices, note } = pricesFromCm(cm, variants)
  const tp = c.pricing?.tcgplayer ?? en.pricing?.tcgplayer
  const usd = usdOf(tp)
  const us = Object.fromEntries((variants.length ? variants : (['normal', 'reverse', 'holo'] as const)).flatMap((v) => { const x = usdOf(tp, v); return x ? [[v, Math.round(x * rate * 100) / 100]] : [] }))
  const cmId = num(cm?.idProduct)
  const extra = { rarity: rarityIt(c.rarity), variants, prints: printsOf(c.variants_detailed), cmId, usd, us: usd ? us : undefined, priceV: PRICE_V, priceAt: Date.now(), link, ...(c.illustrator ? { artist: c.illustrator } : {}) }
  if (cardmarketLooksWrong(stablePrice(cm).price, usd, rate)) {
    return { ...extra, prices: usdPrices(variants, usd!, rate), market: undefined, priceSrc: 'tcgplayer', priceNote: undefined }
  }
  return { ...extra, prices, market: marketOf(cm), priceSrc: undefined, priceNote: note }
}
