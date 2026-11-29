import { useLiveQuery } from 'dexie-react-hooks'
import {
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  Brush,
  Camera,
  ChevronRight,
  Clapperboard,
  CloudOff,
  Layers,
  Package,
  Plus,
  Scale,
  ScanBarcode,
  Search,
  Sparkles,
  Store,
  TrendingDown,
  Zap,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { db, getMeta, type CardRec } from '../db'
import { CardImage } from '../components/CardImage'
import { CardSheet } from '../components/CardSheet'
import { BrandMark, idx, SetIcon, setUrl, useCountUp } from '../components/common'
import { isDone } from '../lib/shipments'
import { recordSnapshot, useHistory } from '../lib/stats'
import { useCollectionSummary } from '../lib/summary'
import { useWishlist } from '../lib/wishlist'
import { refreshCatalog, useCatalog } from '../lib/catalogs'
import { euro, timeAgo } from '../lib/value'
import { useSyncStatus } from '../sync/sync'

function greeting() {
  const h = new Date().getHours()
  return h < 6 ? 'Buonanotte' : h < 13 ? 'Buongiorno' : h < 18 ? 'Buon pomeriggio' : 'Buonasera'
}

function HeroValue({ value }: { value: number }) {
  const v = useCountUp(value, 1100)
  const [int, dec] = euro(v).replace(/\s?€/, '').split(',')
  return (
    <div className="hero-value">
      {int}
      <span className="cents">,{dec} €</span>
    </div>
  )
}

/** Piccolo grafico dell'andamento del valore (ultimi 30 punti) */
function MiniTrend({ points }: { points: { v: number }[] }) {
  if (points.length < 2) return null
  const pts = points.slice(-30)
  const min = Math.min(...pts.map((p) => p.v))
  const max = Math.max(...pts.map((p) => p.v))
  const span = max - min || 1
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${((i / (pts.length - 1)) * 100).toFixed(2)},${(36 - ((p.v - min) / span) * 32).toFixed(2)}`).join('')
  return (
    <svg className="hero-trend" viewBox="0 0 100 38" preserveAspectRatio="none" aria-hidden="true">
      <path d={`${d}L100,38L0,38Z`} className="hero-trend-area" />
      <path d={d} className="hero-trend-line" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

/** Home: il cruscotto della collezione */
export function Home() {
  const sum = useCollectionSummary()
  const history = useHistory()
  const wishes = useWishlist()
  const sync = useSyncStatus()
  const lastBackup = useLiveQuery(() => getMeta<number>('lastBackup'))
  const catalog = useCatalog()
  useEffect(() => {
    refreshCatalog()
  }, [])
  const [openCard, setOpenCard] = useState<string>()
  const lastCards = useLiveQuery(async () => {
    const owned = (await db.owned.toArray()).filter((o) => o.total > 0).sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 14)
    return (await db.cards.bulkGet(owned.map((o) => o.cardKey))).filter(Boolean) as CardRec[]
  })

  // ogni apertura aggiorna il punto di oggi nello storico del valore
  useEffect(() => {
    if (sum) recordSnapshot(sum.value, sum.copies)
  }, [sum])

  if (!sum) return <div className="page-pad" />

  const deals = wishes?.filter((w) => w.below) ?? []
  const incoming = sum.shipments.filter((s) => s.direction === 'in' && !isDone(s)).length
  const toShip = sum.shipments.filter((s) => s.direction === 'out' && s.status === 0).length
  const recentSets = sum.sets
    .filter((s) => s.unique > 0)
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, 8)
  const cardsValue = sum.sets.reduce((a, s) => a + s.value, 0)
  const empty = sum.copies === 0 && sum.uniques.length === 0 && sum.movies.length === 0

  // variazione degli ultimi 30 giorni
  const since = new Date(Date.now() - 30 * 86400000).toLocaleDateString('sv-SE')
  const ref = history?.find((p) => p.d >= since)
  const delta = ref && history && history.length > 1 ? sum.value - ref.v : undefined
  const backupOld = sync.state === 'off' && !empty && (!lastBackup || Date.now() - lastBackup > 14 * 86400000)
  const last = recentSets[0]

  return (
    <div className="page-pad home">
      <header className="home-top">
        <div className="brand">
          <BrandMark />
          <div>
            <div className="eyebrow">{greeting()}</div>
            <h1>La Mia Collezione</h1>
          </div>
        </div>
        <div className="row gap">
          <Link to="/fiera" className="btn ghost icon" aria-label="Modalità fiera" title="Modalità fiera">
            <Store />
          </Link>
          <Link to="/cerca" className="btn ghost icon" aria-label="Cerca" title="Cerca">
            <Search />
          </Link>
        </div>
      </header>

      {/* valore della collezione */}
      <Link to="/statistiche" className="hero-card">
        <div className="hero-card-main">
          <div className="eyebrow">Valore della collezione</div>
          <HeroValue value={sum.value} />
          <div className="hero-meta">
            {delta != null && Math.abs(delta) >= 0.01 ? (
              <span className={`delta ${delta >= 0 ? 'up' : 'down'}`}>
                {delta >= 0 ? <ArrowUpRight /> : <ArrowDownRight />}
                {delta >= 0 ? '+' : ''}
                {euro(delta)} in 30 giorni
              </span>
            ) : (
              <span className="muted">{sum.copies.toLocaleString('it-IT')} carte</span>
            )}
            <span className="hero-link">
              <BarChart3 /> Statistiche
            </span>
          </div>
          <MiniTrend points={history ?? []} />
        </div>
      </Link>

      {/* avvisi: solo quando c'è qualcosa da fare */}
      <div className="alerts">
        {deals.length > 0 && (
          <Link to="/liste?tab=desideri" className="alert a-ok">
            <TrendingDown />
            <span>
              <b>{deals.length === 1 ? `${deals[0].wish.name} è sotto il tuo prezzo` : `${deals.length} desideri sotto il tuo prezzo`}</b>
              <small>È il momento buono per comprare</small>
            </span>
            <ChevronRight />
          </Link>
        )}
        {!!catalog?.newCount && (
          <Link to="/esplora/custom" className="alert a-info">
            <Sparkles />
            <span>
              <b>{catalog.newCount === 1 ? 'Nuovo set Tomodachi Press' : `${catalog.newCount} nuovi set Tomodachi Press`}</b>
              <small>Aggiungilo alla collezione con un tocco</small>
            </span>
            <ChevronRight />
          </Link>
        )}
        {(incoming > 0 || toShip > 0) && (
          <Link to={`/spedizioni?tab=${toShip > 0 ? 'out' : 'in'}`} className="alert a-info">
            <Package />
            <span>
              <b>
                {[incoming > 0 && `${incoming} ${incoming === 1 ? 'pacco in arrivo' : 'pacchi in arrivo'}`, toShip > 0 && `${toShip} da spedire`]
                  .filter(Boolean)
                  .join(' · ')}
              </b>
              <small>Apri le spedizioni</small>
            </span>
            <ChevronRight />
          </Link>
        )}
        {(sync.state === 'needs-auth' || sync.state === 'error') && (
          <Link to="/profilo" className="alert a-warn">
            <CloudOff />
            <span>
              <b>{sync.state === 'error' ? 'Sincronizzazione non riuscita' : 'Ricollega Google Drive'}</b>
              <small>Telefono e PC non sono allineati</small>
            </span>
            <ChevronRight />
          </Link>
        )}
        {backupOld && (
          <Link to="/profilo" className="alert a-warn">
            <CloudOff />
            <span>
              <b>{lastBackup ? `Ultimo backup ${timeAgo(lastBackup)}` : 'Non hai ancora un backup'}</b>
              <small>Collega Google Drive o fai un backup</small>
            </span>
            <ChevronRight />
          </Link>
        )}
      </div>

      {/* azioni rapide */}
      <div className="quick-actions">
        {last && (
          <Link to={`${setUrl(last.set.key)}?rapido=1`} className="qa main">
            <Zap />
            <span>
              <b>Inserimento rapido</b>
              <small>{last.set.name}</small>
            </span>
          </Link>
        )}
        <Link to="/riconosci" className="qa">
          <Camera />
          <span>
            <b>Foto carta</b>
            <small>Riconoscila</small>
          </span>
        </Link>
        <Link to="/bluray?scan=1" className="qa">
          <ScanBarcode />
          <span>
            <b>Blu-ray</b>
            <small>Scansiona</small>
          </span>
        </Link>
        <Link to="/conviene" className="qa">
          <Scale />
          <span>
            <b>Mi conviene?</b>
            <small>Valuta un'offerta</small>
          </span>
        </Link>
      </div>

      {empty && (
        <div className="empty-state big-empty welcome">
          <h2>Benvenuto nella tua collezione</h2>
          <p>Inizia da dove preferisci: tocca il ＋ in basso in qualsiasi momento per aggiungere qualcosa.</p>
          <div className="row gap wrap center">
            <Link to="/esplora/pokemon" className="btn">
              <Layers />
              Scegli un set
            </Link>
            <Link to="/importa" className="btn ghost">
              <Plus />
              Importa un file
            </Link>
          </div>
        </div>
      )}

      {/* set in corso */}
      {recentSets.length > 0 && (
        <section className="section">
          <div className="section-head">
            <h2>Continua</h2>
            <Link to="/collezione" className="link-more">
              Tutti i set <ChevronRight />
            </Link>
          </div>
          <div className="rail">
            {recentSets.map((s, i) => {
              const pct = s.set.total ? Math.min(100, Math.round((s.unique / s.set.total) * 100)) : 0
              return (
                <Link key={s.set.key} to={setUrl(s.set.key)} className="set-tile" style={idx(i)}>
                  <SetIcon set={s.set} />
                  <b className="set-tile-name">{s.set.name}</b>
                  <span className="muted small">
                    {s.unique}/{s.set.total} · {pct}%
                  </span>
                  <span className="set-tile-bar">
                    <span style={{ width: `${pct}%` }} className={pct >= 100 ? 'done' : ''} />
                  </span>
                </Link>
              )
            })}
          </div>
        </section>
      )}

      {/* ultime aggiunte */}
      {lastCards && lastCards.length > 0 && (
        <section className="section">
          <div className="section-head">
            <h2>Ultime aggiunte</h2>
          </div>
          <div className="rail cards-rail">
            {lastCards.map((c, i) => (
              <button key={c.key} className="rail-card" style={idx(i)} onClick={() => setOpenCard(c.key)} title={`${c.num} ${c.name}`}>
                <CardImage card={c} />
              </button>
            ))}
          </div>
        </section>
      )}

      {/* le tre collezioni */}
      {!empty && (
        <section className="section">
          <div className="section-head">
            <h2>La tua collezione</h2>
          </div>
          <div className="coll-tiles">
            <Link to="/collezione" className="coll-tile t-cards">
              <Layers />
              <b>Carte</b>
              <span className="num">{sum.copies.toLocaleString('it-IT')}</span>
              <small className="gold-text num">{euro(cardsValue)}</small>
            </Link>
            <Link to="/bluray" className="coll-tile t-movies">
              <Clapperboard />
              <b>Blu-ray</b>
              <span className="num">{sum.movies.length}</span>
              <small className="gold-text num">{euro(sum.moviesValue)}</small>
            </Link>
            <Link to="/unici" className="coll-tile t-uniques">
              <Brush />
              <b>Unici</b>
              <span className="num">{sum.uniques.length}</span>
              <small className="gold-text num">{euro(sum.uniquesValue)}</small>
            </Link>
          </div>
        </section>
      )}

      {openCard && <CardSheet cardKey={openCard} onClose={() => setOpenCard(undefined)} />}
    </div>
  )
}
