// «Stesso disegno, altri set» e «uguale per giocare»: gruppi preparati ogni notte da scripts/gemelle.mjs
// (impronte del disegno + testo delle carte di TCGdex + listino di Cardmarket).
import { langPrice } from './langPriceCore'
import { mainLang } from './value'
import { useEffect, useState } from 'react'
import { getMeta, setMeta } from '../db'

const URL_TWINS = 'https://raw.githubusercontent.com/frassinellifabio2011-star/la-mia-collezione/dati/gemelle/v1/gemelle.json'
const FRESH = 24 * 3600 * 1000

/** [prezzo € (la versione più economica tra normale e olo/reverse), segno di regolamento, validità (1 Standard, 2 Expanded),
 *   gruppo «stesso disegno» (-1 nessuno), gruppo «uguale per giocare» (-1 nessuno), immagine senza dominio] */
export type TwinRow = [number | null, string, number, number, number, string]
export interface TwinData {
  v: number
  updated: string
  img: string
  sets: Record<string, string>
  cards: Record<string, TwinRow>
  arts: string[][]
  plays: string[][]
}
export interface Version {
  id: string
  setId: string
  num: string
  code: string // sigla del set (PAF…)
  eur: number | null // nella lingua principale
  raw: number | null // come nel listino, senza lingua
  img: string
  reg: string
  std: boolean
  exp: boolean
}

let data: TwinData | undefined
let loading: Promise<TwinData | undefined> | undefined

export function loadTwins() {
  loading ??= (async () => {
    const saved = await getMeta<{ at: number; d: TwinData }>('gemelle')
    if (saved?.d) data = saved.d
    if (navigator.onLine && (!saved || Date.now() - saved.at > FRESH)) {
      try {
        const r = await fetch(URL_TWINS, { cache: 'no-cache' })
        if (r.ok) {
          const d = (await r.json()) as TwinData
          if (d?.cards && Array.isArray(d.arts)) {
            data = d
            await setMeta('gemelle', { at: Date.now(), d })
          }
        }
      } catch {
        /* senza rete: va bene quello salvato */
      }
    }
    return data
  })()
  return loading
}

export function useTwins() {
  const [d, setD] = useState(data)
  useEffect(() => {
    let live = true
    loadTwins().then((x) => live && setD(x))
    return () => {
      live = false
    }
  }, [])
  return d
}

const split = (id: string) => {
  const i = id.lastIndexOf('-')
  return { setId: id.slice(0, i), num: id.slice(i + 1) }
}

export function version(d: TwinData, id: string): Version | undefined {
  const r = d.cards[id]
  if (!r) return undefined
  const { setId, num } = split(id)
  return {
    id,
    setId,
    num: num.replace(/^0+(?=\d)/, ''),
    code: d.sets[setId] ?? '',
    raw: r[0],
    eur: r[0] == null ? r[0] : langPrice(r[0], mainLang()),
    img: r[5] ? d.img + r[5] : '',
    reg: r[1],
    std: (r[2] & 1) > 0,
    exp: (r[2] & 2) > 0,
  }
}

/** Le versioni con lo stesso disegno (compresa questa), dalla più economica */
export function artVersions(d: TwinData | undefined, id: string): Version[] {
  const g = d?.cards[id]?.[3]
  if (!d || g == null || g < 0) return []
  return byPrice(d.arts[g].map((x) => version(d, x)).filter(Boolean) as Version[])
}

/** Le versioni uguali per giocare (stesso nome e stesso testo) valide nel formato, dalla più economica */
export function playVersions(d: TwinData | undefined, id: string, format: 'standard' | 'expanded'): Version[] {
  const g = d?.cards[id]?.[4]
  if (!d || g == null || g < 0) return []
  return byPrice((d.plays[g].map((x) => version(d, x)).filter(Boolean) as Version[]).filter((v) => (format === 'standard' ? v.std : v.exp)))
}

const byPrice = (xs: Version[]) => xs.sort((a, b) => (a.eur ?? Infinity) - (b.eur ?? Infinity))

/** Una versione uguale per giocare che costa almeno 5 centesimi e il 10% in meno di questa (altrimenti niente) */
export function cheaperToPlay(d: TwinData | undefined, id: string, format: 'standard' | 'expanded'): { now: Version; cheap: Version } | undefined {
  if (!d) return undefined
  const now = version(d, id)
  if (now?.eur == null) return undefined
  const cheap = playVersions(d, id, format)[0]
  if (!cheap || cheap.id === id || cheap.eur == null) return undefined
  if (now.eur - cheap.eur < Math.max(0.05, now.eur * 0.1)) return undefined
  return { now, cheap }
}
