import { PageSkeleton } from '../components/Skeleton'
import { useLiveQuery } from 'dexie-react-hooks'
import {
  EyeOff,
  ArrowDownRight,
  ArrowUpRight,
  CalendarCheck,
  Send,
  Brush,
  ChevronRight,
  Clapperboard,
  CloudOff,
  Layers,
  Package,
  Plus,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from 'lucide-react'
import { useEffect, useState, type CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { db, getMeta, type CardRec } from '../db'
import { CardImage } from '../components/CardImage'
import { CardSheet } from '../components/CardSheet'
import { idx, setUrl, useCountUp, useWide } from '../components/common'
import { OracleChip, verdictWords } from '../components/Oracle'
import { cardOracle, useOracle } from '../lib/oracleData'
import { priceFor } from '../lib/value'
import type { SetRec } from '../db'
import { isDone } from '../lib/shipments'
import { recordSnapshot, useHistory } from '../lib/stats'
import { useCollectionSummary } from '../lib/summary'
import { useWishlist } from '../lib/wishlist'
import { useRisers } from '../lib/risers'
import { PriceStatus } from '../components/PriceStatus'
import { refreshCatalog, useCatalog } from '../lib/catalogs'
import { euro, timeAgo } from '../lib/value'
import { useSyncStatus } from '../sync/sync'
import { setSolo, useSolo } from '../lib/solo'
import { TopActions } from '../components/SectionNav'
import { getExtra } from '../lib/extras'
import { loadHoldings, reached } from '../lib/invest'
import { thisMonth, type PlanSnap } from '../lib/plan'
import { listSealedWishes, loadSealed, sealedPrice } from '../lib/sealed'
import { wishState } from '../lib/sealedCore'
import { tgLinkedHere, tgState } from '../lib/telegram'

// stelle lontane nell'oblò (fisse: niente casuale, così non saltano a ogni apertura)
const STARS: [number, number, number][] = [
  [20, 40, 1], [70, 150, 0.8], [120, 80, 1.2], [160, 180, 0.7], [210, 30, 0.9], [250, 120, 1.1], [300, 60, 0.8], [340, 160, 1],
  [380, 90, 0.7], [45, 100, 0.6], [190, 140, 0.6], [275, 20, 0.7],
]

function HeroCount({ value }: { value: number }) {
  const v = useCountUp(value, 1100)
  return <div className="hero-value">{Math.round(v).toLocaleString('it-IT')}</div>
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

/** Home: il cruscotto della collezione */
export function Home() {
  const sum = useCollectionSummary()
  const history = useHistory()
  const wishes = useWishlist()
  const risers = useRisers()
  const wide = useWide()
  const solo = useSolo()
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

  // da fare oggi: investimenti all'obiettivo, piano del mese, sigillati desiderati sotto prezzo
  const todo = useLiveQuery(async () => {
    const hs = await loadHoldings()
    const plan = await getExtra<PlanSnap>(`x:plan:${thisMonth()}`)
    const keys = new Set(hs.map((h) => h.key))
    const left = plan ? plan.sell.filter((k) => keys.has(k)).length + plan.buy.filter((b) => !keys.has(b.key)).length : 0
    return { hits: reached(hs), plan: plan ? { left, month: new Date().toLocaleDateString('it-IT', { month: 'long' }) } : undefined }
  })
  const [sealedBelow, setSealedBelow] = useState<string[]>([])
  // foto mandate al bot di Telegram, da confermare
  const [tgIn, setTgIn] = useState(0)
  useEffect(() => {
    if (!tgLinkedHere()) return
    tgState()
      .then((s) => setTgIn(s.inbox.length))
      .catch(() => {})
  }, [])
  useEffect(() => {
    void (async () => {
      const ws = await listSealedWishes()
      if (!ws.length) return
      const rows = new Map(((await loadSealed()) ?? []).map((r) => [r[0], sealedPrice(r)]))
      setSealedBelow(ws.filter((w) => ['under', 'shop'].includes(wishState(rows.get(w.id), w).kind)).map((w) => w.name))
    })().catch(() => {})
  }, [])

  // ogni apertura aggiorna il punto di oggi nello storico del valore
  useEffect(() => {
    if (sum) recordSnapshot(sum.value, sum.copies)
    if (sum) import('../lib/valueWhy').then((m) => m.recordQty()).catch(() => {})
  }, [sum])

  if (!sum) return <PageSkeleton kind="hero" />

  const deals = wishes?.filter((w) => w.below) ?? []
  const todoCount =
    (solo ? 0 : (todo?.hits.length ?? 0) + (todo?.plan && todo.plan.left > 0 ? 1 : 0) + (risers?.length ? 1 : 0)) + (sealedBelow.length ? 1 : 0) + (deals.length ? 1 : 0) + (tgIn > 0 ? 1 : 0)
  const incoming = sum.shipments.filter((s) => s.direction === 'in' && !isDone(s)).length
  const toShip = sum.shipments.filter((s) => s.direction === 'out' && s.status === 0).length
  const recentSets = sum.sets
    .filter((s) => s.unique > 0)
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, 8)
  const cardsValue = sum.sets.reduce((a, s) => a + s.value, 0)
  const completeSets = sum.sets.filter((s) => s.set.total && s.unique >= s.set.total).length
  const empty = sum.copies === 0 && sum.uniques.length === 0 && sum.movies.length === 0

  // variazione degli ultimi 30 giorni
  const since = new Date(Date.now() - 30 * 86400000).toLocaleDateString('sv-SE')
  const ref = history?.find((p) => p.d >= since)
  const delta = ref && history && history.length > 1 ? sum.value - ref.v : undefined
  const backupOld = sync.state === 'off' && !empty && (!lastBackup || Date.now() - lastBackup > 7 * 86400000)

  const today = new Date()
  const dateLabel = today.toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' })
  const rings = recentSets.slice(0, 6)

  return (
    <div className="page-pad home">
      <header className="pg-head home-top">
        <div>
          <h1>La mia collezione</h1>
          <p className="pg-meta">{dateLabel}</p>
        </div>
        <TopActions />
      </header>

      {/* valore della collezione, dentro l'oblò (in modalità solo collezione: quante carte e quanti set completi) */}
      <section className="porthole-block" aria-label={solo ? 'La tua collezione' : 'Valore della collezione'}>
        <Link
          to="/statistiche"
          className="porthole"
          aria-label={solo ? `${sum.copies} carte, ${completeSets} set completi: apri le statistiche` : `Valore ${euro(sum.value)}: apri le statistiche`}
        >
          <span className="porthole-glass">
            <svg className="porthole-stars" viewBox="0 0 400 220" aria-hidden="true">
              {STARS.map(([x, y, r], i) => (
                <circle key={i} cx={x} cy={y} r={r} />
              ))}
            </svg>
            <span className="porthole-planet" aria-hidden="true" />
            <span className="porthole-read">
              {solo ? (
                <>
                  <span className="porthole-label">carte</span>
                  <HeroCount value={sum.copies} />
                  <span className="porthole-sub num">
                    {completeSets} {completeSets === 1 ? 'set completo' : 'set completi'} · {sum.unique.toLocaleString('it-IT')} diverse
                  </span>
                </>
              ) : (
                <>
                  <span className="porthole-label">valore oggi</span>
                  <HeroValue value={sum.value} />
                  <span className="porthole-sub num">{sum.copies.toLocaleString('it-IT')} carte</span>
                </>
              )}
            </span>
          </span>
        </Link>
        <p className="porthole-meta">
          {solo ? (
            <button className="porthole-solo" onClick={() => setSolo(false)} title="Mostra di nuovo i prezzi">
              <EyeOff aria-hidden="true" />
              prezzi nascosti
            </button>
          ) : delta != null && Math.abs(delta) >= 0.01 ? (
            <span className={`delta mono ${delta >= 0 ? 'up' : 'down'}`}>
              {delta >= 0 ? <ArrowUpRight /> : <ArrowDownRight />}
              {delta >= 0 ? '+' : '−'}
              {euro(Math.abs(delta))} in 30 giorni
            </span>
          ) : null}
          {!solo && (
            <Link to="/statistiche" className="home-trend">
              vedi l'andamento
            </Link>
          )}
        </p>
      </section>

      {wide && <PcDashboard onOpen={setOpenCard} />}

      <PriceStatus />

      {/* da fare oggi: solo quando c'è qualcosa da fare */}
      {todoCount > 0 && (
        <div className="pg-sec-h home-todo-h">
          <h2>Da fare oggi</h2>
          <span className="muted small num">{todoCount}</span>
        </div>
      )}
      <div className="alerts">
        {!solo &&
          todo?.hits.map((h) => (
            <Link key={h.key} to="/investimenti" className="alert a-ok">
              <TrendingUp />
              <span>
                <b>{h.name} ha superato l’obiettivo</b>
                <small>
                  {euro(h.target!)} → oggi {euro(h.each)}: è il momento di venderla
                </small>
              </span>
              <ChevronRight />
            </Link>
          ))}
        {tgIn > 0 && (
          <Link to="/telegram" className="alert a-info">
            <Send />
            <span>
              <b>
                {tgIn} {tgIn === 1 ? 'carta arrivata' : 'carte arrivate'} da Telegram
              </b>
              <small>controlla e aggiungi</small>
            </span>
            <ChevronRight />
          </Link>
        )}
        {sealedBelow.length > 0 && (
          <Link to="/sigillati?tab=desideri" className="alert a-ok">
            <TrendingDown />
            <span>
              <b>{sealedBelow.length === 1 ? `${sealedBelow[0]} è sotto il tuo prezzo` : `${sealedBelow.length} sigillati desiderati sotto il tuo prezzo`}</b>
              <small>{sealedBelow.slice(0, 2).join(', ')}</small>
            </span>
            <ChevronRight />
          </Link>
        )}
        {!solo && todo?.plan && todo.plan.left > 0 && (
          <Link to="/piano" className="alert a-info">
            <CalendarCheck />
            <span>
              <b>Piano di {todo.plan.month}</b>
              <small>
                {todo.plan.left} {todo.plan.left === 1 ? 'cosa da fare' : 'cose da fare'}
              </small>
            </span>
            <ChevronRight />
          </Link>
        )}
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
        {!solo && risers && risers.length > 0 && (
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
          <p>Inizia da dove preferisci: tocca il pulsante <b>Aggiungi</b> in basso in qualsiasi momento per aggiungere qualcosa.</p>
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

      {/* set in corso: schede con la barra che si riempie */}
      {rings.length > 0 && (
        <section className="pg-sec" aria-label="Set in corso" style={{ '--d': 1 } as CSSProperties}>
          <div className="pg-sec-h">
            <h2>Set in corso</h2>
            <Link to="/carte">Tutti</Link>
          </div>
          <div className="home-sets">
            {rings.map((s, i) => {
              const pct = s.set.total ? Math.min(100, Math.floor((s.unique / s.set.total) * 100)) : 0
              return (
                <Link key={s.set.key} to={setUrl(s.set.key)} className={`home-set ${pct >= 90 ? 'near' : ''}`} style={idx(i)}>
                  {s.set.logo ? <img src={s.set.logo} alt="" loading="lazy" /> : <span className="home-set-code mono">{s.set.code ?? s.set.id.toUpperCase().slice(0, 6)}</span>}
                  <b>{s.set.name}</b>
                  <span className="home-bar" aria-hidden="true">
                    <span style={{ width: `${pct}%` }} />
                  </span>
                  <span className="num home-set-n">
                    {s.unique}/{s.set.total} · {pct}%
                  </span>
                </Link>
              )
            })}
          </div>
        </section>
      )}

      {/* ultime aggiunte */}
      {lastCards && lastCards.length > 0 && (
        <section className="pg-sec" aria-label="Ultime arrivate" style={{ '--d': 2 } as CSSProperties}>
          <div className="pg-sec-h">
            <h2>Ultime arrivate</h2>
            <Link to="/carte">Tutte</Link>
          </div>
          <div className="home-recent-grid">
            {lastCards.slice(0, 8).map((c, i) => {
              const p = priceFor(c)
              return (
                <button key={c.key} className="home-dealt" style={idx(i)} onClick={() => setOpenCard(c.key)} title={`${c.num} ${c.name}`}>
                  <CardImage card={c} />
                  <span className="num">{p != null && !solo ? euro(p) : c.num}</span>
                </button>
              )
            })}
          </div>
        </section>
      )}

      {/* le tre collezioni */}
      {!empty && (
        <section className="pg-sec" aria-label="La tua collezione" style={{ '--d': 3 } as CSSProperties}>
          <div className="pg-sec-h">
            <h2>La tua collezione</h2>
          </div>
          <div className="lp">
            <Link to="/carte" className="lp-row">
              <Layers />
              <span className="lp-t">
                <b>Carte</b>
                <small>
                  {sum.copies.toLocaleString('it-IT')} {sum.copies === 1 ? 'carta' : 'carte'} in {sum.sets.filter((x) => x.unique > 0).length} set
                </small>
              </span>
              <span className="num lp-val sp">{euro(cardsValue)}</span>
              <ChevronRight className="chev" />
            </Link>
            <Link to="/bluray" className="lp-row">
              <Clapperboard />
              <span className="lp-t">
                <b>Blu-ray</b>
                <small>{sum.movies.length ? `${sum.movies.length} ${sum.movies.length === 1 ? 'film' : 'film'}` : 'film, 4K e DVD'}</small>
              </span>
              <span className={`num lp-val sp ${sum.moviesValue ? '' : 'none'}`}>{sum.moviesValue ? euro(sum.moviesValue) : '—'}</span>
              <ChevronRight className="chev" />
            </Link>
            <Link to="/unici" className="lp-row">
              <Brush />
              <span className="lp-t">
                <b>Pezzi unici</b>
                <small>{sum.uniques.length ? `${sum.uniques.length} ${sum.uniques.length === 1 ? 'pezzo' : 'pezzi'}` : 'sketch, custom, artist proof'}</small>
              </span>
              <span className={`num lp-val sp ${sum.uniquesValue ? '' : 'none'}`}>{sum.uniquesValue ? euro(sum.uniquesValue) : '—'}</span>
              <ChevronRight className="chev" />
            </Link>
          </div>
        </section>
      )}

      {openCard && <CardSheet cardKey={openCard} onClose={() => setOpenCard(undefined)} />}
    </div>
  )
}

/** PC: riquadri e tre colonne accanto all'oblò (in salita, oracolo sui desideri, ultime aggiunte) */
function PcDashboard({ onOpen }: { onOpen: (key: string) => void }) {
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
