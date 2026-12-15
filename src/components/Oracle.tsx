// Oracolo: riquadro nella scheda carta, grafico della previsione, etichette per i Desideri.
import { useLiveQuery } from 'dexie-react-hooks'
import { Link } from 'react-router-dom'
import { useState } from 'react'
import { db, type CardRec } from '../db'
import type { RarityClass } from '../lib/oracle'
import { cardOracle, recentPrices, useOracle, useOracle2For, whenIn, type CardOracle } from '../lib/oracleData'
import { Oracle2Panel } from './Oracle2'
import { showToast } from '../lib/toast'
import { euro, histOf } from '../lib/value'
import { addWish, updateWish, useWish } from '../lib/wishlist'

/** Le famiglie al plurale, per le frasi */
export const CLASS_PLURAL: Record<RarityClass, string> = {
  base: 'comuni e rare',
  doppia: 'rare doppie',
  ultra: 'ultrarare e full art',
  ir: 'rare illustrazione',
  sir: 'rare illustrazione speciale',
  iper: 'iper rare e segrete',
}

export function OracleIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="4.5" />
      <path d="M12 12l6-6" />
    </svg>
  )
}

const pct = (x: number) => `${x > 0 ? '+' : x < 0 ? '−' : ''}${Math.abs(Math.round(x * 100))} %`
const weeks = (d: number) => Math.max(2, Math.round(d / 7))
function ageText(age: number) {
  if (age < 45) return 'appena uscito'
  if (age < 365) return `di ${Math.round(age / 30)} mesi`
  const y = Math.round(age / 365)
  return y === 1 ? 'di un anno' : `di ${y} anni`
}

/** Il verdetto a parole */
export function verdictWords(o: CardOracle) {
  const { f } = o
  const min = o.price * (1 + f.minPct)
  if (f.verdict === 'aspetta')
    return {
      title: 'Aspetta',
      pill: `circa ${weeks(f.waitDays ?? 14)} settimane`,
      text: `Le ${CLASS_PLURAL[o.cls]} di un set ${ageText(o.age)} di solito scendono ancora. Il minimo previsto è a ${whenIn(f.waitDays ?? 14)}, intorno a ${euro(min)}.`,
      short: `Minimo previsto a ${whenIn(f.waitDays ?? 14)}, circa ${euro(min)}`,
      chip: 'Aspetta',
      tone: 'wait' as const,
    }
  if (f.verdict === 'compra')
    return {
      title: 'Compra adesso',
      pill: `${pct(f.pct90)} in 3 mesi`,
      text: `Le ${CLASS_PLURAL[o.cls]} di un set ${ageText(o.age)} di solito salgono: tra 3 mesi potrebbe costare circa ${euro(o.price * (1 + f.pct90))}.`,
      short: `In salita: tra 3 mesi circa ${pct(f.pct90)}`,
      chip: 'Compra ora',
      tone: 'buy' as const,
    }
  if (o.v2)
    return {
      title: 'Nessun consiglio',
      pill: 'può salire o scendere',
      text: 'Può salire o scendere: i dati non bastano per dirlo. Comprala quando ti serve.',
      short: 'Nessun consiglio: può salire o scendere',
      chip: 'Nessun consiglio',
      tone: 'flat' as const,
    }
  const drift = f.pct90 <= -0.04 ? ` Potrebbe scendere un po’ (circa ${pct(f.pct90)} in 3 mesi), ma non abbastanza da aspettare.` : f.pct90 >= 0.04 ? ` Potrebbe salire un po’ (circa ${pct(f.pct90)} in 3 mesi).` : ''
  return {
    title: 'Stabile',
    pill: 'nessun movimento chiaro',
    text: `Nei prossimi 6 mesi non si vede un movimento netto per le ${CLASS_PLURAL[o.cls]} di un set ${ageText(o.age)}: comprala quando ti serve.${drift}`,
    short: 'Nessun movimento chiaro nei prossimi 6 mesi',
    chip: 'Stabile',
    tone: 'flat' as const,
  }
}

export function sellWords(o: CardOracle) {
  if (o.f.sell === 'vendi') return 'Vendi ora'
  if (o.f.sell === 'tieni') return `Tieni ~${weeks(o.f.maxDays ?? 21)} sett.`
  return 'Prezzo fermo'
}

/** Grafico: prezzo vero degli ultimi 30 giorni + previsione a 6 mesi con la fascia */
export function ForecastChart({ o, past }: { o: CardOracle; past: { d: string; p: number }[] }) {
  const W = 340
  const H = 190
  const X0 = 40
  const X1 = W - 4
  const Y0 = 160
  const Y1 = 10
  const today = Date.now()
  const pastPts = past.map((p) => ({ t: (new Date(p.d).getTime() - today) / 86400000, p: p.p })).filter((p) => p.t >= -31)
  const curve = o.f.curve
  const vals = [...pastPts.map((p) => p.p), ...curve.map((c) => c.lo), ...curve.map((c) => c.hi)]
  const lo = Math.min(...vals) * 0.96
  const hi = Math.max(...vals) * 1.03
  const x = (t: number) => X0 + ((t + 30) / 212) * (X1 - X0)
  const y = (p: number) => Y0 - ((p - lo) / (hi - lo || 1)) * (Y0 - Y1)
  const path = (pts: { t: number; p: number }[]) => pts.map((q, i) => `${i ? 'L' : 'M'}${x(q.t).toFixed(1)} ${y(q.p).toFixed(1)}`).join(' ')
  const past2 = [...pastPts, { t: 0, p: o.price }]
  const fut = curve.map((c) => ({ t: c.t, p: c.e }))
  const band = `M${curve.map((c) => `${x(c.t).toFixed(1)} ${y(c.hi).toFixed(1)}`).join(' L')} L${[...curve].reverse().map((c) => `${x(c.t).toFixed(1)} ${y(c.lo).toFixed(1)}`).join(' L')} Z`
  const ticks = [0, 0.5, 1].map((k) => lo + (hi - lo) * (0.1 + k * 0.8))
  const fmt = (n: number) => (n >= 100 ? Math.round(n).toLocaleString('it-IT') : n.toLocaleString('it-IT', { maximumFractionDigits: n < 10 ? 2 : 1 }))
  const minT = o.f.waitDays
  const minP = o.price * (1 + o.f.minPct)
  return (
    <figure className="oracle-chart" role="img" aria-label={`Prezzo degli ultimi 30 giorni e prezzo previsto per i prossimi 6 mesi. ${verdictWords(o).short}.`}>
      <svg viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={X0} x2={X1} y1={y(t)} y2={y(t)} className="oc-grid" />
            <text x={0} y={y(t) + 4} className="oc-label">
              {fmt(t)}
            </text>
          </g>
        ))}
        <path d={band} className="oc-band" />
        {past2.length > 1 && <path d={path(past2)} className="oc-past" />}
        <path d={path(fut)} className="oc-future" />
        <line x1={x(0)} x2={x(0)} y1={8} y2={Y0} className="oc-today" />
        <circle cx={x(0)} cy={y(o.price)} r={4} className="oc-dot" />
        {o.f.verdict === 'aspetta' && minT != null && (
          <>
            <circle cx={x(minT)} cy={y(minP)} r={5} className="oc-min" />
            <text x={Math.min(x(minT) - 24, X1 - 80)} y={Math.min(y(minP) + 22, Y0 + 2)} className="oc-label oc-min-label">
              MIN {euro(minP)}
            </text>
          </>
        )}
        <text x={x(0) - 12} y={182} className="oc-label oc-strong">
          oggi
        </text>
        <text x={x(91) - 20} y={182} className="oc-label">
          +3 mesi
        </text>
        <text x={X1 - 44} y={182} className="oc-label">
          +6 mesi
        </text>
      </svg>
      <figcaption>
        <span>
          <i className="k-past" />
          prezzo vero
        </span>
        <span>
          <i className="k-future" />
          previsto
        </span>
        <span>
          <i className="k-band" />
          metà dei casi
        </span>
      </figcaption>
    </figure>
  )
}

export function Confidence({ o, days }: { o: CardOracle; days: number }) {
  const lvl = o.f.confidence === 'alta' ? 3 : o.f.confidence === 'media' ? 2 : 1
  const label = o.f.confidence.charAt(0).toUpperCase() + o.f.confidence.slice(1)
  return (
    <div className="oracle-conf">
      <div>
        <span className="mono-label">Fiducia</span>
        <span className="conf-bars" role="img" aria-label={`Fiducia ${o.f.confidence}: ${lvl} su 3`}>
          {[1, 2, 3].map((i) => (
            <i key={i} className={i <= lvl ? 'on' : ''} />
          ))}
        </span>
      </div>
      <p>
        {label}: {o.f.samples} {o.f.samples === 1 ? 'carta simile' : 'carte simili'} e {days} {days === 1 ? 'giorno' : 'giorni'} di dati. Ogni giorno l’oracolo impara. Non è una certezza.
      </p>
    </div>
  )
}

/** Riquadro "Oracolo" della scheda carta */
export function OraclePanel({ card }: { card: CardRec }) {
  const m = useOracle()
  const set = useLiveQuery(() => db.sets.get(card.setKey), [card.setKey])
  const hist = useLiveQuery(() => db.prices.get(card.key), [card.key, card.priceAt])
  const past = histOf(card, useLiveQuery(() => recentPrices(card.key), [card.key, card.priceAt])) ?? []
  const wish = useWish(card.key)
  const [busy, setBusy] = useState(false)
  useOracle2For(card.apiId)
  const o = cardOracle(m, card, set, hist?.points)
  if (!m || !o) return null
  if (o.v2) return <Oracle2Panel card={card} o={o as CardOracle & { v2: NonNullable<CardOracle['v2']> }} />
  const w = verdictWords(o)
  const min = Math.round(o.price * (1 + o.f.minPct) * 100) / 100

  const alertAt = async () => {
    setBusy(true)
    if (wish) await updateWish(card.key, { targetPrice: min })
    else await addWish(card, min)
    setBusy(false)
    showToast(`Ti avviso quando scende a ${euro(min)}`)
  }

  return (
    <section className={`oracle-panel t-${w.tone}`} aria-label="Oracolo">
      <div className="oracle-head">
        <span className="mono-label oracle-eyebrow">
          <OracleIcon />
          Oracolo
        </span>
        <span className="muted small">prossimi 6 mesi</span>
      </div>
      <div className="oracle-verdict">
        <span className="oracle-title">{w.title}</span>
        <span className="oracle-pill">{w.pill}</span>
      </div>
      <p className="oracle-text">{w.text}</p>
      <ForecastChart o={o} past={past} />
      <div className="oracle-tiles">
        <div>
          <span className="muted small">{o.f.verdict === 'compra' ? 'Al massimo' : 'Al minimo'}</span>
          <b className={`num ${o.f.verdict === 'aspetta' ? 'tone' : ''}`}>{pct(o.f.verdict === 'compra' ? o.f.maxPct : o.f.minPct)}</b>
        </div>
        <div>
          <span className="muted small">Tra 3 mesi</span>
          <b className="num">{pct(o.f.pct90)}</b>
        </div>
        <div>
          <span className="muted small">Se ce l’hai</span>
          <b className="sell">{sellWords(o)}</b>
        </div>
      </div>
      <Confidence o={o} days={m.days} />
      <div className="oracle-actions">
        {o.f.verdict === 'aspetta' ? (
          <button className="btn" onClick={alertAt} disabled={busy || wish?.targetPrice === min}>
            {wish?.targetPrice === min ? 'Avviso attivo' : `Avvisami a ${euro(min)}`}
          </button>
        ) : (
          <span />
        )}
        <Link to="/oracolo" className="btn ghost">
          Come ragiona
        </Link>
      </div>
    </section>
  )
}

/** Etichetta del verdetto (Desideri) */
export function OracleChip({ o }: { o: CardOracle }) {
  const w = verdictWords(o)
  return <span className={`oracle-chip t-${w.tone}`}>{w.chip}</span>
}

/** Mini curva per i Desideri: previsione a 6 mesi e il tuo prezzo tratteggiato */
export function MiniForecast({ o, target }: { o: CardOracle; target?: number }) {
  const pts = o.f.curve.filter((_, i) => i % 4 === 0 || i === o.f.curve.length - 1)
  const all = [...pts.map((c) => c.e), ...(target ? [target] : [])]
  const lo = Math.min(...all) * 0.97
  const hi = Math.max(...all) * 1.03
  const y = (q: number) => 32 - ((q - lo) / (hi - lo || 1)) * 30
  const x = (t: number) => 2 + (t / 182) * 116
  const d = pts.map((c, i) => `${i ? 'L' : 'M'}${x(c.t).toFixed(1)} ${y(c.e).toFixed(1)}`).join(' ')
  const w = verdictWords(o)
  return (
    <svg className={`oracle-mini t-${w.tone}`} viewBox="0 0 120 34" width="120" height="34" role="img" aria-label={`Prezzo previsto nei prossimi 6 mesi: ${w.short}`}>
      {target != null && <line x1="0" x2="120" y1={y(target)} y2={y(target)} className="om-target" />}
      <path d={d} className="om-line" />
      <circle cx={2} cy={y(pts[0].e)} r={3} className="om-dot" />
    </svg>
  )
}
