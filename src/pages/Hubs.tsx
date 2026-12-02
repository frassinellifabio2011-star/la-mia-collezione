import { useLiveQuery } from 'dexie-react-hooks'
import { ArrowLeftRight, Radar, Brush, Camera, Clapperboard, FileSpreadsheet, Heart, Layers, Library, ListChecks, Package, Scale, Tags, BarChart3 } from 'lucide-react'
import { db } from '../db'
import { Hub } from '../components/Hub'
import { carrierById, isDone, stepLabel } from '../lib/shipments'
import { Link } from 'react-router-dom'
import { CardImage } from '../components/CardImage'
import { OracleChip } from '../components/Oracle'
import { idx, useWide } from '../components/common'
import { useEbayDeals } from '../lib/alerts'
import { cardOracle, useOracle } from '../lib/oracleData'
import { DEFAULT_FEES, planSale, PLATFORM_LABEL, type Platform } from '../lib/sell'
import { euro, fitVariant, priceFor } from '../lib/value'
import type { CardRec, SetRec, ShipmentRec } from '../db'
import { useWishlist } from '../lib/wishlist'

// i numeri si mostrano solo se c'è qualcosa: uno zero grande non dice niente
const n = (v?: number) => (v ? v.toLocaleString('it-IT') : undefined)

/** Collezione: Carte, Blu-ray, Pezzi unici, Raccoglitori */
export function CollectionHub() {
  const c = useLiveQuery(async () => {
    const owned = await db.owned.toArray()
    return {
      copies: owned.reduce((a, o) => a + o.total, 0),
      sets: new Set(owned.filter((o) => o.total > 0).map((o) => o.setKey)).size,
      movies: await db.movies.count(),
      uniques: await db.uniques.count(),
      binders: await db.binders.count(),
    }
  })
  return (
    <Hub
      title="Collezione"
      tiles={[
        { to: '/carte', label: 'Carte', Icon: Layers, count: n(c?.copies), sub: c?.sets ? `${n(c.sets)} ${c.sets === 1 ? 'set' : 'set'}` : 'inizia da un set' },
        { to: '/bluray', label: 'Blu-ray', Icon: Clapperboard, count: n(c?.movies), sub: 'film, 4K e DVD' },
        { to: '/unici', label: 'Pezzi unici', Icon: Brush, count: n(c?.uniques), sub: 'sketch, custom, artist proof' },
        { to: '/raccoglitori', label: 'Raccoglitori', Icon: Library, count: n(c?.binders), sub: 'sfoglia le tasche' },
      ]}
      extra={[
        { to: '/statistiche', label: 'Statistiche e carte in salita', Icon: BarChart3 },
        { to: '/temi', label: 'Collezioni a tema: tutti i Charizard…', Icon: Layers },
        { to: '/oracolo', label: 'Oracolo: compra adesso o aspetta?', Icon: Radar },
        { to: '/riconosci', label: 'Riconosci una carta dalla foto', Icon: Camera },
        { to: '/importa', label: 'Importa da file (CSV, Excel, Kyub)', Icon: FileSpreadsheet },
      ]}
    />
  )
}

/** Scambi: le tre liste e i tre strumenti, tutti allo stesso livello */
export function TradeHub() {
  const wide = useWide()
  return wide ? <PcTradeHub /> : <PhoneTradeHub />
}

function PhoneTradeHub() {
  const wishes = useWishlist()
  const c = useLiveQuery(async () => {
    const owned = await db.owned.toArray()
    const ships = await db.shipments.toArray()
    return {
      spare: owned.reduce((a, o) => a + Math.max(0, o.total - 1), 0),
      incoming: ships.filter((s) => s.direction === 'in' && !isDone(s)).length,
      toShip: ships.filter((s) => s.direction === 'out' && s.status === 0).length,
    }
  })
  const below = wishes?.filter((w) => w.below).length ?? 0
  return (
    <Hub
      title="Scambi"
      tiles={[
        { to: '/liste', label: 'Mancolista', Icon: ListChecks, sub: 'le carte che ti mancano' },
        { to: '/liste?tab=doppie', label: 'Doppie', Icon: ArrowLeftRight, count: n(c?.spare), sub: 'da scambiare o vendere' },
        { to: '/liste?tab=desideri', label: 'Desideri', Icon: Heart, count: n(wishes?.length), sub: below ? `${below} sotto il tuo prezzo` : 'con il tuo prezzo', alert: below > 0 },
        {
          to: '/spedizioni',
          label: 'Spedizioni',
          Icon: Package,
          count: n((c?.incoming ?? 0) + (c?.toShip ?? 0)),
          sub: c?.toShip ? `${c.toShip} da spedire` : c?.incoming ? `${c.incoming} in arrivo` : 'nessun pacco aperto',
          alert: !!c?.toShip,
        },
        { to: '/bilancia', label: 'Bilancia', Icon: Scale, sub: 'lo scambio è equo?' },
        { to: '/conviene', label: 'Mi conviene?', Icon: Tags, sub: 'valuta un prezzo' },
      ]}
      extra={[{ to: '/vendi', label: 'Vendi le doppie: prezzo consigliato', Icon: Tags }]}
    />
  )
}

/** PC: gli strumenti in alto, poi doppie, desideri e spedizioni affiancati */
function PcTradeHub() {
  const wishes = useWishlist()
  const m = useOracle()
  const deals = useEbayDeals()
  const data = useLiveQuery(async () => {
    const owned = (await db.owned.toArray()).filter((o) => o.total > 1 && !o.keep)
    const cards = await db.cards.bulkGet(owned.map((o) => o.cardKey))
    const sets = new Map(((await db.sets.toArray()) as SetRec[]).map((x) => [x.key, x]))
    const ships = (await db.shipments.toArray()).filter((x) => !isDone(x)).sort((a, b) => Number(b.direction === 'out' && b.status === 0) - Number(a.direction === 'out' && a.status === 0) || b.updatedAt - a.updatedAt)
    return { owned, cards, sets, ships }
  })
  const platform = (localStorage.getItem('sell-platform') as Platform) || 'cardmarket'
  const fees = { ...DEFAULT_FEES, ...JSON.parse(localStorage.getItem('sell-fees') ?? '{}') }[platform]
  const plan = data
    ? planSale(
        data.owned.map((o, i) => {
          const c = data.cards[i]
          return { key: o.cardKey, extra: o.total - 1, trend: c ? (c.prices?.[fitVariant(c, 'normal')] ?? priceFor(c) ?? 0) : 0, low: c?.market?.low }
        }),
        platform,
        fees,
      )
    : undefined
  const cardOf = new Map((data?.cards.filter(Boolean) as CardRec[] | undefined)?.map((c) => [c.key, c]) ?? [])
  const spare = data?.owned.reduce((a, o) => a + o.total - 1, 0) ?? 0
  const below = wishes?.filter((w) => w.below).length ?? 0
  const wishRows = (wishes ?? []).slice(0, 7).map((w) => ({ w, o: cardOracle(m, w.card, data?.sets.get(w.wish.setKey)) }))
  const TOOLS = [
    { to: '/bilancia', label: 'Bilancia', sub: 'lo scambio è equo?', Icon: Scale },
    { to: '/conviene', label: 'Mi conviene?', sub: 'valuta un prezzo', Icon: Tags },
    { to: '/vendi', label: 'Vendi le doppie', sub: 'prezzo consigliato', Icon: Tags },
    { to: '/fiera/lista', label: 'Lista per la fiera', sub: 'con il tuo budget', Icon: ListChecks },
  ]
  return (
    <div className="page-pad pc-trade">
      <header style={{ marginBottom: 16 }}>
        <div className="eyebrow">Comprare, vendere, scambiare</div>
        <h1 className="page-title" style={{ margin: '4px 0 0' }}>
          Scambi
        </h1>
      </header>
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
            const c = cardOf.get(r.key)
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
