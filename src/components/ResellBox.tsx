// Nel Piano del mese: le carte comprate per rivenderle, le vendite e i soldi da spendere. I dati: lib/flip.ts
import { useLiveQuery } from 'dexie-react-hooks'
import { FileDown, Pencil, ShoppingBag, Tags } from 'lucide-react'
import { useState } from 'react'
import { addPurchases, addSale, downloadFlips, flipView, getFlipPrefs, GOAL, loadFlips, MAX_STOCK, readEuro, removeFlip, sellFlip, setFlipPrefs, setLeft, undoSale, type Flip } from '../lib/flip'
import { heldFor, today } from '../lib/investCore'
import { showToast } from '../lib/toast'
import { euro } from '../lib/value'
import { ask, askChoice, askText } from './Ask'
import { Sheet } from './Sheet'

const bad = () => showToast('Scrivi un numero, per esempio 8,77', { tone: 'error' })

function FlipForm({ kind, onClose }: { kind: 'buy' | 'sell'; onClose: () => void }) {
  const [name, setName] = useState('')
  const [n, setN] = useState('1')
  const [price, setPrice] = useState('')
  const [at, setAt] = useState(today())
  const buy = kind === 'buy'
  const title = buy ? 'Ho comprato per rivendere' : 'Ho venduto'
  const eur = readEuro(price)
  const count = Number(n)
  const ok = !!name.replace(/[,\s]/g, '') && eur != null && !!at && at <= today() && (buy || (Number.isInteger(count) && count > 0))
  return (
    <Sheet label={title} onClose={onClose}>
      {(close) => (
        <form
          className="flip-form"
          onSubmit={async (e) => {
            e.preventDefault()
            if (!ok) return
            if (buy) await addPurchases(name, eur, at)
            else await addSale(name.trim(), count, eur, at)
            showToast(buy ? 'Acquisto segnato' : 'Vendita segnata')
            close()
          }}
        >
          <h2>{title}</h2>
          <label className="field">
            <span>{buy ? 'Quale carta' : 'Cosa'}</span>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder={buy ? 'Eevee Skyridge 54' : 'Dark Exeggutor 33'} />
          </label>
          {buy && <p className="muted small">Più carte insieme? Separale con una virgola: il prezzo si divide.</p>}
          <div className="two-col">
            <label className="field">
              <span>{buy ? 'Pagato in tutto (€)' : 'Incassato (€)'}</span>
              <input inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="0,00" />
            </label>
            {!buy && (
              <label className="field narrow">
                <span>Quante carte</span>
                <input inputMode="numeric" value={n} onChange={(e) => setN(e.target.value)} />
              </label>
            )}
          </div>
          <label className="field">
            <span>Quando</span>
            <input type="date" value={at} max={today()} onChange={(e) => setAt(e.target.value)} />
          </label>
          <button className="btn wide" disabled={!ok}>
            {buy ? 'Segna acquisto' : 'Segna vendita'}
          </button>
        </form>
      )}
    </Sheet>
  )
}

export function ResellBox() {
  const [form, setForm] = useState<'buy' | 'sell'>()
  const d = useLiveQuery(async () => {
    const prefs = await getFlipPrefs()
    return { v: flipView(await loadFlips(), prefs, today().slice(0, 7)), goal: prefs.goal ?? GOAL }
  })
  if (!d) return null
  const { v, goal } = d
  const free = Math.max(0, MAX_STOCK - v.stock.length)

  const editLeft = async () => {
    const s = await askText({ title: 'Quanto hai da spendere in carte?', text: 'Da qui in poi l’app aggiunge metà di ogni vendita e toglie gli acquisti.', initial: v.left != null ? v.left.toFixed(2).replace('.', ',') : '', placeholder: '0,00', ok: 'Salva' })
    if (s == null) return
    const n = readEuro(s)
    if (n == null) return bad()
    await setLeft(n)
  }
  const editGoal = async () => {
    const s = await askText({ title: 'Quante carte vuoi vendere al mese?', initial: String(goal), ok: 'Salva' })
    if (s == null) return
    const n = Number(s)
    if (!Number.isInteger(n) || n < 1) return showToast('Scrivi un numero intero, per esempio 20', { tone: 'error' })
    await setFlipPrefs({ goal: n })
  }
  const openStock = async (f: Flip) => {
    const c = await askChoice({ title: f.name, text: `Pagata ${euro(f.paid)}, ${heldFor(f.bought!)}.`, ok: 'Segna venduta', alt: 'Togli' })
    if (c === 'alt') {
      if (await ask({ title: `Togliere ${f.name}?`, text: 'Sparisce dal piano e i soldi tornano tra quelli da spendere.', ok: 'Togli', danger: true })) await removeFlip(f)
    } else if (c === 'ok') {
      const s = await askText({ title: 'Quanto hai incassato?', text: `L’avevi pagata ${euro(f.paid)}.`, placeholder: '0,00', ok: 'Segna venduta' })
      if (s == null) return
      const n = readEuro(s)
      if (n == null) return bad()
      await sellFlip(f, n)
      showToast('Vendita segnata')
    }
  }
  const openSold = async (f: Flip) => {
    if (f.spare) return showToast('Segnata dalla pagina Vendi le doppie')
    if (await ask({ title: 'Annullare questa vendita?', text: f.bought ? `${f.name} torna tra le carte da rivendere.` : `${f.name} sparisce dalle vendite.`, cancel: 'Lascia', ok: 'Annulla vendita', danger: true })) await undoSale(f)
  }

  return (
    <>
      <div className="pg-sec-h">
        <h2>Per rivendere</h2>
        <span className="muted small num">{v.stock.length} in casa</span>
      </div>
      <section className="buy-box flip-box" aria-label="Per rivendere">
        <div>
          <button className="flip-line" onClick={() => void editGoal()} aria-label={`Carte vendute ${v.count} di ${goal}: cambia il traguardo`}>
            <span>Carte vendute</span>
            <b className="num">
              {v.count} di {goal}
            </b>
          </button>
          <div className="flip-bar" aria-hidden="true">
            <i style={{ width: `${Math.min(100, (v.count / goal) * 100)}%` }} />
          </div>
        </div>

        <div>
          <button className="flip-line" onClick={() => void editLeft()}>
            <span>Da spendere in carte</span>
            {v.left != null ? (
              <b className={`flip-big num ${v.left < 0 ? 'neg' : 'gold-text'}`}>{euro(v.left)}</b>
            ) : (
              <b>
                <Pencil aria-hidden="true" /> Scrivi quanto hai
              </b>
            )}
          </button>
          <small className="muted">Metà delle vendite, meno quello che compri. Tocca per correggere.</small>
        </div>

        {v.income > 0 && (
          <div>
            <div className="flip-line">
              <span>Incassato questo mese</span>
              <b className="num">{euro(v.income)}</b>
            </div>
            <div className="flip-split">
              <span>
                <b className="num">{euro(v.split.cards)}</b> carte
              </span>
              <span>
                <b className="num">{euro(v.split.savings)}</b> risparmi
              </span>
              <span>
                <b className="num">{euro(v.split.me)}</b> per me
              </span>
            </div>
          </div>
        )}

        <div>
          <span>Comprate e non ancora rivendute</span>
          <div className="flip-pockets">
            {v.stock.map((f) => (
              <button key={f.id} className="flip-pocket" onClick={() => void openStock(f)}>
                <b>{f.name}</b>
                <small className="num">{euro(f.paid)}</small>
              </button>
            ))}
            {Array.from({ length: free }, (_, i) => (
              <button key={i} className="flip-pocket free" onClick={() => setForm('buy')} aria-label="Posto libero: segna un acquisto">
                libero
              </button>
            ))}
          </div>
          <small className="muted">{free ? `Puoi comprarne ancora ${free}. A ${MAX_STOCK} ti fermi finché non ne vendi una.` : 'Fermati qui: prima vendine una, poi compri la prossima.'}</small>
        </div>

        <div className="flip-actions">
          <button className="btn small" onClick={() => setForm('sell')}>
            <Tags aria-hidden="true" /> Ho venduto
          </button>
          <button className="btn ghost small" onClick={() => setForm('buy')}>
            <ShoppingBag aria-hidden="true" /> Ho comprato
          </button>
        </div>

        {v.sold.length > 0 && (
          <details className="flip-sold">
            <summary>
              Vendute questo mese
              {v.gain != null ? ` · ${v.gain < 0 ? 'perdita' : 'guadagno'} ${euro(Math.abs(v.gain))} su quelle comprate` : ''}
            </summary>
            {v.sold.map((f) => (
              <button key={f.id} className="flip-line" onClick={() => void openSold(f)}>
                <span>
                  {f.name}
                  {f.n > 1 ? ` · ${f.n} carte` : ''}
                </span>
                <b className="num">{euro(f.got)}</b>
              </button>
            ))}
          </details>
        )}

        <button
          className="flip-export"
          onClick={async () => {
            await downloadFlips()
            showToast('File scaricato: ora Claude può leggerlo')
          }}
        >
          <FileDown aria-hidden="true" /> Scarica il file per le note
        </button>
      </section>
      {form && <FlipForm kind={form} onClose={() => setForm(undefined)} />}
    </>
  )
}
