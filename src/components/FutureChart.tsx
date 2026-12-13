// Grafico del futuro della collezione: il valore passato (linea) e la fascia prevista (scura: 1 volta su 2, chiara: 9 su 10)
import { forecast, pastSeries, type FutItem } from '../lib/futureCore'
import { euro } from '../lib/value'

const MESI = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic']
const label = (d: Date) => `${MESI[d.getMonth()]} ${String(d.getFullYear()).slice(2)}`

export function FutureChart({ f, items, months, height = 150 }: { f: ReturnType<typeof forecast>; items: FutItem[]; months: number; height?: number }) {
  const W = 326
  const H = height
  const mid = W / 2
  const pastPts = pastSeries(items, months)
  const all = [...pastPts.map((p) => p.v), ...f.bands.flatMap((b) => [b.lo90, b.hi90])]
  const lo = Math.min(...all) * 0.97
  const hi = Math.max(...all) * 1.03 || 1
  const Y = (v: number) => 6 + (1 - (v - lo) / (hi - lo || 1)) * (H - 22)
  const XF = (m: number) => mid + (m / months) * (W - mid - 2)
  const pastPath = pastPts.map((p, i) => `${i ? 'L' : 'M'}${(p.t * mid).toFixed(1)},${Y(p.v).toFixed(1)}`).join('')
  const area = (top: (b: (typeof f.bands)[number]) => number, bot: (b: (typeof f.bands)[number]) => number) =>
    f.bands.map((b, i) => `${i ? 'L' : 'M'}${XF(b.m).toFixed(1)},${Y(top(b)).toFixed(1)}`).join('') +
    [...f.bands].reverse().map((b) => `L${XF(b.m).toFixed(1)},${Y(bot(b)).toFixed(1)}`).join('') +
    'Z'
  const midPath = f.bands.map((b, i) => `${i ? 'L' : 'M'}${XF(b.m).toFixed(1)},${Y(b.mid).toFixed(1)}`).join('')
  const now = new Date()
  const start = new Date(now)
  start.setMonth(now.getMonth() - months)
  const end = new Date(now)
  end.setMonth(now.getMonth() + months)
  return (
    <svg className="fut-svg" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`Oggi ${euro(f.total)}; tra ${months} mesi più probabile ${euro(f.end.mid)}, tra ${euro(f.end.lo90)} e ${euro(f.end.hi90)}`}>
      <path d={area((b) => b.hi90, (b) => b.lo90)} className="fut-band90" />
      <path d={area((b) => b.hi50, (b) => b.lo50)} className="fut-band50" />
      <line x1={mid} y1={0} x2={mid} y2={H - 14} className="fut-now" />
      <path d={pastPath} className="fut-past" vectorEffect="non-scaling-stroke" />
      <path d={midPath} className="fut-mid" vectorEffect="non-scaling-stroke" />
      <text x={0} y={H - 2} className="fut-ax">
        {label(start)}
      </text>
      <text x={mid} y={H - 2} className="fut-ax" textAnchor="middle">
        oggi
      </text>
      <text x={W} y={H - 2} className="fut-ax" textAnchor="end">
        {label(end)}
      </text>
    </svg>
  )
}
