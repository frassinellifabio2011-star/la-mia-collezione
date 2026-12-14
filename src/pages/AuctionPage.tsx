// Quanto offrire all'asta (dalla scheda carta): un numero da non superare
import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { db } from '../db'
import { PageHead } from '../components/SectionNav'
import { auction, type AuctionIn } from '../lib/auctionCore'
import { cardV2 } from '../lib/oracle2Card'
import { useOracle2For } from '../lib/oracleData'
import { euro, priceFor } from '../lib/value'
import { trustOf } from '../components/PriceTrust'

const WHERE = [
  { id: 'ebay', label: 'eBay', fees: 5 },
  { id: 'whatnot', label: 'Whatnot', fees: 6 },
  { id: 'fiera', label: 'Fiera, dal vivo', fees: 0 },
] as const
const num = (s: string) => Number(s.replace(',', '.'))

export function AuctionPage() {
  const [sp] = useSearchParams()
  const key = sp.get('card') ?? ''
  const card = useLiveQuery(() => db.cards.get(key), [key])
  const set = useLiveQuery(() => (card ? db.sets.get(card.setKey) : undefined), [card?.setKey])
  const have = useLiveQuery(async () => (card ? ((await db.owned.get(card.key))?.total ?? 0) : 0), [card?.key])
  const setHave = useLiveQuery(async () => (card ? (await db.owned.where('setKey').equals(card.setKey).toArray()).filter((o) => o.total > 0).length : 0), [card?.setKey])
  const [mode, setMode] = useState<AuctionIn['mode']>('tieni')
  const [where, setWhere] = useState<(typeof WHERE)[number]['id']>('ebay')
  const [fees, setFees] = useState('5')
  useOracle2For(card?.game === 'pokemon' ? card.apiId : undefined)

  if (card === undefined) return null
  if (!card)
    return (
      <div className="page-pad">
        <PageHead section="scambi" title="Quanto offrire" />
        <p className="muted">Apri una carta e premi «Quanto offrire» per sapere fino a quanto puoi arrivare in un’asta.</p>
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
  const out = auction({ market, fees: num(fees) || 0, mode, oracle, oracleChance: v?.right ? v.right[0] / v.right[1] : undefined, setPct })

  return (
    <div className="page-pad auc-page">
      <PageHead section="scambi" title="Quanto offrire" meta={`${card.name} · ${set?.name ?? ''} · ${card.num}`} />
      <div className="segmented auc-mode" role="radiogroup" aria-label="Perché la compri">
        <span className="seg-pill" style={{ transform: `translateX(${mode === 'rivendi' ? 100 : 0}%)` }} />
        <button role="radio" aria-checked={mode === 'tieni'} className={mode === 'tieni' ? 'active' : ''} onClick={() => setMode('tieni')}>
          Per tenerla
        </button>
        <button role="radio" aria-checked={mode === 'rivendi'} className={mode === 'rivendi' ? 'active' : ''} onClick={() => setMode('rivendi')}>
          Per rivenderla
        </button>
      </div>
      <section className="buy-box">
        <label className="field">
          <span>Spedizione e commissioni (€)</span>
          <input type="number" inputMode="decimal" step="0.5" min="0" value={fees} onChange={(e) => setFees(e.target.value)} />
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
      {!out ? (
        <p className="muted">Questa carta non ha ancora un prezzo di mercato: non posso calcolare un’offerta.</p>
      ) : (
        <>
          <section className="acq-hero auc-hero">
            <small>Non offrire più di</small>
            <div className="acq-big">
              <b className="num">{euro(out.max)}</b>
            </div>
            <p>
              Oltre, {mode === 'tieni' ? 'la paghi più di quanto vale' : 'non ci guadagni più'}. Fino a <b className="num">{euro(out.good)}</b> è un buon affare.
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
