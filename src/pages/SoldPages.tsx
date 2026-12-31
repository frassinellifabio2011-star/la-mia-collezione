// «Venduta»: quanto hai incassato, cosa esce dalla collezione, la spedizione. E la vendita fatta, con Annulla
import { Check, ChevronLeft, Truck, Undo2 } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ask } from '../components/Ask'
import { Chips } from '../components/BuyParts'
import { db } from '../db'
import { readEuro, splitIncome } from '../lib/flipCore'
import { describe, getGroup, groupName, haveOf, pieces } from '../lib/sellGroups'
import { setStatus } from '../lib/shipments'
import { byLabel, getSold, loadSold, NotThere, openFlips, sameThing, SOLD_WHERE, sellGroup, undoSold, type SoldWhere } from '../lib/sold'
import { haptic, showToast } from '../lib/toast'
import { euro } from '../lib/value'

const many = (n: number, one: string, more: string) => (n === 1 ? `1 ${one}` : `${n} ${more}`)
const dayOf = (at: string) => new Date(`${at}T12:00:00`).toLocaleDateString('it-IT', { day: 'numeric', month: 'long' })

function Head({ title, to, meta }: { title: string; to: string; meta?: string }) {
  return (
    <header className="pg-head">
      <Link to={to} className="pg-back" aria-label="Indietro">
        <ChevronLeft />
      </Link>
      <div>
        <h1>{title}</h1>
        {meta && <p className="pg-meta">{meta}</p>}
      </div>
    </header>
  )
}

export function MarkSoldPage() {
  const { id = '' } = useParams()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const d = useLiveQuery(async () => {
    const g = await getGroup(id)
    return g ? { g, have: await haveOf([g]), stock: await openFlips() } : null
  }, [id])
  // da «Mi offrono…» arrivano già l'offerta e gli articoli scelti
  const [off, setOff] = useState(() => new Set((params.get('senza') ?? '').split(',').filter(Boolean)))
  const [got, setGot] = useState(params.get('euro') ?? '')
  const [where, setWhere] = useState<SoldWhere>('Vinted')
  const [ship, setShip] = useState(true)
  const [by, setBy] = useState('')
  const [links, setLinks] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  if (d === null)
    return (
      <div className="page-pad narrow-page sg-page">
        <Head title="Gruppo chiuso" to="/vendi" />
        <p className="muted">Questo gruppo non è più in vendita.</p>
      </div>
    )
  if (!d) return <div className="page-pad" />
  const { g, have, stock } = d
  const items = g.items.filter((x) => !off.has(x.id))
  const gone = items.filter((x) => x.k && have(x.k, x.copy ?? '') < x.n)
  const cards = pieces(items.filter((x) => x.k))
  const eur = readEuro(got)
  const mail = where !== 'Di persona'
  // «Era comprata per rivendere?»: propone l'articolo con lo stesso nome, ma decidi tu
  const used = new Set<string>()
  const flips: Record<string, string> = {}
  for (const f of stock) {
    const guess = items.find((x) => sameThing(f.name, x) && !used.has(x.id))?.id ?? ''
    const now = links[f.id] ?? guess
    flips[f.id] = items.some((x) => x.id === now) ? now : ''
    if (flips[f.id]) used.add(flips[f.id])
  }
  const save = async () => {
    if (eur == null || !items.length || gone.length || busy) return
    setBusy(true)
    try {
      const sold = await sellGroup({ group: g.id, items: items.map((x) => x.id), got: eur, where, ship: mail && ship, by: mail && ship && by ? new Date(by).getTime() : undefined, flips })
      haptic(20)
      navigate(`/vendi/venduta/${sold}`, { replace: true })
    } catch (e) {
      setBusy(false)
      showToast(e instanceof NotThere ? `${e.item.name}: questa copia non è più nella collezione. Non ho cambiato niente.` : 'Non sono riuscito a salvare: non ho cambiato niente', { tone: 'error', ms: 5000 })
    }
  }
  return (
    <div className="page-pad narrow-page sg-page">
      <Head title="Venduta" to={`/vendi/gruppo/${g.id}`} meta={groupName(g)} />
      <label className="field seen-price sg-offer">
        <span>Quanto ti arriva in tutto (€)</span>
        <input inputMode="decimal" autoComplete="off" value={got} placeholder="0,00" onChange={(e) => setGot(e.target.value.replace(/[^\d.,]/g, ''))} />
      </label>
      {g.items.length > 1 && (
        <div className="sg-list">
          <b>Cosa hai venduto</b>
          {g.items.map((x) => {
            const on = !off.has(x.id)
            return (
              <button
                key={x.id}
                className="sg-pick short"
                aria-pressed={on}
                onClick={() => {
                  const next = new Set(off)
                  if (on) next.add(x.id)
                  else next.delete(x.id)
                  setOff(next)
                }}
              >
                <i className={on ? 'on' : ''}>{on && <Check aria-hidden="true" />}</i>
                <span>
                  <b>
                    {x.name}
                    {x.n > 1 ? ` ×${x.n}` : ''}
                  </b>
                  <small>{describe(x)}</small>
                </span>
              </button>
            )
          })}
        </div>
      )}
      {gone.map((x) => (
        <p key={x.id} className="sg-warn">
          {x.name}: questa copia non è più nella collezione, o ne hai cambiato i dettagli. Togli la spunta, oppure toglila dal gruppo e aggiungila di nuovo.
        </p>
      ))}
      <section className="buy-box">
        <Chips label="Dove" now={where} onPick={setWhere} xs={SOLD_WHERE.map((x) => ({ id: x, label: x }))} />
        {mail && (
          <label className="low-keep">
            <input type="checkbox" checked={ship} onChange={(e) => setShip(e.target.checked)} />
            <span>Aggiungi alle cose da spedire</span>
          </label>
        )}
        {mail && ship && (
          <label className="field">
            <span>Spedisci entro (se lo sai)</span>
            <input type="datetime-local" value={by} onChange={(e) => setBy(e.target.value)} />
          </label>
        )}
      </section>
      {stock.length > 0 && items.length > 0 && (
        <section className="buy-box">
          <h3>Era tra quelle comprate per rivendere?</h3>
          {stock.map((f) => (
            <label key={f.id} className="field">
              <span>
                {f.name}, pagata {euro(f.paid)}
              </span>
              <select value={flips[f.id]} onChange={(e) => setLinks({ ...links, [f.id]: e.target.value })}>
                <option value="">No, è ancora qui</option>
                {items.map((x) => (
                  <option key={x.id} value={x.id}>
                    Sì: {x.name}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </section>
      )}
      <p className="muted small">
        {cards ? `${many(cards, 'copia esce', 'copie escono')} dalla collezione. ` : ''}Se sbagli, puoi annullare quando vuoi.
      </p>
      <button className="btn" onClick={() => void save()} disabled={eur == null || !items.length || gone.length > 0 || busy}>
        <Check />
        {eur == null ? 'Scrivi quanto ti arriva' : `Segna venduta a ${euro(eur)}`}
      </button>
    </div>
  )
}

export function SoldPage() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const d = useLiveQuery(async () => {
    const s = await getSold(id)
    return s ? { s, ship: s.ship ? await db.shipments.get(s.ship) : undefined } : null
  }, [id])
  if (d === null)
    return (
      <div className="page-pad narrow-page sg-page">
        <Head title="Vendita annullata" to="/vendi" />
        <p className="muted">Questa vendita non c’è più.</p>
      </div>
    )
  if (!d) return <div className="page-pad" />
  const { s, ship } = d
  const cards = s.taken.reduce((a, t) => a + t.n, 0)
  const split = splitIncome(s.got)
  const undo = async () => {
    if (!(await ask({ title: 'Annullare la vendita?', text: `${cards ? 'Le copie tornano nella collezione, il gruppo si riapre' : 'Il gruppo si riapre'} e l’incasso si cancella${ship ? ', insieme alla spedizione' : ''}.`, cancel: 'Lascia', ok: 'Annulla la vendita', danger: true }))) return
    const g = await undoSold(s.id)
    showToast('Vendita annullata: è tornato tutto com’era')
    navigate(g ? `/vendi/gruppo/${g}` : '/vendi', { replace: true })
  }
  return (
    <div className="page-pad narrow-page sg-page">
      <Head title="Venduta" to="/vendi" meta={`${s.title}, ${dayOf(s.at)}`} />
      <section className="acq-hero">
        <small>{ship && ship.status < 2 ? 'Quando arrivano' : 'Incassati'}</small>
        <div className="acq-big">
          <b className="num">{euro(s.got)}</b>
        </div>
        <p>
          {s.where}
          {ship?.by && ship.status === 0 ? `. Spedisci entro ${byLabel(ship.by)}` : ''}
        </p>
      </section>
      {ship?.status === 0 && (
        <button
          className="btn"
          onClick={async () => {
            await setStatus(ship, 1)
            haptic()
            showToast('Spedita', { undo: () => void setStatus(ship, 0) })
          }}
        >
          <Truck />
          Ho spedito
        </button>
      )}
      {ship && ship.status > 0 && (
        <Link to={`/spedizioni/${encodeURIComponent(ship.key)}`} className="btn ghost">
          <Truck />
          {ship.status === 1 ? 'Spedita: aggiungi il codice' : 'Consegnata'}
        </Link>
      )}
      <div className="buy-box sg-sum">
        <div>
          <span>Nuove carte, 50%</span>
          <b className="num">{euro(split.cards)}</b>
        </div>
        <div>
          <span>Salvadanaio, 30%</span>
          <b className="num">{euro(split.savings)}</b>
        </div>
        <div>
          <span>Per me, 20%</span>
          <b className="num">{euro(split.me)}</b>
        </div>
      </div>
      <div className="buy-box sg-sum">
        {s.items.map((x) => (
          <div key={x.id}>
            <span>
              {x.name}
              {x.n > 1 ? ` ×${x.n}` : ''}
            </span>
          </div>
        ))}
      </div>
      <p className="muted small">
        {cards ? `${many(cards, 'copia è già uscita', 'copie sono già uscite')} dalla collezione.` : 'Niente di questo era nella collezione.'}
        {s.resold.length > 0 && ` ${s.resold.map((x) => x.name).join(', ')}: ${s.resold.length === 1 ? 'chiusa' : 'chiuse'} anche in «Per rivendere».`}
      </p>
      <button className="btn ghost" onClick={() => void undo()}>
        <Undo2 />
        Annulla la vendita
      </button>
    </div>
  )
}

/** In Vendi: le vendite ancora da spedire e quelle dell'ultimo mese */
export function RecentSold() {
  const list = useLiveQuery(async () => {
    const all = await loadSold()
    const ships = await db.shipments.bulkGet(all.map((s) => s.ship ?? ''))
    return all.map((s, i) => ({ s, ship: ships[i] })).filter(({ s, ship }) => ship?.status === 0 || Date.now() - s.ts < 30 * 86400000)
  })
  if (!list?.length) return null
  const waiting = list.filter((x) => x.ship?.status === 0).sort((a, b) => (a.ship!.by ?? Infinity) - (b.ship!.by ?? Infinity) || a.s.ts - b.s.ts)
  const rest = list.filter((x) => x.ship?.status !== 0)
  const row = ({ s, ship }: (typeof list)[number]) => (
    <Link key={s.id} to={`/vendi/venduta/${s.id}`} className="sg-card">
      <span>
        <b>{s.title}</b>
        {ship?.status === 0 ? (
          <small className={ship.by && ship.by < Date.now() ? 'sg-warn' : ''}>{ship.by ? `spedisci entro ${byLabel(ship.by)}` : 'da spedire'}</small>
        ) : (
          <small>
            {dayOf(s.at)}, {ship?.status === 1 ? 'spedita' : ship ? 'consegnata' : s.where.toLowerCase()}
          </small>
        )}
      </span>
      <span className="sell-num">
        <b className="num">{euro(s.got)}</b>
      </span>
    </Link>
  )
  return (
    <section className="pg-sec sg-top" aria-label="Vendute">
      <div className="pg-sec-h">
        <h2>Vendute</h2>
        <span>tocca per annullare</span>
      </div>
      {[...waiting, ...rest].slice(0, Math.max(3, waiting.length)).map(row)}
    </section>
  )
}
