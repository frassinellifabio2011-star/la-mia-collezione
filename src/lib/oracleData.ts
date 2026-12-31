// Oracolo nell'app: scarica il modello (lo prepara GitHub ogni mattina nel ramo "dati")
// e calcola la previsione delle singole carte. Il modello resta sul telefono, così funziona anche offline.
import { useEffect, useState } from 'react'
import { db, getMeta, setMeta, type CardRec, type SetRec } from '../db'
import { forecastCard, rarityClass, type Forecast, type OracleModel, type RarityClass } from './oracle'
import { fitVariant, priceFor, rawPrice, fromUs, enOf } from './value'
import { ownMomentum, type Point } from './forecast'
import { loadModel2, loadSets2, onOracle2, splitId } from './oracle2Data'
import { cardV2, type V2Info } from './oracle2Card'
import { deckShareOf } from './decks'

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

let setsAsked = false
/** Oracolo 2: modello e storico dei set che ti interessano (carte che hai, desideri) */
async function loadMine2() {
  await loadModel2()
  if (setsAsked) return
  setsAsked = true
  const keys = new Set<string>()
  await db.owned.where('game').equals('pokemon').each((o) => o.total > 0 && keys.add(o.cardKey))
  for (const w of await db.wishlist.toArray()) keys.add(w.cardKey)
  const cards = await db.cards.bulkGet([...keys])
  const ids = new Set<string>()
  for (const c of cards) if (c?.game === 'pokemon' && c.apiId) ids.add(splitId(c.apiId)?.set ?? '')
  ids.delete('')
  await loadSets2([...ids])
}

export function useOracle() {
  const [m, setM] = useState<OracleModel | undefined>(mem)
  const [, setV] = useState(0)
  useEffect(() => {
    let alive = true
    loadOracle().then((x) => alive && setM(x))
    loadMine2()
    const off = onOracle2(() => alive && setV((v) => v + 1))
    return () => {
      alive = false
      off()
    }
  }, [])
  return m
}

/** Per la scheda di una carta qualsiasi: chiede lo storico del suo set */
export function useOracle2For(apiId?: string) {
  useEffect(() => {
    const id = apiId ? splitId(apiId) : undefined
    if (id) loadModel2().then(() => loadSets2([id.set]))
  }, [apiId])
}

export interface CardOracle {
  f: Forecast
  price: number
  age: number
  cls: RarityClass
  v2?: V2Info // Oracolo 2 (storico vero): quando c'è, comanda lui
}

const DAY = 86400000

/** Previsione per una carta Pokémon (serve la rarità, la data del set e un prezzo) */
export function cardOracle(m: OracleModel | undefined, card: CardRec | undefined, set: SetRec | undefined, history?: Point[]): CardOracle | undefined {
  if (!m || !card || card.game !== 'pokemon' || !set?.releaseDate) return undefined
  const cls = rarityClass(card.rarity)
  const price = priceFor(card, fitVariant(card, 'normal'))
  // l'oracolo ha imparato sui prezzi senza lingua: i conti li fa su quelli, poi li riporta nella tua
  const base = card.manualPrice ?? (fromUs(card) ? enOf(card, fitVariant(card, 'normal')) : rawPrice(card, fitVariant(card, 'normal')))
  if (!cls || !price || !base || base < 0.5) return undefined
  const age = Math.round((Date.now() - new Date(set.releaseDate).getTime()) / DAY)
  if (age < 0) return undefined
  // con lo storico della carta, l'oracolo tiene conto anche della sua tendenza propria
  const own = history?.length && !fromUs(card) ? ownMomentum(history) : undefined
  const mk = fromUs(card) ? undefined : card.market
  const dev = mk?.avg7 && mk?.avg30 ? Math.log(mk.avg7 / mk.avg30) : undefined
  const spread = mk?.low ? Math.max(0, Math.log(base / mk.low)) : undefined
  const fb = forecastCard(m, { price: base, age, cls, own, set: set.id, name: card.name, dev, spread, learned28: learnedMem?.[card.apiId] })
  const k = price / base
  const f = k === 1 ? fb : { ...fb, curve: fb.curve.map((c) => ({ ...c, e: c.e * k, lo: c.lo * k, hi: c.hi * k })) }
  const v2 = cardV2(card.apiId, price, deckShareOf(card.apiId))
  if (!v2) return { f, price, age, cls }
  return { f: fromV2(v2, price, f), price, age, cls, v2 }
}

/** La previsione dell'Oracolo 2 nella forma usata da tutte le schermate */
function fromV2(v: V2Info, price: number, old: Forecast): Forecast {
  let minE = price
  let maxE = price
  let maxT = 0
  for (const c of v.curve) {
    if (c.e < minE) minE = c.e
    if (c.e > maxE) [maxE, maxT] = [c.e, c.t]
  }
  const end = v.curve[v.curve.length - 1].e / price - 1
  const right = v.right ? v.right[0] / v.right[1] : 0
  return {
    ...old,
    curve: v.curve,
    verdict: v.verdict === 'fermo' ? 'stabile' : v.verdict,
    // vendere o tenere segue lo stesso consiglio verificato: prima una carta poteva essere «compra» di qua e «vendi» di là
    sell: v.verdict === 'aspetta' ? 'vendi' : v.verdict === 'compra' ? 'tieni' : end <= -0.08 ? 'vendi' : maxE / price - 1 >= 0.1 && maxT >= 21 ? 'tieni' : 'stabile',
    waitDays: v.verdict === 'aspetta' ? v.targetDays : undefined,
    minPct: v.verdict === 'aspetta' ? v.target / price - 1 : minE / price - 1,
    maxPct: maxE / price - 1,
    maxDays: maxT || (v.verdict === 'compra' ? v.targetDays : undefined),
    pct90: v.verdict === 'compra' ? Math.max(end, 0.03) : end, // "compra" vuol dire almeno +3%
    confidence: right >= 0.7 ? 'alta' : right >= 0.55 ? 'media' : 'bassa',
    samples: v.right?.[1] ?? 0,
  }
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
