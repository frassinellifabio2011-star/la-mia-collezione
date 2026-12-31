// "Vendi le doppie": prezzo consigliato per Cardmarket, Vinted o eBay, guadagno netto e cosa conviene fare.
import { useLiveQuery } from 'dexie-react-hooks'
import { Check, ChevronLeft, ClipboardCopy, ImageDown, Loader2, Settings2, Package, Tags } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { deckLocks, spareOf } from '../lib/myDecks'
import { db, type SetRec } from '../db'
import { copiesOf, sparesOf } from '../lib/copies'
import { LANG_LABEL } from '../lib/langPriceCore'
import { describe, itemOf, loadGroups, pieces } from '../lib/sellGroups'
import { sellSteps } from '../lib/sellGroupCore'
import { isDone } from '../lib/shipments'
import { SellGroups } from './SellGroupPages'
import { RecentSold } from './SoldPages'
import { CardImage } from '../components/CardImage'
import { CardSheet } from '../components/CardSheet'
import { idx } from '../components/common'
import { cardOracle, useOracle } from '../lib/oracleData'
import { DEFAULT_FEES, LOT_UNDER, MIN_SALES, myRatio, paceFactor, PLATFORM_LABEL, planSale, type Fees, type Pace, type Platform, type SellInput } from '../lib/sell'
import { askText } from '../components/Ask'
import { loadPastSales, sellSpare } from '../lib/invest'
import { shareAsImages } from '../lib/shareImage'
import { showToast } from '../lib/toast'
import { condFactor, CONDS, euro, marketOf } from '../lib/value'

const LANG_NAME: Record<string, string> = LANG_LABEL
const PLATFORMS: Platform[] = ['cardmarket', 'vinted', 'ebay']
const loadFees = (): Record<Platform, Fees> => ({ ...DEFAULT_FEES, ...JSON.parse(localStorage.getItem('sell-fees') ?? '{}') })

export function SellPage() {
  const navigate = useNavigate()
  const [platform, setPlatformState] = useState<Platform>(() => (localStorage.getItem('sell-platform') as Platform) || 'cardmarket')
  const [allFees, setAllFees] = useState(loadFees)
  const [showFees, setShowFees] = useState(false)
  const [open, setOpen] = useState<string>()
  const [copied, setCopied] = useState(false)
  const [sharing, setSharing] = useState(false)
  const m = useOracle()
  const fees = allFees[platform]
  const [pace, setPaceState] = useState<Pace>(() => (localStorage.getItem('sell-pace') as Pace) || 'solito')
  const setPace = (p: Pace) => {
    setPaceState(p)
    localStorage.setItem('sell-pace', p)
  }
  const past = useLiveQuery(loadPastSales)
  const mine = useMemo(() => (past ? myRatio(past, allFees) : undefined), [past, allFees])
  const factor = mine ? paceFactor(pace, mine.ratio) : undefined
  const setPlatform = (p: Platform) => {
    setPlatformState(p)
    localStorage.setItem('sell-platform', p)
  }
  const setFee = (k: keyof Fees, v: string) => {
    const n = Number(v.replace(',', '.'))
    if (!Number.isFinite(n) || n < 0) return
    const next = { ...allFees, [platform]: { ...fees, [k]: k === 'pct' ? n / 100 : n } }
    setAllFees(next)
    localStorage.setItem('sell-fees', JSON.stringify(next))
  }

  // le doppie da vendere: copie oltre la prima, tolte quelle che tieni
  const data = useLiveQuery(async () => {
    const locks = await deckLocks()
    const owned = (await db.owned.toArray()).filter((o) => spareOf(o.total, locks.get(o.cardKey)) > 0 && !o.keep).map((o) => ({ ...o, spare: spareOf(o.total, locks.get(o.cardKey)) }))
    const cards = await db.cards.bulkGet(owned.map((o) => o.cardKey))
    const hist = await db.prices.bulkGet(owned.map((o) => o.cardKey))
    const sets = new Map(((await db.sets.bulkGet([...new Set(owned.map((o) => o.setKey))])).filter(Boolean) as SetRec[]).map((s) => [s.key, s]))
    // una riga per tipo di copia: tieni le migliori, vendi quelle che valgono meno, ognuna col prezzo della sua lingua e condizione
    return owned.flatMap((o, i) => {
      const card = cards[i]
      return card ? sparesOf(copiesOf(card, o), o.spare).map((copy) => ({ id: `${card.key}#${copy.id}`, o, card, copy, hist: hist[i]?.points, set: sets.get(o.setKey) })) : []
    })
  })

  const plan = useMemo(() => {
    if (!data) return undefined
    const byKey = new Map(data.map((x) => [x.id, x]))
    const inputs: SellInput[] = data.map(({ id, card, copy, hist, set }) => {
      const oracle = cardOracle(m, card, set, hist)
      return {
        key: id,
        extra: copy.n,
        trend: copy.price ?? 0,
        low: copy.c && condFactor(copy.c) < 1 ? undefined : marketOf(card)?.low, // l'offerta più bassa è di una copia bella
        oracleSell: oracle?.f.sell,
        pct90: oracle?.f.pct90,
      }
    })
    return { ...planSale(inputs, platform, fees, factor), byKey }
  }, [data, m, platform, fees, factor])

  const line = (key: string) => {
    const x = plan?.byKey.get(key)
    if (!x) return ''
    return `${x.card.name} – ${describe(itemOf({ card: x.card, owned: x.o, set: x.set, copy: x.copy }))}`
  }

  const copyAd = async () => {
    if (!plan) return
    const singles = plan.rows.filter((r) => r.verdict === 'vendi')
    const lot = plan.rows.filter((r) => r.verdict === 'lotto')
    const text = [
      `Vendo carte (${PLATFORM_LABEL[platform]})`,
      '',
      ...singles.map((r) => `• ${line(r.key)}${r.extra > 1 ? ` ×${r.extra}` : ''} – ${euro(r.price)}`),
      ...(lot.length
        ? ['', `Lotto di ${plan.lot.copies} carte – ${euro(plan.lot.price)}:`, ...lot.map((r) => `  ${line(r.key)}${r.extra > 1 ? ` ×${r.extra}` : ''}`)]
        : []),
      '',
      'Carte custodite in bustina e toploader. Spedizione tracciata.',
    ].join('\n')
    await navigator.clipboard.writeText(text)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const sharePhoto = async () => {
    if (!plan) return
    setSharing(true)
    try {
      const items = plan.rows
        .filter((r) => r.verdict !== 'tieni')
        .map((r) => {
          const x = plan.byKey.get(r.key)!
          return { card: x.card, line1: `${x.card.num} ${x.card.name}`, line2: r.verdict === 'lotto' ? 'nel lotto' : euro(r.price), badge: r.extra > 1 ? `×${r.extra}` : undefined }
        })
      await shareAsImages('Carte in vendita', PLATFORM_LABEL[platform], items)
    } catch {
      showToast('Non riesco a creare l’immagine', { tone: 'error' })
    }
    setSharing(false)
  }

  const markSold = async (key: string, price: number) => {
    const x = plan?.byKey.get(key)
    if (!x) return
    const f = fees
    const net = Math.max(0, Math.round((price * (1 - f.pct) - f.fixed - f.pack) * 100) / 100)
    const v = await askText({ title: 'Quanto hai incassato?', text: 'Per una copia, già tolte commissioni e spese. L’app impara a che prezzo vendi di solito.', initial: String(net).replace('.', ','), ok: 'Segna venduta' })
    if (v == null) return
    const got = Number(v.replace(',', '.'))
    if (!(got >= 0)) return
    await sellSpare(x.card, x.copy, got, x.copy.price ?? price, platform)
    showToast(`${x.card.name}: vendita segnata`)
  }

  // la fila della vendita: quello che è online, i pacchi da spedire e i soldi che devono ancora arrivare
  const steps = useLiveQuery(async () => {
    const online = (await loadGroups()).reduce((a, g) => a + pieces(g.items), 0)
    return { online, ...sellSteps((await db.shipments.toArray()).map((s) => ({ ...s, done: isDone(s) }))) }
  })

  const chip = (v: string) => (v === 'vendi' ? 'Vendi ora' : v === 'tieni' ? 'Tieni' : 'Nel lotto')

  type Row = NonNullable<typeof plan>['rows'][number]
  const row = (r: Row, i: number, why: boolean) => {
    const x = plan!.byKey.get(r.key)!
    return (
      <div key={r.key} className="lp-row sell-r sell-r2" style={idx(i)}>
        <button className="sell-open" onClick={() => setOpen(x.card.key)}>
        <CardImage card={x.card} className="thumb" />
        <span className="lp-t">
          <b>{x.card.name}</b>
          <small>
            {x.set?.name}, {x.card.num} · ne hai {x.o.total}
            {r.extra > 1 ? `, vendi ${r.extra}` : ''}
          </small>
          {(x.copy.l || x.copy.c || x.copy.grade) && <small>{[x.copy.grade, LANG_NAME[x.copy.l ?? ''] ?? x.copy.l, CONDS.find((c) => c.id === x.copy.c)?.label].filter(Boolean).join(', ')}</small>}
          {why && (
            <small className="sell-why-t">
              <span className={`pill ${r.verdict === 'vendi' ? 'good' : 'calm'}`}>{chip(r.verdict)}</span> {r.why}
            </small>
          )}
        </span>
        <span className="sell-num">
          <b className="num">{euro(r.price)}</b>
          <small className="num">netto {euro(r.net)}</small>
        </span>
        </button>
        <button className="sell-mark" onClick={() => void markSold(r.key, r.price)} aria-label={`Segna venduta ${x.card.name}`} title="Segna venduta">
          <Tags aria-hidden="true" />
        </button>
      </div>
    )
  }

  return (
    <div className="page-pad narrow-page sell-page">
      <header className="pg-head">
        <button className="pg-back" onClick={() => navigate(-1)} aria-label="Indietro">
          <ChevronLeft />
        </button>
        <div>
          <h1>Vendi</h1>
          <p className="pg-meta">gruppi, offerte e doppie</p>
        </div>
      </header>

      <nav className="sell-steps" aria-label="A che punto sono le vendite">
        <button onClick={() => document.getElementById('doppie')?.scrollIntoView({ behavior: 'smooth' })}>
          <span>Da vendere</span>
          <b className="num">{plan?.toSell ?? '…'}</b>
        </button>
        <button onClick={() => document.getElementById('in-vendita')?.scrollIntoView({ behavior: 'smooth' })}>
          <span>Online</span>
          <b className="num">{steps?.online ?? '…'}</b>
        </button>
        <Link to="/spedizioni?tab=out" className={steps?.toShip ? 'on' : ''}>
          <span>Da spedire</span>
          <b className="num">{steps?.toShip ?? '…'}</b>
        </Link>
        <Link to="/spedizioni?tab=out">
          <span>In arrivo</span>
          <b className="num">{steps ? euro(steps.money) : '…'}</b>
        </Link>
      </nav>

      <div id="in-vendita">
        <SellGroups />
        <RecentSold />
      </div>
      <div className="pg-sec-h sg-doubles" id="doppie">
        <h2>Doppie da vendere</h2>
        <span>prezzo della tua copia</span>
      </div>

      <div className="segmented three" role="radiogroup" aria-label="Dove vendi" style={{ marginBottom: 14 }}>
        <span className="seg-pill" style={{ transform: `translateX(${PLATFORMS.indexOf(platform) * 100}%)` }} />
        {PLATFORMS.map((p) => (
          <button key={p} role="radio" aria-checked={platform === p} className={platform === p ? 'active' : ''} onClick={() => setPlatform(p)}>
            {PLATFORM_LABEL[p]}
          </button>
        ))}
      </div>

      <section className="sell-mine" aria-label="Il tuo prezzo">
        {mine ? (
          <>
            <p>
              Le tue ultime <b>{mine.n} vendite</b> sono andate in media al <b className="gold-text">{Math.round(mine.ratio * 100)}%</b> del prezzo di tendenza.
            </p>
            <svg className="sell-mine-dots" viewBox="0 0 300 40" preserveAspectRatio="none" aria-hidden="true">
              <line x1="0" y1="20" x2="300" y2="20" />
              {mine.points.map((r, i) => (
                <circle key={i} cx={10 + (i * 280) / Math.max(1, mine.points.length - 1)} cy={20 - Math.max(-18, Math.min(18, (r - 1) * 120))} r="4" />
              ))}
            </svg>
            <div className="row gap filters" role="radiogroup" aria-label="Quanto in fretta vuoi vendere">
              {(
                [
                  ['veloce', 'Veloce'],
                  ['solito', 'Come al solito'],
                  ['paziente', 'Paziente'],
                ] as [Pace, string][]
              ).map(([k, label]) => (
                <button key={k} role="radio" aria-checked={pace === k} className={`chip ${pace === k ? 'active' : ''}`} onClick={() => setPace(k)}>
                  {label} · {Math.round(paceFactor(k, mine.ratio) * 100)}%
                </button>
              ))}
            </div>
          </>
        ) : (
          <p className="muted small">
            Quando vendi una carta toccala con <Tags className="inline-ico" aria-hidden="true" /> «Segna venduta»: dopo {MIN_SALES} vendite l’app impara a che prezzo vendi di solito e corregge i consigli{past?.length ? ` (ne hai segnate ${past.length})` : ''}.
          </p>
        )}
      </section>

      {plan && (
        <section className="sell-summary">
          <div>
            <span className="mono-label">Incasso netto</span>
            <b className="num">{euro(plan.net)}</b>
          </div>
          <div className="right">
            <span className="mono-label">Carte da vendere</span>
            <b className="num">{plan.toSell}</b>
          </div>
          <p>
            Già tolte commissioni {PLATFORM_LABEL[platform]} ({Math.round(fees.pct * 1000) / 10} %{fees.fixed ? ` + ${euro(fees.fixed)}` : ''}) e {euro(fees.pack)} di imballo a spedizione.
            {plan.kept ? ` ${plan.kept === 1 ? '1 carta conviene tenerla' : `${plan.kept} carte conviene tenerle`} ancora: l’oracolo le vede in salita.` : ''}
          </p>
          <button className="sell-fees-toggle" onClick={() => setShowFees((v) => !v)} aria-expanded={showFees}>
            <Settings2 /> Commissioni
          </button>
          {showFees && (
            <div className="sell-fees">
              <label>
                <span>Commissione %</span>
                <input inputMode="decimal" defaultValue={String(Math.round(fees.pct * 1000) / 10).replace('.', ',')} key={`p-${platform}`} onBlur={(e) => setFee('pct', e.target.value)} />
              </label>
              <label>
                <span>Fisso a vendita €</span>
                <input inputMode="decimal" defaultValue={String(fees.fixed).replace('.', ',')} key={`f-${platform}`} onBlur={(e) => setFee('fixed', e.target.value)} />
              </label>
              <label>
                <span>Imballo €</span>
                <input inputMode="decimal" defaultValue={String(fees.pack).replace('.', ',')} key={`k-${platform}`} onBlur={(e) => setFee('pack', e.target.value)} />
              </label>
            </div>
          )}
        </section>
      )}

      {plan && plan.rows.length === 0 && (
        <div className="empty-state">
          <p>Nessuna doppia da vendere, per ora. Le copie che “tieni” nelle Doppie non compaiono qui.</p>
        </div>
      )}

      {plan && plan.rows.some((r) => r.verdict !== 'lotto') && (
        <section className="pg-sec" aria-label="Una per una">
          <div className="pg-sec-h">
            <h2>Una per una</h2>
            <span>prezzo, poi netto</span>
          </div>
          <div className="lp sell-lp">{plan.rows.filter((r) => r.verdict !== 'lotto').map((r, i) => row(r, i, true))}</div>
        </section>
      )}
      {plan && plan.lot.copies > 0 && (
        <section className="pg-sec" aria-label="Nel lotto">
          <div className="pg-sec-h">
            <h2>Nel lotto</h2>
            <span>sotto i {LOT_UNDER} € si vendono meglio insieme</span>
          </div>
          <div className="lp sell-lp">
            <div className="lp-row sell-lot-row">
              <Package />
              <span className="lp-t">
                <b>Lotto di {plan.lot.copies === 1 ? '1 carta' : `${plan.lot.copies} carte`}</b>
                <small>il 15 % in meno della somma, una spedizione sola</small>
              </span>
              <span className="sell-num">
                <b className="num">{euro(plan.lot.price)}</b>
                <small className="num">netto {euro(plan.lot.net)}</small>
              </span>
            </div>
            {plan.rows.filter((r) => r.verdict === 'lotto').map((r, i) => row(r, i, false))}
          </div>
        </section>
      )}

      {plan && plan.rows.length > 0 && (
        <div className="sell-actions">
          <button className="btn" onClick={copyAd}>
            {copied ? <Check /> : <ClipboardCopy />}
            {copied ? 'Copiato' : 'Copia l’annuncio'}
          </button>
          <button className="btn ghost" onClick={sharePhoto} disabled={sharing}>
            {sharing ? <Loader2 className="spin" /> : <ImageDown />}
            Foto del lotto
          </button>
        </div>
      )}
      <p className="pg-foot">
        Il prezzo consigliato su Cardmarket è appena sotto l’offerta più bassa (si vende in fretta); su Vinted un po’ sotto il mercato, arrotondato; su eBay il prezzo di mercato. Le commissioni si cambiano qui sopra.
      </p>
      {open && <CardSheet cardKey={open} onClose={() => setOpen(undefined)} />}
    </div>
  )
}
