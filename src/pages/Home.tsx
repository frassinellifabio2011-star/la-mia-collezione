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
  ScanBarcode,
  Search,
  Sparkles,
  Store,
  TrendingDown,
  TrendingUp,
  Zap,
} from 'lucide-react'
import { useEffect, useState, type CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { db, getMeta, type CardRec } from '../db'
import { CardImage } from '../components/CardImage'
import { CardSheet } from '../components/CardSheet'
import { idx, setUrl, useCountUp } from '../components/common'
import { isDone } from '../lib/shipments'
import { recordSnapshot, useHistory } from '../lib/stats'
import { useCollectionSummary } from '../lib/summary'
import { useWishlist } from '../lib/wishlist'
import { useRisers } from '../lib/risers'
import { PriceStatus } from '../components/PriceStatus'
import { refreshCatalog, useCatalog } from '../lib/catalogs'
import { euro, timeAgo } from '../lib/value'
import { useSyncStatus } from '../sync/sync'

// stelle lontane nell'oblò (fisse: niente casuale, così non saltano a ogni apertura)
const STARS: [number, number, number][] = [
  [20, 40, 1], [70, 150, 0.8], [120, 80, 1.2], [160, 180, 0.7], [210, 30, 0.9], [250, 120, 1.1], [300, 60, 0.8], [340, 160, 1],
  [380, 90, 0.7], [45, 100, 0.6], [190, 140, 0.6], [275, 20, 0.7],
]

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

/** Home: il cruscotto della collezione */
export function Home() {
  const sum = useCollectionSummary()
  const history = useHistory()
  const wishes = useWishlist()
  const risers = useRisers()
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
  const backupOld = sync.state === 'off' && !empty && (!lastBackup || Date.now() - lastBackup > 7 * 86400000)
  const last = recentSets[0]

  const today = new Date()
  const dateLabel = `${today.toLocaleDateString('it-IT', { weekday: 'long' })} ${today.toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric' }).replace(/\//g, ' · ')}`
  const rings = recentSets.slice(0, 6)

  return (
    <div className="page-pad home">
      <header className="home-head">
        <span className="mono-label">{dateLabel}</span>
        <h1>
          La mia
          <br />
          collezione
        </h1>
        <span className="home-rule" aria-hidden="true" />
        <Link to="/cerca" className="btn ghost icon home-search" aria-label="Cerca" title="Cerca">
          <Search />
        </Link>
      </header>

      {/* valore della collezione, dentro l'oblò */}
      <section className="porthole-block" aria-label="Valore della collezione">
        <Link to="/statistiche" className="porthole" aria-label={`Valore ${euro(sum.value)}: apri le statistiche`}>
          <span className="porthole-glass">
            <svg className="porthole-stars" viewBox="0 0 400 220" aria-hidden="true">
              {STARS.map(([x, y, r], i) => (
                <circle key={i} cx={x} cy={y} r={r} />
              ))}
            </svg>
            <span className="porthole-planet" aria-hidden="true" />
            <span className="porthole-read">
              <span className="mono-label">Valore</span>
              <HeroValue value={sum.value} />
              <span className="porthole-sub num">{sum.copies.toLocaleString('it-IT')} carte</span>
            </span>
          </span>
        </Link>
        <div className="porthole-meta">
          {delta != null && Math.abs(delta) >= 0.01 ? (
            <span className={`delta mono ${delta >= 0 ? 'up' : 'down'}`}>
              {delta >= 0 ? <ArrowUpRight /> : <ArrowDownRight />}
              {delta >= 0 ? '+' : '−'}
              {euro(Math.abs(delta))} · 30 giorni
            </span>
          ) : null}
          <Link to="/statistiche" className="link-more">
            <BarChart3 /> Statistiche
          </Link>
        </div>
      </section>

      <PriceStatus />

      {/* azioni rapide */}
      <nav className="quick-actions" aria-label="Azioni rapide">
        {last ? (
          <Link to={`${setUrl(last.set.key)}?rapido=1`} className="qa main" title={`Inserimento rapido in ${last.set.name}`}>
            <Zap />
            <b>Rapido</b>
          </Link>
        ) : (
          <Link to="/esplora/pokemon" className="qa main">
            <Layers />
            <b>Scegli set</b>
          </Link>
        )}
        <Link to="/riconosci" className="qa">
          <Camera />
          <b>Foto carta</b>
        </Link>
        <Link to="/fiera" className="qa">
          <Store />
          <b>Fiera</b>
        </Link>
        <Link to="/bluray?scan=1" className="qa">
          <ScanBarcode />
          <b>Blu-ray</b>
        </Link>
      </nav>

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
        {risers && risers.length > 0 && (
          <Link to="/statistiche#in-salita" className="alert a-ok">
            <TrendingUp />
            <span>
              <b>{risers.length === 1 ? `${risers[0].card.name} è salita del ${Math.round(risers[0].pct)}%` : `${risers.length} tue carte sono salite di valore`}</b>
              <small>{risers.some((r) => r.spare > 0) ? 'Tra queste hai delle doppie: buon momento per venderle' : 'Guarda quali nelle statistiche'}</small>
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

      {/* set in corso: quadranti */}
      {rings.length > 0 && (
        <section className="section dial-panel">
          <div className="section-head">
            <h2>Set in corso</h2>
            <Link to="/carte" className="link-more">
              Tutti <ChevronRight />
            </Link>
          </div>
          <div className="dials">
            {rings.map((s, i) => {
              const pct = s.set.total ? Math.min(100, Math.round((s.unique / s.set.total) * 100)) : 0
              return (
                <Link key={s.set.key} to={setUrl(s.set.key)} className={`dial ${pct >= 100 ? 'done' : ''}`} style={idx(i)}>
                  <span className="dial-code mono">{s.set.code ?? s.set.id.toUpperCase().slice(0, 6)}</span>
                  <svg viewBox="0 0 80 52" aria-hidden="true">
                    <circle className="dial-track" cx="40" cy="26" r="22" pathLength="100" />
                    <circle className="dial-fill" cx="40" cy="26" r="22" pathLength="100" style={{ '--pct': pct } as CSSProperties} />
                    <g className="dial-sweep">
                      <line x1="40" y1="6" x2="40" y2="11" />
                    </g>
                    <text x="40" y="30" textAnchor="middle">
                      {pct}%
                    </text>
                  </svg>
                  <span className="dial-name">{s.set.name}</span>
                  <span className="dial-count mono">
                    {s.unique}/{s.set.total}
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
            <Link to="/carte" className="coll-tile t-cards">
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
