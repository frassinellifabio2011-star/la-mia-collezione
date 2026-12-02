// Previsione del prezzo di una carta dal suo storico: tendenza, minimi e massimi dell'anno, consiglio.
// È una stima basata sull'andamento passato, non una certezza: lo diciamo sempre accanto al numero.
//
// Come ragiona (versione 2):
// - lavora sul logaritmo del prezzo, così +10% conta uguale per una carta da 2 € e una da 200 €
// - la tendenza è la mediana delle pendenze tra tutte le coppie di giorni (Theil–Sen):
//   un singolo prezzo sbagliato o un picco di un giorno non la sposta
// - misura quanto "balla" il prezzo da un giorno all'altro e conta una tendenza solo se
//   è chiaramente più grande di quel rumore
// - minimo e massimo dell'anno sono il 5° e il 95° percentile: un picco isolato non li falsa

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
  noise: number // oscillazione tipica in un mese (es. 0.08 = ±8%)
  significant: boolean // la tendenza a 30 giorni è più grande del rumore
  advice: Advice
  why: string
}

const DAY = 86400000
const t = (d: string) => new Date(d + 'T12:00:00').getTime()
const median = (xs: number[]) => {
  if (!xs.length) return 0
  const s = [...xs].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}
const quantile = (xs: number[], q: number) => {
  const s = [...xs].sort((a, b) => a - b)
  if (!s.length) return 0
  const i = (s.length - 1) * q
  return s[Math.floor(i)] + (s[Math.ceil(i)] - s[Math.floor(i)]) * (i - Math.floor(i))
}

export interface Trend {
  slope: number // variazione giornaliera del logaritmo del prezzo
  se: number // incertezza della pendenza
  days: number // giorni coperti
  n: number
}

/** Tendenza robusta (Theil–Sen sul logaritmo del prezzo). Servono almeno 10 giorni */
export function robustTrend(pts: Point[]): Trend | undefined {
  if (pts.length < 3) return undefined
  const x0 = t(pts[0].d)
  const xs = pts.map((p) => (t(p.d) - x0) / DAY)
  const ys = pts.map((p) => Math.log(p.p))
  const days = xs[xs.length - 1] - xs[0]
  if (days < 10) return undefined
  const slopes: number[] = []
  for (let i = 0; i < xs.length; i++) for (let j = i + 1; j < xs.length; j++) if (xs[j] > xs[i]) slopes.push((ys[j] - ys[i]) / (xs[j] - xs[i]))
  const slope = median(slopes)
  const intercept = median(ys.map((y, i) => y - slope * xs[i]))
  // incertezza: dispersione robusta dei residui (MAD) come in una retta normale
  const res = ys.map((y, i) => y - (intercept + slope * xs[i]))
  const sigma = 1.4826 * median(res.map((r) => Math.abs(r - median(res)))) || 1e-6
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length
  const sxx = xs.reduce((a, x) => a + (x - mx) ** 2, 0) || 1
  return { slope, se: sigma / Math.sqrt(sxx), days, n: pts.length }
}

/** Oscillazione tipica da un giorno all'altro (sul logaritmo), robusta ai salti */
function dailyNoise(pts: Point[]) {
  const r: number[] = []
  for (let i = 1; i < pts.length; i++) {
    const gap = Math.max(1, (t(pts[i].d) - t(pts[i - 1].d)) / DAY)
    r.push(Math.log(pts[i].p / pts[i - 1].p) / Math.sqrt(gap))
  }
  return r.length >= 3 ? 1.4826 * median(r.map((x) => Math.abs(x - median(r)))) : 0.02
}

export function forecast(points: Point[], now?: number): Forecast | undefined {
  const pts = [...points].filter((p) => p.p > 0).sort((a, b) => a.d.localeCompare(b.d))
  const cur = now ?? pts[pts.length - 1]?.p
  if (!cur) return undefined
  const today = Date.now()
  const last = (days: number) => pts.filter((p) => today - t(p.d) <= days * DAY)
  const year = last(365).map((p) => p.p)
  // estremi robusti: con pochi punti usiamo i veri minimo e massimo
  const min = Math.min(cur, year.length >= 20 ? quantile(year, 0.05) : Math.min(...year, cur))
  const max = Math.max(cur, year.length >= 20 ? quantile(year, 0.95) : Math.max(...year, cur))
  const position = max > min ? (cur - min) / (max - min) : 0.5
  const tr30 = robustTrend(last(30))
  const tr90 = robustTrend(last(90))
  const monthly = (tr?: Trend) => (tr ? Math.expm1(tr.slope * 30) * 100 : undefined)
  const trend30 = monthly(tr30)
  const trend90 = monthly(tr90)
  const noise = dailyNoise(last(90)) * Math.sqrt(30)
  // tendenza vera: almeno 2 volte la sua incertezza e almeno metà dell'oscillazione mensile
  const significant = !!tr30 && Math.abs(tr30.slope / tr30.se) >= 2 && Math.abs(tr30.slope * 30) >= Math.max(0.04, noise * 0.5)
  const base: Omit<Forecast, 'advice' | 'why'> = {
    now: cur,
    trend30,
    trend90,
    min,
    max,
    position,
    noise,
    significant,
    // la tendenza si smorza: ne contiamo il 60%, e solo se è vera
    in30: tr30 ? Math.max(0.01, cur * Math.exp((significant ? tr30.slope : 0) * 30 * 0.6)) : undefined,
  }
  const spanDays = pts.length ? (today - t(pts[0].d)) / DAY : 0
  if (pts.length < 4 || spanDays < 14) return { ...base, advice: 'pochi-dati', why: 'Servono almeno due settimane di prezzi per una stima.' }

  const up = significant ? (trend30 ?? 0) : 0
  const slow = trend90 != null && tr90 && Math.abs(tr90.slope / tr90.se) >= 2 ? trend90 : 0
  if (up >= 8 && position >= 0.8) return { ...base, advice: 'vendi', why: 'Sale da settimane ed è vicina al massimo dell’anno: buon momento per vendere le doppie.' }
  if (position <= 0.2 && up >= -3 && (trend30 ?? 0) >= -3) return { ...base, advice: 'compra', why: 'È vicina al minimo dell’anno e ha smesso di scendere: buon momento per comprarla.' }
  if (up <= -8 || (!significant && slow <= -10)) return { ...base, advice: 'aspetta', why: 'Sta scendendo: se la cerchi, conviene aspettare.' }
  if (up >= 8) return { ...base, advice: 'stabile', why: 'In salita, ma non ancora vicina al massimo dell’anno.' }
  if (!significant && trend30 != null && Math.abs(trend30) >= 8)
    return { ...base, advice: 'stabile', why: `Si muove molto (±${Math.round(noise * 100)}% in un mese) ma senza una direzione chiara.` }
  return { ...base, advice: 'stabile', why: 'Prezzo stabile nelle ultime settimane.' }
}

/** Tendenza propria della carta, da passare all'Oracolo (pesa di più con più giorni e meno rumore) */
export function ownMomentum(points: Point[]): { d: number; w: number } | undefined {
  const pts = [...points].filter((p) => p.p > 0).sort((a, b) => a.d.localeCompare(b.d))
  const tr = robustTrend(pts.filter((p) => Date.now() - t(p.d) <= 45 * DAY))
  if (!tr) return undefined
  const sure = Math.min(1, Math.abs(tr.slope / tr.se) / 3) // 0 = solo rumore, 1 = tendenza netta
  const w = Math.min(0.7, tr.days / (tr.days + 30)) * sure
  return w > 0.05 ? { d: Math.max(-0.03, Math.min(0.03, tr.slope)), w } : undefined
}

// ---------- carte in salita ----------
const dayStr = (ago: number) => new Date(Date.now() - ago * DAY).toLocaleDateString('sv-SE')

/**
 * Quanto è salita davvero una carta in un mese.
 * - prima: mediana dei prezzi di 25–40 giorni fa (un giorno strano non conta);
 *   senza storico, la media Cardmarket a 30 giorni
 * - adesso: mediana degli ultimi 4 giorni insieme al prezzo di oggi; senza storico, la media a 7 giorni
 * - con almeno 10 giorni di storico, la salita deve essere anche una tendenza vera, non un picco
 */
export function riseOf(points: Point[], today: number, market?: { avg7?: number; avg30?: number }) {
  const old = points.filter((p) => p.d >= dayStr(40) && p.d <= dayStr(25)).map((p) => p.p)
  const recent = [...points.filter((p) => p.d >= dayStr(4)).map((p) => p.p), today]
  const before = old.length >= 2 ? median(old) : market?.avg30
  const now = old.length >= 2 ? median(recent) : (market?.avg7 ?? median(recent))
  if (!before || before <= 0 || !now) return undefined
  const tr = robustTrend(points.filter((p) => p.d >= dayStr(45)))
  if (tr && tr.slope / tr.se < 2) return undefined // con lo storico: la salita deve essere una tendenza
  return { before, now, pct: ((now - before) / before) * 100 }
}

export const ADVICE_LABEL: Record<Advice, string> = {
  compra: 'Buon momento per comprare',
  vendi: 'Buon momento per vendere',
  aspetta: 'Meglio aspettare',
  stabile: 'Stabile',
  'pochi-dati': 'Pochi dati',
}
