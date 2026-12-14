// Oracolo 2 nella scheda carta: verdetto grande con prezzo obiettivo, grafico del prezzo vero degli ultimi due anni
// che continua nella previsione (da toccare), avviso al prezzo obiettivo, pagella e tre motivi.
import { useRef, useState, type PointerEvent } from 'react'
import { Bell, BellRing, CalendarDays, Check, Layers, Minus, TrendingDown, TrendingUp, Trophy } from 'lucide-react'
import type { CardRec } from '../db'
import type { CardOracle } from '../lib/oracleData'
import type { Reason, SigReason, V2Info, Why } from '../lib/oracle2Card'
import { showToast } from '../lib/toast'
import { euro } from '../lib/value'
import { addWish, updateWish, useWish, useWishlist } from '../lib/wishlist'
import { getModel2 } from '../lib/oracle2Data'
import { Link } from 'react-router-dom'
import type { AdviceStat, Cls2 } from '../lib/oracle2'
import { CardImage } from './CardImage'

const VERDICT: Record<V2Info['verdict'], string> = { aspetta: 'Aspetta', compra: 'Compra ora', fermo: 'Nessun consiglio' }
const DAY = 86400000
const shortDate = (t: number) => new Date(t).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' })
const monthYear = (t: number) => new Date(t).toLocaleDateString('it-IT', { month: 'short', year: 'numeric' })

function Chart({ v, price }: { v: V2Info; price: number }) {
  const W = 358
  const H = 170
  const ref = useRef<HTMLDivElement>(null)
  const [i, setI] = useState(-1)
  const now = Date.now()
  const pts = [
    ...v.past.map((p) => ({ t: new Date(p.d).getTime(), p: p.p, fut: false })).filter((p) => p.t < now - 3 * DAY),
    { t: now, p: price, fut: false },
    ...(v.line ? v.curve.slice(1) : []).map((c) => ({ t: now + c.t * DAY, p: c.e, fut: true })),
  ]
  const t0 = pts[0].t
  const t1 = now + v.curve[v.curve.length - 1].t * DAY
  const vals = [...pts.map((p) => p.p), ...v.curve.map((c) => c.lo), ...v.curve.map((c) => c.hi), v.target]
  const lo = Math.min(...vals) * 0.92
  const hi = Math.max(...vals) * 1.05
  const X = (t: number) => ((t - t0) / (t1 - t0 || 1)) * W
  const Y = (p: number) => H - ((p - lo) / (hi - lo || 1)) * H
  const line = (xs: { t: number; p: number }[]) => xs.map((q, k) => `${k ? 'L' : 'M'}${X(q.t).toFixed(1)} ${Y(q.p).toFixed(1)}`).join(' ')
  const past = pts.filter((p) => !p.fut)
  const fut = [{ t: now, p: price }, ...pts.filter((p) => p.fut)]
  const band = `${v.curve.map((c, k) => `${k ? 'L' : 'M'}${X(now + c.t * DAY).toFixed(1)} ${Y(c.hi).toFixed(1)}`).join(' ')} ${[...v.curve]
    .reverse()
    .map((c) => `L${X(now + c.t * DAY).toFixed(1)} ${Y(c.lo).toFixed(1)}`)
    .join(' ')} Z`
  const zoneY = Y(v.target)
  const scrub = (e: PointerEvent) => {
    const r = ref.current!.getBoundingClientRect()
    const t = t0 + ((e.clientX - r.left) / r.width) * (t1 - t0)
    let best = 0
    pts.forEach((p, k) => Math.abs(p.t - t) < Math.abs(pts[best].t - t) && (best = k))
    setI(best)
  }
  const cur = i >= 0 ? pts[i] : undefined
  const drop = v.line && v.verdict === 'aspetta' ? v.curve.reduce((a, c) => (c.e < a.e ? c : a), v.curve[0]) : undefined
  return (
    <div className="o2-chart" ref={ref} onPointerMove={scrub} onPointerDown={scrub} onPointerLeave={() => setI(-1)}>
      <div className="o2-tip" style={{ left: Math.max(56, Math.min(W - 56, cur ? X(cur.t) : 0)) * (100 / W) + '%', opacity: cur ? 1 : 0 }} aria-hidden={!cur}>
        <span>{cur ? shortDate(cur.t) + (cur.fut ? ' · previsto' : '') : ''}</span> <b>{cur ? euro(cur.p) : ''}</b>
      </div>
      <svg
        viewBox={`0 0 ${W} 190`}
        role="img"
        aria-label={`Prezzo degli ultimi due anni e previsione per i prossimi tre mesi. Oggi ${euro(price)}. ${VERDICT[v.verdict]}, ${v.headline}.`}
      >
        {zoneY < H && <rect x="0" y={zoneY} width={W} height={H - zoneY} className="o2-zone" />}
        {zoneY < H - 16 && (
          <text x="4" y={zoneY + 14} className="o2-zone-t">
            sotto {euro(v.target)}: buono per comprare
          </text>
        )}
        <line x1={X(now)} x2={X(now)} y1="0" y2={H} className="o2-today" />
        <path d={band} className="o2-band" />
        <path d={line(past)} className="o2-past" pathLength={1} />
        {v.line && <path d={line(fut)} className="o2-fut" />}
        {drop && <circle cx={X(now + drop.t * DAY)} cy={Y(drop.e)} r="4" className="o2-low" />}
        <circle cx={X(now)} cy={Y(price)} r="5" className="o2-dot" />
        {cur && (
          <>
            <line x1={X(cur.t)} x2={X(cur.t)} y1="0" y2={H} className="o2-cur" />
            <circle cx={X(cur.t)} cy={Y(cur.p)} r="4" className="o2-cur-dot" />
          </>
        )}
        {X(now) > 70 && (
          <text x="0" y="188" className="o2-axis">
            {monthYear(t0)}
          </text>
        )}
        <text x={X(now)} y="188" textAnchor="middle" className="o2-axis">
          oggi
        </text>
        <text x={W} y="188" textAnchor="end" className="o2-axis">
          {monthYear(t1)}
        </text>
      </svg>
    </div>
  )
}

const ICON = { trend: TrendingUp, calendar: CalendarDays, set: Layers, trophy: Trophy, calm: Minus }
export function Reasons({ list }: { list: Reason[] }) {
  if (!list.length) return null
  return (
    <section className="pg-sec o2-why" aria-label="Perché">
      <div className="pg-sec-h">
        <h2>Perché</h2>
        <span>i motivi più forti</span>
      </div>
      <div className="lp">
        {list.map((r) => {
          const I = ICON[r.icon]
          return (
            <div className="lp-row" key={r.title}>
              <I />
              <span className="lp-t">
                <b>{r.title}</b>
                <small>{r.text}</small>
              </span>
            </div>
          )
        })}
      </div>
    </section>
  )
}

const pct100 = (x: number) => Math.round(x * 100)
function WhyGroup({ dir, list }: { dir: 'su' | 'giu'; list: SigReason[] }) {
  if (!list.length) return null
  const I = dir === 'su' ? TrendingUp : TrendingDown
  const word = dir === 'su' ? 'salite' : 'scese'
  return (
    <div className={`o2w-g o2w-${dir}`}>
      <h3 className="o2w-h">
        <I aria-hidden="true" />
        {dir === 'su' ? 'Cosa la spinge su' : 'Cosa la spinge giù'}
      </h3>
      <div className="lp">
        {list.map((r) => (
          <div className="o2w-r" key={r.id}>
            <span className="lp-t">
              <b>{r.title}</b>
              <small>{r.text}</small>
            </span>
            <div className="o2w-bars" role="img" aria-label={`${word} ${pct100(r.share)} volte su 100, di solito ${pct100(r.usual)}`}>
              <span>{word}</span>
              <span className="o2w-bar">
                <i style={{ width: `${pct100(r.share)}%` }} />
              </span>
              <b className="num">{pct100(r.share)}</b>
              <span>di solito</span>
              <span className="o2w-bar u">
                <i style={{ width: `${pct100(r.usual)}%` }} />
              </span>
              <span className="num">{pct100(r.usual)}</span>
            </div>
            <small className="o2w-n">
              {r.other ? `${dir === 'su' ? 'Scese' : 'Salite'} ${pct100(r.other.share)} volte su 100 (di solito ${pct100(r.other.usual)}). ` : ''}
              Su {r.n.toLocaleString('it-IT')} casi veri, 3 mesi dopo.
            </small>
          </div>
        ))}
      </div>
    </div>
  )
}

/** Motivi controllati sul passato: cosa spinge su, cosa spinge giù, cosa conta poco */
export function WhyBlock({ why }: { why: Why }) {
  if (!why.up.length && !why.down.length && !why.weak.length) return null
  return (
    <section className="pg-sec o2-why" aria-label="Perché">
      <div className="pg-sec-h">
        <h2>Perché</h2>
        <span>ogni motivo è controllato sui prezzi passati</span>
      </div>
      <WhyGroup dir="su" list={why.up} />
      <WhyGroup dir="giu" list={why.down} />
      {why.weak.length > 0 && (
        <div className="o2w-g o2w-weak">
          <h3 className="o2w-h">
            <Minus aria-hidden="true" />
            Conta poco
          </h3>
          <div className="lp">
            {why.weak.map((w) => (
              <div className="o2w-r" key={w.title}>
                <span className="lp-t">
                  <b>{w.title}</b>
                  <small>{w.text}</small>
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
      <p className="o2w-foot">«Salita» o «scesa» vuol dire di almeno il 5% dopo 3 mesi. I numeri sono di carte della stessa rarità, quando ce ne sono abbastanza.</p>
    </section>
  )
}

/** Riquadro scuro con verdetto, grafico e avviso */
export function Oracle2Panel({ card, o }: { card: CardRec; o: CardOracle & { v2: V2Info } }) {
  const v = o.v2
  const wish = useWish(card.key)
  const [busy, setBusy] = useState(false)
  const on = wish?.targetPrice === v.target
  const toggle = async () => {
    setBusy(true)
    if (on) {
      await updateWish(card.key, { targetPrice: undefined })
      showToast('Avviso tolto')
    } else {
      if (wish) await updateWish(card.key, { targetPrice: v.target })
      else await addWish(card, v.target)
      showToast(`Ti avviso quando scende a ${euro(v.target)}`)
    }
    setBusy(false)
  }
  const right = v.right ? Math.round((v.right[0] / v.right[1]) * 100) : undefined
  return (
    <>
      <section className={`o2 t-${v.verdict}`} aria-label="Oracolo">
        <div className="o2-head">
          <div className="o2-verdict">
            <span className="o2-kicker">Oracolo, per i prossimi 3 mesi</span>
            <span className="o2-big">{VERDICT[v.verdict]}</span>
            <span className="o2-line">{v.headline}</span>
          </div>
          <div className="o2-now">
            <span>oggi</span>
            <b className="num">{euro(o.price)}</b>
          </div>
        </div>
        <Chart v={v} price={o.price} />
        <div className="o2-legend" aria-hidden="true">
          <span>
            <i />
            prezzo vero
          </span>
          {v.line && (
            <span>
              <i className="f" />
              previsto
            </span>
          )}
          <span>
            <i className="b" />
            un caso su due qui dentro
          </span>
        </div>
        <button className={`o2-alert${on ? ' on' : ''}`} onClick={toggle} disabled={busy} aria-pressed={on}>
          {on ? <BellRing /> : <Bell />}
          {on ? `Ti avviso a ${euro(v.target)}` : `Avvisami a ${euro(v.target)}`}
        </button>
        {right != null && (
          <p className="o2-score">
            <Check />
            <span>
              Quando dice <b>{VERDICT[v.verdict]}</b> {v.rightAll ? 'in generale' : CLS_ON[v.cls]} ha ragione <b>{right} volte su 100</b>.
              {v.chance != null && ` A caso sarebbero ${Math.round(v.chance * 100)}.`}
            </span>
          </p>
        )}
      </section>
      {v.why ? <WhyBlock why={v.why} /> : <Reasons list={v.reasons} />}
      <p className="pg-foot o2-foot">
        Prezzo di oggi da Cardmarket. L’andamento passato viene dai prezzi di vendita americani (TCGplayer), {v.weeks} settimane da{' '}
        {v.weeks >= 100 ? 'febbraio 2024' : 'quando è iniziato lo storico'}, riportati al prezzo europeo.
        {v.active ? '' : ' Per ora le previsioni non hanno battuto “il prezzo resta uguale” nella verifica: l’Oracolo indica solo il prezzo obiettivo realistico.'}
      </p>
    </>
  )
}

const CLS_NAME: Record<Cls2, string> = {
  sir: 'Illustrazioni speciali',
  ir: 'Illustrazioni',
  iper: 'Iper rare e segrete',
  ultra: 'Ultrarare',
  doppia: 'Rare doppie',
  base: 'Comuni e rare',
}

const CLS_ON: Record<Cls2, string> = {
  sir: 'sulle illustrazioni speciali',
  ir: 'sulle illustrazioni',
  iper: 'sulle iper rare e segrete',
  ultra: 'sulle ultrarare',
  doppia: 'sulle rare doppie',
  base: 'sulle comuni e rare',
}

/** Barra con la tacca del caso: più la barra la supera, più il consiglio serve */
function ChanceBar({ v, c }: { v: number; c: number }) {
  return (
    <span className="o2-cb" aria-hidden="true">
      <i style={{ width: `${v}%` }} />
      <em style={{ left: `${c}%` }} />
    </span>
  )
}

/** Pagella dei consigli che l'app mostra davvero, sempre accanto a quanto verrebbe a caso */
export function OracleScore() {
  const [tab, setTab] = useState<'aspetta' | 'compra'>('aspetta')
  const a = getModel2()?.advice
  const all = a?.cls.all
  if (!a || !all || a.tot < 100) return null
  const p100 = (s: AdviceStat) => [Math.round((s[0] / s[1]) * 100), Math.round(s[2] * 100)] as const
  const keys = Object.keys(CLS_NAME) as Cls2[]
  // famiglie dove il consiglio batte il caso di poco: lo diciamo
  const weak = keys.filter((k) => {
    const s = a.cls[k]?.[tab]
    return s && s[1] >= 50 && s[0] / s[1] - s[2] < 0.08
  })
  return (
    <section className="o2 o2-score-box pg-sec" aria-label="Pagella">
      <div className="o2-verdict">
        <h2>Quanto ci prende</h2>
        <span className="o2-kicker">messo alla prova sul passato, su {a.tot.toLocaleString('it-IT')} casi veri</span>
      </div>
      <div className="o2-duo">
        {(['aspetta', 'compra'] as const).map((k) => {
          const s = all[k]
          if (!s) return null
          const [v, c] = p100(s)
          return (
            <div key={k}>
              <span className="w">{VERDICT[k]}</span>
              <b className="num">
                {v}
                <small>su 100</small>
              </b>
              <ChanceBar v={v} c={c} />
              <span>a caso {c}</span>
            </div>
          )
        })}
      </div>
      <p className="o2-score-text">Dà un consiglio a circa {Math.round((a.given / a.tot) * 100)} carte su 100. Per le altre non lo sa, e te lo dice.</p>
      <div className="o2-tg" role="group" aria-label="Quale consiglio">
        {(['aspetta', 'compra'] as const).map((k) => (
          <button key={k} aria-pressed={tab === k} onClick={() => setTab(k)}>
            {VERDICT[k]}
          </button>
        ))}
      </div>
      <div>
        {keys.map((k) => {
          const s = a.cls[k]?.[tab]
          const x = s && s[1] >= 50 ? p100(s) : undefined
          return (
            <div key={k} className="o2-rw">
              <span>{CLS_NAME[k]}</span>
              {x ? (
                <>
                  <ChanceBar v={x[0]} c={x[1]} />
                  <span className="num" aria-label={`${x[0]} su 100, a caso ${x[1]}`}>
                    {x[0]}
                  </span>
                </>
              ) : (
                <span className="off">{s ? 'troppo pochi casi' : 'qui non lo dice mai'}</span>
              )}
            </div>
          )
        })}
      </div>
      <p className="o2-key" aria-hidden="true">
        <span>
          <i />
          ha avuto ragione
        </span>
        <span>
          <i className="c" />a caso
        </span>
      </p>
      <p className="o2-score-text">
        {tab === 'aspetta' ? '“Aspetta” è giusto se entro 3 mesi la carta costa almeno il 5% in meno.' : '“Compra ora” è giusto se in 3 mesi la carta sale almeno del 3% senza scendere più del 5%.'}
        {weak.length > 0 && ` ${new Intl.ListFormat('it').format(weak.map((k) => CLS_ON[k])).replace(/^./, (x) => x.toUpperCase())} batte il caso di poco.`}
      </p>
    </section>
  )
}

/** Avvisi a prezzo obiettivo (dai Desideri) */
export function OracleAlerts() {
  const list = useWishlist()
  const goals = (list ?? []).filter((w) => w.wish.targetPrice != null && w.card && w.price != null).slice(0, 8)
  if (!goals.length) return null
  return (
    <section className="pg-sec" aria-label="I tuoi avvisi">
      <div className="pg-sec-h">
        <h2>I tuoi avvisi</h2>
        <Link to="/liste">ti scrivo quando ci arriva</Link>
      </div>
      <div className="lp">
        {goals.map((w) => {
          const t = w.wish.targetPrice!
          const p = w.price!
          const ok = p <= t
          // quanto manca: 100% = ci sei
          const prog = ok ? 100 : Math.max(4, Math.min(96, Math.round((t / p) * 100)))
          return (
            <div className="lp-row" key={w.wish.key}>
              <CardImage card={w.card!} className="st-thumb" />
              <span className="lp-t">
                <b>{w.wish.name}</b>
                <small className="num">
                  {euro(p)} oggi · obiettivo {euro(t)}
                </small>
                <span className="dk-bar" aria-hidden="true">
                  <i style={{ width: `${prog}%`, background: ok ? 'var(--good)' : undefined }} />
                </span>
              </span>
              <span className={`pill ${ok ? 'good' : 'wait'}`}>{ok ? 'Ci siamo' : 'Aspetto'}</span>
            </div>
          )
        })}
      </div>
    </section>
  )
}
