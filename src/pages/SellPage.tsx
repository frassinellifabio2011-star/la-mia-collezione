// "Vendi le doppie": prezzo consigliato per Cardmarket, Vinted o eBay, guadagno netto e cosa conviene fare.
import { useLiveQuery } from 'dexie-react-hooks'
import { Check, ChevronLeft, ClipboardCopy, ImageDown, Loader2, Settings2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { db, type CardRec, type OwnedRec, type SetRec } from '../db'
import { CardImage } from '../components/CardImage'
import { CardSheet } from '../components/CardSheet'
import { idx } from '../components/common'
import { cardOracle, useOracle } from '../lib/oracleData'
import { DEFAULT_FEES, LOT_UNDER, PLATFORM_LABEL, planSale, type Fees, type Platform, type SellInput } from '../lib/sell'
import { shareAsImages } from '../lib/shareImage'
import { showToast } from '../lib/toast'
import { euro, fitVariant, priceFor, VARIANT_LABEL } from '../lib/value'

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
    const owned = (await db.owned.toArray()).filter((o) => o.total > 1 && !o.keep)
    const cards = await db.cards.bulkGet(owned.map((o) => o.cardKey))
    const hist = await db.prices.bulkGet(owned.map((o) => o.cardKey))
    const sets = new Map(((await db.sets.bulkGet([...new Set(owned.map((o) => o.setKey))])).filter(Boolean) as SetRec[]).map((s) => [s.key, s]))
    return owned
      .map((o, i) => ({ o, card: cards[i] as CardRec | undefined, hist: hist[i]?.points, set: sets.get(o.setKey) }))
      .filter((x): x is { o: OwnedRec; card: CardRec; hist: typeof x.hist; set: SetRec | undefined } => !!x.card)
  })

  const plan = useMemo(() => {
    if (!data) return undefined
    const byKey = new Map(data.map((x) => [x.card.key, x]))
    const inputs: SellInput[] = data.map(({ o, card, hist, set }) => {
      const oracle = cardOracle(m, card, set, hist)
      const trend = card.prices?.[fitVariant(card, 'normal')] ?? priceFor(card) ?? 0
      return {
        key: card.key,
        extra: o.total - 1,
        trend,
        low: card.market?.low,
        oracleSell: oracle?.f.sell,
        pct90: oracle?.f.pct90,
      }
    })
    return { ...planSale(inputs, platform, fees), byKey }
  }, [data, m, platform, fees])

  const line = (key: string) => {
    const x = plan?.byKey.get(key)
    if (!x) return ''
    const v = fitVariant(x.card, 'normal')
    return `${x.card.name} ${x.card.num}${x.set?.official ? `/${x.set.official}` : ''} – ${x.set?.name ?? ''}${v !== 'normal' ? ` (${VARIANT_LABEL[v]})` : ''}`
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

  const chip = (v: string) => (v === 'vendi' ? 'Vendi ora' : v === 'tieni' ? 'Tieni' : 'Nel lotto')

  return (
    <div className="page-pad narrow-page sell-page">
      <header className="set-head" style={{ marginBottom: 14 }}>
        <button className="btn ghost icon" onClick={() => navigate(-1)} aria-label="Indietro">
          <ChevronLeft />
        </button>
        <div>
          <h1>Vendi le doppie</h1>
          <div className="eyebrow">Prezzo consigliato e guadagno vero</div>
        </div>
      </header>

      <div className="segmented three" role="radiogroup" aria-label="Dove vendi" style={{ marginBottom: 14 }}>
        <span className="seg-pill" style={{ transform: `translateX(${PLATFORMS.indexOf(platform) * 100}%)` }} />
        {PLATFORMS.map((p) => (
          <button key={p} role="radio" aria-checked={platform === p} className={platform === p ? 'active' : ''} onClick={() => setPlatform(p)}>
            {PLATFORM_LABEL[p]}
          </button>
        ))}
      </div>

      {plan && (
        <section className="sell-summary">
          <div>
            <span className="mono-label">INCASSO NETTO</span>
            <b className="num">{euro(plan.net)}</b>
          </div>
          <div className="right">
            <span className="mono-label">DA VENDERE</span>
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

      <div className="sell-list">
        {plan?.rows.map((r, i) => {
          const x = plan.byKey.get(r.key)!
          return (
            <button key={r.key} className={`sell-row v-${r.verdict}`} style={idx(i)} onClick={() => setOpen(r.key)}>
              <span className="sell-top">
                <CardImage card={x.card} className="thumb" />
                <span className="sell-info">
                  <b>{x.card.name}</b>
                  <span className="muted small">
                    {x.set?.name} · {x.card.num} · ne hai {x.o.total}
                    {r.extra > 1 ? ` (vendi ${r.extra})` : ''}
                  </span>
                </span>
                <span className="sell-price">
                  <b className="num">{euro(r.price)}</b>
                  <span className="muted small num">netto {euro(r.net)}</span>
                </span>
              </span>
              <span className="sell-why">
                <span className="small">{r.why}</span>
                <span className={`oracle-chip s-${r.verdict === 'vendi' ? 'vendi' : r.verdict === 'tieni' ? 'tieni' : 'stabile'}`}>{chip(r.verdict)}</span>
              </span>
            </button>
          )
        })}
        {plan && plan.lot.copies > 0 && (
          <div className="sell-lot">
            <span>
              <b>Lotto di {plan.lot.copies} carte</b>
              <span className="muted small">le carte sotto i {LOT_UNDER} €, insieme: il 15 % in meno della somma</span>
            </span>
            <span className="sell-price">
              <b className="num">{euro(plan.lot.price)}</b>
              <span className="muted small num">netto {euro(plan.lot.net)}</span>
            </span>
          </div>
        )}
      </div>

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
      <p className="muted small" style={{ marginTop: 12 }}>
        Il prezzo consigliato su Cardmarket è appena sotto l’offerta più bassa (si vende in fretta); su Vinted un po’ sotto il mercato, arrotondato; su eBay il prezzo di mercato. Le commissioni si cambiano qui sopra.
      </p>
      {open && <CardSheet cardKey={open} onClose={() => setOpen(undefined)} />}
    </div>
  )
}
