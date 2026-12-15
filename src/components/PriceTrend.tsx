import { useLiveQuery } from 'dexie-react-hooks'
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react'
import { useState } from 'react'
import { db, type CardRec } from '../db'
import { euro, fitVariant, histOf, fromUs, isWest, mainOf, marketOf, marketPrice } from '../lib/value'
import { ADVICE_LABEL, forecast } from '../lib/forecast'
import { cardOracle, useOracle } from '../lib/oracleData'

/**
 * Andamento del prezzo di una carta:
 * - le medie Cardmarket a 7 e 30 giorni (subito disponibili per i Pokémon)
 * - lo storico che l'app registra ogni giorno in cui il prezzo si aggiorna
 */
export function PriceTrend({ card }: { card: CardRec }) {
  const hist = useLiveQuery(() => db.prices.get(card.key), [card.key])
  const [hover, setHover] = useState<number | null>(null)
  // con l'Oracolo il consiglio è uno solo: il suo (che tiene già conto di questo storico)
  const oracleModel = useOracle()
  const set = useLiveQuery(() => db.sets.get(card.setKey), [card.setKey])
  // prezzo della versione base della carta (Holo per le carte solo holo), senza il prezzo manuale
  const now = marketPrice(card, fitVariant(card, 'normal')) ?? card.prices?.foil
  const m = marketOf(card)
  const pts = histOf(card, hist?.points) ?? []
  const ref = m?.avg30 ?? (pts.length > 1 ? pts[0].p : undefined)
  const pct = now != null && ref ? ((now - ref) / ref) * 100 : undefined

  if ((now == null && !pts.length) || fromUs(card)) return null // andamento del listino non attendibile: c'è quello dell'Oracolo

  // sparkline
  const W = 260
  const H = 46
  let path = ''
  let xy: [number, number][] = []
  if (pts.length > 1) {
    const min = Math.min(...pts.map((p) => p.p))
    const max = Math.max(...pts.map((p) => p.p))
    const span = max - min || 1
    xy = pts.map((p, i) => [4 + (i / (pts.length - 1)) * (W - 8), 4 + (1 - (p.p - min) / span) * (H - 8)])
    path = xy.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join('')
  }
  const hp = hover != null ? pts[hover] : null
  const fc = now != null ? forecast(pts, now) : undefined
  const hasOracle = !!cardOracle(oracleModel, card, set)

  return (
    <div className="price-trend">
      <div className="trend-head">
        <span className="eyebrow">Andamento del prezzo{isWest(card) ? (mainOf(card) === 'IT' ? ' italiano (stima)' : ' inglese') : ''}</span>
        {pct != null && Math.abs(pct) >= 0.5 ? (
          <span className={`trend-pct ${pct > 0 ? 'up' : 'down'}`}>
            {pct > 0 ? <ArrowUpRight /> : <ArrowDownRight />}
            {pct > 0 ? '+' : ''}
            {pct.toFixed(0)}% {m?.avg30 ? 'sulla media 30 gg' : 'dal primo prezzo'}
          </span>
        ) : pct != null ? (
          <span className="trend-pct muted">
            <Minus /> stabile
          </span>
        ) : null}
      </div>
      {m && (m.avg7 || m.avg30 || m.low) && (
        <div className="trend-avgs">
          {m.trend != null && (
            <span>
              <small>tendenza</small> {euro(m.trend)}
            </span>
          )}
          {m.low != null && (
            <span>
              <small>minimo</small> {euro(m.low)}
            </span>
          )}
          {m.avg7 != null && (
            <span>
              <small>media 7 gg</small> {euro(m.avg7)}
            </span>
          )}
          {m.avg30 != null && (
            <span>
              <small>media 30 gg</small> {euro(m.avg30)}
            </span>
          )}
        </div>
      )}
      {fc && fc.advice !== 'pochi-dati' && !hasOracle && (
        <div className={`forecast f-${fc.advice}`}>
          <div className="forecast-head">
            <span className="mono-label">Previsione</span>
            <b>{ADVICE_LABEL[fc.advice]}</b>
          </div>
          <p>{fc.why}</p>
          <div className="forecast-range" aria-label={`Minimo dell'anno ${euro(fc.min)}, massimo ${euro(fc.max)}`}>
            <span className="forecast-bar">
              <i style={{ left: `${Math.round(fc.position * 100)}%` }} />
            </span>
            <span className="forecast-ends mono">
              <span>min {euro(fc.min)}</span>
              <span>max {euro(fc.max)}</span>
            </span>
          </div>
          {fc.in30 != null && (
            <p className="muted small">
              Tra un mese, se l'andamento continua: circa <b className="num">{euro(fc.in30)}</b>. È una stima, non una certezza.
            </p>
          )}
        </div>
      )}
      {pts.length > 1 ? (
        <div
          className="spark"
          onPointerMove={(e) => {
            const r = e.currentTarget.getBoundingClientRect()
            const x = ((e.clientX - r.left) / r.width) * W
            let best = 0
            xy.forEach(([px], i) => Math.abs(px - x) < Math.abs(xy[best][0] - x) && (best = i))
            setHover(best)
          }}
          onPointerLeave={() => setHover(null)}
        >
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`Prezzo da ${euro(pts[0].p)} a ${euro(pts[pts.length - 1].p)}`}>
            <path className="spark-line" d={path} vectorEffect="non-scaling-stroke" />
            {hover != null && <circle className="spark-dot" cx={xy[hover][0]} cy={xy[hover][1]} r={3} />}
          </svg>
          <div className="spark-foot muted small">
            {hp ? (
              <>
                {new Date(hp.d + 'T12:00:00').toLocaleDateString('it-IT', { day: 'numeric', month: 'short' })}: <b className="num">{euro(hp.p)}</b>
              </>
            ) : (
              <>
                {pts.length} giorni registrati dal {new Date(pts[0].d + 'T12:00:00').toLocaleDateString('it-IT', { day: 'numeric', month: 'short' })}
              </>
            )}
          </div>
        </div>
      ) : (
        <p className="muted small" style={{ margin: '6px 0 0' }}>
          Lo storico si riempie da solo: ogni giorno in cui il prezzo si aggiorna aggiungo un punto.
        </p>
      )}
    </div>
  )
}
