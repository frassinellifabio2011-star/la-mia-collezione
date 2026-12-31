// Pagina "Da comprare ora": le carte che l'Oracolo 2 pensa saliranno nei prossimi 3 mesi,
// dai tuoi desideri, dai set che collezioni o da tutti i set. Dice anche quanto ci ha preso sul passato.
import { enPrice, langPrice, maybeNoIt } from '../lib/langPriceCore'
import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronLeft, TrendingUp } from 'lucide-react'
import { useEffect, useState, type CSSProperties } from 'react'
import { useNavigate } from 'react-router-dom'
import { db, type CardRec, type SetRec } from '../db'
import { CardSheet } from '../components/CardSheet'
import { CardImage, type CardLike } from '../components/CardImage'
import { idx } from '../components/common'
import { loadSetCards, usdRate } from '../lib/catalog'
import type { Cls2 } from '../lib/oracle2'
import { cardV2, month, nice } from '../lib/oracle2Card'
import { cardHist2, getModel2, loadBuyList, splitId, type BuyList } from '../lib/oracle2Data'
import { useOracle } from '../lib/oracleData'
import { euro, fitVariant, priceFor, inLang, mainLang } from '../lib/value'

type Tab = 'desideri' | 'set' | 'tutte'
const TABS: [Tab, string][] = [
  ['desideri', 'Nei desideri'],
  ['set', 'Dai set che collezioni'],
  ['tutte', 'Tutte'],
]
const CLS: Record<Cls2, string> = {
  base: 'Comuni e rare',
  iper: 'Iper rare',
  ultra: 'Ultra rare',
  doppia: 'Rare doppie',
  ir: 'Illustration rare',
  sir: 'Special illustration rare',
}

interface Item {
  key: string
  card: CardLike
  setName: string
  why: string
  p: number
  eur: number
  approx: boolean
  target: number
  inDb: boolean
}

const cap = (s: string) => s.charAt(0).toLowerCase() + s.slice(1)

/** Una carta del telefono, se oggi l'Oracolo dice "compra" */
function itemOf(c: CardRec, set: SetRec | undefined, rate: number): Item | undefined {
  const h = cardHist2(c.apiId)
  if (!h?.buy) return undefined
  let lastUsd = 0
  for (let i = h.usd.length - 1; i >= 0 && !lastUsd; i--) lastUsd = h.usd[i] ?? 0
  const own = priceFor(c, fitVariant(c, 'normal'))
  const eur = own ?? inLang(c, enPrice(lastUsd * rate, undefined, c.apiId, true))
  if (!(eur > 0)) return undefined
  const v = cardV2(c.apiId, eur)
  if (v?.verdict !== 'compra') return undefined
  return { key: c.key, card: c, setName: set?.name ?? '', why: v.why?.up[0] ? cap(v.why.up[0].title) : v.reasons[0] ? cap(v.reasons[0].title) : '', p: h.buy, eur, approx: !own, target: v.target, inDb: true }
}

export function BuyNowPage() {
  const navigate = useNavigate()
  useOracle() // carica modello e storico dei set che ti interessano, e ridisegna quando arrivano
  const m = getModel2()
  const [tab, setTab] = useState<Tab>('desideri')
  const [open, setOpen] = useState<string>()
  const [busy, setBusy] = useState<string>()
  const [list, setList] = useState<BuyList>()
  const [rate, setRate] = useState(0.92)
  useEffect(() => {
    loadBuyList().then(setList)
    usdRate().then(setRate)
  }, [])

  const mine = useLiveQuery(async () => {
    const wish = (await db.wishlist.toArray()).filter((w) => w.cardKey.startsWith('pokemon:'))
    const owned = (await db.owned.where('game').equals('pokemon').toArray()).filter((o) => o.total > 0)
    const ownedKeys = new Set(owned.map((o) => o.cardKey))
    const wishCards = (await db.cards.bulkGet(wish.map((w) => w.cardKey))).filter((c): c is CardRec => !!c)
    const setCards = (await db.cards.where('setKey').anyOf([...new Set(owned.map((o) => o.setKey))]).toArray()).filter((c) => !ownedKeys.has(c.key))
    const keys = [...new Set([...wishCards, ...setCards].map((c) => c.setKey))]
    const sets = new Map((await db.sets.bulkGet(keys)).filter((s): s is SetRec => !!s).map((s) => [s.key, s]))
    return { wishCards, setCards, sets }
  })
  const listKeys = list?.list.map((x) => `pokemon:${x[0]}`) ?? []
  const listDb = useLiveQuery(async () => new Map((await db.cards.bulkGet(listKeys)).filter((c): c is CardRec => !!c).map((c) => [c.key, c])), [listKeys.join()])

  const fromCards = (cs: CardRec[] | undefined) =>
    (cs ?? [])
      .map((c) => itemOf(c, mine?.sets.get(c.setKey), rate))
      .filter((x): x is Item => !!x)
      .sort((a, b) => b.p - a.p)
  const all: Item[] = (list?.list ?? []).map(([apiId, name, setName, image, p, usd, p13, why, cm]) => {
    const key = `pokemon:${apiId}`
    const c = listDb?.get(key)
    const own = c ? priceFor(c, fitVariant(c, 'normal')) : undefined
    const eur = own ?? langPrice(cm ? enPrice(cm, usd * rate, apiId) : enPrice(usd * rate, undefined, apiId, true), maybeNoIt(apiId) ? 'EN' : mainLang())
    return {
      key,
      card: c ?? { key, name, num: apiId.slice(apiId.lastIndexOf('-') + 1), img: image ? `${image}/low.webp` : undefined },
      setName,
      why,
      p,
      eur,
      approx: !own && !cm,
      target: nice(eur * Math.exp(Math.max(p13, Math.log(1.03)))),
      inDb: !!c,
    }
  })
  const shown = tab === 'desideri' ? fromCards(mine?.wishCards) : tab === 'set' ? fromCards(mine?.setCards) : all

  const buy = m?.buy
  const tot = buy?.cls.all
  // il voto dei consigli mostrati, col caso contato sulle stesse famiglie di carte
  const st = m?.advice?.cls.all?.compra
  const prec = st ? st[0] / st[1] : (tot?.prec ?? 0)
  const chance = st ? st[2] : (tot?.base ?? 0)
  const on = buy ? (Object.keys(CLS) as Cls2[]).filter((k) => buy.cls[k]?.on).sort((a, b) => buy.cls[b]!.prec - buy.cls[a]!.prec) : []
  const off = buy ? (Object.keys(CLS) as Cls2[]).filter((k) => !buy.cls[k]?.on) : []
  const when = month(91)

  const openItem = async (it: Item) => {
    if (!it.inDb) {
      const id = splitId(it.key.slice(8))
      if (!id) return
      setBusy(it.key)
      await loadSetCards(`pokemon:${id.set}`).catch(() => undefined)
      setBusy(undefined)
    }
    setOpen(it.key)
  }

  return (
    <div className="page-pad narrow-page oracle-page">
      <header className="pg-head">
        <button className="pg-back" onClick={() => navigate(-1)} aria-label="Indietro">
          <ChevronLeft />
        </button>
        <div>
          <h1>Da comprare ora</h1>
          <p className="pg-meta">Oracolo</p>
        </div>
      </header>

      {!buy && <p className="muted">{m ? 'L’Oracolo sta ancora imparando quando comprare: la lista arriva con l’aggiornamento di stanotte.' : 'Scarico il modello dell’oracolo…'}</p>}

      {buy && tot && (
        <>
          <section className="o2 bn-proof pg-sec" aria-label="Quanto ci prende">
            <div className="bn-count">
              <b className="num">{tab === 'tutte' ? (list?.tot ?? 0).toLocaleString('it-IT') : shown.length}</b>
              <span>{tab === 'tutte' ? `carte di tutti i set che probabilmente salgono entro ${when}; qui le più probabili` : `carte che probabilmente salgono entro ${when}`}</span>
            </div>
            <p className="bn-text">
              Messo alla prova sul passato: quando l’Oracolo ha detto «compra», la carta è salita <b>{Math.round(prec * 100)} volte su 100</b>. Comprando a caso: {Math.round(chance * 100)} su 100.
            </p>
            <div className="o2-rows">
              {on.map((k) => {
                const v = Math.round(buy.cls[k]!.prec * 100)
                return (
                  <div key={k} className="o2-r">
                    <span>{CLS[k]}</span>
                    <span className="o2-r-bar">
                      <i style={{ width: `${v}%` }} />
                    </span>
                    <span className="num">{v}%</span>
                  </div>
                )
              })}
            </div>
            {off.length > 0 && <p className="bn-off">Per {off.map((k) => CLS[k].toLowerCase()).join(', ').replace(/, ([^,]*)$/, ' e $1')} non ha trovato un segnale affidabile: lì non dice «compra».</p>}
          </section>

          <div className="bn-tabs" role="radiogroup" aria-label="Quali carte">
            {TABS.map(([id, label]) => (
              <button key={id} role="radio" aria-checked={tab === id} className={`chip${tab === id ? ' active' : ''}`} onClick={() => setTab(id)}>
                {label}
              </button>
            ))}
          </div>

          {shown.length === 0 && (
            <p className="muted small">
              {tab === 'desideri'
                ? 'Oggi nessuna carta dei tuoi desideri è da comprare: l’Oracolo dice «compra» solo quando è abbastanza sicuro.'
                : tab === 'set'
                  ? 'Oggi nessuna carta che ti manca nei tuoi set è da comprare.'
                  : 'La lista arriva con l’aggiornamento di stanotte.'}
            </p>
          )}
          {shown.length > 0 && (
            <div className="lp bn-list">
              {shown.map((it, i) => (
                <button key={it.key} className="lp-row bn-row" style={idx(Math.min(i, 12)) as CSSProperties} onClick={() => void openItem(it)} disabled={busy === it.key}>
                  <CardImage card={it.card} className="bn-thumb" />
                  <span className="lp-t">
                    <b>{it.card.name}</b>
                    <small>
                      {it.setName}
                      {it.why ? ` · ${it.why}` : ''}
                    </small>
                    <span className="bn-chance">
                      <TrendingUp aria-hidden="true" />
                      probabilità {Math.round(it.p * 100)} su 100
                    </span>
                  </span>
                  <span className="bn-price">
                    <b className="num">
                      {it.approx ? '≈ ' : ''}
                      {euro(it.eur)}
                    </b>
                    <small className="num">
                      {when}: {euro(it.target)}
                    </small>
                  </span>
                </button>
              ))}
            </div>
          )}
          <p className="muted small bn-foot">
            Ordinate dalla più probabile. L’Oracolo si riallena ogni notte sullo storico dei prezzi. Non è un consiglio di investimento: è quante volte, in passato, carte in situazioni come questa sono salite.
            {shown.some((x) => x.approx) ? ' ≈ = prezzo stimato dal mercato americano finché non apri la carta.' : ''}
          </p>
        </>
      )}

      {open && <CardSheet start="prezzo" cardKey={open} onClose={() => setOpen(undefined)} />}
    </div>
  )
}
