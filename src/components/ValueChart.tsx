import { useEffect, useMemo, useRef, useState } from 'react'
import type { HistoryPoint } from '../lib/stats'
import { euro } from '../lib/value'

const H = 220
const PAD = { top: 18, right: 64, bottom: 28, left: 52 }

/** Numeri "puliti" per l'asse: 0 / 50 / 100 … */
function niceTicks(max: number, count = 4) {
  if (max <= 0) return [0]
  const raw = max / count
  const mag = Math.pow(10, Math.floor(Math.log10(raw)))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw
  const ticks = []
  for (let v = 0; v <= max + step * 0.001; v += step) ticks.push(v)
  if (ticks[ticks.length - 1] < max) ticks.push(ticks[ticks.length - 1] + step)
  return ticks
}

const shortEuro = (v: number) => (v >= 10000 ? `${Math.round(v / 1000)}K €` : `${Math.round(v).toLocaleString('it-IT')} €`)
const fmtDay = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString('it-IT', { day: 'numeric', month: 'short' })

/**
 * Andamento del valore: una sola serie (niente legenda: il titolo dice cosa è),
 * linea di 2px, area leggera, mirino al passaggio del dito/mouse.
 */
export function ValueChart({ points }: { points: HistoryPoint[] }) {
  const wrap = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(600)
  const [hover, setHover] = useState<number | null>(null)

  useEffect(() => {
    const el = wrap.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, e.contentRect.width)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const geo = useMemo(() => {
    const max = Math.max(...points.map((p) => p.v), 1)
    const ticks = niceTicks(max)
    const top = ticks[ticks.length - 1]
    const iw = w - PAD.left - PAD.right
    const ih = H - PAD.top - PAD.bottom
    const t0 = new Date(points[0].d).getTime()
    const t1 = new Date(points[points.length - 1].d).getTime()
    const span = Math.max(1, t1 - t0)
    const x = (d: string) => PAD.left + (points.length === 1 ? iw : ((new Date(d).getTime() - t0) / span) * iw)
    const y = (v: number) => PAD.top + ih - (v / top) * ih
    const xy = points.map((p) => [x(p.d), y(p.v)] as const)
    const line = xy.map(([a, b], i) => `${i ? 'L' : 'M'}${a.toFixed(1)},${b.toFixed(1)}`).join('')
    const area = `${line}L${xy[xy.length - 1][0].toFixed(1)},${y(0)}L${xy[0][0].toFixed(1)},${y(0)}Z`
    return { ticks, x, y, xy, line, area, base: y(0) }
  }, [points, w])

  const onMove = (clientX: number) => {
    const r = wrap.current!.getBoundingClientRect()
    const px = clientX - r.left
    let best = 0
    geo.xy.forEach(([x], i) => {
      if (Math.abs(x - px) < Math.abs(geo.xy[best][0] - px)) best = i
    })
    setHover(best)
  }

  const last = points.length - 1
  const hp = hover != null ? points[hover] : null
  const prev = hover != null && hover > 0 ? points[hover - 1] : null

  return (
    <div
      className="chart"
      ref={wrap}
      onPointerMove={(e) => onMove(e.clientX)}
      onPointerDown={(e) => onMove(e.clientX)}
      onPointerLeave={() => setHover(null)}
    >
      <svg width={w} height={H} role="img" aria-label={`Andamento del valore: da ${euro(points[0].v)} a ${euro(points[last].v)}`}>
        {/* griglia orizzontale e asse */}
        {geo.ticks.map((t) => (
          <g key={t}>
            <line className="chart-grid" x1={PAD.left} x2={w - PAD.right} y1={geo.y(t)} y2={geo.y(t)} />
            <text className="chart-tick" x={PAD.left - 8} y={geo.y(t)} textAnchor="end" dominantBaseline="middle">
              {shortEuro(t)}
            </text>
          </g>
        ))}
        <text className="chart-tick" x={geo.xy[0][0]} y={H - 6} textAnchor="start">
          {fmtDay(points[0].d)}
        </text>
        {last > 0 && (
          <text className="chart-tick" x={geo.xy[last][0]} y={H - 6} textAnchor="end">
            {fmtDay(points[last].d)}
          </text>
        )}

        <path className="chart-area" d={geo.area} />
        <path className="chart-line" d={geo.line} />

        {/* punto finale con etichetta (l'unico valore scritto sul grafico) */}
        <circle className="chart-dot" cx={geo.xy[last][0]} cy={geo.xy[last][1]} r={4.5} />
        <text className="chart-end" x={geo.xy[last][0] + 10} y={geo.xy[last][1]} dominantBaseline="middle">
          {shortEuro(points[last].v)}
        </text>

        {hover != null && (
          <g>
            <line className="chart-cross" x1={geo.xy[hover][0]} x2={geo.xy[hover][0]} y1={PAD.top} y2={geo.base} />
            <circle className="chart-dot" cx={geo.xy[hover][0]} cy={geo.xy[hover][1]} r={5} />
          </g>
        )}
      </svg>
      {hp && (
        <div
          className="chart-tip"
          style={{
            left: Math.min(Math.max(geo.xy[hover!][0], 80), w - 80),
            top: Math.max(geo.xy[hover!][1] - 12, 0),
          }}
        >
          <div className="muted small">{new Date(hp.d + 'T12:00:00').toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' })}</div>
          <div className="num chart-tip-v">{euro(hp.v)}</div>
          <div className="muted small">
            {hp.n.toLocaleString('it-IT')} copie
            {prev ? ` · ${hp.v - prev.v >= 0 ? '+' : ''}${euro(hp.v - prev.v)}` : ''}
          </div>
        </div>
      )}
    </div>
  )
}
