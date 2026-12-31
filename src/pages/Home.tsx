import { PriceText } from '../components/LangPrices'
import { PageSkeleton } from '../components/Skeleton'
import { useLiveQuery } from 'dexie-react-hooks'
import { EyeOff, ArrowDownRight, ArrowUpRight, CalendarCheck, Send, Brush, ChevronRight, Clapperboard, CloudOff, Layers, Package, Plus, Sparkles, TrendingDown, TrendingUp, Check, Clock, Search, Store, type LucideIcon } from 'lucide-react'
import { Suspense, useEffect, useState, type CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { db, getMeta, type CardRec, type ShipmentRec } from '../db'
import { CardImage } from '../components/CardImage'
import { CardSheet } from '../components/CardSheet'
import { idx, setUrl, useCountUp, useWide } from '../components/common'
import { priceFor } from '../lib/value'
import { setStatus } from '../lib/shipments'
import { loadSold } from '../lib/sold'
import { shipTodos, sortTodos, type Todo, type TodoKind } from '../lib/todayCore'
import { haptic, showToast } from '../lib/toast'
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
import { loadHoldings, reached, today as isoToday } from '../lib/invest'
import { lazyPart } from '../lib/lazyPart'
import type { PlanSnap } from '../lib/plan'
import { listSealedWishes, loadSealed, sealedPrice } from '../lib/sealed'
import { wishState } from '../lib/sealedCore'
import { useDataChecks } from '../lib/stato'
import { tgLinkedHere, tgState } from '../lib/telegram'

// il cruscotto largo serve solo sul PC: sul telefono non si scarica
const PcDashboard = lazyPart(() => import('../components/PcDashboard').then((m) => ({ default: m.PcDashboard })))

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

const ICON: Record<TodoKind, LucideIcon> = { ship: Package, sync: CloudOff, tg: Send, stuck: Clock, goal: TrendingUp, sealed: TrendingDown, wish: TrendingDown, plan: CalendarCheck, rise: TrendingUp, data: CloudOff, backup: CloudOff, set: Sparkles, in: Package }
const SHOW = 5

/** Le cose da fare, prima quelle che scadono. Da qui segni anche un pacco come spedito */
function TodayList({ todos }: { todos: Todo[] }) {
  const [all, setAll] = useState(false)
  const real = todos.filter((x) => x.kind !== 'in').length
  const shown = all || todos.length <= SHOW + 1 ? todos : todos.slice(0, SHOW)
  const sent = async (s: ShipmentRec) => {
    await setStatus(s, 1)
    haptic()
    showToast(`${s.title}: spedita`, { undo: () => void setStatus(s, s.status) })
  }
  return (
    <section className="pg-sec today" aria-label="Da fare">
      <div className="pg-sec-h">
        <h2>Da fare</h2>
        {todos.some((x) => x.due != null) && <span>prima quello che scade</span>}
      </div>
      {!real && (
        <p className="today-none">
          <Check aria-hidden="true" />
          Per oggi non c’è niente da fare.
        </p>
      )}
      {shown.length > 0 && (
        <div className="lp">
          {shown.map((x) => {
            const Icon = ICON[x.kind]
            return (
              <div key={x.id} className={`today-row ${x.late ? 'late' : x.soon ? 'soon' : ''}`}>
                <Link to={x.to} className="lp-row">
                  <Icon aria-hidden="true" />
                  <span className="lp-t">
                    <b>{x.t}</b>
                    <small>{x.b}</small>
                  </span>
                  {!x.ship && <ChevronRight className="chev" />}
                </Link>
                {x.ship && (
                  <button className="btn ghost small" onClick={() => void sent(x.ship!)} aria-label={`Ho spedito ${x.ship.title}`}>
                    Ho spedito
                  </button>
                )}
              </div>
            )
          })}
        </div>
      )}
      {shown.length < todos.length && (
        <button className="link-btn" onClick={() => setAll(true)}>
          Vedi le altre {todos.length - shown.length}
        </button>
      )}
    </section>
  )
}

/** Oggi: valore, fiera e cose da fare; sotto, la collezione */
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
    const plan = await getExtra<PlanSnap>(`x:plan:${isoToday().slice(0, 7)}`)
    const keys = new Set(hs.map((h) => h.key))
    const left = plan ? plan.sell.filter((k) => keys.has(k)).length + plan.buy.filter((b) => !keys.has(b.key)).length : 0
    const sold = new Map((await loadSold()).filter((x) => x.ship).map((x) => [x.ship!, x.id]))
    return { sold, hits: reached(hs), plan: plan ? { left, month: new Date().toLocaleDateString('it-IT', { month: 'long' }) } : undefined }
  })
  const late = (useDataChecks() ?? []).filter((c) => c.late)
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

  // un elenco solo, prima quello che scade
  const list: Todo[] = [...shipTodos(sum.shipments, todo?.sold ?? new Map(), Date.now())]
  const add = (kind: TodoKind, t: string, b: string, to: string, id: string = kind) => list.push({ id, kind, t, b, to })
  if (sync.state === 'needs-auth' || sync.state === 'error') add('sync', sync.state === 'error' ? 'Sincronizzazione non riuscita' : 'Ricollega Google Drive', 'telefono e PC non sono allineati', '/profilo')
  if (tgIn > 0) add('tg', `${tgIn} ${tgIn === 1 ? 'carta arrivata' : 'carte arrivate'} da Telegram`, 'controlla e aggiungi', '/telegram')
  if (sealedBelow.length) add('sealed', sealedBelow.length === 1 ? `${sealedBelow[0]} è sotto il tuo prezzo` : `${sealedBelow.length} sigillati desiderati sotto il tuo prezzo`, sealedBelow.length === 1 ? 'è il momento buono per comprare' : sealedBelow.slice(0, 2).join(', '), '/sigillati?tab=desideri')
  if (deals.length) add('wish', deals.length === 1 ? `${deals[0].wish.name} è sotto il tuo prezzo` : `${deals.length} desideri sotto il tuo prezzo`, 'è il momento buono per comprare', '/liste?tab=desideri')
  if (catalog?.newCount) add('set', catalog.newCount === 1 ? 'Nuovo set Tomodachi Press' : `${catalog.newCount} nuovi set Tomodachi Press`, 'aggiungilo alla collezione con un tocco', '/esplora/custom')
  if (backupOld) add('backup', lastBackup ? `Ultimo backup ${timeAgo(lastBackup)}` : 'Non hai ancora un backup', 'collega Google Drive o fai un backup', '/profilo')
  if (!solo) {
    for (const h of todo?.hits ?? []) add('goal', `${h.name} ha superato l’obiettivo`, `volevi ${euro(h.target!)}, oggi ${euro(h.each)}: è il momento di venderla`, '/investimenti', `goal:${h.key}`)
    if (todo?.plan && todo.plan.left > 0) add('plan', `Piano di ${todo.plan.month}`, todo.plan.left === 1 ? '1 cosa da fare' : `${todo.plan.left} cose da fare`, '/piano')
    if (risers?.length) add('rise', risers.length === 1 ? `${risers[0].card.name} è salita del ${Math.round(risers[0].pct)}%` : `${risers.length} tue carte sono salite di valore`, risers.some((x) => x.spare > 0) ? 'hai delle doppie: buon momento per venderle' : 'guarda quali nelle statistiche', '/statistiche#in-salita')
    if (late.length) add('data', late.length === 1 ? `${late[0].label}: dati fermi da ${late[0].days} giorni` : `${late.length} tipi di dati non si aggiornano`, late.length === 1 ? `attento: ${late[0].why}` : 'controlla i prezzi prima di comprare o vendere', '/profilo#dati')
  }
  const todos = sortTodos(list)

  const today = new Date()
  const dateLabel = today.toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' })
  const rings = recentSets.slice(0, 6)

  return (
    <div className="page-pad home">
      <header className="pg-head home-top">
        <div>
          <h1>Oggi</h1>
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

      {wide && (
        <Suspense fallback={null}>
          <PcDashboard onOpen={setOpenCard} />
        </Suspense>
      )}

      <PriceStatus />

      <Link to="/cerca" className="today-search">
        <Search aria-hidden="true" />
        Cerca una carta o fai una domanda
      </Link>
      <Link to="/fiera" className="btn today-fair">
        <Store aria-hidden="true" />
        Sono in fiera
      </Link>

      {todo && !empty && <TodayList todos={todos} />}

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
                  <span className="num">{p != null && !solo ? <PriceText card={c} /> : c.num}</span>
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
