// Quanto offrire all'asta (dalla scheda carta): un numero da non superare
import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { db } from '../db'
import { PageHead } from '../components/SectionNav'
import { Answer, CopyPick, LowField, useResalePct, WhySwitch, type Why } from '../components/BuyParts'
import { CardImage } from '../components/CardImage'
import { auction } from '../lib/auctionCore'
import { resale } from '../lib/buyCore'
import { selLabel, startSel, type CopySel } from '../lib/copyPick'
import { readEuro } from '../lib/flipCore'
import { cardV2 } from '../lib/oracle2Card'
import { useOracle2For } from '../lib/oracleData'
import { euro, priceFor } from '../lib/value'
import { trustOf } from '../components/PriceTrust'
import { ItemPicker } from './DealPage'

const WHERE = [
  { id: 'ebay', label: 'eBay', fees: 5 },
  { id: 'whatnot', label: 'Whatnot', fees: 6 },
  { id: 'fiera', label: 'Fiera, dal vivo', fees: 0 },
] as const

export function AuctionPage() {
  const [sp] = useSearchParams()
  const navigate = useNavigate()
  const key = sp.get('card') ?? ''
  // null = non c'è (o non l'hai ancora scelta); undefined = sto leggendo
  const card = useLiveQuery(async () => (key ? ((await db.cards.get(key)) ?? null) : null), [key])
  const set = useLiveQuery(() => (card ? db.sets.get(card.setKey) : undefined), [card?.setKey])
  const have = useLiveQuery(async () => (card ? ((await db.owned.get(card.key))?.total ?? 0) : 0), [card?.key])
  const setHave = useLiveQuery(async () => (card ? (await db.owned.where('setKey').equals(card.setKey).toArray()).filter((o) => o.total > 0).length : 0), [card?.setKey])
  const [mode, setMode] = useState<Why>('tieni')
  const [where, setWhere] = useState<(typeof WHERE)[number]['id']>('ebay')
  const [fees, setFees] = useState('5')
  const [low, setLow] = useState('')
  const [picked, setPicked] = useState<CopySel>()
  const pct = useResalePct()
  useOracle2For(card?.game === 'pokemon' ? card.apiId : undefined)

  if (card === undefined) return null
  if (!card)
    return (
      <div className="page-pad">
        <PageHead section="scambi" title="Quanto offrire" />
        <section className="card-box">
          <p className="muted">Per quale carta è l’asta?</p>
          <ItemPicker onPick={(it) => navigate(`/asta?card=${encodeURIComponent(it.id)}`, { replace: true })} onCancel={() => navigate('/scambi')} />
        </section>
      </div>
    )

  const trust = trustOf(card)
  const market = (trust?.safe != null && card.manualPrice == null ? trust.safe : priceFor(card)) ?? 0
  const v = card.game === 'pokemon' && market > 0 ? cardV2(card.apiId, market) : undefined
  let oracle: number | undefined
  if (v?.active && v.curve.length) {
    const p = v.curve.reduce((a, b) => (Math.abs(b.t - 91) < Math.abs(a.t - 91) ? b : a))
    oracle = p.e / market - 1
  }
  const total = set?.official ?? set?.total
  const setPct = !have && total ? (setHave ?? 0) / total : undefined
  const out = auction({ market, fees: readEuro(fees) ?? 0, oracle, oracleChance: v?.right ? v.right[0] / v.right[1] : undefined, setPct })

  const sel = picked ?? startSel(card)
  const cost = readEuro(fees) ?? 0
  const lowN = readEuro(low) || undefined
  const r = lowN ? resale(lowN, undefined, { pct: 0, fixed: cost }, pct) : undefined

  return (
    <div className="page-pad auc-page">
      <PageHead section="scambi" title="Quanto offrire" meta={`${card.name} · ${set?.name ?? ''} · ${card.num}`} />
      <WhySwitch why={mode} onChange={setMode} />
      {mode === 'rivendi' && (
        <>
          {r ? (
            <Answer tone={r.max > 0 ? 'yes' : 'no'} title={r.max > 0 ? 'Fermati qui' : 'Lascia stare'} max={r.max} maxLabel="Punta al massimo" rows={[[`${pct}% di ${euro(lowN)}`, euro(r.budget)], ['Spedizione e commissioni', `− ${euro(cost)}`]]} />
          ) : (
            <Answer tone="mid" title="Prima guarda la più bassa">
              <p>Senza quel numero non so dirti fino a quanto puntare.</p>
            </Answer>
          )}
          <section className="card-box">
            <div className="deal-item">
              <CardImage card={card} className="thumb" />
              <div className="deal-item-main">
                <div className="deal-item-name">{card.name}</div>
                <div className="muted small">{selLabel(card, sel)}</div>
              </div>
            </div>
            <LowField key={`${sel.ver}|${sel.lang}|${sel.cond}`} card={card} set={set} sel={sel} value={low} onChange={setLow} />
          </section>
        </>
      )}
      <section className="buy-box">
        <label className="field">
          <span>Spedizione e commissioni (€)</span>
          <input inputMode="decimal" autoComplete="off" value={fees} onChange={(e) => setFees(e.target.value)} />
        </label>
        <div className="buy-where" role="radiogroup" aria-label="Dove">
          {WHERE.map((w) => (
            <button
              key={w.id}
              role="radio"
              aria-checked={w.id === where}
              className={`chip ${w.id === where ? 'active' : ''}`}
              onClick={() => {
                setWhere(w.id)
                setFees(String(w.fees))
              }}
            >
              {w.label}
            </button>
          ))}
        </div>
      </section>
      {mode === 'rivendi' ? (
        <>
          <section className="card-box">
            <h2 className="box-title">Quale copia è</h2>
            <CopyPick
              card={card}
              sel={sel}
              onChange={(s) => {
                setPicked(s)
                setLow('')
              }}
            />
          </section>
          {oracle != null && (
            <p className="muted small">
              Oracolo: nei prossimi 3 mesi {Math.abs(oracle) < 0.02 ? 'è stabile' : `probabile ${oracle < 0 ? 'calo' : 'salita'} del ${Math.round(Math.abs(oracle) * 100)}%`}. È un consiglio: non cambia il massimo.
            </p>
          )}
        </>
      ) : !out ? (
        <p className="muted">Questa carta non ha ancora un prezzo di mercato: non posso calcolare un’offerta.</p>
      ) : (
        <>
          <section className="acq-hero auc-hero">
            <small>Non offrire più di</small>
            <div className="acq-big">
              <b className="num">{euro(out.max)}</b>
            </div>
            <p>
              Oltre, la paghi più di quanto vale. Fino a <b className="num">{euro(out.good)}</b> è un buon affare.
            </p>
          </section>
          {trust?.safe != null && card.manualPrice == null && (
            <p className="coach-warn" role="note">
              <b>Attento:</b> il prezzo di mercato di questa carta oggi non è sicuro. Ho usato le vendite del mese ({euro(trust.safe)}) invece della tendenza ({euro(priceFor(card))}).
            </p>
          )}
          <div className="lp auc-lines">
            {out.lines.map((l) => (
              <div key={l.label} className="lp-row">
                <span className="lp-t">
                  <b>{l.label}</b>
                  {l.note && <small>{l.note}</small>}
                </span>
                <b className="num auc-v">{l === out.lines[0] ? euro(l.v) : `${l.v < 0 ? '−' : '+'} ${euro(Math.abs(l.v))}`}</b>
              </div>
            ))}
          </div>
          {card.game === 'pokemon' && !v?.active && <p className="muted small">L’Oracolo non ha una previsione affidabile per questa carta, quindi non la conto.</p>}
        </>
      )}
    </div>
  )
}
