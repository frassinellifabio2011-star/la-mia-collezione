// Previsione del prezzo di una carta dallo storico: tendenza, minimi e massimi dell'anno, consiglio.
// È una stima basata sull'andamento passato, non una certezza: lo diciamo sempre accanto al numero.

export interface Point {
  d: string // giorno "2026-12-01"
  p: number
}

export type Advice = 'compra' | 'vendi' | 'aspetta' | 'stabile' | 'pochi-dati'

export interface Forecast {
  now: number
  trend30?: number // variazione stimata in % al mese (ultimi 30 giorni)
  trend90?: number // variazione stimata in % al mese (ultimi 90 giorni)
  min: number
  max: number
  position: number // 0 = al minimo dell'anno, 1 = al massimo
  in30?: number // prezzo stimato tra 30 giorni
  advice: Advice
  why: string
}

const DAY = 86400000
const t = (d: string) => new Date(d + 'T12:00:00').getTime()

/** Pendenza (in € al giorno) della retta che passa meglio tra i punti */
function slope(pts: Point[]) {
  if (pts.length < 3) return undefined
  const x0 = t(pts[0].d)
  const xs = pts.map((p) => (t(p.d) - x0) / DAY)
  const ys = pts.map((p) => p.p)
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length
  const my = ys.reduce((a, b) => a + b, 0) / ys.length
  let num = 0,
    den = 0
  xs.forEach((x, i) => {
    num += (x - mx) * (ys[i] - my)
    den += (x - mx) ** 2
  })
  if (den === 0 || xs[xs.length - 1] - xs[0] < 10) return undefined // servono almeno 10 giorni
  return num / den
}

export function forecast(points: Point[], now?: number): Forecast | undefined {
  const pts = [...points].filter((p) => p.p > 0).sort((a, b) => a.d.localeCompare(b.d))
  const cur = now ?? pts[pts.length - 1]?.p
  if (!cur) return undefined
  const today = Date.now()
  const last = (days: number) => pts.filter((p) => today - t(p.d) <= days * DAY)
  const year = last(365)
  const min = Math.min(cur, ...year.map((p) => p.p))
  const max = Math.max(cur, ...year.map((p) => p.p))
  const position = max > min ? (cur - min) / (max - min) : 0.5
  const s30 = slope(last(30))
  const s90 = slope(last(90))
  const pct = (s?: number) => (s == null ? undefined : ((s * 30) / cur) * 100)
  const trend30 = pct(s30)
  const trend90 = pct(s90)
  const base: Omit<Forecast, 'advice' | 'why'> = {
    now: cur,
    trend30,
    trend90,
    min,
    max,
    position,
    in30: s30 != null ? Math.max(0.01, cur + s30 * 30 * 0.6) : undefined, // la tendenza si smorza: ne contiamo il 60%
  }
  const spanDays = pts.length ? (today - t(pts[0].d)) / DAY : 0
  if (pts.length < 4 || spanDays < 14) return { ...base, advice: 'pochi-dati', why: 'Servono almeno due settimane di prezzi per una stima.' }

  const up = trend30 ?? trend90 ?? 0
  if (up >= 8 && position >= 0.8) return { ...base, advice: 'vendi', why: 'Sale da settimane ed è vicina al massimo dell’anno: buon momento per vendere le doppie.' }
  if (position <= 0.2 && (trend30 ?? 0) >= -3) return { ...base, advice: 'compra', why: 'È vicina al minimo dell’anno e ha smesso di scendere: buon momento per comprarla.' }
  if (up <= -8) return { ...base, advice: 'aspetta', why: 'Sta scendendo: se la cerchi, conviene aspettare.' }
  if (up >= 8) return { ...base, advice: 'stabile', why: 'In salita, ma non ancora vicina al massimo dell’anno.' }
  return { ...base, advice: 'stabile', why: 'Prezzo stabile nelle ultime settimane.' }
}

export const ADVICE_LABEL: Record<Advice, string> = {
  compra: 'Buon momento per comprare',
  vendi: 'Buon momento per vendere',
  aspetta: 'Meglio aspettare',
  stabile: 'Stabile',
  'pochi-dati': 'Pochi dati',
}
