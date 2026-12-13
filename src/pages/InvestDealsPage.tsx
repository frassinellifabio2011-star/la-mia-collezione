// Occasioni del mese: le carte che l'Oracolo 2 vede in salita nei prossimi tre mesi, dentro il budget che ti resta.
// I sigillati non ci sono: l'Oracolo per ora sa prevedere solo le carte.
import { useLiveQuery } from 'dexie-react-hooks'
import { Heart, Loader2, ShoppingBag } from 'lucide-react'
import { useEffect, useState, type CSSProperties } from 'react'
import { askText } from '../components/Ask'
import { CardImage } from '../components/CardImage'
import { CardSheet } from '../components/CardSheet'
import { idx } from '../components/common'
import { PageHead } from '../components/SectionNav'
import { db, type CardRec } from '../db'
import { loadSetCards, usdRate } from '../lib/catalog'
import { buyCardInvest, getInvPrefs, loadHoldings, loadSales, summarize, type InvPrefs } from '../lib/invest'
import { month, nice } from '../lib/oracle2Card'
import { getModel2, loadBuyList, splitId, type BuyList } from '../lib/oracle2Data'
import { useOracle } from '../lib/oracleData'
import { showToast } from '../lib/toast'
import { euro, fitVariant, priceFor } from '../lib/value'
import { addWish } from '../lib/wishlist'

interface Deal {
  key: string
  apiId: string
  card: CardRec | { key: string; name: string; num: string; img?: string }
  setName: string
  why: string
  p: number
  eur: number
  approx: boolean
  target: number
}

const conf = (p: number) => (p >= 0.75 ? ['alta', 'hi'] : p >= 0.6 ? ['media', 'md'] : ['bassa', 'lo'])

export function InvestDealsPage() {
  useOracle()
  const m = getModel2()
  const [list, setList] = useState<BuyList>()
  const [rate, setRate] = useState(0.92)
  const [prefs, setPrefs] = useState<InvPrefs>()
  const [open, setOpen] = useState<string>()
  const [busy, setBusy] = useState<string>()
  useEffect(() => {
    loadBuyList().then(setList)
    usdRate().then(setRate)
    getInvPrefs().then(setPrefs)
  }, [])
  const spent = useLiveQuery(async () => summarize(await loadHoldings(), await loadSales()).spentMonth)
  const keys = list?.list.map((x) => `pokemon:${x[0]}`) ?? []
  const inDb = useLiveQuery(async () => new Map((await db.cards.bulkGet(keys)).filter((c): c is CardRec => !!c).map((c) => [c.key, c])), [keys.join()])
  const wished = useLiveQuery(async () => new Set((await db.wishlist.toArray()).map((w) => w.key)))

  const left = prefs?.budget != null && spent != null ? Math.max(0, prefs.budget - spent) : undefined
  const deals: Deal[] = (list?.list ?? [])
    .map(([apiId, name, setName, image, p, usd, p13, why, cm]) => {
      const key = `pokemon:${apiId}`
      const c = inDb?.get(key)
      const own = c ? priceFor(c, fitVariant(c, 'normal')) : undefined
      const eur = own ?? cm ?? usd * rate
      return {
        key,
        apiId,
        card: c ?? { key, name, num: apiId.slice(apiId.lastIndexOf('-') + 1), img: image ? `${image}/low.webp` : undefined },
        setName,
        why,
        p,
        eur,
        approx: !own && !cm,
        target: nice(eur * Math.exp(Math.max(p13, Math.log(1.03)))),
      }
    })
    .filter((d) => d.eur > 0 && (left == null || d.eur <= left))
    .sort((a, b) => b.p - a.p)
    .slice(0, 20)

  const st = m?.advice?.cls.all?.compra
  const prec = st ? st[0] / st[1] : m?.buy?.cls.all?.prec
  const when = month(91)

  /** Le carte che non sono ancora sul telefono: scarichiamo il loro set */
  const ensure = async (d: Deal) => {
    let c = await db.cards.get(d.key)
    if (!c) {
      const id = splitId(d.apiId)
      if (id) await loadSetCards(`pokemon:${id.set}`).catch(() => undefined)
      c = await db.cards.get(d.key)
    }
    return c
  }
  const openDeal = async (d: Deal) => {
    setBusy(d.key)
    await ensure(d)
    setBusy(undefined)
    setOpen(d.key)
  }
  const wish = async (d: Deal) => {
    setBusy(d.key)
    const c = await ensure(d)
    setBusy(undefined)
    if (!c) return showToast('Non riesco a scaricare la carta: riprova con la connessione', { tone: 'error' })
    await addWish(c, Math.round(d.eur * 100) / 100)
    showToast(`${c.name} nei desideri, al prezzo di oggi`)
  }
  const bought = async (d: Deal) => {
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

  return (
    <div className="page-pad narrow-page invest-page">
      <PageHead section="scambi" title="Occasioni" meta="Investimenti" />
      {left != null && (
        <div className="inv-left">
          <span>Budget rimasto questo mese</span>
          <b className="num gold-text">{euro(left)}</b>
        </div>
      )}
      <p className="muted small">
        Le carte che l’Oracolo vede in salita entro {when}
        {left != null ? ', che stanno nel budget che ti resta' : ''}. Prima le più probabili. I sigillati non ci sono: l’Oracolo per ora sa prevedere solo le carte.
      </p>

      {!list && (
        <p className="muted small">
          <Loader2 className="spin" /> Scarico i consigli dell’Oracolo…
        </p>
      )}
      {list && deals.length === 0 && <p className="muted small">{left === 0 ? 'Hai già usato tutto il budget di questo mese.' : 'Oggi nessuna carta adatta: l’Oracolo dice «compra» solo quando è abbastanza sicuro.'}</p>}

      <div className="inv-deals">
        {deals.map((d, i) => {
          const [cl, cc] = conf(d.p)
          return (
            <article key={d.key} className="inv-deal" style={idx(Math.min(i, 12)) as CSSProperties}>
              <button className="inv-deal-head" onClick={() => void openDeal(d)} disabled={busy === d.key}>
                <CardImage card={d.card} className="inv-thumb" />
                <span className="lp-t">
                  <b>{d.card.name}</b>
                  <small>{d.setName}</small>
                </span>
                <span className="inv-val">
                  <b className="num gold-text">
                    {d.approx ? '≈ ' : ''}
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
                {d.why && ` ${d.why.charAt(0).toUpperCase() + d.why.slice(1)}.`}
              </p>
              <div className="inv-deal-actions">
                {!wished?.has(d.key) && (
                  <button className="btn ghost small" onClick={() => void wish(d)} disabled={busy === d.key}>
                    <Heart aria-hidden="true" /> Ai desideri
                  </button>
                )}
                <button className="btn small" onClick={() => void bought(d)} disabled={busy === d.key}>
                  <ShoppingBag aria-hidden="true" /> L’ho comprata
                </button>
              </div>
            </article>
          )
        })}
      </div>

      <p className="muted small inv-foot">
        {prec != null ? `Messi alla prova sul passato, i consigli «compra» dell’Oracolo sono stati giusti ${Math.round(prec * 100)} volte su 100. ` : ''}
        È una stima, non una garanzia: investi solo quello che puoi permetterti di perdere.
        {deals.some((d) => d.approx) ? ' ≈ = prezzo stimato dal mercato americano finché non apri la carta.' : ''}
      </p>

      {open && <CardSheet cardKey={open} onClose={() => setOpen(undefined)} />}
    </div>
  )
}
