// Magic: The Gathering: dati e prezzi (€ da Cardmarket) da Scryfall, gratuito.
import type { CardRec, SetRec } from '../db'

const API = 'https://api.scryfall.com'
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function get<T>(url: string): Promise<T> {
  const res = await fetch(url, { headers: { Accept: 'application/json' } })
  if (!res.ok) throw new Error(`Scryfall: errore ${res.status}`)
  return res.json()
}

// tipi di set che non sono carte fisiche "vere" da collezionare
const EXCLUDED = new Set(['token', 'memorabilia', 'alchemy', 'minigame', 'treasure_chest', 'vanguard'])

const TYPE_LABEL: Record<string, string> = {
  core: 'Set base',
  expansion: 'Espansioni',
  masters: 'Masters',
  draft_innovation: 'Draft speciali',
  commander: 'Commander',
  funny: 'Set non ufficiali',
  promo: 'Promo',
  box: 'Box e confezioni',
  duel_deck: 'Duel Deck',
  from_the_vault: 'From the Vault',
  spellbook: 'Spellbook',
  premium_deck: 'Premium Deck',
  starter: 'Starter',
  planechase: 'Planechase',
  archenemy: 'Archenemy',
  masterpiece: 'Masterpiece',
  arsenal: 'Arsenal',
  eternal: 'Eternal',
}

interface SSet {
  code: string
  name: string
  released_at?: string
  card_count: number
  set_type: string
  digital: boolean
  icon_svg_uri?: string
}

export async function fetchMagicSets(): Promise<SetRec[]> {
  const res = await get<{ data: SSet[] }>(`${API}/sets`)
  return res.data
    .filter((s) => !s.digital && s.card_count > 0 && !EXCLUDED.has(s.set_type))
    .map((s, i) => ({
      key: `magic:${s.code}`,
      game: 'magic' as const,
      id: s.code,
      name: s.name,
      total: s.card_count,
      releaseDate: s.released_at,
      symbol: s.icon_svg_uri,
      code: s.code.toUpperCase(),
      serieId: s.set_type,
      serieName: TYPE_LABEL[s.set_type] ?? s.set_type,
      order: -i, // Scryfall li dà già dal più recente
    }))
}

interface SCard {
  id: string
  name: string
  printed_name?: string
  collector_number: string
  rarity: string
  image_uris?: { small: string; normal: string; large: string }
  card_faces?: { image_uris?: { small: string; normal: string; large: string } }[]
  prices: { eur?: string | null; eur_foil?: string | null }
  finishes?: string[] // nonfoil, foil, etched
  purchase_uris?: { cardmarket?: string }
  artist?: string
}

const RARITY: Record<string, string> = {
  common: 'Comune',
  uncommon: 'Non comune',
  rare: 'Rara',
  mythic: 'Mitica',
  special: 'Speciale',
  bonus: 'Bonus',
}

const eur = (v?: string | null) => (v ? Number(v) || undefined : undefined)

function mapCard(c: SCard, setKey: string, idx: number): CardRec {
  const imgs = c.image_uris ?? c.card_faces?.[0]?.image_uris
  return {
    key: `magic:${c.id}`,
    game: 'magic',
    setKey,
    apiId: c.id,
    num: c.collector_number,
    idx,
    name: c.printed_name ?? c.name,
    rarity: RARITY[c.rarity] ?? c.rarity,
    img: imgs?.small,
    imgLarge: imgs?.large ?? imgs?.normal,
    prices: { normal: eur(c.prices.eur), foil: eur(c.prices.eur_foil) },
    variants: [
      ...(c.finishes?.includes('nonfoil') ? (['normal'] as const) : []),
      ...(c.finishes?.some((f) => f !== 'nonfoil') ? (['foil'] as const) : []),
    ],
    priceAt: Date.now(),
    marketUrl: c.purchase_uris?.cardmarket,
    artist: c.artist,
  }
}

/** Scarica tutte le carte di un set (con prezzi già inclusi) */
export async function fetchMagicSetCards(set: SetRec): Promise<{ set: Partial<SetRec>; cards: CardRec[] }> {
  const q = encodeURIComponent(`e:${set.id}`)
  let url: string | undefined =
    `${API}/cards/search?q=${q}&unique=prints&order=set&include_extras=true&include_variations=true`
  const cards: CardRec[] = []
  while (url) {
    const page: { data: SCard[]; has_more: boolean; next_page?: string } = await get(url)
    for (const c of page.data) cards.push(mapCard(c, set.key, cards.length))
    url = page.has_more ? page.next_page : undefined
    if (url) await sleep(120) // Scryfall chiede di non esagerare con le richieste
  }
  return { set: { total: Math.max(set.total, cards.length) }, cards }
}

export async function fetchMagicCardDetails(card: CardRec): Promise<Partial<CardRec>> {
  const c = await get<SCard>(`${API}/cards/${card.apiId}`)
  const m = mapCard(c, card.setKey, card.idx)
  return { prices: m.prices, variants: m.variants, priceAt: m.priceAt, marketUrl: m.marketUrl, rarity: m.rarity }
}
