// Andamento del prezzo di un sigillato (idea 45) e allarme ristampa (idea 50).
// Prima del primo prezzo Cardmarket registrato, la linea tratteggiata è l'andamento del mercato americano.
import { TriangleAlert } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import type { UniqueRec } from '../db'
import { sealedHistory, type Reprint } from '../lib/sealed'
import { useReprint } from '../lib/useReprint'
import { extremes, monthsAgo, since, whenLabel, type Pt } from '../lib/sealedCore'
import { euro } from '../lib/value'

type Range = '3m' | '1y' | 'all'
const RANGES: [Range, string][] = [
  ['3m', '3 mesi'],
  ['1y', '1 anno'],
  ['all', 'Tutto'],
]

export function ReprintBanner({ r, set, mine }: { r: Reprint; set?: string; mine?: boolean }) {
  return (
    <div className="reprint" role="note">
      <TriangleAlert aria-hidden="true" />
      <div>
        <b>Possibile ristampa</b>
        <p>
          In una settimana {r.n} prodotti{set ? ` di ${set}` : ' di questo set'} sono scesi insieme (in media {r.pct}%). Di solito succede quando arrivano nuove scorte.{' '}
          {mine ? 'Se vuoi vendere, meglio presto; se vuoi comprare, meglio aspettare.' : 'Se vuoi comprare, meglio aspettare qualche settimana.'}
        </p>
      </div>
    </div>
  )
}

export function SealedHistory({ u }: { u: UniqueRec }) {
  const [pts, setPts] = useState<Pt[]>()
  const [range, setRange] = useState<Range>('1y')
  const [hover, setHover] = useState<number | null>(null)
  const reprint = useReprint(u.cmExp)
  useEffect(() => {
    if (!u.cmId) return
    let live = true
    sealedHistory({ cmId: u.cmId, exp: u.cmExp, tcgId: u.tcgId, tcgSet: u.tcgSet, price: u.valueManual ? undefined : u.value })
      .then((p) => live && setPts(p))
      .catch(() => live && setPts([]))
    return () => {
      live = false
    }
  }, [u.cmId, u.cmExp, u.tcgId, u.tcgSet, u.value, u.valueManual])

  const view = useMemo(() => (pts ? since(pts, range === '3m' ? monthsAgo(3) : range === '1y' ? monthsAgo(12) : undefined) : []), [pts, range])
  if (!u.cmId) return null

  const W = 320
  const H = 120
  const ex = extremes(view)
  const lo = ex ? ex.min.p * 0.95 : 0
  const hi = ex ? ex.max.p * 1.05 : 1
  const xy = view.map((p, i) => [8 + (i / Math.max(1, view.length - 1)) * (W - 16), 8 + (1 - (p.p - lo) / (hi - lo || 1)) * (H - 16)] as const)
  const line = (from: number, to: number) => xy.slice(from, to).map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join('')
  const split = view.findIndex((p) => !p.us) // primo punto Cardmarket
  const usEnd = split < 0 ? view.length : split + 1
  const first = view[0]
  const last = view[view.length - 1]
  const pct = first && last && first.p ? ((last.p - first.p) / first.p) * 100 : undefined

  // massimo e minimo da quando lo hai (o del periodo), e quanto è cambiato dall'acquisto
  const owned = pts && u.acquiredAt ? pts.filter((p) => p.d >= u.acquiredAt!) : []
  const ownEx = extremes(owned.length >= 2 ? owned : view)
  const each = u.value
  const diff = each != null && u.paid != null ? (each - u.paid) * (u.qty ?? 1) : undefined
  const diffPct = each != null && u.paid ? ((each - u.paid) / u.paid) * 100 : undefined
  const hp = hover != null ? view[hover] : null

  return (
    <div className="sealed-hist">
      <div className="trend-head">
        <span className="eyebrow">Andamento del prezzo</span>
        {pct != null && view.length > 1 && (
          <span className={`trend-pct ${pct >= 0 ? 'up' : 'down'}`}>
            {pct >= 0 ? '+' : ''}
            {pct.toFixed(0)}% in {RANGES.find((r) => r[0] === range)![1].toLowerCase()}
          </span>
        )}
      </div>
      <div className="row gap filters" role="radiogroup" aria-label="Periodo">
        {RANGES.map(([k, label]) => (
          <button key={k} role="radio" aria-checked={range === k} className={`chip ${range === k ? 'active' : ''}`} onClick={() => setRange(k)}>
            {label}
          </button>
        ))}
      </div>
      {pts === undefined ? (
        <div className="sealed-hist-chart skeleton" aria-label="Carico lo storico" />
      ) : view.length < 2 ? (
        <p className="muted small">Lo storico di questo prodotto si sta ancora raccogliendo: tra qualche giorno qui vedrai la curva del prezzo.</p>
      ) : (
        <div
          className="sealed-hist-chart"
          onPointerMove={(e) => {
            const r = e.currentTarget.getBoundingClientRect()
            const x = ((e.clientX - r.left) / r.width) * W
            let best = 0
            xy.forEach(([px], i) => Math.abs(px - x) < Math.abs(xy[best][0] - x) && (best = i))
            setHover(best)
          }}
          onPointerLeave={() => setHover(null)}
        >
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`Prezzo da ${euro(first.p)} a ${euro(last.p)}`}>
            {split !== 0 && <path className="sh-us" d={line(0, usEnd)} vectorEffect="non-scaling-stroke" />}
            {split >= 0 && <path className="sh-eu" d={line(split, view.length)} vectorEffect="non-scaling-stroke" />}
            {hover != null && <circle className="spark-dot" cx={xy[hover][0]} cy={xy[hover][1]} r={3} />}
          </svg>
          <div className="sh-legend muted small">
            {hp ? (
              <span className="num">
                {new Date(hp.d).toLocaleDateString('it-IT')}: {euro(hp.p)}
                {hp.us ? ' (mercato americano)' : ''}
              </span>
            ) : (
              <>
                {split !== 0 && (
                  <span>
                    <i className="sh-key us" /> prima: andamento del mercato americano
                  </span>
                )}
                {split >= 0 && (
                  <span>
                    <i className="sh-key eu" /> Cardmarket
                  </span>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {reprint && <ReprintBanner r={reprint} set={u.franchise} mine />}

      {ownEx && view.length > 1 && (
        <dl className="sh-kv">
          <div>
            <dt>{owned.length >= 2 ? 'Massimo da quando lo hai' : 'Massimo del periodo'}</dt>
            <dd className="num">
              {euro(ownEx.max.p)} · {whenLabel(ownEx.max.d)}
            </dd>
          </div>
          <div>
            <dt>Minimo</dt>
            <dd className="num">
              {euro(ownEx.min.p)} · {whenLabel(ownEx.min.d)}
            </dd>
          </div>
          {diff != null && diffPct != null && (
            <div>
              <dt>Da quando lo hai comprato</dt>
              <dd className={`num ${diff >= 0 ? 'up' : 'down'}`}>
                {diffPct >= 0 ? '+' : ''}
                {diffPct.toFixed(1).replace('.', ',')}% · {diff >= 0 ? '+' : ''}
                {euro(diff)}
              </dd>
            </div>
          )}
        </dl>
      )}
    </div>
  )
}
