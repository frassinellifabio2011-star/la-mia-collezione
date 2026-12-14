// Radar dell'hype: legge dati/hype/oggi.json (scritto ogni notte da scripts/hype.mjs), tenuto un giorno in memoria
import { getMeta, setMeta } from '../db'

const URL_HYPE = 'https://raw.githubusercontent.com/frassinellifabio2011-star/la-mia-collezione/dati/hype/oggi.json'

export interface HypeRow {
  n: string // Pokémon (nome inglese)
  last: number // visite al giorno, ultimi 3 giorni
  base: number // visite al giorno, di solito
  r: number // last / base
  v: number[] // visite degli ultimi 30 giorni
  news: number // titoli in 7 giorni
  t: { title: string; link: string; at: string }[]
}
export interface Hype {
  at: number
  giorno: string
  specie: number
  titoli: number
  hot: HypeRow[]
}

let mem: Promise<Hype | undefined> | undefined
export function loadHype(): Promise<Hype | undefined> {
  mem ??= (async () => {
    const saved = await getMeta<{ at: number; d: Hype }>('hype:oggi')
    if (saved && (Date.now() - saved.at < 6 * 3600000 || !navigator.onLine)) return saved.d
    try {
      const r = await fetch(URL_HYPE, { cache: 'no-cache' })
      if (r.ok) {
        const d = (await r.json()) as Hype
        if (Array.isArray(d?.hot)) {
          await setMeta('hype:oggi', { at: Date.now(), d })
          return d
        }
      }
    } catch {
      /* senza rete: va bene quello salvato */
    }
    return saved?.d
  })()
  return mem
}

/** Il Pokémon di una carta è nel radar? ("Mimikyu ex" → riga di Mimikyu) */
export function hypeFor(h: Hype | undefined, cardName: string): HypeRow | undefined {
  if (!h) return undefined
  const name = cardName.toLowerCase()
  return h.hot.find((x) => new RegExp(`(^|[^a-z])${x.n.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z]|$)`).test(name))
}

/** ×3,1 */
export const timesLabel = (r: number) => `×${r.toLocaleString('it-IT', { maximumFractionDigits: 1 })}`
