// Futuro della collezione (idea 63): quanto potrebbe valere tra 3, 6 o 12 mesi.
// Calcoli senza database (si provano in tests/future.test.mts). Per ogni pezzo guardiamo quanto si è mosso
// il prezzo di settimana in settimana; la tendenza conta poco (le previsioni sicure non esistono),
// l'ampiezza dei movimenti dice quanto è larga la fascia. I pezzi si muovono un po' insieme (correlazione 0,4).

export interface FutItem {
  key: string
  name: string
  value: number // valore di oggi (tutti i pezzi)
  kind: 'card' | 'sealed' | 'graded' | 'other'
  pts: { d: string; p: number }[] // prezzi passati di un pezzo
  reprint?: boolean
}

export interface ItemMove {
  mu: number // tendenza a settimana (già prudente)
  sigma: number // ampiezza dei movimenti a settimana
  fromData: boolean
}

const WEEK = 7 * 86400000
const DEFAULT_SIGMA: Record<FutItem['kind'], number> = { card: 0.035, sealed: 0.025, graded: 0.02, other: 0 }
const RHO = 0.4
export const Z50 = 0.674
export const Z90 = 1.645

/** Un prezzo a settimana (l'ultimo noto), dalla prima data all'ultima */
export function weekly(pts: { d: string; p: number }[]): number[] {
  const xs = pts.filter((x) => x.p > 0).sort((a, b) => a.d.localeCompare(b.d))
  if (xs.length < 2) return xs.map((x) => x.p)
  const t0 = Date.parse(xs[0].d)
  const t1 = Date.parse(xs[xs.length - 1].d)
  const out: number[] = []
  let j = 0
  for (let t = t0; t <= t1 + 1; t += WEEK) {
    while (j + 1 < xs.length && Date.parse(xs[j + 1].d) <= t) j++
    out.push(xs[j].p)
  }
  if (out[out.length - 1] !== xs[xs.length - 1].p) out.push(xs[xs.length - 1].p)
  return out
}

export function moveOf(it: FutItem): ItemMove {
  const w = weekly(it.pts)
  const r: number[] = []
  for (let i = 1; i < w.length; i++) r.push(Math.log(w[i] / w[i - 1]))
  if (it.kind === 'other' || r.length < 6) return { mu: 0, sigma: DEFAULT_SIGMA[it.kind], fromData: false }
  const mean = r.reduce((a, b) => a + b, 0) / r.length
  const sd = Math.sqrt(r.reduce((a, b) => a + (b - mean) ** 2, 0) / (r.length - 1))
  let mu = Math.max(-0.01, Math.min(0.01, 0.3 * mean))
  if (it.reprint) mu = Math.min(mu, -0.005) // ristampa in arrivo: di solito il prezzo scende ancora un po'
  return { mu, sigma: Math.max(0.005, Math.min(0.12, sd)), fromData: true }
}

export interface Band {
  m: number // mesi da oggi
  mid: number
  lo50: number
  hi50: number
  lo90: number
  hi90: number
}

/** Fascia del valore totale tra m mesi */
export function bandAt(items: { value: number; move: ItemMove }[], months: number): Band {
  const W = months * 4.345
  let mid = 0,
    sumS = 0,
    sumS2 = 0
  for (const { value, move } of items) {
    mid += value * Math.exp(move.mu * W)
    const s = value * move.sigma * Math.sqrt(W)
    sumS += s
    sumS2 += s * s
  }
  const S = Math.sqrt((1 - RHO) * sumS2 + RHO * sumS * sumS)
  const r = (x: number) => Math.max(0, Math.round(x))
  return { m: months, mid: r(mid), lo50: r(mid - Z50 * S), hi50: r(mid + Z50 * S), lo90: r(mid - Z90 * S), hi90: r(mid + Z90 * S) }
}

export interface Weight {
  key: string
  name: string
  value: number
  swing: number // ± in percentuale (9 volte su 10) sul periodo
  label: 'in salita' | 'in discesa' | 'stabile' | 'rischio ristampa'
}

export function forecast(items: FutItem[], months: number) {
  const moved = items.filter((x) => x.value > 0).map((it) => ({ it, value: it.value, move: moveOf(it) }))
  const total = moved.reduce((a, x) => a + x.value, 0)
  const bands: Band[] = []
  for (let m = 0; m <= months; m++) bands.push(bandAt(moved, m))
  const W = months * 4.345
  const top = [...moved].sort((a, b) => b.value - a.value).slice(0, 5)
  const weights: Weight[] = top.map(({ it, value, move }) => ({
    key: it.key,
    name: it.name,
    value,
    swing: Math.round(Z90 * move.sigma * Math.sqrt(W) * 100),
    label: it.reprint ? 'rischio ristampa' : move.mu > 0.002 ? 'in salita' : move.mu < -0.002 ? 'in discesa' : 'stabile',
  }))
  const topShare = total ? Math.round((top.reduce((a, x) => a + x.value, 0) / total) * 100) : 0
  const known = total ? Math.round((moved.filter((x) => x.move.fromData).reduce((a, x) => a + x.value, 0) / total) * 100) : 0
  return { total: Math.round(total), bands, end: bands[bands.length - 1], weights, topShare, known }
}

/** Il valore passato della collezione di oggi (stessi pezzi), ricostruito dai prezzi di ogni pezzo: un punto a settimana */
export function pastSeries(items: FutItem[], months: number, now = Date.now()): { t: number; v: number }[] {
  const W = Math.round(months * 4.345)
  const out: { t: number; v: number }[] = []
  const prepared = items
    .filter((x) => x.value > 0)
    .map((it) => {
      const xs = it.pts.filter((x) => x.p > 0).sort((a, b) => a.d.localeCompare(b.d))
      return { value: it.value, xs, last: xs.length ? xs[xs.length - 1].p : 0 }
    })
  for (let w = W; w >= 0; w--) {
    const day = new Date(now - w * WEEK).toISOString().slice(0, 10)
    let v = 0
    for (const { value, xs, last } of prepared) {
      if (!last) {
        v += value
        continue
      }
      // l'ultimo prezzo noto prima di quel giorno (o il primo, se il pezzo non aveva ancora un prezzo)
      let p = xs[0].p
      for (const x of xs) {
        if (x.d > day) break
        p = x.p
      }
      v += value * (p / last)
    }
    out.push({ t: 1 - w / W, v: Math.round(v * 100) / 100 })
  }
  return out
}
