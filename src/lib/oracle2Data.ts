// Oracolo 2 nell'app: scarica il modello e, set per set, lo storico settimanale con le previsioni già pronte
// (le prepara GitHub ogni mattina nel ramo "dati"). Tutto resta sul telefono, così funziona anche offline.
import { getMeta, setMeta } from '../db'
import { cls2, HORIZONS, numKey, type Cls2, type Model2, type Pred2 } from './oracle2'

const BASE = 'https://raw.githubusercontent.com/frassinellifabio2011-star/la-mia-collezione/dati/storico'
const FRESH = 12 * 3600 * 1000

export interface SetHist {
  d: string[] // settimane (domeniche)
  r: Record<string, string> // rarità TCGplayer
  c: Record<string, (number | null)[]> // prezzi in dollari, allineati alle settimane
  f?: Record<string, [number, number, number, number[], (number | null)?, (number | null)?]> // previsione a 4/8/13 settimane, motivi, probabilità che comprare (e aspettare) oggi sia giusto
  at?: string
  v?: number // 2 = con il segnale "aspetta"
}

let model: Model2 | undefined
const sets = new Map<string, SetHist | null>()
const listeners = new Set<() => void>()
let version = 0
const changed = () => {
  version++
  for (const l of listeners) l()
}
export const onOracle2 = (fn: () => void) => {
  listeners.add(fn)
  return () => listeners.delete(fn)
}
export const oracle2Version = () => version
export const getModel2 = () => model
/** Lo storico settimanale di un set già caricato */
export const rawSet2 = (id: string) => sets.get(id) ?? undefined

let loadingModel: Promise<void> | undefined
export function loadModel2() {
  loadingModel ??= (async () => {
    const saved = await getMeta<{ at: number; m: Model2 }>('oracle2')
    if (saved?.m) {
      model = saved.m
      changed()
    }
    if (navigator.onLine && (!saved || !saved.m?.advice || Date.now() - saved.at > FRESH)) {
      try {
        const m = (await (await fetch(`${BASE}/modello.json`, { cache: 'no-cache' })).json()) as Model2
        if (m?.v === 3 && m.h) {
          model = m
          await setMeta('oracle2', { at: Date.now(), m })
          changed()
        }
      } catch {
        /* offline: va bene quello salvato */
      }
    }
  })()
  return loadingModel
}

const pending = new Map<string, Promise<void>>()
/** Carica lo storico di alcuni set (dalla memoria del telefono, poi da internet se è vecchio) */
export function loadSets2(ids: string[]) {
  return Promise.all(
    [...new Set(ids)].map((id) => {
      if (sets.has(id) && sets.get(id) !== undefined) return pending.get(id) ?? Promise.resolve()
      if (pending.has(id)) return pending.get(id)!
      const p = (async () => {
        const saved = await getMeta<{ at: number; s: SetHist | null }>(`o2:${id}`)
        if (saved) {
          lastYearMem.delete(id)
          sets.set(id, saved.s)
          changed()
        }
        if (navigator.onLine && (!saved || (saved.s && saved.s.v !== 2) || Date.now() - saved.at > FRESH)) {
          try {
            const r = await fetch(`${BASE}/set/${encodeURIComponent(id)}.json`, { cache: 'no-cache' })
            const s = r.ok ? ((await r.json()) as SetHist) : null
            if (r.ok || r.status === 404) {
              lastYearMem.delete(id)
              sets.set(id, s)
              await setMeta(`o2:${id}`, { at: Date.now(), s })
              changed()
            }
          } catch {
            /* offline */
          }
        }
      })()
      pending.set(id, p)
      return p
    }),
  )
}

/** Set e numero di una carta Pokémon a partire dall'id TCGdex ("sv03.5-006" → "sv03.5", "6") */
export function splitId(apiId: string) {
  const i = apiId.lastIndexOf('-')
  return i > 0 ? { set: apiId.slice(0, i), num: numKey(apiId.slice(i + 1)) } : undefined
}

export interface CardHist2 {
  model: Model2
  weeks: string[]
  usd: (number | null)[]
  pred: Pred2
  why: [feature: number, weight: number][]
  cls: Cls2
  rarity?: string
  setId: string
  rankIn?: number // quota di carte del set (con un prezzo) più care di questa: 0 = la più cara
  buy?: number // probabilità che comprare oggi sia giusto (solo per le carte dove il segnale funziona)
  wait?: number // probabilità che aspettare sia giusto (costerà almeno il 5% in meno)
  lastYear?: number // come si è mosso il set nello stesso periodo dell'anno scorso (13 settimane)
}

const lastYearMem = new Map<string, number | undefined>()
function lastYearOf(id: string, s: SetHist) {
  if (lastYearMem.has(id)) return lastYearMem.get(id)
  const t0 = Date.now() - 364 * 86400000
  const i = s.d.findIndex((d) => new Date(d).getTime() >= t0)
  let out: number | undefined
  if (i >= 0 && i + 13 < s.d.length) {
    const xs: number[] = []
    for (const arr of Object.values(s.c)) {
      const a = arr[i]
      const b = arr[i + 13]
      if (a && b && a >= 1) xs.push(Math.log(b / a))
    }
    xs.sort((x, y) => x - y)
    if (xs.length >= 8) out = xs[xs.length >> 1]
  }
  lastYearMem.set(id, out)
  return out
}

/** Storico e previsione di una carta, se il suo set è già caricato */
export function cardHist2(apiId: string): CardHist2 | undefined {
  const id = splitId(apiId)
  if (!model || !id) return undefined
  const s = sets.get(id.set)
  if (!s) return undefined
  const key = Object.keys(s.c).find((k) => numKey(k) === id.num)
  const f = s.f?.[id.num]
  if (!key || !f) return undefined
  const why: [number, number][] = []
  for (let i = 0; i + 1 < f[3].length; i += 2) why.push([f[3][i], f[3][i + 1]])
  const r = s.r[key]
  // posto della carta nel set, con gli ultimi prezzi (stesse regole del conto sul passato: carte da almeno 1 $)
  const lastOf = (arr: (number | null)[]) => arr[arr.length - 1]
  const now = lastOf(s.c[key])
  let rankIn: number | undefined
  if (now && now >= 1) {
    let priced = 0
    let above = 0
    for (const arr of Object.values(s.c)) {
      const v = lastOf(arr)
      if (v && v >= 1) {
        priced++
        if (v > now) above++
      }
    }
    rankIn = above / Math.max(1, priced)
  }
  return { model, weeks: s.d, usd: s.c[key], pred: [f[0], f[1], f[2]], why, cls: cls2(r), rarity: r, setId: id.set, rankIn, buy: typeof f[4] === 'number' ? f[4] : undefined, wait: typeof f[5] === 'number' ? f[5] : undefined, lastYear: lastYearOf(id.set, s) }
}

export const HORIZON_DAYS = HORIZONS.map((h) => h * 7)

/** "Da comprare ora": le carte più probabili di tutti i set (le prepara GitHub ogni notte) */
export interface BuyList {
  at: string
  thr?: number
  tot: number // carte sopra la soglia (sopra 5 $)
  list: [apiId: string, name: string, setName: string, image: string, p: number, usd: number, p13: number, why: string, eur: number | null][]
}
let buyList: BuyList | undefined
let loadingBuy: Promise<BuyList | undefined> | undefined
export function loadBuyList() {
  loadingBuy ??= (async () => {
    const saved = await getMeta<{ at: number; b: BuyList }>('o2:compra')
    if (saved?.b) buyList = saved.b
    if (navigator.onLine && (!saved || Date.now() - saved.at > FRESH)) {
      try {
        const r = await fetch(`${BASE}/compra.json`, { cache: 'no-cache' })
        if (r.ok) {
          const b = (await r.json()) as BuyList
          if (Array.isArray(b?.list)) {
            buyList = b
            await setMeta('o2:compra', { at: Date.now(), b })
          }
        }
      } catch {
        /* offline: va bene quella salvata */
      }
    }
    return buyList
  })()
  return loadingBuy
}
