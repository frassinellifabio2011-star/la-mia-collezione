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
  releaseDate?: string
  logo?: string
  symbol?: string
  serieId?: string
  serieName?: string
  code?: string // sigla ufficiale (es. SVI)
  publisher?: string // per i set personalizzati (es. Tomodachi Press)
  order?: number // per ordinare l'elenco dei set
  loadedAt?: number // quando abbiamo scaricato le carte del set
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
  rarity?: string
  img?: string // immagine piccola
  imgLarge?: string
  imgAlt?: string // immagine di riserva
  prices?: Partial<Record<Variant, number>> // prezzi di mercato in €
  priceAt?: number // quando abbiamo aggiornato i prezzi
  marketUrl?: string // link diretto a Cardmarket se disponibile
  manualPrice?: number // prezzo inserito a mano (ha la precedenza)
  hasPhoto?: boolean // foto caricata dall'utente (tabella images)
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
  updatedAt: number
}

/** Pezzo unico: sketch card, alterazione o altro esemplare irripetibile */
export type UniqueKind = 'sketch' | 'alterazione' | 'altro'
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
  photos: string[] // chiavi nella tabella images (fronte, retro…)
  createdAt: number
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
  }
}

export const db = new CollefabioneDB()

export async function getMeta<T>(key: string): Promise<T | undefined> {
  return (await db.meta.get(key))?.value as T | undefined
}

export async function setMeta(key: string, value: unknown) {
  await db.meta.put({ key, value })
}
