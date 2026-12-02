// Oracolo nell'app: scarica il modello (lo prepara GitHub ogni mattina nel ramo "dati")
// e calcola la previsione delle singole carte. Il modello resta sul telefono, così funziona anche offline.
import { useEffect, useState } from 'react'
import { db, getMeta, setMeta, type CardRec, type SetRec } from '../db'
import { forecastCard, rarityClass, type Forecast, type OracleModel, type RarityClass } from './oracle'
import { fitVariant, priceFor } from './value'
import { ownMomentum, type Point } from './forecast'

const URL = 'https://raw.githubusercontent.com/frassinellifabio2011-star/la-mia-collezione/dati/oracolo/modello.json'
// previsioni del modello che impara per le singole carte (solo quando è acceso)
const LEARNED_URL = 'https://raw.githubusercontent.com/frassinellifabio2011-star/la-mia-collezione/dati/oracolo/ultime.json'
let learnedMem: Record<string, number> | undefined
const KEY = 'oracle'
const FRESH = 6 * 3600 * 1000

let mem: OracleModel | undefined
let loading: Promise<OracleModel | undefined> | undefined

export async function loadOracle(): Promise<OracleModel | undefined> {
  if (loading) return loading
  loading = (async () => {
    const saved = await getMeta<{ at: number; m: OracleModel; learned?: Record<string, number> }>(KEY)
    if (saved?.m) mem = saved.m
    if (saved?.learned) learnedMem = saved.learned
    if (navigator.onLine && (!saved || Date.now() - saved.at > FRESH)) {
      try {
        const res = await fetch(URL, { cache: 'no-cache' })
        const m = (await res.json()) as OracleModel
        if (m?.v === 2 && Array.isArray(m.all)) {
          mem = m
          let learned: Record<string, number> | undefined
          if (m.learned && m.learned.weight > 0) learned = await (await fetch(LEARNED_URL, { cache: 'no-cache' })).json().catch(() => undefined)
          learnedMem = learned
          await setMeta(KEY, { at: Date.now(), m, learned })
        }
      } catch {
        /* offline: va bene il modello salvato */
      }
    }
    return mem
  })()
  const m = await loading
  loading = undefined
  return m
}

export function useOracle() {
  const [m, setM] = useState<OracleModel | undefined>(mem)
  useEffect(() => {
    let alive = true
    loadOracle().then((x) => alive && setM(x))
    return () => {
      alive = false
    }
  }, [])
  return m
}

export interface CardOracle {
  f: Forecast
  price: number
  age: number
  cls: RarityClass
}

const DAY = 86400000

/** Previsione per una carta Pokémon (serve la rarità, la data del set e un prezzo) */
export function cardOracle(m: OracleModel | undefined, card: CardRec | undefined, set: SetRec | undefined, history?: Point[]): CardOracle | undefined {
  if (!m || !card || card.game !== 'pokemon' || !set?.releaseDate) return undefined
  const cls = rarityClass(card.rarity)
  const price = priceFor(card, fitVariant(card, 'normal'))
  if (!cls || !price || price < 0.5) return undefined
  const age = Math.round((Date.now() - new Date(set.releaseDate).getTime()) / DAY)
  if (age < 0) return undefined
  // con lo storico della carta, l'oracolo tiene conto anche della sua tendenza propria
  const own = history?.length ? ownMomentum(history) : undefined
  const mk = card.market
  const dev = mk?.avg7 && mk?.avg30 ? Math.log(mk.avg7 / mk.avg30) : undefined
  const spread = mk?.low && price ? Math.max(0, Math.log(price / mk.low)) : undefined
  return { f: forecastCard(m, { price, age, cls, own, set: set.id, name: card.name, dev, spread, learned28: learnedMem?.[card.apiId] }), price, age, cls }
}

/** Data tra N giorni, a parole ("metà gennaio", "fine marzo") */
export function whenIn(days: number) {
  const d = new Date(Date.now() + days * DAY)
  const part = d.getDate() <= 10 ? 'inizio' : d.getDate() <= 20 ? 'metà' : 'fine'
  return `${part} ${d.toLocaleDateString('it-IT', { month: 'long' })}`
}

/** Prezzi veri degli ultimi 30 giorni (storico salvato sul telefono) */
export async function recentPrices(cardKey: string) {
  const h = await db.prices.get(cardKey)
  const since = new Date(Date.now() - 30 * DAY).toLocaleDateString('sv-SE')
  return (h?.points ?? []).filter((p) => p.d >= since)
}
