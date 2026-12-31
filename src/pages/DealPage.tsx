import { ChevronDown, Loader2, Plus, Search, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { db, type CardRec, type SetRec } from '../db'
import { CardImage, type CardLike } from '../components/CardImage'
import { Photo } from '../components/Photo'
import { Answer, Chips, CopyPick, LowField, TrustLine, useResalePct, WhySwitch, type Tone, type Why } from '../components/BuyParts'
import { costsOf, keep, lotWorth, resale, VINTED_SHIP, type Where } from '../lib/buyCore'
import { refreshCard } from '../lib/catalog'
import { selLabel, selTrust, selValue, startSel, type CopySel } from '../lib/copyPick'
import { readEuro } from '../lib/flipCore'
import { FORMAT_LABEL, movieValue } from '../lib/movies'
import { prepareHit, searchLocal, searchMagic, searchPokemon, type SearchHit } from '../lib/search'
import { useSeenVersion } from '../lib/seen'
import { showToast } from '../lib/toast'
import { euro, priceFor } from '../lib/value'
import { PageHead } from '../components/SectionNav'
import { useLiveQuery } from 'dexie-react-hooks'
import { cardOracle, useOracle } from '../lib/oracleData'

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

/** Una riga di «Mi conviene?»: la copia che stai guardando e i numeri che scrivi tu */
interface Line extends Item {
  rec?: CardRec
  set?: SetRec
  sel?: CopySel
  val: string // quanto vale secondo te
  low: string // la più bassa su Cardmarket
}

const WHERE: { id: Where; label: string }[] = [
  { id: 'vinted', label: 'Vinted' },
  { id: 'fiera', label: 'In fiera' },
  { id: 'altro', label: 'Altro' },
]
const SHIP: Record<Where, string> = { vinted: String(VINTED_SHIP).replace('.', ','), fiera: '', altro: '' }

const KEEP_SAY: Record<'great' | 'good' | 'fair' | 'bad', [Tone, string]> = { great: ['yes', 'Affare!'], good: ['yes', 'Buon prezzo'], fair: ['mid', 'Nella media'], bad: ['no', 'Caro'] }
const RESALE_SAY: Record<'si' | 'meno' | 'no', [Tone, string]> = { si: ['yes', 'Sì, conviene'], meno: ['mid', 'Proponi di meno'], no: ['no', 'Lascia stare'] }

async function lineOf(it: Item): Promise<Line> {
  const rec = await db.cards.get(it.id)
  const set = rec && (await db.sets.get(rec.setKey))
  return { ...it, rec, set, sel: rec && startSel(rec), val: '', low: '' }
}
/** Il prezzo che sa l'app per quella copia */
const knownOf = (l: Line) => (l.rec && l.sel ? selValue(l.rec, l.sel) : l.market) || undefined
/** Quanto vale una copia: quello che hai scritto tu, o il prezzo dell'app. undefined = non lo so */
const valueOf = (l: Line) => (l.val.trim() ? readEuro(l.val) : knownOf(l)) || undefined

/** "Mi conviene?": quale copia è, perché la compri, e quanto puoi pagare al massimo */
export function DealPage() {
  const [params] = useSearchParams()
  const [lines, setLines] = useState<Line[]>([])
  const [why, setWhy] = useState<Why>('tieni')
  const [where, setWhere] = useState<Where>('vinted')
  const [price, setPrice] = useState('')
  const [ship, setShip] = useState(SHIP.vinted)
  const [adding, setAdding] = useState(false)
  const [open, setOpen] = useState<string>()
  const pct = useResalePct()
  useSeenVersion()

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
        if (c) setLines([await lineOf({ id: c.key, label: c.name, sub: `${set?.name ?? ''} · ${c.num}`, card: c, qty: 1, owned: o?.total })])
      } else if (movieKey) {
        const m = await db.movies.get(movieKey)
        if (m) setLines([{ id: m.key, label: m.title, sub: FORMAT_LABEL[m.format], photo: m.photos[0], market: movieValue(m) || undefined, qty: 1, owned: 1, val: '', low: '' }])
      }
    })()
  }, [params])

  const up = (id: string, x: Partial<Line>) => setLines((l) => l.map((y) => (y.id === id ? { ...y, ...x } : y)))
  // un'altra copia ha un altro prezzo: i numeri scritti per quella di prima non valgono più
  const setSel = (id: string, sel: CopySel) => up(id, { sel, val: '', low: '' })

  const lot = lines.length > 1 || lines.some((l) => l.qty > 1)
  const single = !lot ? lines[0] : undefined
  const costs = costsOf(where, readEuro(ship) ?? 0)
  const ask = readEuro(price)

  // l'Oracolo è un consiglio, solo per chi tiene la carta: non cambia il massimo
  const oracleModel = useOracle()
  const hist = useLiveQuery(async () => (single?.rec ? (await db.prices.get(single.rec.key))?.points : undefined), [single?.rec?.key])
  const oracle = single?.rec ? cardOracle(oracleModel, single.rec, single.set, hist) : undefined

  const answer = () => {
    if (why === 'rivendi') {
      const lows = lines.map((l) => readEuro(l.low) || undefined)
      if (lows.some((x) => x == null)) {
        const n = lows.filter((x) => x == null).length
        return (
          <Answer tone="mid" title="Prima guarda la più bassa">
            <p>{lot ? `Ne ${n === 1 ? 'manca 1' : `mancano ${n}`}. ` : ''}Senza quel numero non so dirti se conviene rivenderla.</p>
          </Answer>
        )
      }
      const low = Math.round(lines.reduce((a, l, i) => a + lows[i]! * l.qty, 0) * 100) / 100
      const r = resale(low, ask, costs, pct)
      const rows: [string, string][] = [[`${pct}% di ${euro(low)}`, euro(r.budget)]]
      if (r.total != null) rows.push(['Così pagheresti in tutto', euro(r.total)], [`${r.gain! < 0 ? 'Perdita' : 'Guadagno'} alla più bassa, busta tolta`, `${r.gain! < 0 ? '−' : '+'} ${euro(Math.abs(r.gain!))}`])
      const [tone, title] = r.id === 'scrivi' ? (['mid', 'Scrivi il prezzo richiesto'] as const) : RESALE_SAY[r.id]
      return (
        <Answer tone={tone} title={title} max={r.max} rows={rows}>
          {r.max <= 0 && <p>I costi si mangiano tutto quello che puoi spendere.</p>}
        </Answer>
      )
    }
    const values = lines.map(valueOf)
    const missing = lines.filter((_, i) => values[i] == null)
    if (missing.length)
      return lot ? (
        <Answer tone="mid" title={missing.length === 1 ? 'Manca il valore di una carta' : `Mancano i valori di ${missing.length} carte`} rows={missing.map((l) => [l.label, 'non lo so'])}>
          <p>Scrivilo tu qui sopra: su un totale incompleto non do un verdetto.</p>
        </Answer>
      ) : (
        <Answer tone="mid" title="Non so quanto vale">
          <p>Scrivi tu il valore qui sotto.</p>
        </Answer>
      )
    const full = lines.reduce((a, l, i) => a + values[i]! * l.qty, 0)
    const worth = lotWorth(lines.map((l, i) => ({ value: values[i]!, qty: l.qty })))
    if (worth <= 0) return null
    const r = keep(worth, ask, costs)
    const rows: [string, string][] = [['Vale circa', euro(worth)]]
    if (r.total != null) rows.push(['Paghi in tutto', euro(r.total)])
    const [tone, title] = r.id === 'scrivi' ? (['mid', 'Scrivi il prezzo richiesto'] as const) : KEEP_SAY[r.id]
    return (
      <Answer tone={tone} title={title} max={r.max} rows={rows}>
        {worth < full - 0.5 && <p>Le carte sotto 1 € contano la metà, perché rivenderle una per una è difficile. A prezzo pieno sarebbero {euro(full)}.</p>}
        {oracle?.f.verdict === 'aspetta' && r.id !== 'great' && <p>Oracolo: potrebbe scendere di circa il {Math.abs(Math.round(oracle.f.minPct * 100))}% in {Math.max(2, Math.round((oracle.f.waitDays ?? 14) / 7))} settimane. È un consiglio: se non hai fretta, aspetta.</p>}
        {oracle?.f.verdict === 'compra' && <p>Oracolo: è in salita, circa +{Math.round(oracle.f.pct90 * 100)}% in 3 mesi. È un consiglio: non cambia il massimo.</p>}
      </Answer>
    )
  }

  const valField = (l: Line) => {
    const known = knownOf(l)
    return (
      <label className="field">
        <span>{known ? 'Per te vale altro? Scrivilo (€)' : 'Quanto vale secondo te (€)'}</span>
        <input inputMode="decimal" autoComplete="off" value={l.val} placeholder={known ? euro(known).replace(/\s?€/, '') : 'non lo so'} onChange={(e) => up(l.id, { val: e.target.value })} />
      </label>
    )
  }
  const lowField = (l: Line) => <LowField key={`${l.id}|${l.sel?.ver}|${l.sel?.lang}|${l.sel?.cond}`} card={l.rec} set={l.set} sel={l.sel} value={l.low} onChange={(low) => up(l.id, { low })} />

  return (
    <div className="page-pad narrow-page deal-page">
      <PageHead section="scambi" title="Mi conviene?" meta="quanto puoi pagare al massimo" />

      <section className="card-box deal-items" aria-label="Cosa compri">
        {lines.length === 0 && !adding && <p className="muted">Aggiungi la carta, o le carte del lotto, che vuoi comprare.</p>}
        {lines.map((l) => {
          const v = valueOf(l)
          const shown = lot && open === l.id
          return (
            <div key={l.id} className="deal-line">
              <div className="deal-item">
                {l.card ? <CardImage card={l.card} className="thumb" /> : l.photo ? <Photo imageKey={l.photo} className="thumb" /> : <span className="thumb deal-free" />}
                <div className="deal-item-main">
                  <div className="deal-item-name">{l.label}</div>
                  <div className="muted small">
                    {l.rec && l.sel ? `${l.sub} · ${selLabel(l.rec, l.sel)}` : l.sub}
                    {l.owned ? ` · ne hai già ${l.owned}` : ''}
                  </div>
                </div>
                {lot && why === 'tieni' && <b className="num">{v == null ? 'non lo so' : euro(v)}</b>}
                <label className="deal-qty">
                  <span className="sr">Quantità di {l.label}</span>
                  <input inputMode="numeric" value={l.qty} onChange={(e) => up(l.id, { qty: Math.max(1, Math.min(999, Math.floor(Number(e.target.value)) || 1)) })} />
                </label>
                <button className="wish-remove" onClick={() => setLines((x) => x.filter((y) => y.id !== l.id))} aria-label={`Togli ${l.label}`}>
                  <Trash2 />
                </button>
              </div>
              {lot && (
                <>
                  {l.rec && l.sel && (
                    <button className="link-btn deal-which" aria-expanded={shown} onClick={() => setOpen(shown ? undefined : l.id)}>
                      Quale copia è <ChevronDown aria-hidden="true" />
                    </button>
                  )}
                  {shown && l.rec && l.sel && <CopyPick card={l.rec} sel={l.sel} onChange={(s) => setSel(l.id, s)} />}
                  {why === 'rivendi' ? lowField(l) : (knownOf(l) == null || shown || !l.rec) && valField(l)}
                </>
              )}
            </div>
          )
        })}
        {adding ? (
          <ItemPicker
            onPick={async (it) => {
              const line = await lineOf(it)
              setLines((l) => (l.some((x) => x.id === it.id) ? l : [...l, line]))
              setAdding(false)
            }}
            onCancel={() => setAdding(false)}
          />
        ) : (
          <div className="row gap wrap" style={{ marginTop: lines.length ? 10 : 0 }}>
            <button className="btn ghost small" onClick={() => setAdding(true)}>
              <Search />
              Aggiungi carta
            </button>
            <button className="btn ghost small" onClick={() => setLines((l) => [...l, { id: `free:${Date.now()}`, label: 'Altro oggetto', sub: 'scrivi tu il valore', qty: 1, val: '', low: '' }])}>
              <Plus />
              Voce libera
            </button>
          </div>
        )}
      </section>

      {lines.length > 0 && (
        <>
          <WhySwitch why={why} onChange={setWhy} />
          {answer()}
          {single?.rec && single.sel && why === 'tieni' && (single.val.trim() ? <TrustLine t={{ level: 'check', title: 'Valore scritto da te', text: 'Vale solo per questo conto.' }} /> : <TrustLine t={selTrust(single.rec, single.sel)} />)}
          {single && why === 'rivendi' && (
            <>
              <TrustLine
                t={
                  readEuro(single.low)
                    ? { level: 'ok', title: 'Prezzo visto da te', text: 'È la più bassa in vendita, non un prezzo già venduto.' }
                    : { level: 'weak', title: 'Prezzo da vedere', text: 'Cercala su Cardmarket e scrivi il numero.' }
                }
              />
              <section className="card-box">{lowField(single)}</section>
            </>
          )}
          {single && why === 'tieni' && knownOf(single) == null && <section className="card-box">{valField(single)}</section>}

          <section className="card-box deal-offer">
            <label className="field">
              <span>Prezzo richiesto (€)</span>
              <input inputMode="decimal" autoComplete="off" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="0,00" />
            </label>
            <Chips
              label="Dove la compri"
              now={where}
              onPick={(w) => {
                setWhere(w)
                setShip(SHIP[w])
              }}
              xs={WHERE}
            />
            {where !== 'fiera' && (
              <label className="field">
                <span>Spedizione (€)</span>
                <input inputMode="decimal" autoComplete="off" value={ship} onChange={(e) => setShip(e.target.value)} placeholder="0,00" />
              </label>
            )}
            {where === 'vinted' && <p className="muted small">Protezione acquisti già contata: 5% + 0,70 €. Controlla quella che Vinted mostra al pagamento.</p>}
          </section>

          {single?.rec && single.sel && (
            <section className="card-box">
              <h2 className="box-title">Quale copia è</h2>
              <CopyPick card={single.rec} sel={single.sel} onChange={(s) => setSel(single.id, s)} />
            </section>
          )}
          {single && why === 'tieni' && knownOf(single) != null && <section className="card-box">{valField(single)}</section>}
        </>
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
