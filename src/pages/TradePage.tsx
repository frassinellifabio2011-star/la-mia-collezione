import { ArrowDownLeft, ArrowUpRight, Check, Plus, Scale, Search, Share2, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { db, type CardRec } from '../db'
import { CardImage } from '../components/CardImage'
import { SectionNav } from '../components/SectionNav'
import { changeQty } from '../lib/catalog'
import { showToast } from '../lib/toast'
import { euro } from '../lib/value'
import { ItemPicker, type Item } from './DealPage'

type Side = 'give' | 'get'
interface Draft {
  give: Item[]
  get: Item[]
  cash: string // conguaglio in euro
  cashFrom: Side // 'give' = lo aggiungo io, 'get' = lo ricevo io
}
const KEY = 'trade-draft'
const empty: Draft = { give: [], get: [], cash: '', cashFrom: 'give' }
const num = (v: string) => Number(v.replace(',', '.')) || 0
const total = (l: Item[]) => l.reduce((s, i) => s + (i.market ?? 0) * i.qty, 0)

/** Bilancia degli scambi: quello che dai contro quello che ricevi, a valori di mercato */
export function TradePage() {
  const [d, setD] = useState<Draft>(() => {
    try {
      return { ...empty, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }
    } catch {
      return empty
    }
  })
  const [adding, setAdding] = useState<Side>()
  // la bozza resta anche se esci dalla pagina (le immagini si ricaricano dalla carta)
  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify({ ...d, give: d.give.map(slim), get: d.get.map(slim) }))
  }, [d])

  const cash = num(d.cash)
  const give = total(d.give) + (d.cashFrom === 'give' ? cash : 0)
  const get = total(d.get) + (d.cashFrom === 'get' ? cash : 0)
  const diff = get - give
  const base = Math.max(give, get, 0.01)
  const pct = diff / base
  const missing = [...d.give, ...d.get].some((i) => i.market == null)
  const verdict =
    !d.give.length && !d.get.length
      ? undefined
      : Math.abs(pct) <= 0.1
        ? { cls: 'ok', label: 'Scambio equo', text: Math.abs(diff) < 0.01 ? 'I valori si equivalgono.' : `Differenza di ${euro(Math.abs(diff))}: entro il 10%.` }
        : diff > 0
          ? { cls: 'good', label: 'Ci guadagni tu', text: `Ricevi ${euro(diff)} in più (${Math.round(pct * 100)}%).` }
          : { cls: 'bad', label: 'Ci rimetti', text: `Dai ${euro(-diff)} in più: chiedi un conguaglio o una carta in più.` }

  const update = (side: Side, id: string, changes: Partial<Item>) => setD((x) => ({ ...x, [side]: x[side].map((i) => (i.id === id ? { ...i, ...changes } : i)) }))
  const remove = (side: Side, id: string) => setD((x) => ({ ...x, [side]: x[side].filter((i) => i.id !== id) }))
  const shortOnGive = d.give.filter((i) => i.card && (i.owned ?? 0) < i.qty)

  const share = async () => {
    const line = (i: Item) => `• ${i.qty > 1 ? `${i.qty}× ` : ''}${i.label}${i.sub ? ` (${i.sub})` : ''}${i.market != null ? ` – ${euro(i.market * i.qty)}` : ''}`
    const text = [
      'Proposta di scambio',
      '',
      'Do:',
      ...d.give.map(line),
      ...(cash && d.cashFrom === 'give' ? [`• conguaglio ${euro(cash)}`] : []),
      `Totale: ${euro(give)}`,
      '',
      'Ricevo:',
      ...d.get.map(line),
      ...(cash && d.cashFrom === 'get' ? [`• conguaglio ${euro(cash)}`] : []),
      `Totale: ${euro(get)}`,
      '',
      'Valori di tendenza Cardmarket.',
    ].join('\n')
    if (navigator.share) await navigator.share({ text }).catch(() => {})
    else {
      await navigator.clipboard.writeText(text)
      showToast('Riepilogo copiato: incollalo nella chat dello scambio')
    }
  }

  const conclude = async () => {
    const lines = [...d.give.filter((i) => i.card).map((i) => `- ${i.qty} ${i.label}`), ...d.get.filter((i) => i.card).map((i) => `+ ${i.qty} ${i.label}`)]
    if (!lines.length) return showToast('Nessuna carta da aggiornare nella collezione')
    if (!confirm(`Aggiorno la collezione?\n\n${lines.join('\n')}`)) return
    for (const i of d.give) {
      const c = i.card && (await db.cards.get(i.card.key))
      if (c) await changeQty(c as CardRec, 'normal', -Math.min(i.qty, (await db.owned.get(c.key))?.total ?? 0))
    }
    for (const i of d.get) {
      const c = i.card && (await db.cards.get(i.card.key))
      if (c) await changeQty(c as CardRec, 'normal', i.qty)
    }
    setD(empty)
    showToast('Scambio registrato nella collezione')
  }

  const list = (side: Side) => (
    <section className={`card-box trade-side ${side}`}>
      <div className="section-head">
        <h2 className="box-title">
          {side === 'give' ? <ArrowUpRight /> : <ArrowDownLeft />}
          {side === 'give' ? 'Do' : 'Ricevo'}
        </h2>
        <b className="num">{euro(side === 'give' ? give : get)}</b>
      </div>
      {d[side].length === 0 && adding !== side && <p className="muted small">{side === 'give' ? 'Le carte che dai (cerca tra le tue).' : 'Le carte che ricevi.'}</p>}
      {d[side].map((it) => (
        <div key={it.id} className="deal-item">
          {it.card ? <CardImage card={it.card} className="thumb" /> : <span className="thumb deal-free" />}
          <div className="deal-item-main">
            <input className="deal-item-name plain" value={it.label} onChange={(e) => update(side, it.id, { label: e.target.value })} aria-label="Nome" />
            <div className="muted small">
              {it.sub}
              {side === 'give' && it.card && (it.owned ?? 0) < it.qty && <span className="warn-text"> · ne hai {it.owned ?? 0}</span>}
            </div>
          </div>
          <label className="deal-qty">
            <span className="sr">Quantità</span>
            <input inputMode="numeric" value={it.qty} onChange={(e) => update(side, it.id, { qty: Math.max(1, Number(e.target.value.replace(/\D/g, '')) || 1) })} />
          </label>
          <label className="deal-market">
            <span className="sr">Valore</span>
            <input
              inputMode="decimal"
              value={it.market == null ? '' : String(it.market).replace('.', ',')}
              placeholder="€"
              onChange={(e) => update(side, it.id, { market: e.target.value.trim() === '' ? undefined : num(e.target.value) })}
            />
          </label>
          <button className="wish-remove" onClick={() => remove(side, it.id)} aria-label="Togli">
            <Trash2 />
          </button>
        </div>
      ))}
      {adding === side ? (
        <ItemPicker
          onPick={(it) => {
            setD((x) => ({ ...x, [side]: x[side].some((y) => y.id === it.id) ? x[side] : [...x[side], it] }))
            setAdding(undefined)
          }}
          onCancel={() => setAdding(undefined)}
        />
      ) : (
        <div className="row gap wrap" style={{ marginTop: 10 }}>
          <button className="btn ghost small" onClick={() => setAdding(side)}>
            <Search /> Aggiungi carta
          </button>
          <button className="btn ghost small" onClick={() => setD((x) => ({ ...x, [side]: [...x[side], { id: `free:${Date.now()}`, label: 'Altro', sub: 'scrivi nome e valore', qty: 1 }] }))}>
            <Plus /> Voce libera
          </button>
        </div>
      )}
    </section>
  )

  return (
    <div className="page-pad narrow-page trade-page">
      <SectionNav section="scambi" />
      <header className="set-head" style={{ marginBottom: 14 }}>
        <div>
          <div className="eyebrow">Prima di accettare</div>
          <h1>Bilancia degli scambi</h1>
        </div>
      </header>
      <p className="muted small">Metti le carte che dai e quelle che ricevi: sommo i valori di tendenza Cardmarket. Puoi correggere ogni valore a mano.</p>

      {verdict && (
        <section className={`card-box trade-verdict v-${verdict.cls}`}>
          <Scale />
          <div>
            <div className="verdict-label">{verdict.label}</div>
            <p>{verdict.text}</p>
            <div className="scale-bars" aria-hidden="true">
              <span style={{ width: `${(give / base) * 100}%` }} className="give" />
              <span style={{ width: `${(get / base) * 100}%` }} className="get" />
            </div>
            <div className="scale-legend">
              <span>Do {euro(give)}</span>
              <span>Ricevo {euro(get)}</span>
            </div>
            {missing && <p className="muted small">Alcune voci non hanno un valore: scrivilo tu per un confronto preciso.</p>}
          </div>
        </section>
      )}

      {list('give')}
      {list('get')}

      <section className="card-box">
        <h2 className="box-title">Conguaglio in denaro</h2>
        <div className="two-col">
          <label className="field">
            <span>Importo (€)</span>
            <input inputMode="decimal" value={d.cash} onChange={(e) => setD({ ...d, cash: e.target.value })} placeholder="0,00" />
          </label>
          <div className="field">
            <span>Chi lo mette</span>
            <div className="row gap">
              <button className={`chip ${d.cashFrom === 'give' ? 'active' : ''}`} onClick={() => setD({ ...d, cashFrom: 'give' })}>
                Io
              </button>
              <button className={`chip ${d.cashFrom === 'get' ? 'active' : ''}`} onClick={() => setD({ ...d, cashFrom: 'get' })}>
                L'altro
              </button>
            </div>
          </div>
        </div>
      </section>

      {shortOnGive.length > 0 && <p className="warn-text small">Attenzione: di {shortOnGive.map((i) => i.label).join(', ')} non hai abbastanza copie.</p>}
      <div className="row gap wrap" style={{ margin: '6px 0 30px' }}>
        <button className="btn" onClick={share} disabled={!d.give.length && !d.get.length}>
          <Share2 /> Manda il riepilogo
        </button>
        <button className="btn ghost" onClick={conclude} disabled={!d.give.length && !d.get.length}>
          <Check /> Scambio fatto: aggiorna la collezione
        </button>
        {(d.give.length > 0 || d.get.length > 0) && (
          <button className="btn ghost" onClick={() => confirm('Svuotare la bilancia?') && setD(empty)}>
            <Trash2 /> Svuota
          </button>
        )}
      </div>
    </div>
  )
}

/** Per salvare la bozza bastano i dati essenziali della carta */
function slim(i: Item): Item {
  const c = i.card as (CardRec & { setName?: string }) | undefined
  return c ? { ...i, card: { key: c.key, setKey: c.setKey, game: c.game, name: c.name, num: c.num, img: c.img, imgAlt: c.imgAlt, photoKey: c.photoKey, hasPhoto: c.hasPhoto } as never } : i
}
