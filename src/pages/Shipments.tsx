import { useLiveQuery } from 'dexie-react-hooks'
import { ArrowDownLeft, ArrowUpRight, ChevronLeft, ChevronRight, Copy, ExternalLink, Package, Pencil, Plus } from 'lucide-react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { db, type ShipmentRec } from '../db'
import { idx } from '../components/common'
import { carrierById, daysSince, isDone, setStatus, STEPS, stepLabel, universalTracking } from '../lib/shipments'
import { haptic, showToast } from '../lib/toast'
import { euro } from '../lib/value'

type Tab = 'in' | 'out' | 'done'

export function Shipments() {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const tab = (params.get('tab') as Tab) || 'in'
  const all = useLiveQuery(() => db.shipments.orderBy('updatedAt').reverse().toArray())

  const list = (all ?? []).filter((s) => (tab === 'done' ? isDone(s) : !isDone(s) && s.direction === tab))
  const count = (t: Tab) => (all ?? []).filter((s) => (t === 'done' ? isDone(s) : !isDone(s) && s.direction === t)).length
  const spent = (all ?? []).filter((s) => s.cost).reduce((a, s) => a + (s.cost ?? 0), 0)

  return (
    <div className="page-pad">
      <header className="uniques-head">
        <div className="row gap">
          <button className="btn ghost icon" onClick={() => navigate(-1)} aria-label="Indietro">
            <ChevronLeft />
          </button>
          <div>
            <div className="eyebrow">Pacchi in arrivo e in partenza</div>
            <h1>Spedizioni</h1>
          </div>
        </div>
        <Link to={`/spedizioni/nuova?dir=${tab === 'out' ? 'out' : 'in'}`} className="btn">
          <Plus />
          Nuova
        </Link>
      </header>

      <div className="tabs">
        <button className={`tab ${tab === 'in' ? 'active' : ''}`} onClick={() => setParams({ tab: 'in' })}>
          In arrivo{count('in') ? ` · ${count('in')}` : ''}
        </button>
        <button className={`tab ${tab === 'out' ? 'active' : ''}`} onClick={() => setParams({ tab: 'out' })}>
          In partenza{count('out') ? ` · ${count('out')}` : ''}
        </button>
        <button className={`tab ${tab === 'done' ? 'active' : ''}`} onClick={() => setParams({ tab: 'done' })}>
          Concluse
        </button>
      </div>

      {all && all.length > 0 && spent > 0 && <p className="muted small">Spese di spedizione segnate in totale: {euro(spent)}</p>}

      {list.length === 0 && all && (
        <div className="empty-state big-empty">
          <Package className="empty-icon" />
          <h2>{tab === 'in' ? 'Nessun pacco in arrivo' : tab === 'out' ? 'Niente da spedire' : 'Nessuna spedizione conclusa'}</h2>
          <p>
            Segna qui gli acquisti e le vendite (Vinted, eBay, Cardmarket, scambi): con il numero di tracciamento apri la pagina
            del corriere con un tocco e tieni d'occhio cosa manca.
          </p>
          {tab !== 'done' && (
            <Link to={`/spedizioni/nuova?dir=${tab}`} className="btn">
              <Plus />
              Aggiungi spedizione
            </Link>
          )}
        </div>
      )}

      <div className="ship-list">
        {list.map((s, i) => (
          <ShipCard key={s.key} s={s} i={i} />
        ))}
      </div>
    </div>
  )
}

function ShipCard({ s, i }: { s: ShipmentRec; i: number }) {
  const steps = STEPS[s.direction]
  const carrier = carrierById(s.carrier)
  const link = s.tracking ? (carrier?.url ? carrier.url(s.tracking) : universalTracking(s.tracking)) : undefined
  const days = daysSince(s.statusAt ?? s.createdAt)
  const done = isDone(s)

  const advance = async () => {
    if (done) return
    const prev = s.status
    await setStatus(s, s.status + 1)
    haptic()
    showToast(`${s.title}: ${steps[s.status + 1]}`, { undo: () => setStatus(s, prev) })
  }

  return (
    <article className={`ship ${done ? 'done' : ''}`} style={idx(i)}>
      <div className="ship-head">
        <span className={`ship-dir ${s.direction}`}>{s.direction === 'in' ? <ArrowDownLeft /> : <ArrowUpRight />}</span>
        <div className="ship-main">
          <div className="ship-title">{s.title}</div>
          <div className="muted small">
            {[s.platform, s.counterpart, carrier?.name].filter(Boolean).join(' · ')}
          </div>
        </div>
        <Link to={`/spedizioni/${encodeURIComponent(s.key)}`} className="btn ghost small icon" aria-label="Modifica">
          <Pencil />
        </Link>
      </div>

      {/* percorso a tappe: tocca per avanzare */}
      <div className="ship-steps" role="list">
        {steps.map((label, n) => (
          <div key={label} role="listitem" className={`ship-step ${n <= s.status ? 'reached' : ''} ${n === s.status ? 'current' : ''}`}>
            <span className="ship-dot" />
            <span className="ship-step-label">{label}</span>
          </div>
        ))}
      </div>

      <div className="ship-foot">
        <span className="muted small">
          {stepLabel(s)}
          {days != null ? (days === 0 ? ' oggi' : ` da ${days} ${days === 1 ? 'giorno' : 'giorni'}`) : ''}
          {s.cost != null ? ` · spedizione ${euro(s.cost)}` : ''}
          {s.amount != null ? ` · ${s.direction === 'in' ? 'pagato' : 'incasso'} ${euro(s.amount)}` : ''}
        </span>
        <div className="row gap">
          {s.tracking && (
            <>
              <button
                className="btn ghost small icon"
                onClick={async () => {
                  await navigator.clipboard.writeText(s.tracking!)
                  showToast('Codice copiato')
                }}
                aria-label="Copia codice di tracciamento"
                title={s.tracking}
              >
                <Copy />
              </button>
              <a className="btn ghost small" href={link} target="_blank" rel="noreferrer">
                Traccia
                <ExternalLink />
              </a>
            </>
          )}
          {!done && (
            <button className="btn small" onClick={advance}>
              {steps[s.status + 1]}
              <ChevronRight />
            </button>
          )}
        </div>
      </div>
    </article>
  )
}
