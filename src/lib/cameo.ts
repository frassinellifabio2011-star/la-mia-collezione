// Carte dove compare un Pokémon senza essere nel nome («cameo»): elenco dei collezionisti
// (Cameo Pokémon Card Database), collegato alle carte di TCGdex ogni notte da scripts/cameo.mjs.
import { useEffect, useState } from 'react'
import { getMeta, setMeta } from '../db'

const URL_CAMEO = 'https://raw.githubusercontent.com/frassinellifabio2011-star/la-mia-collezione/dati/cameo/cameo.json'
const FRESH = 24 * 3600 * 1000
const ASSETS = 'https://assets.tcgdex.net/'

/** [id TCGdex | '', nome carta (inglese), espansione (inglese), numero, nota, immagine senza dominio] */
export type CameoRow = [string, string, string, string, string, string]
export interface CameoPoke {
  dex: number
  name: string
  cards: CameoRow[]
}
export interface CameoData {
  at: string
  src: string
  p: CameoPoke[]
}

let data: CameoData | undefined
let loading: Promise<CameoData | undefined> | undefined
let byCard: Map<string, CameoPoke[]> | undefined

export function loadCameo() {
  loading ??= (async () => {
    const saved = await getMeta<{ at: number; d: CameoData }>('cameo')
    if (saved?.d) data = saved.d
    if (navigator.onLine && (!saved || Date.now() - saved.at > FRESH)) {
      try {
        const r = await fetch(URL_CAMEO, { cache: 'no-cache' })
        if (r.ok) {
          const d = (await r.json()) as CameoData
          if (Array.isArray(d?.p)) {
            data = d
            byCard = undefined
            await setMeta('cameo', { at: Date.now(), d })
          }
        }
      } catch {
        /* offline: va bene quello salvato */
      }
    }
    return data
  })()
  return loading
}

export function useCameo() {
  const [d, setD] = useState(data)
  useEffect(() => {
    let live = true
    loadCameo().then((x) => live && setD(x))
    return () => {
      live = false
    }
  }, [])
  return d
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[♀]/g, ' f ')
    .replace(/[♂]/g, ' m ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

/** Il Pokémon dell'elenco con quel numero del Pokédex */
export const cameoPoke = (d: CameoData | undefined, dex: number) => d?.p.find((p) => p.dex === dex)

/**
 * Pokémon dell'elenco che sono il soggetto di questa carta (dal nome: «Oddish», «Gloom ex», «Exeggutor di Alola»).
 * Se il nome contiene più Pokémon (carte coppia) li dà tutti.
 */
export function cameoSubjects(d: CameoData | undefined, cardName: string): CameoPoke[] {
  if (!d) return []
  const words = ` ${norm(cardName)} `
  return d.p.filter((p) => {
    const n = norm(p.name)
    return n.length > 2 && words.includes(` ${n} `)
  })
}

/** Pokémon che compaiono nel disegno di questa carta (id TCGdex) */
export function cameoInArt(d: CameoData | undefined, apiId: string): CameoPoke[] {
  if (!d) return []
  if (!byCard) {
    byCard = new Map()
    for (const p of d.p)
      for (const c of p.cards)
        if (c[0]) {
          const l = byCard.get(c[0]) ?? []
          if (!l.includes(p)) l.push(p)
          byCard.set(c[0], l)
        }
  }
  return byCard.get(apiId) ?? []
}

/** Le righe dell'elenco con la carta TCGdex (le altre: carte giganti o solo giapponesi) */
export const linked = (p: CameoPoke) => p.cards.filter((c) => c[0])
export const unlinked = (p: CameoPoke) => p.cards.filter((c) => !c[0])

/** immagine piccola di una carta che non è ancora sul telefono */
export const cameoImg = (r: CameoRow, size: 'low' | 'high' = 'low') => (r[5] ? `${ASSETS}${r[5]}/${size}.webp` : undefined)

/** Ricerca: «Oddish», «dove compare oddish» o «compare:oddish» → il Pokémon dell'elenco (nome esatto) */
export function cameoSearch(d: CameoData | undefined, text: string): CameoPoke | undefined {
  if (!d) return undefined
  const q = norm(text.replace(/^\s*(dove\s+compare|compare\s*:)\s*/i, ''))
  if (q.length < 3) return undefined
  return d.p.find((p) => norm(p.name) === q && linked(p).length > 0)
}
