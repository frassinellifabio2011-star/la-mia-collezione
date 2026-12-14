import { PageSkeleton } from '../components/Skeleton'
import { ArrowDownRight, ArrowUpRight, ChevronLeft, Table2 } from 'lucide-react'
import { useEffect, useState, type CSSProperties } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { CardImage } from '../components/CardImage'
import { CardSheet } from '../components/CardSheet'
import { idx, SetIcon, setUrl, useCountUp } from '../components/common'
import { ValueChart } from '../components/ValueChart'
import { recordSnapshot, useHistory, useStats } from '../lib/stats'
import { euro } from '../lib/value'
import { useRisers } from '../lib/risers'

export function StatsPage() {
  const navigate = useNavigate()
  const stats = useStats()
  const history = useHistory()
  const [table, setTable] = useState(false)
  const [open, setOpen] = useState<string>()
  const [allTop, setAllTop] = useState(false)
  const [allUp, setAllUp] = useState(false)
  const risers = useRisers()
  const { hash } = useLocation()
  // arrivando dall'avviso in Home: dritti alla sezione "In salita"
  useEffect(() => {
    if (hash === '#in-salita' && risers?.length) setTimeout(() => document.getElementById('in-salita')?.scrollIntoView({ behavior: 'smooth' }), 400)
  }, [hash, risers?.length])
  const animValue = useCountUp(stats?.value ?? 0)

  // il valore di oggi entra nello storico
  useEffect(() => {
    if (stats) recordSnapshot(stats.value, stats.copies)
  }, [stats])

  if (!stats || !history) return <PageSkeleton kind="hero" />

  // variazione negli ultimi 30 giorni (o dall'inizio dello storico)
  const since = new Date(Date.now() - 30 * 86400000).toLocaleDateString('sv-SE')
  const ref = history.find((p) => p.d >= since) ?? history[0]
  const delta = ref && history.length > 1 ? stats.value - ref.v : undefined
  const gain = stats.spent > 0 ? stats.spentValue - stats.spent : undefined

  const top = allTop ? stats.top : stats.top.slice(0, 5)
  const ups = allUp ? (risers ?? []).slice(0, 20) : (risers ?? []).slice(0, 5)

  return (
    <div className="page-pad narrow-page stats-page">
      <header className="pg-head">
        <button className="pg-back" onClick={() => navigate(-1)} aria-label="Indietro">
          <ChevronLeft />
        </button>
        <div>
          <h1>Statistiche</h1>
          <p className="pg-meta">solo quello che serve</p>
        </div>
      </header>

      <section className="pg-sec st-value" aria-label="Valore della collezione" style={{ '--d': 0 } as CSSProperties}>
        <div className="lp">
          <div className="st-value-top">
            <div>
              <span className="muted small">Valore della collezione</span>
              <span className="st-big num">{euro(animValue)}</span>
            </div>
            {delta != null && (
              <span className={`delta mono ${delta >= 0 ? 'up' : 'down'}`}>
                {delta >= 0 ? <ArrowUpRight /> : <ArrowDownRight />}
                {delta >= 0 ? '+' : '−'}
                {euro(Math.abs(delta))} dal {new Date(ref.d + 'T12:00:00').toLocaleDateString('it-IT', { day: 'numeric', month: 'short' })}
              </span>
            )}
            {delta != null && (
              <Link to="/perche-valore" className="vw-link">
                Perché?
              </Link>
            )}
          </div>
          <div className="st-chart">
            {history.length < 2 ? (
              <p className="muted small">Il grafico si disegna giorno per giorno, a ogni apertura dell'app. Torna domani per vedere il primo tratto.</p>
            ) : table ? (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Giorno</th>
                      <th>Valore</th>
                      <th>Copie</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...history].reverse().map((p) => (
                      <tr key={p.d}>
                        <td>{new Date(p.d + 'T12:00:00').toLocaleDateString('it-IT')}</td>
                        <td className="num">{euro(p.v)}</td>
                        <td className="num">{p.n.toLocaleString('it-IT')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <ValueChart points={history} />
            )}
            {history.length > 1 && (
              <button className="st-table-btn" onClick={() => setTable((t) => !t)} aria-pressed={table}>
                <Table2 />
                {table ? 'Mostra il grafico' : 'Mostra la tabella'}
              </button>
            )}
          </div>
          <div className="st-kpis">
            <div>
              <b className="num">{stats.copies.toLocaleString('it-IT')}</b>
              <small>{stats.unique === stats.copies ? 'carte' : `carte, ${stats.unique.toLocaleString('it-IT')} diverse`}</small>
            </div>
            <Link to="/vendi">
              <b className="num">{euro(stats.dupesValue)}</b>
              <small>di doppie</small>
            </Link>
            <div>
              <b className={`num ${gain == null ? '' : gain >= 0 ? 'up' : 'down'}`}>{gain == null ? '—' : `${gain >= 0 ? '+' : '−'}${euro(Math.abs(gain))}`}</b>
              <small>{gain == null ? 'sul pagato: segna i prezzi' : 'sul pagato'}</small>
            </div>
          </div>
        </div>
      </section>

      {stats.near.length > 0 && (
        <section className="pg-sec" aria-label="Quasi completi" style={{ '--d': 1 } as CSSProperties}>
          <div className="pg-sec-h">
            <h2>Quasi completi</h2>
            <span>costo per finirli</span>
          </div>
          <div className="lp">
            {stats.near.map((n, i) => {
              const pct = Math.floor((n.have / n.total) * 100)
              return (
                <Link key={n.set.key} to={setUrl(n.set.key)} className="lp-row st-near" style={idx(i)}>
                  <SetIcon set={n.set} />
                  <span className="lp-t">
                    <b>{n.set.name}</b>
                    <small className="num">{n.missing === 0 ? 'completo' : `mancano ${n.missing} · ${pct}%`}</small>
                  </span>
                  <span className="num st-cost">{n.missingCost > 0 ? `≈ ${euro(n.missingCost)}` : ''}</span>
                  <span className={`home-bar st-bar ${pct >= 90 ? 'near' : ''}`} aria-hidden="true">
                    <span style={{ width: `${pct}%` }} />
                  </span>
                </Link>
              )
            })}
          </div>
        </section>
      )}

      {ups.length > 0 && (
        <section className="pg-sec" id="in-salita" aria-label="In salita" style={{ '--d': 2 } as CSSProperties}>
          <div className="pg-sec-h">
            <h2>In salita</h2>
            <span>ultimi 30 giorni</span>
          </div>
          <div className="lp">
            {ups.map((r, i) => (
              <button key={r.card.key} className="lp-row" style={idx(i)} onClick={() => setOpen(r.card.key)}>
                <CardImage card={r.card} className="st-thumb" />
                <span className="lp-t">
                  <b>{r.card.name}</b>
                  <small>
                    {r.spare > 0 ? `hai ${r.spare === 1 ? 'una doppia' : `${r.spare} doppie`}: buon momento per vendere` : `${r.set?.name} · da ${euro(r.before)}`}
                  </small>
                </span>
                <span className="st-up">
                  <span className="num">{euro(r.now)}</span>
                  <span className="num up">+{Math.round(r.pct)}%</span>
                </span>
              </button>
            ))}
            {(risers?.length ?? 0) > 5 && (
              <button className="lp-row st-more" onClick={() => setAllUp((v) => !v)}>
                {allUp ? 'Mostra meno' : `Mostra tutte (${Math.min(20, risers!.length)})`}
              </button>
            )}
          </div>
        </section>
      )}

      {stats.top.length > 0 && (
        <section className="pg-sec" aria-label="Le più preziose" style={{ '--d': 3 } as CSSProperties}>
          <div className="pg-sec-h">
            <h2>Le più preziose</h2>
          </div>
          <div className="lp">
            {top.map((t, i) => (
              <button key={t.card.key} className="lp-row" style={idx(i)} onClick={() => setOpen(t.card.key)}>
                <span className="st-rank num">{i + 1}</span>
                <CardImage card={t.card} className="st-thumb" />
                <span className="lp-t">
                  <b>{t.card.name}</b>
                  <small className="num">
                    {t.set?.name} · {t.card.num}
                    {t.qty > 1 ? ` · ${t.qty} copie` : ''}
                  </small>
                </span>
                <span className="num lp-val">{euro(t.value)}</span>
              </button>
            ))}
            {stats.top.length > 5 && (
              <button className="lp-row st-more" onClick={() => setAllTop((v) => !v)}>
                {allTop ? 'Mostra meno' : `Mostra tutte (${stats.top.length})`}
              </button>
            )}
          </div>
        </section>
      )}

      {open && <CardSheet cardKey={open} onClose={() => setOpen(undefined)} />}
    </div>
  )
}
