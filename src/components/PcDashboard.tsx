import { useLiveQuery } from 'dexie-react-hooks'
import { Link } from 'react-router-dom'
import { db, type CardRec } from '../db'
import { CardImage } from './CardImage'
import { idx } from './common'
import { OracleChip, verdictWords } from './Oracle'
import { cardOracle, useOracle } from '../lib/oracleData'
import { priceFor } from '../lib/value'
import type { SetRec } from '../db'
import { useCollectionSummary } from '../lib/summary'
import { useWishlist } from '../lib/wishlist'
import { useRisers } from '../lib/risers'
import { euro } from '../lib/value'
import { useSolo } from '../lib/solo'

/** PC: riquadri e tre colonne accanto all'oblò (in salita, oracolo sui desideri, ultime aggiunte) */
export function PcDashboard({ onOpen }: { onOpen: (key: string) => void }) {
  const sum = useCollectionSummary()
  const risers = useRisers()
  const wishes = useWishlist()
  const m = useOracle()
  const solo = useSolo()
  const data = useLiveQuery(async () => {
    const owned = (await db.owned.toArray()).filter((o) => o.total > 0)
    const spareRecs = owned.filter((o) => o.total > 1 && !o.keep)
    const spareCards = await db.cards.bulkGet(spareRecs.map((o) => o.cardKey))
    const spare = spareRecs.reduce((a, o) => a + o.total - 1, 0)
    const spareValue = spareRecs.reduce((a, o, i) => a + (o.total - 1) * (priceFor(spareCards[i]) ?? 0), 0)
    const recentRecs = [...owned].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 8)
    const recent = (await db.cards.bulkGet(recentRecs.map((o) => o.cardKey))).filter(Boolean) as CardRec[]
    const sets = new Map(((await db.sets.toArray()) as SetRec[]).map((s) => [s.key, s]))
    return { spare, spareValue, recent, sets }
  })
  if (!sum || !data) return null
  const started = sum.sets.filter((s) => s.unique > 0)
  const complete = started.filter((s) => s.set.total && s.unique >= s.set.total)
  const best = started.filter((s) => s.set.total && s.unique < s.set.total).sort((a, b) => b.unique / b.set.total - a.unique / a.set.total)[0]
  const below = wishes?.filter((w) => w.below).length ?? 0
  const toShip = sum.shipments.filter((s) => s.direction === 'out' && s.status === 0).length
  const wishOracles = (wishes ?? [])
    .map((w) => ({ w, o: cardOracle(m, w.card, data.sets.get(w.wish.setKey)) }))
    .filter((x) => x.o)
    .sort((a, b) => Number(b.o!.f.verdict === 'compra') - Number(a.o!.f.verdict === 'compra') || Number(b.o!.f.verdict === 'aspetta') - Number(a.o!.f.verdict === 'aspetta'))
    .slice(0, 5)
  const kpis = [
    { label: 'Carte', value: sum.copies.toLocaleString('it-IT'), sub: `in ${started.length} set`, to: '/carte' },
    { label: 'Set completi', value: String(complete.length), sub: best ? `${best.set.name} al ${Math.floor((best.unique / best.set.total) * 100)} %` : 'nessuno in corso', to: '/carte' },
    { label: 'Doppie', value: data.spare.toLocaleString('it-IT'), sub: solo ? 'da scambiare o vendere' : `valgono ${euro(data.spareValue)}`, to: '/vendi' },
    { label: 'Desideri', value: String(wishes?.length ?? 0), sub: below ? `${below} sotto il tuo prezzo` : 'con il tuo prezzo', to: '/liste?tab=desideri' },
  ]
  return (
    <>
      <div className="pc-kpis">
        {kpis.map((k, i) => (
          <Link key={k.label} to={k.to} className="pc-kpi" style={idx(i)}>
            <span className="mono-label">{k.label}</span>
            <b className="num">{k.value}</b>
            <span className="muted small">{k.sub}</span>
          </Link>
        ))}
      </div>
      <div className="pc-panels">
        <section className="pc-panel sp" style={idx(4)}>
          <div className="pc-panel-head">
            <span className="mono-label">In salita</span>
            <Link to="/statistiche#in-salita">Tutte →</Link>
          </div>
          {(risers ?? []).slice(0, 5).map((r) => (
            <button key={r.card.key} className="pc-row" onClick={() => onOpen(r.card.key)}>
              <CardImage card={r.card} className="pc-thumb" />
              <span className="pc-row-info">
                <b>{r.card.name}</b>
                <span className="muted small">
                  {r.set?.name} · {r.card.num}
                </span>
              </span>
              <span className="mono pc-up">+{Math.round(r.pct)} %</span>
            </button>
          ))}
          {!risers?.length && <p className="muted small">Nessuna tua carta è salita molto nell’ultimo mese.</p>}
        </section>
        <section className="pc-panel" style={idx(5)}>
          <div className="pc-panel-head">
            <span className="mono-label">Oracolo sui desideri</span>
            <Link to="/liste?tab=desideri">Apri →</Link>
          </div>
          {wishOracles.map(({ w, o }) => (
            <button key={w.wish.key} className="pc-row" onClick={() => w.card && onOpen(w.card.key)}>
              <span className="pc-row-info">
                <b>{w.wish.name}</b>
                <span className="muted small">{verdictWords(o!).short}</span>
              </span>
              <OracleChip o={o!} />
            </button>
          ))}
          {!wishOracles.length && <p className="muted small">Le previsioni compaiono per i desideri Pokémon da Spada e Scudo in poi.</p>}
        </section>
        <section className="pc-panel" style={idx(6)}>
          <div className="pc-panel-head">
            <span className="mono-label">Ultime aggiunte</span>
            <Link to="/carte">Tutte →</Link>
          </div>
          <div className="pc-recent">
            {data.recent.map((c) => (
              <button key={c.key} onClick={() => onOpen(c.key)} title={`${c.num} ${c.name}`}>
                <CardImage card={c} />
              </button>
            ))}
          </div>
          {toShip > 0 && (
            <Link to="/spedizioni?tab=out" className="pc-ship">
              <span className="dot" />
              <span>
                {toShip} {toShip === 1 ? 'pacco da spedire' : 'pacchi da spedire'}
              </span>
              <span>Spedizioni →</span>
            </Link>
          )}
        </section>
      </div>
    </>
  )
}
