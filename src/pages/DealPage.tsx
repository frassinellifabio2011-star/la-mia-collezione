import { Loader2, Plus, Search, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { db } from '../db'
import { CardImage, type CardLike } from '../components/CardImage'
import { Photo } from '../components/Photo'
import { refreshCard } from '../lib/catalog'
import { FORMAT_LABEL, movieValue } from '../lib/movies'
import { prepareHit, searchLocal, searchMagic, searchPokemon, type SearchHit } from '../lib/search'
import { showToast } from '../lib/toast'
import { euro, priceFor } from '../lib/value'
import { SectionNav } from '../components/SectionNav'
import { useLiveQuery } from 'dexie-react-hooks'
import type { CardRec } from '../db'
import { cardOracle, useOracle, whenIn } from '../lib/oracleData'

export interface Item {
  id: string
  label: string
  sub?: string
  card?: CardLike
  photo?: string
  market?: number // valore di mercato di una copia
  qty: number
  owned?: number
}

const FEES = {
  none: { label: 'Nessuna', pct: 0, fixed: 0 },
  vinted: { label: 'Vinted (≈5% + 0,70 €)', pct: 0.05, fixed: 0.7 },
  custom: { label: 'Personalizzata', pct: 0, fixed: 0 },
}
type FeeKind = keyof typeof FEES

const num = (v: string) => Number(v.replace(',', '.')) || 0

/** "Mi conviene?": confronta un'offerta con il valore di mercato */
export function DealPage() {

  const [params] = useSearchParams()
  const [items, setItems] = useState<Item[]>([])
  const [price, setPrice] = useState('')
  const [shipping, setShipping] = useState('')
  const [fee, setFee] = useState<FeeKind>('none')
  const [feePct, setFeePct] = useState('0')
  const [feeFixed, setFeeFixed] = useState('0')
  const [adding, setAdding] = useState(false)

  // aperta dalla scheda di una carta o di un Blu-ray: la mettiamo già nel conto
  useEffect(() => {
    const cardKey = params.get('card')
    const movieKey = params.get('movie')
    ;(async () => {
      if (cardKey) {
        await refreshCard(cardKey).catch(() => {})
        const c = await db.cards.get(cardKey)
        const o = await db.owned.get(cardKey)
        const set = c ? await db.sets.get(c.setKey) : undefined
        if (c) setItems([{ id: c.key, label: c.name, sub: `${set?.name ?? ''} · ${c.num}`, card: c, market: priceFor(c), qty: 1, owned: o?.total }])
      } else if (movieKey) {
        const m = await db.movies.get(movieKey)
        if (m)
          setItems([{ id: m.key, label: m.title, sub: FORMAT_LABEL[m.format], photo: m.photos[0], market: movieValue(m) || undefined, qty: 1, owned: 1 }])
      }
    })()
  }, [params])

  // per una carta sola: dati di mercato completi e previsione dell'oracolo
  const single = items.length === 1 && items[0].qty === 1 ? items[0] : undefined
  const oracleModel = useOracle()
  const singleInfo = useLiveQuery(async () => {
    if (!single?.card?.key) return undefined
    const card = await db.cards.get(single.card.key)
    const set = card ? await db.sets.get(card.setKey) : undefined
    const hist = card ? await db.prices.get(card.key) : undefined
    return { card, set, hist: hist?.points }
  }, [single?.card?.key])
  const oracle = singleInfo?.card ? cardOracle(oracleModel, singleInfo.card as CardRec, singleInfo.set, singleInfo.hist) : undefined
  const cmLow = singleInfo?.card?.market?.low

  const r = useMemo(() => {
    const market = items.reduce((a, i) => a + (i.market ?? 0) * i.qty, 0)
    // lotto: le carte sotto 1 € valgono la metà quando le rivendi (difficili da piazzare una per una)
    const realistic = items.length > 1 || items.some((i) => i.qty > 1) ? items.reduce((a, i) => a + ((i.market ?? 0) >= 1 ? (i.market ?? 0) : (i.market ?? 0) * 0.5) * i.qty, 0) : market
    const missing = items.some((i) => i.market == null)
    const p = num(price)
    const ship = num(shipping)
    const pct = fee === 'custom' ? num(feePct) / 100 : FEES[fee].pct
    const fixed = fee === 'custom' ? num(feeFixed) : FEES[fee].fixed
    const fees = p > 0 ? p * pct + fixed : 0
    const total = p + ship + fees
    const ratio = realistic > 0 && p > 0 ? total / realistic : undefined
    // prezzo massimo da offrire per stare all'85% del valore (realistico, per i lotti)
    const maxOffer = realistic > 0 ? Math.max(0, (realistic * 0.85 - ship - fixed) / (1 + pct)) : undefined
    return { market, realistic, missing, total, fees, ratio, maxOffer, saving: market - total }
  }, [items, price, shipping, fee, feePct, feeFixed])

  const verdict =
    r.ratio == null
      ? null
      : r.ratio <= 0.8
        ? { id: 'great', label: 'Affare!', text: 'Paghi molto meno del valore di mercato.' }
        : r.ratio <= 1
          ? { id: 'good', label: 'Buon prezzo', text: 'Sei sotto il valore di mercato.' }
          : r.ratio <= 1.15
            ? { id: 'fair', label: 'Nella media', text: 'Prezzo pieno: puoi provare a trattare.' }
            : { id: 'bad', label: 'Caro', text: 'Stai pagando più di quanto vale oggi.' }

  return (
    <div className="page-pad narrow-page deal-page">
      <SectionNav section="scambi" />
      <header className="set-head" style={{ marginBottom: 18 }}>
        <div>
          <div className="eyebrow">Prima di comprare</div>
          <h1>Mi conviene?</h1>
        </div>
      </header>

      {verdict && (
        <section className={`verdict v-${verdict.id}`} key={verdict.id}>
          <span className="mono-label">Verdetto</span>
          <div className="verdict-label">{verdict.label}</div>
          {num(price) > 0 && r.market > 0 && (
            <div className={`verdict-saving mono ${r.saving >= 0 ? 'up' : 'down'}`}>
              {r.saving >= 0 ? 'Risparmi' : 'Paghi in più'} {euro(Math.abs(r.saving))}
              {r.market > 0 && ` (${r.saving >= 0 ? '−' : '+'}${Math.round((Math.abs(r.saving) / r.market) * 100)}%)`}
            </div>
          )}
          <p>{verdict.text}</p>
          <div className="meter" aria-hidden="true">
            <div className="meter-zones">
              <span />
              <span />
              <span />
              <span />
            </div>
            <span className="meter-mark" style={{ left: `${Math.min(100, Math.max(0, ((r.ratio! - 0.6) / 0.8) * 100))}%` }} />
          </div>
          <div className="meter-scale">
            <span>affare</span>
            <span>valore di mercato</span>
            <span>caro</span>
          </div>
          {r.realistic < r.market - 0.5 && (
            <p className="verdict-note">
              Valore realistico del lotto <b className="num">{euro(r.realistic)}</b>: le carte sotto 1 € contano la metà, perché rivenderle una per una è difficile.
            </p>
          )}
          {cmLow != null && num(price) > 0 && r.total < cmLow && (
            <p className="verdict-note">
              Costa meno dell’offerta più bassa su Cardmarket (<b className="num">{euro(cmLow)}</b>).
            </p>
          )}
          {oracle && oracle.f.verdict === 'aspetta' && (r.ratio ?? 0) > 0.85 && (
            <p className="verdict-note oracle-hint">
              Oracolo: tra circa {Math.max(2, Math.round((oracle.f.waitDays ?? 14) / 7))} settimane potrebbe costare intorno a{' '}
              <b className="num">{euro(oracle.price * (1 + oracle.f.minPct))}</b> ({Math.round(oracle.f.minPct * 100)} %, verso {whenIn(oracle.f.waitDays ?? 14)}). Se non hai fretta, aspetta.
            </p>
          )}
          {oracle && oracle.f.verdict === 'compra' && (
            <p className="verdict-note oracle-hint">Oracolo: è in salita (circa +{Math.round(oracle.f.pct90 * 100)} % in 3 mesi). A questo prezzo conviene non aspettare.</p>
          )}
          {r.maxOffer != null && r.market > 0 && (
            <p className="verdict-advice">
              Non pagare più di <b className="num">{euro(r.maxOffer)}</b>
            </p>
          )}
        </section>
      )}

      <section className="card-box deal-items">
        <div className="section-head">
          <h2>Cosa compri</h2>
          <span className="muted small">{items.length > 1 ? `lotto di ${items.reduce((a, i) => a + i.qty, 0)}` : ''}</span>
        </div>
        {items.length === 0 && !adding && (
          <p className="muted">Aggiungi la carta (o le carte del lotto) che vuoi comprare: il valore di mercato lo prendo io.</p>
        )}
        {items.map((it) => (
          <div key={it.id} className="deal-item">
            {it.card ? <CardImage card={it.card} className="thumb" /> : it.photo ? <Photo imageKey={it.photo} className="thumb" /> : <span className="thumb deal-free" />}
            <div className="deal-item-main">
              <div className="deal-item-name">{it.label}</div>
              <div className="muted small">
                {it.sub}
                {it.owned ? ` · ne hai già ${it.owned}` : ''}
              </div>
            </div>
            <label className="deal-qty">
              <span className="sr">Quantità</span>
              <input
                inputMode="numeric"
                value={it.qty}
                onChange={(e) => setItems((l) => l.map((x) => (x.id === it.id ? { ...x, qty: Math.max(1, Number(e.target.value) || 1) } : x)))}
              />
            </label>
            <label className="deal-market">
              <span className="sr">Valore di mercato</span>
              <input
                inputMode="decimal"
                placeholder="valore €"
                defaultValue={it.market != null ? String(Math.round(it.market * 100) / 100).replace('.', ',') : ''}
                onChange={(e) => {
                  const v = e.target.value
                  setItems((l) => l.map((x) => (x.id === it.id ? { ...x, market: v === '' ? undefined : num(v) } : x)))
                }}
              />
            </label>
            <button className="wish-remove" onClick={() => setItems((l) => l.filter((x) => x.id !== it.id))} aria-label="Togli">
              <Trash2 />
            </button>
          </div>
        ))}
        {adding ? (
          <ItemPicker
            onPick={(it) => {
              setItems((l) => (l.some((x) => x.id === it.id) ? l : [...l, it]))
              setAdding(false)
            }}
            onCancel={() => setAdding(false)}
          />
        ) : (
          <div className="row gap wrap" style={{ marginTop: 10 }}>
            <button className="btn ghost small" onClick={() => setAdding(true)}>
              <Search />
              Aggiungi carta
            </button>
            <button
              className="btn ghost small"
              onClick={() => setItems((l) => [...l, { id: `free:${Date.now()}`, label: 'Altro oggetto', sub: 'scrivi tu il valore', qty: 1 }])}
            >
              <Plus />
              Voce libera
            </button>
          </div>
        )}
      </section>

      <section className="card-box">
        <h2 className="box-title">L'offerta</h2>
        <div className="two-col">
          <label className="field">
            <span>Prezzo richiesto (€)</span>
            <input inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="0,00" />
          </label>
          <label className="field">
            <span>Spedizione (€)</span>
            <input inputMode="decimal" value={shipping} onChange={(e) => setShipping(e.target.value)} placeholder="0,00" />
          </label>
        </div>
        <div className="field">
          <span>Commissioni</span>
          <div className="row gap wrap">
            {(Object.keys(FEES) as FeeKind[]).map((k) => (
              <button key={k} className={`chip ${fee === k ? 'active' : ''}`} onClick={() => setFee(k)}>
                {FEES[k].label}
              </button>
            ))}
          </div>
        </div>
        {fee === 'custom' && (
          <div className="two-col">
            <label className="field">
              <span>Percentuale (%)</span>
              <input inputMode="decimal" value={feePct} onChange={(e) => setFeePct(e.target.value)} />
            </label>
            <label className="field">
              <span>Fisso (€)</span>
              <input inputMode="decimal" value={feeFixed} onChange={(e) => setFeeFixed(e.target.value)} />
            </label>
          </div>
        )}
        {fee === 'vinted' && <p className="muted small">Tariffa indicativa della protezione acquisti: controlla quella mostrata da Vinted al pagamento.</p>}
      </section>

      {items.length > 0 && (
        <section className="card-box deal-sum">
          <dl className="info-list">
            <div>
              <dt>Valore di mercato{r.missing ? ' (incompleto)' : ''}</dt>
              <dd className="num">{euro(r.market)}</dd>
            </div>
            <div>
              <dt>Paghi in tutto</dt>
              <dd className="num">
                {euro(r.total)}
                {r.fees > 0 && <span className="muted small"> (di cui {euro(r.fees)} commissioni)</span>}
              </dd>
            </div>
            {num(price) > 0 && r.market > 0 && (
              <div>
                <dt>{r.saving >= 0 ? 'Risparmi' : 'Paghi in più'}</dt>
                <dd className={`num ${r.saving >= 0 ? 'up' : 'down'}`}>{euro(Math.abs(r.saving))}</dd>
              </div>
            )}
            {r.maxOffer != null && r.market > 0 && (
              <div>
                <dt>Per un buon affare offri al massimo</dt>
                <dd className="num gold-text">{euro(r.maxOffer)}</dd>
              </div>
            )}
          </dl>
          {r.missing && <p className="muted small" style={{ marginTop: 8 }}>Alcune voci non hanno un valore: scrivilo tu per un confronto preciso.</p>}
        </section>
      )}
    </div>
  )
}

/** Ricerca di una carta da aggiungere al conto */
export function ItemPicker({ onPick, onCancel }: { onPick: (i: Item) => void; onCancel: () => void }) {
  const [q, setQ] = useState('')
  const [hits, setHits] = useState<SearchHit[]>()
  const [busy, setBusy] = useState(false)
  const [picking, setPicking] = useState<string>()

  const search = async () => {
    if (q.trim().length < 2) return
    setBusy(true)
    const local = await searchLocal(q.trim())
    const localHits: SearchHit[] = [...local.mine, ...local.custom].map((c) => ({
      key: c.key,
      setKey: c.setKey,
      game: c.game,
      name: c.name,
      num: c.num,
      img: c.img,
      imgAlt: c.imgAlt,
      setName: local.setNames.get(c.setKey),
    }))
    const [p, m] = await Promise.allSettled([searchPokemon(q.trim()), searchMagic(q.trim())])
    const online = [...(p.status === 'fulfilled' ? p.value : []), ...(m.status === 'fulfilled' ? m.value : [])]
    const seen = new Set(localHits.map((h) => h.key))
    setHits([...localHits, ...online.filter((h) => !seen.has(h.key))].slice(0, 60))
    setBusy(false)
  }

  const pick = async (h: SearchHit) => {
    setPicking(h.key)
    try {
      if (h.game !== 'custom') {
        await prepareHit(h)
        await refreshCard(h.key).catch(() => {})
      }
      const c = await db.cards.get(h.key)
      const o = await db.owned.get(h.key)
      onPick({ id: h.key, label: h.name, sub: `${h.setName ?? ''} · ${h.num}`, card: c ?? h, market: priceFor(c), qty: 1, owned: o?.total })
    } catch {
      showToast('Non riesco a scaricare la carta: sei offline?', { tone: 'error' })
    }
    setPicking(undefined)
  }

  return (
    <div className="item-picker">
      <form
        className="row gap"
        onSubmit={(e) => {
          e.preventDefault()
          search()
        }}
      >
        <label className="search-wrap">
          <Search />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nome della carta" autoFocus />
        </label>
        <button className="btn" disabled={busy || q.trim().length < 2}>
          {busy ? <Loader2 className="spin" /> : 'Cerca'}
        </button>
        <button type="button" className="btn ghost" onClick={onCancel}>
          Annulla
        </button>
      </form>
      {hits && (
        <div className="mini-grid picker-grid">
          {hits.map((h) => (
            <button key={h.key} className="mini-card" onClick={() => pick(h)} disabled={!!picking}>
              <CardImage card={h} />
              {picking === h.key && (
                <span className="tile-loading">
                  <Loader2 className="spin" />
                </span>
              )}
              <span className="mini-label">
                <b>{h.name}</b>
                <br />
                {h.setName} · {h.num}
              </span>
            </button>
          ))}
          {hits.length === 0 && <p className="muted small">Nessuna carta trovata.</p>}
        </div>
      )}
    </div>
  )
}
