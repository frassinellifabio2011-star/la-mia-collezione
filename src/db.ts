// Database locale (IndexedDB) dell'app, gestito con Dexie.
// Tutti i dati restano sul dispositivo: niente server, niente costi.
import Dexie, { type EntityTable } from 'dexie'

export type Game = 'pokemon' | 'magic' | 'custom'
export type Variant = 'normal' | 'reverse' | 'holo' | 'foil'

/** Un set/espansione (es. "Scarlatto e Violetto" o "Cuphead") */
export interface SetRec {
  key: string // es. "pokemon:sv01", "magic:fdn", "custom:abc123"
  game: Game
  id: string
  name: string
  total: number
  official?: number // numero stampato sulle carte (es. le "198" di 025/198)
  releaseDate?: string
  logo?: string
  symbol?: string
  serieId?: string
  serieName?: string
  code?: string // sigla ufficiale (es. SVI)
  publisher?: string // per i set personalizzati (es. Tomodachi Press)
  catalogId?: string // voce del catalogo da cui è stato creato (es. "mcs-2")
  order?: number // per ordinare l'elenco dei set
  loadedAt?: number // quando abbiamo scaricato le carte del set
  cardsV?: number // versione dell'elenco carte scaricato (vedi CARDS_V)
  enOnly?: boolean // set che manca nel catalogo italiano di TCGdex (non vuol dire che in italiano non sia uscito)
  jp?: boolean // set giapponese (catalogo Pokemon Japan di TCGplayer)
  userAt?: number // ultima modifica fatta da te (set personalizzati, per la sincronizzazione)
}

/** Una stampa speciale di una carta (da TCGdex) */
export interface PrintRec {
  id: string
  label: string // es. "1ª edizione · senza ombra"
  tag: string // es. "1ª ed.", "timbro", "Jumbo"
  base?: Variant // la versione di partenza (normale, reverse, holo)
  price?: number
  cm?: number // prodotto Cardmarket di questa stampa
}

/** Una carta del catalogo */
export interface CardRec {
  key: string // es. "pokemon:sv01-010"
  game: Game
  setKey: string
  apiId: string
  num: string // numero stampato sulla carta
  idx: number // posizione nel set (per checklist e album)
  name: string
  lang?: 'en' // carta presa dal catalogo inglese perché in italiano manca
  rarity?: string
  artist?: string // illustratore (set personalizzati)
  img?: string // immagine piccola
  imgLarge?: string
  imgAlt?: string // immagine di riserva
  prices?: Partial<Record<Variant, number>> // prezzi di mercato in €
  prints?: PrintRec[] // stampe speciali (prima edizione, senza ombra, timbri, Jumbo…), ognuna col suo prezzo
  variants?: Variant[] // versioni che esistono davvero (vuoto = non si sa: le mostriamo tutte)
  priceAt?: number // quando abbiamo aggiornato i prezzi
  us?: Partial<Record<Variant, number>> // prezzo americano in euro di ogni versione (copie inglesi Near Mint)
  cmId?: number // prodotto Cardmarket della carta
  usd?: number // prezzo TCGplayer (USA) in dollari, per controllo
  priceV?: number // versione del calcolo del prezzo: se è vecchia, la carta si riscarica
  priceSrc?: 'tcgplayer' // prezzo preso da TCGplayer perché Cardmarket è collegato alla carta sbagliata
  marketUrl?: string // link diretto a Cardmarket se disponibile
  market?: { trend?: number; low?: number; avg1?: number; avg7?: number; avg30?: number } // dati Cardmarket (Pokémon)
  cmFixed?: boolean // il collegamento a Cardmarket di TCGdex era sbagliato: corretto da noi (listino ufficiale)
  cmName?: string // nome del prodotto su Cardmarket (inglese), per cercarlo
  priceNote?: 'salto' | 'poche' // salto = tendenza saltata, usata la media delle vendite; poche = poche vendite
  manualPrice?: number // prezzo inserito a mano (ha la precedenza)
  hasPhoto?: boolean // vecchie foto: chiave = chiave della carta
  photoKey?: string // foto caricata dall'utente (tabella images)
  userAt?: number // ultima modifica fatta da te (nome, prezzo manuale, foto…)
}

/** Un gruppo di copie identiche con i loro dettagli (lingua, condizioni, gradazione…) */
export interface CopyLot {
  id: string
  variant: Variant
  n: number // quante copie
  lang?: string // IT, EN, JP…
  cond?: string // MT, NM, EX…
  firstEd?: boolean
  grade?: { by: string; score: string; cert?: string } // es. PSA 10
  value?: number // valore per copia (per le gradate, ha la precedenza sul prezzo di mercato)
  location?: string
}

/** Le copie che possiedi di una carta */
export interface OwnedRec {
  cardKey: string
  setKey: string
  game: Game
  qty: Partial<Record<Variant, number>>
  total: number
  paid?: number // quanto l'hai pagata in totale
  notes?: string
  lots?: CopyLot[] // dettagli facoltativi di alcune copie
  location?: string // dove si trova (raccoglitore, scatola…)
  keep?: boolean // doppie: true = le tieni, non sono da scambiare
  prints?: Record<string, number> // copie delle stampe speciali (id della stampa → quante)
  inv?: InvInfo // la tieni come investimento
  updatedAt: number
}

/** Un investimento: quando l'hai comprato e a quanto vorresti rivenderlo */
export interface InvInfo {
  at: string // data d'acquisto (AAAA-MM-GG)
  target?: number // prezzo a cui venderla (per copia o per pezzo)
}

/** Pezzo unico: sketch card, alterazione, custom, artist proof o altro esemplare irripetibile */
export type UniqueKind = 'sketch' | 'alterazione' | 'custom' | 'artistproof' | 'sigillato' | 'altro'
export interface UniqueRec {
  key: string // "unique:abc123"
  kind: UniqueKind
  title: string // es. "Charizard – sketch a matita"
  artist?: string
  franchise?: string // es. Pokémon, Magic, Cuphead…
  baseCard?: string // per le alterazioni: carta originale
  edition?: string // es. "1/1"
  paid?: number
  value?: number // valore stimato
  acquiredAt?: string // data (AAAA-MM-GG)
  notes?: string
  qty?: number // per i sigillati: quanti ne hai (valore e prezzo sono per pezzo)
  cmId?: number // sigillato collegato al listino Cardmarket: il valore si aggiorna da solo
  cmCat?: string // tipo di prodotto su Cardmarket (Booster, Display, Elite Trainer Boxes…)
  cmExp?: number // espansione Cardmarket (per lo storico dei prezzi e l'allarme ristampa)
  tcgId?: number // stesso prodotto su TCGplayer: foto e prezzi passati americani
  tcgSet?: string // set (TCGdex) del prodotto TCGplayer
  ean?: string // codice a barre letto dalla confezione
  valueManual?: boolean // valore scritto da te: il listino non lo cambia
  priceAt?: number // quando il valore è stato preso dal listino
  inv?: InvInfo
  location?: string
  photos: string[] // chiavi nella tabella images (fronte, retro…)
  createdAt: number
  updatedAt?: number
}

/** Carta desiderata, con il prezzo a cui la compreresti */
export interface WishRec {
  key: string // = cardKey per le carte del catalogo
  cardKey: string
  setKey: string
  name: string
  num: string
  img?: string
  imgAlt?: string
  setName?: string
  targetPrice?: number
  notes?: string
  addedAt: number
  updatedAt: number
}

/** Un Blu-ray (o DVD / 4K) della collezione */
export type MovieFormat = 'bluray' | '4k' | 'dvd' | '3d'
export interface MovieRec {
  key: string // "movie:abc123"
  title: string
  ean?: string // codice a barre
  year?: string
  director?: string
  format: MovieFormat
  edition?: string // Standard, Steelbook, Limited…
  condition?: string // Sigillato, Come nuovo, Usato
  photos: string[] // copertina (e retro) nella tabella images
  wikiId?: string // pagina Wikipedia da cui abbiamo preso i dati
  location?: string
  paid?: number
  value?: number
  notes?: string
  addedAt: number
  updatedAt: number
}

/** Una spedizione in arrivo o in partenza */
export type ShipDirection = 'in' | 'out'
/** Raccoglitore fisico: in che pagina e tasca va ogni carta */
export interface BinderRec {
  key: string
  name: string
  pockets: 4 | 9 | 12 | 16 // tasche per pagina
  pages: number // pagine (facciate) disponibili
  sets: string[] // set contenuti, nell'ordine in cui li sistemi
  reserve: boolean // lascia la tasca vuota per le carte che mancano (le posizioni non cambiano)
  newPage: boolean // ogni set comincia su una pagina nuova
  color?: string // colore della copertina
  wishes?: boolean // in fondo, una sezione con la lista dei desideri
  stack?: boolean // cel a strati: 1b sopra 1a (e 1c sopra 1b) nella stessa tasca
  manual?: boolean // sistemato a mano: le carte stanno dove le metti tu (vedi slots)
  slots?: string[][] // a mano: per ogni tasca (in ordine, pagina dopo pagina) le carte, dalla più in basso (anche pezzi unici: "unique:…")
  uniques?: string[] // per set: pezzi unici in una sezione in fondo, nell'ordine scelto
  updatedAt: number
}

export interface ShipmentRec {
  key: string // "ship:abc123"
  direction: ShipDirection
  title: string // cosa contiene
  counterpart?: string // da chi / a chi
  platform?: string // Vinted, eBay, Cardmarket…
  carrier?: string // id del corriere
  tracking?: string
  cost?: number // spese di spedizione
  amount?: number // valore dell'ordine / vendita
  status: number // indice nel percorso (vedi lib/shipments)
  notes?: string
  createdAt: number
  updatedAt: number
  statusAt?: number // quando è cambiato lo stato l'ultima volta
  by?: number // in partenza: da spedire entro
}

/** Storico del prezzo di una carta: un punto al giorno */
export interface PriceHistRec {
  key: string // = chiave della carta
  points: { d: string; p: number }[]
}

export interface ImageRec {
  key: string
  blob: Blob
}

export interface MetaRec {
  key: string
  value: unknown
}

class CollefabioneDB extends Dexie {
  sets!: EntityTable<SetRec, 'key'>
  cards!: EntityTable<CardRec, 'key'>
  owned!: EntityTable<OwnedRec, 'cardKey'>
  images!: EntityTable<ImageRec, 'key'>
  uniques!: EntityTable<UniqueRec, 'key'>
  wishlist!: EntityTable<WishRec, 'key'>
  movies!: EntityTable<MovieRec, 'key'>
  shipments!: EntityTable<ShipmentRec, 'key'>
  binders!: EntityTable<BinderRec, 'key'>
  prices!: EntityTable<PriceHistRec, 'key'>
  meta!: EntityTable<MetaRec, 'key'>

  constructor() {
    super('collefabione')
    this.version(1).stores({
      sets: 'key, game',
      cards: 'key, setKey',
      owned: 'cardKey, setKey, game',
      images: 'key',
      meta: 'key',
    })
    // v2: pezzi unici (sketch card, alterazioni)
    this.version(2).stores({
      uniques: 'key, kind, createdAt',
    })
    // v3: lista dei desideri
    this.version(3).stores({
      wishlist: 'key, setKey, addedAt',
    })
    // v4: Blu-ray e spedizioni
    this.version(4).stores({
      movies: 'key, ean, addedAt',
      shipments: 'key, direction, updatedAt',
    })
    // v5: storico dei prezzi delle carte
    this.version(5).stores({
      prices: 'key',
    })
    this.version(6).stores({
      binders: 'key',
    })
  }
}

export const db = new CollefabioneDB()

export async function getMeta<T>(key: string): Promise<T | undefined> {
  return (await db.meta.get(key))?.value as T | undefined
}

export async function setMeta(key: string, value: unknown) {
  await db.meta.put({ key, value })
}

/**
 * "Lapidi": ricordano cosa hai eliminato e quando, così la sincronizzazione
 * non fa ricomparire dall'altro dispositivo un oggetto che hai cancellato.
 */
export async function addTombstones(keys: string[]) {
  if (!keys.length) return
  const t = (await getMeta<Record<string, number>>('tombstones')) ?? {}
  const now = Date.now()
  for (const k of keys) t[k] = now
  await setMeta('tombstones', t)
}
