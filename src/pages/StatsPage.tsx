import { ArrowDownRight, ArrowUpRight, ChevronLeft, Table2 } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { CardImage } from '../components/CardImage'
import { CardSheet } from '../components/CardSheet'
import { idx, Progress, SetIcon, setUrl, useCountUp } from '../components/common'
import { ValueChart } from '../components/ValueChart'
import { recordSnapshot, useHistory, useStats } from '../lib/stats'
import { euro } from '../lib/value'
import { useRisers } from '../lib/risers'

function Tile({ label, value, sub, tone }: { label: string; value: string; sub?: ReactNode; tone?: 'up' | 'down' }) {
  return (
    <div className="stat-tile">
      <div className="stat-label">{label}</div>
      <div className={`stat-num num ${tone ?? ''}`}>{value}</div>
      {sub && <div className="muted small">{sub}</div>}
    </div>
  )
}

export function StatsPage() {
  const navigate = useNavigate()
  const stats = useStats()
  const history = useHistory()
  const [table, setTable] = useState(false)
  const [open, setOpen] = useState<string>()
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

  if (!stats || !history) return <div className="page-pad" />

  // variazione negli ultimi 30 giorni (o dall'inizio dello storico)
  const since = new Date(Date.now() - 30 * 86400000).toLocaleDateString('sv-SE')
  const ref = history.find((p) => p.d >= since) ?? history[0]
  const delta = ref && history.length > 1 ? stats.value - ref.v : undefined
  const gain = stats.spent > 0 ? stats.spentValue - stats.spent : undefined
  const maxGroup = Math.max(...stats.byGroup.map((g) => g.value), 1)
  const totalGroups = stats.byGroup.reduce((a, g) => a + g.value, 0)

  return (
    <div className="page-pad stats-page">
      <header className="set-head" style={{ marginBottom: 20 }}>
        <button className="btn ghost icon" onClick={() => navigate(-1)} aria-label="Indietro">
          <ChevronLeft />
        </button>
        <div>
          <div className="eyebrow">La tua collezione in numeri</div>
          <h1>Statistiche</h1>
        </div>
      </header>

      <div className="tiles">
        <Tile
          label="Valore oggi"
          value={euro(animValue)}
          tone={delta == null ? undefined : delta >= 0 ? 'up' : 'down'}
          sub={
            delta != null ? (
              <span className={`delta ${delta >= 0 ? 'up' : 'down'}`}>
                {delta >= 0 ? <ArrowUpRight /> : <ArrowDownRight />}
                {delta >= 0 ? '+' : ''}
                {euro(delta)} dal {new Date(ref.d + 'T12:00:00').toLocaleDateString('it-IT', { day: 'numeric', month: 'short' })}
              </span>
            ) : (
              'lo storico parte da oggi'
            )
          }
        />
        <Tile label="Carte" value={stats.copies.toLocaleString('it-IT')} sub={`${stats.unique.toLocaleString('it-IT')} diverse`} />
        <Tile
          label="Speso vs valore"
          value={gain == null ? '—' : `${gain >= 0 ? '+' : ''}${euro(gain)}`}
          tone={gain == null ? undefined : gain >= 0 ? 'up' : 'down'}
          sub={gain == null ? 'segna quanto paghi le carte per vederlo' : `pagato ${euro(stats.spent)}, oggi vale ${euro(stats.spentValue)}`}
        />
        <Tile label="Valore delle doppie" value={euro(stats.dupesValue)} sub="da scambiare o vendere" />
      </div>

      <section className="card-box chart-box">
        <div className="section-head">
          <h2>Andamento del valore</h2>
          {history.length > 1 && (
            <button className="btn ghost small" onClick={() => setTable((t) => !t)} aria-pressed={table}>
              <Table2 />
              {table ? 'Grafico' : 'Tabella'}
            </button>
          )}
        </div>
        {history.length < 2 ? (
          <div className="chart-empty">
            <p>
              Il grafico si costruisce giorno per giorno: ogni volta che apri l'app salviamo il valore della collezione.
              Torna domani per vedere il primo tratto.
            </p>
            {history[0] && (
              <div className="num chart-empty-v">
                Oggi: <b>{euro(history[0].v)}</b>
              </div>
            )}
          </div>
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
      </section>

      <div className="stats-grid">
        {stats.byGroup.length > 0 && (
          <section className="card-box">
            <h2 className="box-title">Dove sta il valore</h2>
            <div className="hbars">
              {stats.byGroup.map((g, i) => (
                <div key={g.id} className="hbar" style={idx(i)}>
                  <div className="hbar-label">
                    <span>{g.label}</span>
                    <span className="num">
                      {euro(g.value)} <span className="muted">· {Math.round((g.value / totalGroups) * 100)}%</span>
                    </span>
                  </div>
                  <div className="hbar-track">
                    <div className="hbar-fill" style={{ width: `${(g.value / maxGroup) * 100}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {stats.near.length > 0 && (
          <section className="card-box">
            <h2 className="box-title">Set più vicini al completamento</h2>
            <div className="near-list">
              {stats.near.map((n) => (
                <Link key={n.set.key} to={setUrl(n.set.key)} className="near-row">
                  <SetIcon set={n.set} />
                  <div className="near-main">
                    <div className="near-top">
                      <span className="near-name">{n.set.name}</span>
                      <span className="num small">{Math.round((n.have / n.total) * 100)}%</span>
                    </div>
                    <Progress value={n.have} total={n.total} />
                    <div className="muted small">
                      {n.missing === 0 ? 'Completo!' : `mancano ${n.missing}`}
                      {n.missingCost > 0 ? ` · circa ${euro(n.missingCost)} per finirlo` : ''}
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          </section>
        )}
      </div>

      {risers && risers.length > 0 && (
        <section className="section" id="in-salita">
          <div className="section-head">
            <h2>In salita</h2>
            <span className="muted small">ultimi 30 giorni</span>
          </div>
          <div className="top-list">
            {risers.slice(0, 20).map((r, i) => (
              <button key={r.card.key} className="top-row" style={idx(i)} onClick={() => setOpen(r.card.key)}>
                <CardImage card={r.card} className="thumb" />
                <span className="top-info">
                  <span className="top-name">{r.card.name}</span>
                  <span className="muted small">
                    {r.set?.name} · {r.card.num} · da {euro(r.before)}
                  </span>
                  {r.spare > 0 && <span className="sell-tag mono">{r.spare === 1 ? 'Hai una doppia: buon momento per venderla' : `Hai ${r.spare} doppie: buon momento per venderle`}</span>}
                </span>
                <span className="riser-num">
                  <span className="num top-value">{euro(r.now)}</span>
                  <span className="up small mono">
                    <ArrowUpRight /> +{Math.round(r.pct)}%
                  </span>
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      {stats.top.length > 0 && (
        <section className="section">
          <div className="section-head">
            <h2>Le tue carte più preziose</h2>
          </div>
          <div className="top-list">
            {stats.top.map((t, i) => (
              <button key={t.card.key} className="top-row" style={idx(i)} onClick={() => setOpen(t.card.key)}>
                <span className="top-rank num">{i + 1}</span>
                <CardImage card={t.card} className="thumb" />
                <span className="top-info">
                  <span className="top-name">{t.card.name}</span>
                  <span className="muted small">
                    {t.set?.name} · {t.card.num}
                    {t.qty > 1 ? ` · ${t.qty} copie` : ''}
                  </span>
                </span>
                <span className="num top-value">{euro(t.value)}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {open && <CardSheet cardKey={open} onClose={() => setOpen(undefined)} />}
    </div>
  )
}
