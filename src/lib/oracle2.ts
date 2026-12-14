// Oracolo 2: impara dallo storico vero dei prezzi (una misura a settimana da febbraio 2024, TCGplayer via TCGCSV).
// Lo usano GitHub (scripts/storico.mjs: allenamento, verifica sul passato, previsioni per ogni carta) e l'app
// (grafico, verdetto, prezzo obiettivo, motivi). Niente import: deve funzionare anche in Node.
//
// Per ogni carta e ogni settimana guardiamo com'era messa (età del set, prezzo, quanto è salita o scesa,
// quanto è lontana dalla sua media, come va il resto del set, periodo dell'anno) e quanto è cambiata dopo
// 4, 8 e 13 settimane. Un modello lineare prudente (ridge) impara il legame; la verifica "a ritroso"
// (allenato solo sul passato, controllato sulle settimane dopo) dice quante volte ci prende davvero.

import type { BuyInfo } from './oracle2Buy.ts'
import type { SigTable } from './oracle2Signals.ts'

export type Cls2 = 'base' | 'doppia' | 'ultra' | 'ir' | 'sir' | 'iper'
export const HORIZONS = [4, 8, 13] as const // settimane

/** Rarità di TCGplayer (inglese) → famiglia */
export function cls2(r?: string): Cls2 {
  const x = (r ?? '').toLowerCase()
  if (x.includes('special illustration')) return 'sir'
  if (x.includes('illustration') || x.includes('shiny') || x.includes('trainer gallery') || x.includes('radiant')) return 'ir'
  if (x.includes('hyper') || x.includes('secret') || x.includes('rainbow') || x.includes('gold')) return 'iper'
  if (x.includes('ultra') || x.includes('full art') || x.includes('prism')) return 'ultra'
  if (x.includes('double') || x.includes('holo v') || x.includes('vmax') || x.includes('vstar') || x.includes('ace spec') || x.includes('holo ex') || x.includes('holo gx'))
    return 'doppia'
  return 'base'
}

/** Numero della carta senza zeri davanti ("006" → "6", "TG05" resta "TG05") */
export const numKey = (n: string) => (/^\d+$/.test(n) ? String(Number(n)) : n.toUpperCase())

export const FEAT2 = [
  'età del set',
  'prezzo',
  'salita o discesa nell’ultimo mese',
  'salita o discesa negli ultimi 3 mesi',
  'distanza dalla sua media',
  'quanto si muove',
  'andamento del set',
  'autunno (regali)',
  'inizio anno',
  'set nuovi appena usciti',
  'doppia',
  'ultra',
  'ir',
  'sir',
  'iper',
  'età doppia',
  'età ultra',
  'età ir',
  'età sir',
  'età iper',
] as const
const CLS_LIST: Cls2[] = ['doppia', 'ultra', 'ir', 'sir', 'iper']

export interface Feat2In {
  ageW: number // età del set in settimane
  p: (number | null)[] // prezzi settimanali fino alla settimana di oggi compresa (l'ultimo è oggi)
  cls: Cls2
  setM: number // variazione mediana del set nell'ultimo mese (logaritmo)
  month: number // 1–12
  sinceNewW: number // settimane dall'uscita del set più recente
}

const clip = (x: number, a: number) => Math.max(-a, Math.min(a, x))
function back(p: (number | null)[], k: number) {
  // prezzo k settimane fa (o la misura più vicina entro 2 settimane)
  for (let d = 0; d <= 2; d++) {
    const v = p[p.length - 1 - k - d]
    if (v && v > 0) return v
  }
  return null
}

/** Caratteristiche di una carta in una settimana (undefined se non c'è abbastanza storico) */
export function feat2(x: Feat2In): number[] | undefined {
  const now = x.p[x.p.length - 1]
  if (!now || now <= 0) return undefined
  const p4 = back(x.p, 4)
  const p13 = back(x.p, 13)
  const win = x.p.slice(-13).filter((v): v is number => !!v && v > 0)
  if (win.length < 4) return undefined
  const mean = Math.exp(win.reduce((a, v) => a + Math.log(v), 0) / win.length)
  const ch: number[] = []
  const w8 = x.p.slice(-9)
  for (let i = 1; i < w8.length; i++) if (w8[i] && w8[i - 1]) ch.push(Math.log(w8[i]! / w8[i - 1]!))
  const vol = ch.length >= 3 ? Math.sqrt(ch.reduce((a, c) => a + c * c, 0) / ch.length) : 0.05
  const la = Math.log(1 + Math.max(0, x.ageW) / 4)
  return [
    la,
    Math.log(now),
    p4 ? clip(Math.log(now / p4), 1) : 0,
    p13 ? clip(Math.log(now / p13), 1.5) : 0,
    clip(Math.log(now / mean), 1),
    Math.min(0.5, vol),
    clip(x.setM, 0.5),
    x.month === 10 || x.month === 11 ? 1 : 0,
    x.month === 1 || x.month === 2 ? 1 : 0,
    Math.log(1 + Math.max(0, x.sinceNewW)),
    ...CLS_LIST.map((c) => (x.cls === c ? 1 : 0)),
    ...CLS_LIST.map((c) => (x.cls === c ? la : 0)),
  ]
}

export interface Ridge {
  mean: number[]
  sd: number[]
  beta: number[]
  intercept: number
}

function solve(A: number[][], b: number[]) {
  const n = b.length
  const M = A.map((r, i) => [...r, b[i]])
  for (let c = 0; c < n; c++) {
    let p = c
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r
    ;[M[c], M[p]] = [M[p], M[c]]
    const d = M[c][c] || 1e-12
    for (let r = 0; r < n; r++) {
      if (r === c) continue
      const f = M[r][c] / d
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]
    }
  }
  return M.map((r, i) => r[n] / (r[i] || 1e-12))
}

/** Ridge su caratteristiche standardizzate; lambda in proporzione ai dati (prudente) */
export function fit2(X: number[][], y: number[], lambdaPer = 0.002): Ridge {
  const p = X[0].length
  const n = X.length
  const mean = new Array(p).fill(0)
  for (const r of X) for (let j = 0; j < p; j++) mean[j] += r[j] / n
  const sd = new Array(p).fill(0)
  for (const r of X) for (let j = 0; j < p; j++) sd[j] += (r[j] - mean[j]) ** 2 / n
  // caratteristiche (quasi) uguali per tutti: niente divisione per zero
  for (let j = 0; j < p; j++) sd[j] = Math.sqrt(sd[j]) > 1e-6 ? Math.sqrt(sd[j]) : 1
  const ym = y.reduce((a, b) => a + b, 0) / n
  const A = Array.from({ length: p }, () => new Array(p).fill(0))
  const b = new Array(p).fill(0)
  const z = new Array(p)
  for (let k = 0; k < n; k++) {
    const r = X[k]
    for (let j = 0; j < p; j++) z[j] = (r[j] - mean[j]) / sd[j]
    const dy = y[k] - ym
    for (let i = 0; i < p; i++) {
      b[i] += z[i] * dy
      for (let j = i; j < p; j++) A[i][j] += z[i] * z[j]
    }
  }
  for (let i = 0; i < p; i++) {
    for (let j = 0; j < i; j++) A[i][j] = A[j][i]
    A[i][i] += lambdaPer * n
  }
  const r6 = (v: number) => Math.round(v * 1e6) / 1e6
  return { mean: mean.map(r6), sd: sd.map(r6), beta: solve(A, b).map(r6), intercept: r6(ym) }
}

export function pred2(m: Ridge, f: number[]) {
  let y = m.intercept
  for (let j = 0; j < f.length; j++) y += m.beta[j] * ((f[j] - m.mean[j]) / m.sd[j])
  return clip(y, 1)
}

/** Peso di ogni caratteristica nella previsione (per spiegare il perché) */
export function contrib2(m: Ridge, f: number[]) {
  return f.map((v, j) => m.beta[j] * ((v - m.mean[j]) / m.sd[j]))
}

/** Come è andata la verifica sul passato */
export interface Pagella {
  n: number // previsioni controllate
  right: number // verdetti giusti
  skill: number // 1 − errore / errore di "resta uguale"
  byVerdict: Partial<Record<Verdict2, [right: number, n: number]>>
}
export type Verdict2 = 'aspetta' | 'compra' | 'fermo'

export interface Model2 {
  v: 3
  updated: string
  weeks: number // settimane di storico
  cards: number // carte seguite
  pairs: number // esempi usati per imparare
  h: Record<string, Ridge> // un modello per orizzonte ("4", "8", "13")
  calJ?: Record<string, number> // taratura verificata sulle carte giapponesi
  pagJ?: { n: number; right: number } // pagella delle carte giapponesi
  // errori veri della verifica, per famiglia e orizzonte: quantili 10, 25, 75, 90 (fasce oneste)
  band: Record<string, Partial<Record<Cls2 | 'all', [number, number, number, number]>>>
  pagella: Partial<Record<Cls2 | 'all', Pagella>>
  cal?: Record<string, number> // quanto vale la previsione per orizzonte, misurato nella verifica (0 = spenta)
  dip?: Partial<Record<Cls2 | 'all', [number, number]>> // discesa che capita una volta su tre e una su due in 13 settimane
  from?: string // prima settimana dello storico
  tests?: number
  setM: Record<string, number> // andamento recente di ogni set (per l'app)
  sig?: SigTable // motivi: quante carte nella stessa situazione sono poi salite o scese
  sx?: Record<string, [m13: number, ageW: number]> // per ogni set: andamento a 3 mesi ed età (settimane)
  sinceNewW?: number // settimane dall'uscita del set più recente
  wait?: BuyInfo // segnale "aspetta" dagli stessi alberi (dove è spento decide verdict2)
  advice?: Advice // pagella dei consigli che l'app mostra davvero, con il confronto col caso
  buy?: BuyInfo // segnale "compra adesso" (alberi di decisione) e come è andato nella verifica, per famiglia
}

/** Previsione di una carta: variazioni del logaritmo a 4, 8, 13 settimane */
export type Pred2 = [number, number, number]

/** Verdetto dalla previsione, con le soglie usate anche nella verifica */
export function verdict2(pr: Pred2): { v: Verdict2; low: number; lowW: number } {
  let low = 0
  let lowW = 0
  pr.forEach((y, i) => {
    if (y < low) [low, lowW] = [y, HORIZONS[i]]
  })
  if (low <= Math.log(0.92)) return { v: 'aspetta', low, lowW }
  if (pr[2] >= Math.log(1.08) && Math.min(...pr) > Math.log(0.97)) return { v: 'compra', low, lowW }
  return { v: 'fermo', low, lowW }
}

/** Un consiglio nella verifica: quante volte giusto, quante volte dato, quanto sarebbe stato giusto a caso su carte simili (0-1) */
export type AdviceStat = [right: number, n: number, chance: number]
export interface Advice {
  tot: number // casi controllati
  given: number // quante volte ha dato un consiglio (aspetta o compra)
  cls: Partial<Record<Cls2 | 'all', Partial<Record<'aspetta' | 'compra', AdviceStat>>>>
}

/** Il consiglio che l'app mostra: lo stesso conto nella verifica notturna e sul telefono.
 *  pb e pa = probabilità (dagli alberi) che comprare o aspettare oggi sia giusto */
export function shown2(pr: Pred2, cls: string, m: Pick<Model2, 'buy' | 'wait'>, pb?: number | null, pa?: number | null): Verdict2 {
  const old = verdict2(pr).v
  const byTrees = !!m.wait?.cls[cls]?.on && pa != null
  if (byTrees ? pa >= m.wait!.thr : old === 'aspetta') return 'aspetta'
  if (!m.buy) return old === 'compra' ? 'compra' : 'fermo'
  return m.buy.cls[cls]?.on && (pb ?? 0) >= m.buy.thr ? 'compra' : 'fermo'
}

/** Conta i consigli dati nella verifica. "A caso" è pesato sulle stesse famiglie di carte, così il confronto è alla pari */
export function adviceOf(rows: { cls: Cls2; v: Verdict2; buyOk: number; waitOk: number }[]): Advice {
  const base: Record<string, [n: number, wait: number, buy: number]> = {}
  for (const r of rows) {
    const b = (base[r.cls] ??= [0, 0, 0])
    b[0]++
    b[1] += r.waitOk
    b[2] += r.buyOk
  }
  const out: Advice = { tot: rows.length, given: 0, cls: {} }
  for (const r of rows) {
    if (r.v === 'fermo') continue
    out.given++
    const b = base[r.cls]
    for (const k of [r.cls, 'all'] as const) {
      const s = ((out.cls[k] ??= {})[r.v] ??= [0, 0, 0])
      s[0] += r.v === 'aspetta' ? r.waitOk : r.buyOk
      s[1]++
      s[2] += (r.v === 'aspetta' ? b[1] : b[2]) / b[0]
    }
  }
  for (const k of Object.values(out.cls)) for (const s of Object.values(k!)) s[2] = Math.round((s[2] / s[1]) * 1000) / 1000
  return out
}

/** Il verdetto era giusto? real = prezzi veri nelle 13 settimane dopo (il primo è oggi) */
export function judge2(v: Verdict2, real: (number | null)[]) {
  const p0 = real[0]
  const after = real.slice(1).filter((x): x is number => !!x && x > 0)
  if (!p0 || after.length < 6) return undefined
  const end = real[real.length - 1] ?? after[after.length - 1]
  const min = Math.min(...after)
  if (v === 'aspetta') return min <= p0 * 0.95 // aspettando avresti risparmiato almeno il 5%
  if (v === 'compra') return end >= p0 * 1.03 && min >= p0 * 0.95 // dopo è salita e non c'era un'occasione migliore
  return Math.abs(Math.log(end / p0)) < Math.log(1.12) && min > p0 * 0.9 // è rimasta lì
}
