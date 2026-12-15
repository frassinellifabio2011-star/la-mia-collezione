// Collezioni a tema: carte scelte per nome ("tutti i Charizard") o per illustratore, attraverso tutti i set.
// Le carte del tema vengono da TCGdex (Pokémon, in italiano) e restano salvate sul telefono; si aggiornano ogni settimana.
import { usdOf } from '../sources/pokemon'
import { enPrice, langPrice, maybeNoIt } from './langPriceCore'
import { fitVariant, mainLang, marketPrice } from './value'
import { db, getMeta, setMeta, type CardRec } from '../db'
import { deleteExtra, listExtras, putExtra } from './extras'
import { parseQuery, scoreText } from './fuzzy'
import { isPocketSetId } from '../sources/pokemon'

export type ThemeKind = 'nome' | 'illustratore'
export interface Theme {
  id: string
  title: string
  kind: ThemeKind
  terms: string[] // nomi (anche più di uno: "Eevee, Vaporeon, Jolteon") o l'illustratore
  createdAt: number
}
export interface ThemeCard {
  id: string // id TCGdex, es. "sv03.5-006"
  localId: string
  name: string
  image?: string
}

const API = 'https://api.tcgdex.net/v2/it'
const WEEK = 7 * 86400000
const PRICE_TTL = 3 * 86400000
const uid = () => Math.random().toString(36).slice(2, 10)

export const cardKeyOf = (c: ThemeCard) => `pokemon:${c.id}`
export const setIdOf = (c: ThemeCard) => c.id.slice(0, c.id.length - c.localId.length - 1)

/** I temi (sincronizzati tra telefono e PC: un record "x:theme:…" per tema) */
export async function loadThemes(): Promise<Theme[]> {
  return (await listExtras<Theme>('x:theme:')).map((x) => x.v)
}
export async function saveTheme(t: Omit<Theme, 'id' | 'createdAt'> & { id?: string }) {
  const all = await loadThemes()
  const rec: Theme = { ...t, id: t.id ?? uid(), createdAt: all.find((x) => x.id === t.id)?.createdAt ?? Date.now() }
  await putExtra(`x:theme:${rec.id}`, rec)
  await setMeta(`theme:${rec.id}`, undefined)
  return rec
}
export async function deleteTheme(id: string) {
  await deleteExtra(`x:theme:${id}`)
  await setMeta(`theme:${id}`, undefined)
}

/** Le carte del tema (dalla memoria del telefono, aggiornate da TCGdex al massimo ogni settimana) */
export async function themeCards(t: Theme, force = false): Promise<ThemeCard[]> {
  const saved = await getMeta<{ at: number; cards: ThemeCard[] }>(`theme:${t.id}`)
  if (saved && !force && (Date.now() - saved.at < WEEK || !navigator.onLine)) return saved.cards.filter((c) => !isPocketSetId(setIdOf(c)))
  try {
    const out = new Map<string, ThemeCard>()
    for (const term of t.terms) {
      if (t.kind === 'illustratore') {
        const r = await fetch(`${API}/illustrators/${encodeURIComponent(term)}`)
        if (r.ok) for (const c of ((await r.json()).cards ?? []) as ThemeCard[]) out.set(c.id, c)
      } else {
        const r = await fetch(`${API}/cards?name=${encodeURIComponent(term)}`)
        if (!r.ok) continue
        // il nome deve contenere la parola cercata (TCGdex a volte è largo)
        const q = parseQuery(term)
        for (const c of (await r.json()) as ThemeCard[]) if (scoreText(q, c.name) > 0) out.set(c.id, c)
      }
    }
    // niente carte di Pokémon TCG Pocket (solo digitale), anche per gli illustratori
    const cards = [...out.values()].filter((c) => !isPocketSetId(setIdOf(c)))
    await setMeta(`theme:${t.id}`, { at: Date.now(), cards })
    return cards
  } catch {
    return saved?.cards ?? []
  }
}

type PriceCache = Record<string, { p?: number; at: number }>
let priceCache: PriceCache | undefined
async function prices() {
  priceCache ??= (await getMeta<PriceCache>('themePrices2')) ?? {}
  return priceCache
}

/** Prezzo di una carta del tema: dal catalogo se c'è, altrimenti da TCGdex (salvato per 3 giorni) */
export async function themePrice(c: ThemeCard, card?: CardRec): Promise<number | undefined> {
  if (card?.manualPrice != null) return card.manualPrice
  const known = card && marketPrice(card, fitVariant(card, 'normal'))
  if (known != null) return known
  const it = (p?: number) => (p == null ? p : langPrice(p, maybeNoIt(c.id) ? 'EN' : mainLang()))
  const cache = await prices()
  const hit = cache[c.id]
  if (hit && Date.now() - hit.at < PRICE_TTL) return it(hit.p)
  try {
    const r = await fetch(`${API}/cards/${encodeURIComponent(c.id)}`)
    const pr = r.ok ? (await r.json()).pricing : undefined
    const cm = pr?.cardmarket
    const raw = [cm?.trend, cm?.avg30, cm?.avg].find((x) => typeof x === 'number' && x > 0)
    const usd = usdOf(pr?.tcgplayer)
    const p = raw && enPrice(raw, usd && usd * 0.93, c.id)
    cache[c.id] = { p, at: Date.now() }
    return it(p)
  } catch {
    return it(hit?.p)
  }
}
export async function flushPrices() {
  if (priceCache) await setMeta('themePrices2', priceCache)
}

/** Quante carte del tema hai (per la lista dei temi) */
export async function themeProgress(t: Theme) {
  const saved = await getMeta<{ at: number; cards: ThemeCard[] }>(`theme:${t.id}`)
  const cards = (saved?.cards ?? []).filter((c) => !isPocketSetId(setIdOf(c)))
  const owned = await db.owned.bulkGet(cards.map(cardKeyOf))
  return { total: cards.length, have: owned.filter((o) => (o?.total ?? 0) > 0).length, loaded: !!saved }
}
