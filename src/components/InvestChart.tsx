// Grafico degli investimenti (idea 48): quanto valgono contro quanto hai speso, nel tempo,
// e quale tipo (singole, sigillati, gradate) sta andando meglio.
import { useEffect, useMemo, useState } from 'react'
import { db } from '../db'
import { INV_KIND_LABEL, today, type Holding, type InvKind } from '../lib/invest'
import { sealedHistory } from '../lib/sealed'
import { investSeries, monthsAgo, type InvLine, type Pt } from '../lib/sealedCore'
import { euro } from '../lib/value'

type Range = '1m' | '3m' | 'all'
const RANGES: [Range, string][] = [
  ['1m', '1 mese'],
  ['3m', '3 mesi'],
  ['all', 'Tutto'],
]

/** Prezzi passati di un pezzo, riportati al valore di oggi (così condizioni e lingua contano come oggi) */
async function pointsOf(h: Holding): Promise<Pt[]> {
  if (h.kind === 'gradata') return []
  let pts: Pt[] = []
  if (h.card) pts = ((await db.prices.get(h.card.key))?.points ?? []).map((x) => ({ d: x.d, p: x.p }))
  else if (h.unique?.cmId) {
    const u = h.unique
    pts = await sealedHistory({ cmId: u.cmId!, exp: u.cmExp, tcgId: u.tcgId, tcgSet: u.tcgSet }).catch(() => [])
  }
  const last = pts[pts.length - 1]?.p
  if (!last || !h.each) return pts
  const k = h.each / last
  return pts.map((x) => ({ ...x, p: x.p * k }))
}

export function InvestChart({ hs }: { hs: Holding[] }) {
  const [lines, setLines] = useState<InvLine[]>()
  const [range, setRange] = useState<Range>('3m')
  const sig = hs.map((h) => `${h.key}:${h.n}:${h.each}:${h.at}`).join('|')
  useEffect(() => {
    let live = true
    Promise.all(hs.map(async (h) => ({ at: h.at, n: h.n, paid: h.paid, each: h.each, pts: await pointsOf(h) }))).then((l) => live && setLines(l))
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig])

  const series = useMemo(() => {
    if (!lines) return []
    const all = investSeries(lines, today())
    const from = range === '1m' ? monthsAgo(1) : range === '3m' ? monthsAgo(3) : undefined
    const out = from ? all.filter((x) => x.d >= from) : all
    return out.length >= 2 ? out : all.slice(-2)
  }, [lines, range])

  const byKind = useMemo(() => {
    const out: { k: InvKind; pct: number }[] = []
    for (const k of ['singola', 'sigillato', 'gradata'] as InvKind[]) {
      const xs = hs.filter((h) => h.kind === k && h.paid != null && h.paid > 0)
      const paid = xs.reduce((a, h) => a + h.paid!, 0)
      const value = xs.reduce((a, h) => a + h.value, 0)
      if (paid > 0) out.push({ k, pct: ((value - paid) / paid) * 100 })
    }
    return out.sort((a, b) => b.pct - a.pct)
  }, [hs])

  if (!hs.length) return null
  const W = 320
  const H = 130
  const vals = series.flatMap((x) => [x.value, x.spent])
  const lo = Math.min(...vals) * 0.95
  const hi = Math.max(...vals) * 1.05 || 1
  const X = (i: number) => 8 + (i / Math.max(1, series.length - 1)) * (W - 16)
  const Y = (v: number) => 8 + (1 - (v - lo) / (hi - lo || 1)) * (H - 16)
  const path = (f: (x: (typeof series)[number]) => number) => series.map((x, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(f(x)).toFixed(1)}`).join('')
  const maxAbs = Math.max(10, ...byKind.map((x) => Math.abs(x.pct)))
  const hasPaid = series.some((x) => x.spent > 0)

  return (
    <section className="inv-chart" aria-label="Andamento degli investimenti">
      <div className="row gap filters" role="radiogroup" aria-label="Periodo">
        {RANGES.map(([k, label]) => (
          <button key={k} role="radio" aria-checked={range === k} className={`chip ${range === k ? 'active' : ''}`} onClick={() => setRange(k)}>
            {label}
          </button>
        ))}
      </div>
      {!lines ? (
        <div className="inv-chart-box skeleton" aria-label="Carico i prezzi passati" />
      ) : series.length < 2 ? (
        <p className="muted small">Il grafico compare dal secondo giorno dopo il primo acquisto.</p>
      ) : (
        <div className="inv-chart-box">
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`Valore da ${euro(series[0].value)} a ${euro(series[series.length - 1].value)}, speso ${euro(series[series.length - 1].spent)}`}>
            {hasPaid && <path className="ic-spent" d={path((x) => x.spent)} vectorEffect="non-scaling-stroke" />}
            <path className="ic-value" d={path((x) => x.value)} vectorEffect="non-scaling-stroke" />
          </svg>
          <div className="sh-legend muted small">
            <span>
              <i className="sh-key eu" /> quanto valgono
            </span>
            {hasPaid && (
              <span>
                <i className="sh-key spent" /> quanto hai speso
              </span>
            )}
          </div>
        </div>
      )}

      {byKind.length > 0 && (
        <>
          <h3 className="inv-chart-h">Cosa sta andando meglio</h3>
          <div className="inv-kinds">
            {byKind.map(({ k, pct }) => (
              <div key={k} className="inv-kind">
                <span>{INV_KIND_LABEL[k]}</span>
                <span className="inv-kind-bar" aria-hidden="true">
                  <i className={pct >= 0 ? 'up' : 'down'} style={{ width: `${Math.max(3, (Math.abs(pct) / maxAbs) * 100)}%` }} />
                </span>
                <b className={`num ${pct >= 0 ? 'up' : 'down'}`}>
                  {pct >= 0 ? '+' : '−'}
                  {Math.abs(Math.round(pct))}%
                </b>
              </div>
            ))}
          </div>
          <p className="muted small">Guadagno rispetto a quanto hai pagato, per tipo. Le gradate restano al valore di oggi: non c'è uno storico dei loro prezzi.</p>
        </>
      )}
    </section>
  )
}
