import { useLiveQuery } from 'dexie-react-hooks'
import { ArrowLeftRight, Brush, ChevronRight, Clapperboard, Gavel, Heart, Layers, Layers3, Library, ListChecks, Nfc, Package, PenTool, Scale, ShoppingBag, Store, Tags, Swords, Grid3x3 } from 'lucide-react'
import { useState, type CSSProperties } from 'react'
import type React from 'react'
import { CardSheet } from '../components/CardSheet'
import { useStats } from '../lib/stats'
import { deckLocks } from '../lib/myDecks'
import { db } from '../db'
import { carrierById, isDone, stepLabel } from '../lib/shipments'
import { Link } from 'react-router-dom'
import { CardImage } from '../components/CardImage'
import { OracleChip } from '../components/Oracle'
import { idx, useWide } from '../components/common'
import { useEbayDeals } from '../lib/alerts'
import { cardOracle, useOracle } from '../lib/oracleData'
import { DEFAULT_FEES, planSale, PLATFORM_LABEL, type Platform } from '../lib/sell'
import { condFactor, euro, fitVariant, priceFor, marketOf } from '../lib/value'
import { copiesOf, sparesOf } from '../lib/copies'
import type { CardRec, SetRec, ShipmentRec } from '../db'
import { useWishlist } from '../lib/wishlist'
import { SmartMenu, type MenuGroup, type MenuItem } from '../components/SmartMenu'
import { TopActions } from '../components/SectionNav'


/** Collezione: vetrina delle più preziose, ultime arrivate, sezioni e strumenti */
export function CollectionHub() {
  const stats = useStats()
  const [open, setOpen] = useState<string>()
  const c = useLiveQuery(async () => {
    const owned = (await db.owned.toArray()).filter((o) => o.total > 0)
    const recentRecs = [...owned].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 4)
    const recent = (await db.cards.bulkGet(recentRecs.map((o) => o.cardKey))).filter(Boolean) as CardRec[]
    return {
      copies: owned.reduce((a, o) => a + o.total, 0),
      sets: new Set(owned.map((o) => o.setKey)).size,
      movies: await db.movies.count(),
      uniques: await db.uniques.filter((u) => u.kind !== 'sigillato').count(),
      sealed: await db.uniques.where('kind').equals('sigillato').count(),
      binders: await db.binders.count(),
      decks: (await db.meta.where('key').startsWith('x:deck:').toArray()).length,
      recent,
    }
  })
  const shelf = stats?.top.slice(0, 3) ?? []
  const fan = stats?.top.slice(0, 3).map((t) => t.card) ?? []
  // ogni funzione della collezione sta qui, in tre gruppi corti
  // i tipi di collezione stanno nelle schede in alto; qui sotto solo gli strumenti per organizzare
  const GROUPS: { title: string; rows: { to: string; label: string; Icon: typeof Layers; count?: number; sub: string }[] }[] = [
    {
      title: 'Organizza e scopri',
      rows: [
        { to: '/raccoglitori', label: 'Raccoglitori', Icon: Library, count: c?.binders, sub: 'sfoglia le tasche' },
        { to: '/temi', label: 'Collezioni a tema', Icon: Layers3, sub: 'tutti i Charizard, un illustratore…' },
        { to: '/illustratori', label: 'Illustratori', Icon: Brush, sub: 'cerca per artista' },
        { to: '/nfc', label: 'Etichette NFC', Icon: Nfc, sub: 'appoggi il telefono e si apre' },
      ],
    },
  ]
  const KINDS: { to: string; label: string; Icon: typeof Layers; n?: number }[] = [
    { to: '/carte', label: 'Carte', Icon: Layers, n: c?.copies },
    { to: '/sigillati', label: 'Sigillati', Icon: Package, n: c?.sealed },
    { to: '/mazzi', label: 'Mazzi', Icon: Swords, n: c?.decks },
    { to: '/bluray', label: 'Blu-ray', Icon: Clapperboard, n: c?.movies },
    { to: '/unici', label: 'Unici', Icon: PenTool, n: c?.uniques },
  ]
  return (
    <div className="page-pad narrow-page coll-hub">
      <header className="pg-head">
        <div>
          <h1>Collezione</h1>
          <p className="pg-meta">
            <span className="num">{(c?.copies ?? 0).toLocaleString('it-IT')}</span> carte
            {c?.movies ? (
              <>
                , <span className="num">{c.movies}</span> Blu-ray
              </>
            ) : null}
          </p>
        </div>
        <TopActions />
      </header>

      <nav className="ch-kinds" aria-label="Tipi di collezione">
        {KINDS.map(({ to, label, Icon, n }) => (
          <Link key={to} to={to} className="chip">
            <Icon aria-hidden="true" />
            {label}
            {n ? <span className="num">{n.toLocaleString('it-IT')}</span> : null}
          </Link>
        ))}
      </nav>

      {shelf.length > 0 && (
        <section className="pg-sec ch-show" aria-label="In vetrina" style={{ '--d': 0 } as CSSProperties}>
          <div className="ch-show-h">
            <div>
              <h2>In vetrina</h2>
              <small>{shelf.length === 1 ? 'la più preziosa' : `le ${shelf.length} più preziose`}</small>
            </div>
            <span className="num ch-show-tot sp">{euro(shelf.reduce((a, t) => a + t.value, 0))}</span>
          </div>
          <div className="ch-shelf">
            {shelf.map((t, i) => (
              <button key={t.card.key} className="ch-slot" style={idx(i)} onClick={() => setOpen(t.card.key)}>
                <TiltCard card={t.card} />
                <span className="ch-label">
                  <b>{t.card.name}</b>
                  <span className="num">
                    {t.set?.name}, {t.card.num}
                  </span>
                  <span className="num ch-val sp">{euro(t.value)}</span>
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      {c && c.recent.length > 0 && (
        <section className="pg-sec" aria-label="Ultime arrivate" style={{ '--d': 1 } as CSSProperties}>
          <div className="pg-sec-h">
            <h2>Ultime arrivate</h2>
            <Link to="/carte">Tutte</Link>
          </div>
          <div className="home-recent-grid">
            {c.recent.map((card, i) => (
              <button key={card.key} className="home-dealt" style={idx(i)} onClick={() => setOpen(card.key)} title={`${card.num} ${card.name}`}>
                <CardImage card={card} />
              </button>
            ))}
          </div>
        </section>
      )}

      <section className="pg-sec" aria-label="Sezioni" style={{ '--d': 2 } as CSSProperties}>
        <Link to="/carte" className="lp lp-row ch-cards">
          <span className="ch-fan" aria-hidden="true">
            {fan.length ? fan.map((card) => <CardImage key={card.key} card={card} />) : <Layers />}
          </span>
          <span className="lp-t">
            <b>Carte</b>
            <small>{c?.sets ? `${c.sets} set in corso, Pokémon, Magic e le tue serie` : 'inizia da un set'}</small>
          </span>
          <span className="num ch-n">{c?.copies ? c.copies.toLocaleString('it-IT') : ''}</span>
          <ChevronRight className="chev" />
        </Link>
      </section>

      {GROUPS.map((g, gi) => (
        <section key={g.title} className="pg-sec" aria-label={g.title} style={{ '--d': 3 + gi } as CSSProperties}>
          <div className="pg-sec-h">
            <h2>{g.title}</h2>
          </div>
          <div className="lp">
            {g.rows.map(({ to, label, Icon, count, sub }) => (
              <Link key={to} to={to} className="lp-row">
                <Icon />
                <span className="lp-t">
                  <b>{label}</b>
                  <small>{sub}</small>
                </span>
                <span className="num ch-n">{count ? count.toLocaleString('it-IT') : ''}</span>
                <ChevronRight className="chev" />
              </Link>
            ))}
          </div>
        </section>
      ))}

      {open && <CardSheet cardKey={open} onClose={() => setOpen(undefined)} />}
    </div>
  )
}

/** Carta in vetrina: si inclina seguendo il dito o il mouse, con un riflesso di luce */
function TiltCard({ card }: { card: CardRec }) {
  const [t, setT] = useState<{ x: number; y: number }>()
  const still = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches
  const move = (e: React.PointerEvent<HTMLSpanElement>) => {
    if (still) return
    const r = e.currentTarget.getBoundingClientRect()
    setT({ x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height })
  }
  const style = t
    ? ({ transform: `rotateX(${(0.5 - t.y) * 16}deg) rotateY(${(t.x - 0.5) * 18}deg)`, '--gx': `${t.x * 100}%`, '--gy': `${t.y * 100}%` } as CSSProperties)
    : undefined
  return (
    <span className={`ch-card ${t ? 'live' : ''}`} style={style} onPointerMove={move} onPointerDown={move} onPointerLeave={() => setT(undefined)}>
      <CardImage card={card} />
      <span className="ch-glare" aria-hidden="true" />
    </span>
  )
}

/** Mercato (ex Scambi): fiera, comprare, vendere e scambiare */
export function TradeHub() {
  const wide = useWide()
  return wide ? <PcTradeHub /> : <PhoneTradeHub />
}

/** Prezzo di vendita delle doppie (stesso calcolo della pagina Vendi) */
function useSpare() {
  const data = useLiveQuery(async () => {
    const locks = await deckLocks()
    // le copie nei mazzi montati non sono doppie: il totale "libero" le esclude
    const owned = (await db.owned.toArray())
      .map((o) => ({ ...o, total: o.total - Math.max(0, (locks.get(o.cardKey) ?? 0) - 1) }))
      .filter((o) => o.total > 1 && !o.keep)
    const cards = await db.cards.bulkGet(owned.map((o) => o.cardKey))
    const sets = new Map(((await db.sets.toArray()) as SetRec[]).map((x) => [x.key, x]))
    const ships = await db.shipments.toArray()
    return { owned, cards, sets, ships }
  })
  const platform = (localStorage.getItem('sell-platform') as Platform) || 'cardmarket'
  const fees = { ...DEFAULT_FEES, ...JSON.parse(localStorage.getItem('sell-fees') ?? '{}') }[platform]
  const plan = data
    ? planSale(
        data.owned.flatMap((o, i) => {
          const c = data.cards[i]
          return c ? sparesOf(copiesOf(c, o), o.total - 1).map((x) => ({ key: `${o.cardKey}#${x.id}`, extra: x.n, trend: x.price ?? 0, low: x.c && condFactor(x.c) < 1 ? undefined : marketOf(c)?.low })) : []
        }),
        platform,
        fees,
      )
    : undefined
  const cardOf = new Map((data?.cards.filter(Boolean) as CardRec[] | undefined)?.map((c) => [c.key, c]) ?? [])
  return { data, plan, cardOf, platform }
}

/** «Quanto offro?»: una domanda sola, quattro strumenti */
const OFFER_TOOLS = [
  { to: '/conviene', label: 'Una carta', sub: 'o un lotto: mi conviene?', Icon: Tags },
  { to: '/blocco', label: 'Un blocco', sub: 'foto delle pagine', Icon: Grid3x3 },
  { to: '/asta', label: 'Un’asta', sub: 'il massimo da puntare', Icon: Gavel },
  { to: '/bilancia', label: 'Uno scambio', sub: 'è equo?', Icon: Scale },
]
function OfferTools() {
  return (
    <section className="pg-sec offer-tools" aria-label="Quanto offro?">
      <h2>Quanto offro?</h2>
      <div>
        {OFFER_TOOLS.map(({ to, label, sub, Icon }, i) => (
          <Link key={to} to={to} style={idx(i)}>
            <Icon aria-hidden="true" />
            <span>
              <b>{label}</b>
              <small>{sub}</small>
            </span>
          </Link>
        ))}
      </div>
    </section>
  )
}

const TRADE_GROUPS: MenuGroup[] = [
  { id: 'comprare', title: 'Comprare', Icon: ShoppingBag },
  { id: 'vendere', title: 'Vendere e scambiare', Icon: ArrowLeftRight },
]

function PhoneTradeHub() {
  const wishes = useWishlist()
  const { data, plan, cardOf } = useSpare()
  const spare = data?.owned.reduce((a, o) => a + o.total - 1, 0) ?? 0
  const incoming = data?.ships.filter((x) => x.direction === 'in' && !isDone(x)).length ?? 0
  const toShip = data?.ships.filter((x) => x.direction === 'out' && x.status === 0).length ?? 0
  const below = wishes?.filter((w) => w.below).length ?? 0
  // le doppie che conviene vendere: le più care tra quelle da vendere singolarmente
  const best = (plan?.rows ?? [])
    .filter((r) => r.verdict !== 'tieni' && r.verdict !== 'lotto' && cardOf.get(r.key.split('#')[0]))
    .sort((x, y) => y.price - x.price)
    .slice(0, 3)
  const rise = (c: CardRec) => {
    const t = priceFor(c, fitVariant(c, 'normal'))
    const a = marketOf(c)?.avg30
    if (!t || !a) return undefined
    const pct = Math.round((t / a - 1) * 100)
    return pct >= 3 ? `+${pct}% in 30 g` : undefined
  }
  const budget = Number(localStorage.getItem('fair-budget')) || 0
  const menu: MenuItem[] = [
    {
      to: '/liste?tab=desideri',
      label: 'Desideri',
      sub: wishes?.length ? `${wishes.length} ${wishes.length === 1 ? 'carta' : 'carte'} con il tuo prezzo` : 'con il tuo prezzo',
      Icon: Heart,
      group: 'comprare',
      start: true,
      pill: below ? `${below} sotto prezzo` : undefined,
      tone: 'good',
    },
    { to: '/liste', label: 'Mancolista', sub: 'le carte che ti mancano nei set', Icon: ListChecks, group: 'comprare', start: true },
    { to: '/liste?tab=doppie', label: 'Doppie', sub: spare ? `${spare.toLocaleString('it-IT')} da scambiare o vendere` : 'le carte che hai più volte', Icon: ArrowLeftRight, group: 'vendere' },
    { to: '/vendi', label: 'Vendi le carte', sub: 'gruppi, offerte e doppie', Icon: Tags, group: 'vendere', start: true, pill: plan?.net ? euro(plan.net) : undefined },
    {
      to: '/spedizioni',
      label: 'Spedizioni',
      sub: 'pacchi in arrivo e in partenza',
      Icon: Package,
      group: 'vendere',
      start: true,
      pill: toShip ? `${toShip} da spedire` : incoming ? `${incoming} in arrivo` : undefined,
      tone: 'wait',
    },
  ]
  return (
    <div className="page-pad narrow-page">
      <header className="pg-head">
        <div>
          <h1>Mercato</h1>
          <p className="pg-meta">
            {spare ? (
              <>
                <span className="num">{spare.toLocaleString('it-IT')}</span> doppie per <span className="num">{euro(plan?.net ?? 0)}</span>
              </>
            ) : (
              'comprare, vendere, scambiare'
            )}
          </p>
        </div>
        <TopActions />
      </header>

      <section className="mk-fair" aria-label="In fiera" style={{ '--d': 0 } as CSSProperties}>
        <span>
          <b>In fiera</b>
          <small>Al banco: ce l’ho? quanto vale? E cosa cercare con il tuo budget.</small>
        </span>
        <div className="row gap wrap">
          <Link to="/fiera" className="btn gold small">
            <Store /> Modalità fiera
          </Link>
          <Link to="/fiera/lista" className="btn small mk-ghost">
            <ShoppingBag /> {budget ? `Lista · ${euro(budget)}` : 'Lista per la fiera'}
          </Link>
        </div>
      </section>

      <OfferTools />

      {best.length > 0 && (
        <section className="pg-sec tr-sell" aria-label="Conviene vendere" style={{ '--d': 0 } as CSSProperties}>
          <div className="tr-sell-h">
            <div>
              <h2>Conviene vendere</h2>
              <small>le tue doppie che valgono di più</small>
            </div>
            <Link to="/vendi">Tutte</Link>
          </div>
          <div className="tr-sell-cards">
            {best.map((r, i) => {
              const c = cardOf.get(r.key.split('#')[0])!
              const up = rise(c)
              return (
                <Link key={r.key} to="/vendi" className="tr-sell-card" style={idx(i)}>
                  <CardImage card={c} />
                  <span>
                    <b>{c.name}</b>
                    <span className="num tr-price">{euro(r.price)}</span>
                    {up && <span className="num tr-up">{up}</span>}
                  </span>
                </Link>
              )
            })}
          </div>
        </section>
      )}

      <SmartMenu page="mercato" items={menu} groups={TRADE_GROUPS} />
    </div>
  )
}

/** PC: gli strumenti in alto, poi doppie, desideri e spedizioni affiancati */
function PcTradeHub() {
  const wishes = useWishlist()
  const m = useOracle()
  const deals = useEbayDeals()
  const { data: raw, plan, cardOf, platform } = useSpare()
  const data = raw && {
    ...raw,
    ships: raw.ships
      .filter((x) => !isDone(x))
      .sort((a, b) => Number(b.direction === 'out' && b.status === 0) - Number(a.direction === 'out' && a.status === 0) || b.updatedAt - a.updatedAt),
  }
  const spare = data?.owned.reduce((a, o) => a + o.total - 1, 0) ?? 0
  const below = wishes?.filter((w) => w.below).length ?? 0
  const wishRows = (wishes ?? []).slice(0, 7).map((w) => ({ w, o: cardOracle(m, w.card, data?.sets.get(w.wish.setKey)) }))
  const TOOLS = [
    { to: '/vendi', label: 'Vendi le carte', sub: 'gruppi, offerte e doppie', Icon: Tags },
    { to: '/fiera/lista', label: 'Lista per la fiera', sub: 'con il tuo budget', Icon: ListChecks },
    { to: '/fiera', label: 'Modalità fiera', sub: 'al banco: ce l’ho?', Icon: Store },
  ]
  return (
    <div className="page-pad pc-trade">
      <header style={{ marginBottom: 16 }}>
        <div className="eyebrow">Comprare, vendere, scambiare</div>
        <h1 className="page-title" style={{ margin: '4px 0 0' }}>
          Mercato
        </h1>
      </header>
      <OfferTools />
      <div className="pt-tools">
        {TOOLS.map(({ to, label, sub, Icon }, i) => (
          <Link key={to} to={to} className="pt-tool" style={idx(i)}>
            <span className="pt-ico">
              <Icon />
            </span>
            <span>
              <b>{label}</b>
              <span className="muted small">{sub}</span>
            </span>
          </Link>
        ))}
      </div>
      <div className="pc-panels pt-cols">
        <section className="pc-panel">
          <div className="pc-panel-head">
            <span className="mono-label">Doppie · {spare.toLocaleString('it-IT')}</span>
            <span className="mono small" style={{ color: 'var(--gold)' }}>
              netto {euro(plan?.net ?? 0)}
            </span>
          </div>
          {plan?.rows.slice(0, 7).map((r) => {
            const c = cardOf.get(r.key.split('#')[0])
            if (!c) return null
            return (
              <Link key={r.key} to="/liste?tab=doppie" className="pc-row">
                <CardImage card={c} className="pc-thumb" />
                <span className="pc-row-info">
                  <b>{c.name}</b>
                  <span className="muted small">
                    {data?.sets.get(c.setKey)?.name} · {c.num} · ×{r.extra}
                  </span>
                </span>
                <span className="mono small">{r.verdict === 'lotto' ? 'lotto' : r.verdict === 'tieni' ? 'tieni' : euro(r.price)}</span>
              </Link>
            )
          })}
          {!plan?.rows.length && <p className="muted small">Nessuna doppia da vendere.</p>}
          <Link to="/vendi" className="btn" style={{ marginTop: 10, justifyContent: 'center' }}>
            Vendi le doppie su {PLATFORM_LABEL[platform]}
          </Link>
        </section>
        <section className="pc-panel">
          <div className="pc-panel-head">
            <span className="mono-label">Desideri · {wishes?.length ?? 0}</span>
            {below > 0 && <span className="small" style={{ color: 'var(--signal)', fontWeight: 600 }}>{below} sotto il tuo prezzo</span>}
          </div>
          {wishRows.map(({ w, o }) => (
            <Link key={w.wish.key} to="/liste?tab=desideri" className="pc-row">
              <span className="pc-row-info">
                <b>{w.wish.name}</b>
                <span className="muted small">
                  oggi {euro(w.price)}
                  {w.wish.targetPrice != null ? ` · tuo prezzo ${euro(w.wish.targetPrice)}` : ''}
                </span>
              </span>
              {o && <OracleChip o={o} />}
            </Link>
          ))}
          {!wishes?.length && <p className="muted small">Nessun desiderio, per ora.</p>}
          {deals?.active && (
            <Link to="/liste?tab=desideri" className="pc-ship">
              <span>
                Affari su eBay: <b>{deals.list.length}</b> {deals.list.length === 1 ? 'annuncio' : 'annunci'} convenienti
              </span>
              <span>Apri →</span>
            </Link>
          )}
        </section>
        <section className="pc-panel">
          <div className="pc-panel-head">
            <span className="mono-label">Spedizioni</span>
            <Link to="/spedizioni/nuova">+ Nuova</Link>
          </div>
          {data?.ships.slice(0, 7).map((x: ShipmentRec) => (
            <Link key={x.key} to={`/spedizioni/${encodeURIComponent(x.key)}`} className="pc-row">
              <span className={`pt-dot ${x.direction === 'out' && x.status === 0 ? 'todo' : x.direction}`} />
              <span className="pc-row-info">
                <b>{x.title}</b>
                <span className="muted small">{[carrierById(x.carrier)?.name, x.platform, x.counterpart].filter(Boolean).join(' · ')}</span>
              </span>
              <span className="mono small muted">{stepLabel(x)}</span>
            </Link>
          ))}
          {!data?.ships.length && <p className="muted small">Nessun pacco aperto.</p>}
          <Link to="/spedizioni" className="btn ghost" style={{ marginTop: 10, justifyContent: 'center' }}>
            Tutte le spedizioni
          </Link>
        </section>
      </div>
    </div>
  )
}
