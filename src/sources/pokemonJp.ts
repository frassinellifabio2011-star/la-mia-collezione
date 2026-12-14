// Pokémon giapponesi: catalogo "Pokemon Japan" di TCGplayer, preparato ogni notte da scripts/oriente.mjs
// nel ramo "dati" (oriente/). Nomi in inglese come sul catalogo americano, prezzi di mercato in dollari.
import { getMeta, setMeta, type CardRec, type SetRec, type Variant } from '../db'
import { PRICE_V } from './pokemon'

const BASE = 'https://raw.githubusercontent.com/frassinellifabio2011-star/la-mia-collezione/dati/oriente'
const IMG = 'https://tcgplayer-cdn.tcgplayer.com/product'

/** Set giapponese: id "jp-<gruppo TCGplayer>" (minuscolo, così non si confonde con i set di Pokémon TCG Pocket) */
export const isJpSetId = (id: string) => id.startsWith('jp-')

type IdxRow = [gid: number, name: string, code: string, date: string, cards: number, official: number]
type CardRow = [pid: number, name: string, num: string, rarity: string, type: string, prices: { n?: number; h?: number; r?: number; f?: number }]

/** Epoca del set dalla data di uscita in Giappone (le sigle giapponesi non sono regolari) */
const ERAS: [from: string, id: string, name: string][] = [
  ['2025-08-01', 'jp-m', 'Giappone · Mega Evoluzione'],
  ['2022-12-01', 'jp-sv', 'Giappone · Scarlatto e Violetto'],
  ['2019-11-29', 'jp-s', 'Giappone · Spada e Scudo'],
  ['2016-11-18', 'jp-sm', 'Giappone · Sole e Luna'],
  ['2013-12-06', 'jp-xy', 'Giappone · XY'],
  ['2010-09-18', 'jp-bw', 'Giappone · Nero e Bianco'],
  ['0000', 'jp-old', 'Giappone · Epoche precedenti'],
]
export function jpSerie(date: string): [id: string, name: string] {
  const e = ERAS.find((x) => (date || '0000') >= x[0])!
  return [e[1], e[2]]
}

export async function fetchJpSets(): Promise<SetRec[]> {
  const res = await fetch(`${BASE}/idx.json`, { cache: 'no-cache' })
  if (!res.ok) throw new Error(`Carte giapponesi: errore ${res.status}`)
  const idx = (await res.json()) as { jp: IdxRow[] }
  // dal più vecchio al più nuovo: l'ordine sale con la data, come per i set occidentali
  const rows = [...idx.jp].sort((a, b) => a[3].localeCompare(b[3]))
  return rows.map(([gid, name, code, date, cards, official], i) => {
    const [serieId, serieName] = jpSerie(date)
    return {
      key: `pokemon:jp-${gid}`,
      game: 'pokemon',
      id: `jp-${gid}`,
      name,
      total: cards,
      official,
      code: code || undefined,
      releaseDate: date || undefined,
      serieId,
      serieName,
      jp: true,
      order: i,
    }
  })
}

const rowsMem = new Map<string, Promise<CardRow[]>>()
function setRows(id: string) {
  if (!rowsMem.has(id)) {
    const p = fetch(`${BASE}/jp/${encodeURIComponent(id.slice(3))}.json`, { cache: 'no-cache' }).then((r) => {
      if (!r.ok) throw new Error(`Carte giapponesi: errore ${r.status}`)
      return r.json() as Promise<CardRow[]>
    })
    p.catch(() => rowsMem.delete(id))
    rowsMem.set(id, p)
  }
  return rowsMem.get(id)!
}

/** Rarità giapponesi con il nome italiano equivalente (come le carte occidentali: stesse classi per Oracolo e filtri) */
const RAR: Record<string, string> = {
  common: 'Comune',
  uncommon: 'Non comune',
  rare: 'Rara',
  'holo rare': 'Olografica Rara',
  'double rare': 'Rara doppia',
  'triple rare': 'Rara doppia',
  'super rare': 'Ultrarara',
  'super rare holo': 'Ultrarara',
  'art rare': 'Rara illustrazione',
  'character rare': 'Rara illustrazione',
  'special art rare': 'Rara illustrazione speciale',
  'character super rare': 'Rara illustrazione speciale',
  'ultra rare': 'Rara iper',
  'hyper rare': 'Rara iper',
  'mega ultra rare': 'Rara iper',
  'shiny rare': 'Rara lucente',
  'shiny secret rare': 'Rara lucente',
  'ace rare': 'rara ASSO TATTICO',
  'black white rare': 'Rara Bianco e Nero',
  'mega attack rare': 'Mega Attack Rare',
  'futuristic rare': 'Futuristic Rare',
}
export const jpRarity = (r?: string) => (!r || r === 'None' ? undefined : (RAR[r.toLowerCase()] ?? r))

/** Prezzi in euro di ogni versione, dal prezzo americano in dollari */
function jpPrices(pr: CardRow[5], rate: number) {
  const eur = (v?: number) => (v == null ? undefined : Math.round(v * rate * 100) / 100)
  const prices: Partial<Record<Variant, number>> = {}
  if (pr.n != null) prices.normal = eur(pr.n)
  if (pr.h != null) prices.holo = eur(pr.h)
  if (pr.r != null) prices.reverse = eur(pr.r)
  if (pr.f != null && !Object.keys(prices).length) prices.holo = eur(pr.f)
  const variants = Object.keys(prices) as Variant[]
  const usd = pr.h ?? pr.n ?? pr.f ?? pr.r
  return { prices, variants: variants.length ? variants : undefined, usd }
}

function toCard(set: { key: string; id: string }, row: CardRow, idx: number, rate: number): CardRec {
  const [pid, name, num, rarity, , pr] = row
  const { prices, variants, usd } = jpPrices(pr, rate)
  return {
    key: `pokemon:${set.id}-${pid}`,
    game: 'pokemon',
    setKey: set.key,
    apiId: `${set.id}-${pid}`,
    num: num.split('/')[0],
    idx,
    name,
    rarity: jpRarity(rarity),
    img: `${IMG}/${pid}_200w.jpg`,
    imgLarge: `${IMG}/${pid}_in_1000x1000.jpg`,
    imgAlt: `${IMG}/${pid}_400w.jpg`,
    prices,
    variants,
    usd,
    priceSrc: 'tcgplayer',
    priceAt: Date.now(),
    priceV: PRICE_V,
    marketUrl: `https://www.tcgplayer.com/product/${pid}`,
  }
}

export async function fetchJpSetCards(set: SetRec, rate: number): Promise<{ set: Partial<SetRec>; cards: CardRec[] }> {
  const rows = await setRows(set.id)
  return { set: { total: rows.length, jp: true }, cards: rows.map((r, i) => toCard(set, r, i, rate)) }
}

/** Prezzo di oggi di una carta giapponese (dal file del suo set) */
export async function fetchJpCardDetails(card: CardRec, rate: number): Promise<Partial<CardRec>> {
  const setId = card.setKey.slice('pokemon:'.length)
  const pid = Number(card.apiId.slice(setId.length + 1))
  const row = (await setRows(setId)).find((r) => r[0] === pid)
  if (!row) return { priceAt: Date.now() }
  const { prices, variants, usd } = jpPrices(row[5], rate)
  return { prices, variants, usd, rarity: jpRarity(row[3]), priceSrc: 'tcgplayer', priceAt: Date.now(), priceV: PRICE_V }
}

/** Indice dei nomi di tutte le carte giapponesi, per la ricerca (una volta al giorno, poi offline) */
export interface JpFind {
  n: string[]
  c: [gid: number, pid: number, name: number, num: string][]
}
let findMem: Promise<JpFind | undefined> | undefined
export function jpFindIndex(): Promise<JpFind | undefined> {
  findMem ??= (async () => {
    const saved = await getMeta<{ at: number; d: JpFind }>('jp:cerca')
    if (saved && (Date.now() - saved.at < 86400000 || !navigator.onLine)) return saved.d
    try {
      const r = await fetch(`${BASE}/cerca.json`, { cache: 'no-cache' })
      if (r.ok) {
        const d = (await r.json()) as JpFind
        if (Array.isArray(d?.c)) {
          await setMeta('jp:cerca', { at: Date.now(), d })
          return d
        }
      }
    } catch {
      /* offline: va bene quello salvato */
    }
    return saved?.d
  })()
  findMem.then((d) => d || (findMem = undefined))
  return findMem
}
export const jpImg = (pid: number, big = false) => `${IMG}/${pid}_${big ? '400w' : '200w'}.jpg`
