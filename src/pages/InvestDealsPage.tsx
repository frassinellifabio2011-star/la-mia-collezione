// Occasioni del mese: carte (Oracolo 2) e sigillati (Oracolo dei sigillati) in salita nei prossimi tre mesi,
// dentro il budget che ti resta. I calcoli stanno in lib/deals.ts.
import { useLiveQuery } from 'dexie-react-hooks'
import { Heart, Loader2, ShoppingBag } from 'lucide-react'
import { useEffect, useState, type CSSProperties } from 'react'
import { useNavigate } from 'react-router-dom'
import { SealedOracleBox } from '../components/SealedOracle'
import { Sheet } from '../components/Sheet'
import { cardDeals, conf, sealedDeals, type CardDeal, type Deal, type SealedDeal } from '../lib/deals'
import { listExtras } from '../lib/extras'
import { saveSealedWish } from '../lib/sealed'
import { SealedTile } from './Sealed'
import { askText } from '../components/Ask'
import { CardImage } from '../components/CardImage'
import { CardSheet } from '../components/CardSheet'
import { idx } from '../components/common'
import { PageHead } from '../components/SectionNav'
import { db } from '../db'
import { loadSetCards } from '../lib/catalog'
import { buyCardInvest, getInvPrefs, loadHoldings, loadSales, summarize, type InvPrefs } from '../lib/invest'
import { month } from '../lib/oracle2Card'
import { getModel2, splitId } from '../lib/oracle2Data'
import { useOracle } from '../lib/oracleData'
import { showToast } from '../lib/toast'
import { euro } from '../lib/value'
import { addWish } from '../lib/wishlist'

type Tab = 'all' | 'card' | 'sealed'

export function InvestDealsPage() {
  useOracle()
  const m = getModel2()
  const navigate = useNavigate()
  const [tab, setTab] = useState<Tab>('all')
  const [cards, setCards] = useState<{ deals: CardDeal[]; loaded: boolean }>()
  const [sealed, setSealed] = useState<Awaited<ReturnType<typeof sealedDeals>>>()
  const [prefs, setPrefs] = useState<InvPrefs>()
  const [open, setOpen] = useState<string>()
  const [openSealed, setOpenSealed] = useState<SealedDeal>()
  const [busy, setBusy] = useState<string>()
  const spent = useLiveQuery(async () => summarize(await loadHoldings(), await loadSales()).spentMonth)
  const left = prefs?.budget != null && spent != null ? Math.max(0, prefs.budget - spent) : undefined
  useEffect(() => {
    getInvPrefs().then(setPrefs)
  }, [])
  useEffect(() => {
    if (spent === undefined) return
    cardDeals(left).then(setCards)
    sealedDeals(left).then(setSealed)
  }, [left, spent])
  const wished = useLiveQuery(async () => new Set([...(await db.wishlist.toArray()).map((w) => w.key), ...(await listExtras<{ id: number }>('x:sealwish:')).map((x) => `cm:${x.v.id}`)]))

  const all: Deal[] = [...(tab !== 'sealed' ? (cards?.deals ?? []) : []), ...(tab !== 'card' ? (sealed?.deals ?? []) : [])].sort((a, b) => b.p - a.p).slice(0, 20)
  const loading = !cards || !sealed
  const st = m?.advice?.cls.all?.compra
  const prec = st ? st[0] / st[1] : m?.buy?.cls.all?.prec
  const when = month(91)

  /** Le carte che non sono ancora sul telefono: scarichiamo il loro set */
  const ensure = async (d: CardDeal) => {
    let c = await db.cards.get(d.key)
    if (!c) {
      const id = splitId(d.apiId)
      if (id) await loadSetCards(`pokemon:${id.set}`).catch(() => undefined)
      c = await db.cards.get(d.key)
    }
    return c
  }
  const openDeal = async (d: CardDeal) => {
    setBusy(d.key)
    await ensure(d)
    setBusy(undefined)
    setOpen(d.key)
  }
  const wish = async (d: CardDeal) => {
    setBusy(d.key)
    const c = await ensure(d)
    setBusy(undefined)
    if (!c) return showToast('Non riesco a scaricare la carta: riprova con la connessione', { tone: 'error' })
    await addWish(c, Math.round(d.eur * 100) / 100)
    showToast(`${c.name} nei desideri, al prezzo di oggi`)
  }
  const bought = async (d: CardDeal) => {
    const v = await askText({ title: 'Quanto l’hai pagata?', initial: String(Math.round(d.eur * 100) / 100).replace('.', ','), ok: 'Aggiungi' })
    if (v == null) return
    const price = Number(v.replace(',', '.'))
    if (!(price >= 0)) return
    setBusy(d.key)
    const c = await ensure(d)
    setBusy(undefined)
    if (!c) return showToast('Non riesco a scaricare la carta: riprova con la connessione', { tone: 'error' })
    await buyCardInvest(c, price)
    showToast(`${c.name} aggiunta ai tuoi investimenti`)
  }
  const wishSealed = async (d: SealedDeal) => {
    await saveSealedWish({ id: d.row[0], name: d.name, cat: d.row[2], exp: d.row[3], tcg: d.row[8], target: Math.round(d.eur * 100) / 100, at: Date.now() })
    showToast(`${d.name} nei desideri, al prezzo di oggi`)
  }
  const boughtSealed = (d: SealedDeal) => navigate(`/sigillati/nuovo?investimento=1&q=${encodeURIComponent(d.name)}`)

  return (
    <div className="page-pad narrow-page invest-page">
      <PageHead section="valore" title="Occasioni" meta="Investimenti" />
      {left != null && (
        <div className="inv-left">
          <span>Budget rimasto questo mese</span>
          <b className="num gold-text">{euro(left)}</b>
        </div>
      )}
      <div className="row gap filters" role="radiogroup" aria-label="Cosa vedere">
        {(
          [
            ['all', 'Tutto'],
            ['card', 'Carte'],
            ['sealed', 'Sigillati'],
          ] as [Tab, string][]
        ).map(([k, label]) => (
          <button key={k} role="radio" aria-checked={tab === k} className={`chip ${tab === k ? 'active' : ''}`} onClick={() => setTab(k)}>
            {label}
          </button>
        ))}
      </div>
      <p className="muted small">
        Quello che l’Oracolo vede in salita entro {when}
        {left != null ? ', dentro il budget che ti resta' : ''}. Prima i più probabili.
        {sealed && !sealed.ok && tab !== 'card' ? ` L’Oracolo dei sigillati sta ancora imparando (${sealed.weeks ?? 0} settimane di prezzi): per ora niente sigillati.` : ''}
      </p>

      {loading && (
        <p className="muted small">
          <Loader2 className="spin" /> Scarico i consigli dell’Oracolo…
        </p>
      )}
      {!loading && all.length === 0 && <p className="muted small">{left === 0 ? 'Hai già usato tutto il budget di questo mese.' : 'Oggi niente di adatto: l’Oracolo dice «compra» solo quando è abbastanza sicuro.'}</p>}

      <div className="inv-deals">
        {all.map((d, i) => {
          const [cl, cc] = conf(d.p)
          const why = d.type === 'card' ? d.why : d.why[0]
          return (
            <article key={d.key} className="inv-deal" style={idx(Math.min(i, 12)) as CSSProperties}>
              <button className="inv-deal-head" onClick={() => (d.type === 'card' ? void openDeal(d) : setOpenSealed(d))} disabled={busy === d.key}>
                {d.type === 'card' ? <CardImage card={d.card} className="inv-thumb" /> : <SealedTile cat={d.row[2]} tcg={d.row[8]} />}
                <span className="lp-t">
                  <b>{d.name}</b>
                  <small>{d.setName}</small>
                </span>
                <span className="inv-val">
                  <b className="num gold-text">
                    {d.type === 'card' && d.approx ? '≈ ' : ''}
                    {euro(d.eur)}
                  </b>
                  <small>oggi</small>
                </span>
              </button>
              <div className="inv-deal-range">
                <span>Entro {when}</span>
                <b className="num up">circa {euro(d.target)}</b>
              </div>
              <p className="inv-deal-why">
                <span className={`inv-conf ${cc}`}>
                  Fiducia {cl} · {Math.round(d.p * 100)} su 100
                </span>
                {why && ` ${why.charAt(0).toUpperCase() + why.slice(1)}${/[.!?]$/.test(why) ? '' : '.'}`}
              </p>
              <div className="inv-deal-actions">
                {!wished?.has(d.key) && (
                  <button className="btn ghost small" onClick={() => void (d.type === 'card' ? wish(d) : wishSealed(d))} disabled={busy === d.key}>
                    <Heart aria-hidden="true" /> Ai desideri
                  </button>
                )}
                <button className="btn small" onClick={() => void (d.type === 'card' ? bought(d) : boughtSealed(d))} disabled={busy === d.key}>
                  <ShoppingBag aria-hidden="true" /> {d.type === 'card' ? 'L’ho comprata' : 'L’ho comprato'}
                </button>
              </div>
            </article>
          )
        })}
      </div>

      <p className="muted small inv-foot">
        {prec != null ? `Messi alla prova sul passato, i consigli «compra» dell’Oracolo sono stati giusti ${Math.round(prec * 100)} volte su 100 per le carte` : ''}
        {sealed?.ok ? `${prec != null ? ' e' : 'I consigli «compra» sono stati giusti'} ${sealed.score} volte su 100 per i sigillati` : ''}
        {prec != null || sealed?.ok ? '. ' : ''}
        È una stima, non una garanzia: investi solo quello che puoi permetterti di perdere.
        {all.some((d) => d.type === 'card' && d.approx) ? ' ≈ = prezzo stimato dal mercato americano finché non apri la carta.' : ''}
      </p>

      {open && <CardSheet start="prezzo" cardKey={open} onClose={() => setOpen(undefined)} />}
      {openSealed && (
        <Sheet label={openSealed.name} onClose={() => setOpenSealed(undefined)}>
          {() => (
            <div className="sealed-add">
              <div className="sealed-add-head">
                <SealedTile cat={openSealed.row[2]} tcg={openSealed.row[8]} />
                <div>
                  <h2>{openSealed.name}</h2>
                  <p className="muted small">oggi {euro(openSealed.eur)} su Cardmarket</p>
                </div>
              </div>
              <SealedOracleBox tcg={openSealed.row[8]} price={openSealed.eur} />
              <div className="inv-deal-actions">
                <button className="btn ghost small" onClick={() => void wishSealed(openSealed)}>
                  <Heart aria-hidden="true" /> Ai desideri
                </button>
                <button className="btn small" onClick={() => boughtSealed(openSealed)}>
                  <ShoppingBag aria-hidden="true" /> L’ho comprato
                </button>
              </div>
            </div>
          )}
        </Sheet>
      )}
    </div>
  )
}
