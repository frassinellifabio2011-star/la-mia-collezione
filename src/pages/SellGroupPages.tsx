// Vendita in corso (dentro Vendi): scegli le carte, prezzi e minimi, annuncio da copiare, «Mi offrono…»
import { Check, ChevronLeft, ClipboardCopy, Minus, Plus, Search, X } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ask, askText } from '../components/Ask'
import { CardImage } from '../components/CardImage'
import { Sheet } from '../components/Sheet'
import { db, type Variant } from '../db'
import { readEuro } from '../lib/flipCore'
import { deckLocks, spareOf } from '../lib/myDecks'
import { useSeenVersion } from '../lib/seen'
import {
  adText,
  adTitle,
  clashes,
  closeGroup,
  describe,
  editGroup,
  getGroup,
  groupName,
  haveOf,
  itemOf,
  judge,
  loadGroups,
  LOT_DISC,
  myCopies,
  newId,
  photoList,
  pieces,
  reply,
  saveGroup,
  startPrice,
  totals,
  unclear,
  withMin,
  withPrice,
  type GroupItem,
  type Mine,
  type SellGroup,
} from '../lib/sellGroups'
import { haptic, showToast } from '../lib/toast'
import { CONDS, euro, LANGS, lotValue, priceFor } from '../lib/value'

const SHOW = 60
const text = (n?: number) => (n == null ? '' : n.toFixed(2).replace('.', ','))
const idOf = (m: Mine) => `${m.card.key}#${m.copy.id}`
const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

function Head({ title, to, meta }: { title: ReactNode; to: string; meta?: string }) {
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

/** Campo in euro: salva quando esci o premi Invio, e torna indietro se non si capisce */
function Euro({ label, value, onSave }: { label: string; value?: number; onSave: (n?: number) => void }) {
  const [s, setS] = useState(text(value))
  useEffect(() => setS(text(value)), [value])
  const done = () => {
    if (!s.trim()) return onSave(undefined)
    const n = readEuro(s)
    if (n == null) return setS(text(value))
    if (n !== value) onSave(n)
    setS(text(n))
  }
  return <input inputMode="decimal" aria-label={label} value={s} placeholder="0,00" onChange={(e) => setS(e.target.value)} onBlur={done} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
}

async function copy(what: string, t: string) {
  try {
    await navigator.clipboard.writeText(t)
    haptic()
    showToast(`${what} copiato`.replace('Risposta copiato', 'Risposta copiata'))
  } catch {
    showToast('Non riesco a copiare: tieni premuto sul testo', { tone: 'error' })
  }
}

// ---------- in cima a Vendi ----------
const since = (at: number) => {
  const d = Math.floor((new Date().setHours(12, 0, 0, 0) - new Date(at).setHours(12, 0, 0, 0)) / 86400000 + 0.5)
  return d <= 0 ? 'da oggi' : d === 1 ? 'da ieri' : `da ${d} giorni`
}
export function SellGroups() {
  const data = useLiveQuery(async () => {
    const groups = await loadGroups()
    return { groups, have: await haveOf(groups) }
  })
  const n = data?.groups.reduce((a, g) => a + pieces(g.items), 0) ?? 0
  return (
    <section className="pg-sec sg-top" aria-label="In vendita">
      <div className="pg-sec-h">
        <h2>In vendita</h2>
        {n > 0 && (
          <span>
            {data!.groups.length === 1 ? '1 gruppo' : `${data!.groups.length} gruppi`}, {n === 1 ? '1 articolo' : `${n} articoli`}
          </span>
        )}
      </div>
      {data && !data.groups.length && <p className="muted small">Metti insieme le carte che vendi: l’app prepara l’annuncio e ti dice se accettare un’offerta.</p>}
      {data?.groups.map((g) => {
        const t = totals(g.items, g.disc)
        const bad = clashes(g, data.groups, data.have)[0]
        const who = bad && g.items.find((x) => x.id === bad.item)?.name
        return (
          <Link key={g.id} to={`/vendi/gruppo/${g.id}`} className="sg-card">
            <span>
              <b>{groupName(g)}</b>
              <small>
                {t.n === 1 ? '1 articolo' : `${t.n} articoli`} · {since(g.at)}
              </small>
              {bad && <small className="sg-warn">{bad.kind === 'doppia' ? `${who} è anche in «${bad.other}»` : `${who} non è più nella collezione`}</small>}
            </span>
            <span className="sell-num">
              <b className="num">{t.noPrice.length === g.items.length ? '—' : euro(t.full)}</b>
              <small className="num">{t.noMin.length ? 'manca un minimo' : `minimo ${euro(t.min)}`}</small>
            </span>
          </Link>
        )
      })}
      <Link to="/vendi/nuovo" className="btn">
        <Plus />
        Metti in vendita
      </Link>
    </section>
  )
}

// ---------- scegli le carte ----------
export function SellPickPage() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const into = params.get('in') ?? undefined
  const carta = params.get('carta') // dalla scheda di una carta: la trovi già scelta
  const v = useSeenVersion()
  const data = useLiveQuery(async () => {
    const [mine, locks, groups] = [await myCopies(), await deckLocks(), await loadGroups()]
    const spare = new Set(mine.filter((m) => spareOf(m.owned.total, locks.get(m.card.key)) > 0 && !m.owned.keep).map((m) => m.card.key))
    return { mine, spare, groups }
  }, [v])
  const [q, setQ] = useState('')
  const [only, setOnly] = useState(false)
  const [sel, setSel] = useState<Map<string, GroupItem>>(new Map())
  const [free, setFree] = useState<GroupItem[]>([])
  const [writing, setWriting] = useState(false)
  const first = useRef(false)
  useEffect(() => {
    if (first.current || !carta || !data) return
    first.current = true
    const same = data.mine.filter((m) => m.card.key === carta)
    if (!same.length) return
    setQ(`${same[0].card.name} ${same[0].card.num}`)
    // più tipi di copia, o già in un gruppo: scegli tu quale
    if (same.length === 1 && !where(same[0])) setSel(new Map([[idOf(same[0]), itemOf(same[0])]]))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, carta])
  const words = plain(q).split(/\s+/).filter(Boolean)
  const list = useMemo(
    () =>
      (data?.mine ?? []).filter((m) => {
        if (only && !data!.spare.has(m.card.key)) return false
        const hay = plain(`${m.card.name} ${m.card.num} ${m.set?.name ?? ''}`)
        return words.every((w) => hay.includes(w))
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data, only, q],
  )
  // dove si trova già quella copia
  const where = (m: Mine) => {
    const same = (x: GroupItem) => x.k === m.card.key && x.copy === m.copy.id
    const g = data?.groups.find((g) => g.items.some(same))
    if (!g) return undefined
    const used = data!.groups.flatMap((x) => x.items).filter(same).reduce((a, x) => a + x.n, 0)
    return { name: groupName(g), here: g.id === into, all: used >= m.copy.n }
  }
  const n = sel.size + free.length
  const go = async () => {
    const items = [...sel.values(), ...free]
    if (!items.length) return
    haptic(20)
    if (into) {
      await editGroup(into, (g) => ({ ...g, items: [...g.items, ...items] }))
      return navigate(`/vendi/gruppo/${into}`, { replace: true })
    }
    const g: SellGroup = { id: newId(), at: Date.now(), items }
    await saveGroup(g)
    navigate(`/vendi/gruppo/${g.id}`, { replace: true })
  }
  return (
    <div className="page-pad narrow-page sg-page">
      <Head title="Cosa vendi?" to={into ? `/vendi/gruppo/${into}` : '/vendi'} />
      <label className="sg-search">
        <Search aria-hidden="true" />
        <input type="search" aria-label="Cerca tra le tue carte" placeholder="Cerca tra le tue carte" value={q} onChange={(e) => setQ(e.target.value)} />
      </label>
      <div className="sg-chips" role="radiogroup" aria-label="Quali carte">
        <button role="radio" aria-checked={!only} className={`chip ${only ? '' : 'active'}`} onClick={() => setOnly(false)}>
          Tutte le tue carte
        </button>
        <button role="radio" aria-checked={only} className={`chip ${only ? 'active' : ''}`} onClick={() => setOnly(true)}>
          Doppie
        </button>
      </div>
      <div className="sg-list">
        {free.map((x) => (
          <button key={x.id} className="sg-pick" aria-pressed="true" onClick={() => setFree(free.filter((y) => y !== x))}>
            <i className="on">
              <Check aria-hidden="true" />
            </i>
            <span>
              <b>{x.name}</b>
              <small>scritto da te</small>
            </span>
            <b className="num">{euro(x.price)}</b>
          </button>
        ))}
        {list.slice(0, SHOW).map((m) => {
          const id = idOf(m)
          const on = sel.has(id)
          const w = where(m)
          const it = itemOf(m)
          return (
            <button
              key={id}
              className="sg-pick"
              aria-pressed={on}
              disabled={w?.here}
              onClick={() => {
                const next = new Map(sel)
                if (on) next.delete(id)
                else next.set(id, it)
                setSel(next)
              }}
            >
              <i className={on || w?.here ? 'on' : ''}>{(on || w?.here) && <Check aria-hidden="true" />}</i>
              <CardImage card={m.card} className="thumb" />
              <span>
                <b>{m.card.name}</b>
                <small>{describe(it)}</small>
                {!m.copy.c && !m.copy.grade && <small>condizione da scegliere</small>}
                {m.copy.n > 1 && <small>ne hai {m.copy.n}</small>}
                {w && <small className="sg-warn">{w.here ? 'Già in questo gruppo' : w.all ? `Già in «${w.name}»: attento a non prometterla due volte` : `Una è già in «${w.name}»`}</small>}
              </span>
              <b className="num">{euro(it.price)}</b>
            </button>
          )
        })}
        {data && !list.length && <p className="muted">{q ? 'Nessuna tua carta con questo nome.' : only ? 'Nessuna doppia, per ora.' : 'La collezione è vuota.'}</p>}
        {list.length > SHOW && <p className="muted small">Ne vedi {SHOW} su {list.length}: cerca il nome per trovare le altre.</p>}
      </div>
      <div className="seen-tip sg-free">
        <p>
          <b>Non è nel catalogo?</b> Una carta Disney, un libro: scrivi tu il nome e il prezzo.
        </p>
        <button className="btn ghost" onClick={() => setWriting(true)}>
          <Plus />
          Scrivi un articolo
        </button>
      </div>
      {n > 0 && (
        <div className="sg-bar">
          <button className="btn" onClick={() => void go()}>
            {into ? 'Aggiungi' : 'Continua con'} {n === 1 ? '1 articolo' : `${n} articoli`}
          </button>
        </div>
      )}
      {writing && <FreeSheet onClose={() => setWriting(false)} onAdd={(x) => setFree((f) => [...f, x])} />}
    </div>
  )
}

function FreeSheet({ onClose, onAdd }: { onClose: () => void; onAdd: (x: GroupItem) => void }) {
  const [name, setName] = useState('')
  const [sub, setSub] = useState('')
  const [price, setPrice] = useState('')
  const p = readEuro(price)
  return (
    <Sheet label="Scrivi un articolo" onClose={onClose}>
      {(close) => (
        <form
          className="seen-form"
          onSubmit={(e) => {
            e.preventDefault()
            if (!name.trim() || !p) return
            onAdd(withPrice({ id: newId(), name: name.trim(), sub: sub.trim() || undefined, n: 1 }, p))
            close()
          }}
        >
          <h2>Scrivi un articolo</h2>
          <label className="field">
            <span>Nome</span>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Stitch" />
          </label>
          <label className="field">
            <span>Che cos’è (se vuoi)</span>
            <input value={sub} onChange={(e) => setSub(e.target.value)} placeholder="carta Disney, come nuova" />
          </label>
          <label className="field">
            <span>Prezzo (€)</span>
            <input inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="3,00" />
          </label>
          <button className="btn" disabled={!name.trim() || !p}>
            <Check />
            Aggiungi
          </button>
        </form>
      )}
    </Sheet>
  )
}

/** Il gruppo dell'indirizzo; null = non c'è più */
function useGroup() {
  const { id = '' } = useParams()
  return useLiveQuery(async () => (await getGroup(id)) ?? null, [id])
}
const Gone = () => (
  <div className="page-pad narrow-page sg-page">
    <Head title="Gruppo chiuso" to="/vendi" />
    <p className="muted">Questo gruppo non è più in vendita.</p>
  </div>
)

// ---------- prezzi e minimi ----------
export function SellGroupPage() {
  const g = useGroup()
  const navigate = useNavigate()
  const info = useLiveQuery(async () => {
    const groups = await loadGroups()
    return { groups, have: await haveOf(groups) }
  })
  if (g === null) return <Gone />
  if (!g) return <div className="page-pad" />
  const t = totals(g.items, g.disc)
  const disc = g.disc ?? LOT_DISC
  const bad = info ? clashes(g, info.groups, info.have) : []
  const change = (id: string, fn: (x: GroupItem) => GroupItem) => editGroup(g.id, (o) => ({ ...o, items: o.items.map((x) => (x.id === id ? fn(x) : x)) }))
  const rename = async () => {
    const s = await askText({ title: 'Come si chiama questo gruppo?', text: 'Il nome lo vedi solo tu.', initial: groupName(g), ok: 'Salva' })
    if (s != null) await editGroup(g.id, (o) => ({ ...o, name: s.trim() || undefined }))
  }
  const setDisc = async () => {
    const s = await askText({ title: 'Sconto lotto (%)', text: 'Quello che Vinted toglie da solo a chi compra più cose. Se non lo usi scrivi 0.', initial: String(disc), ok: 'Salva' })
    if (s == null) return
    const n = Number(s.replace(',', '.').replace('%', ''))
    if (s.trim() && n >= 0 && n < 100) await editGroup(g.id, (o) => ({ ...o, disc: n }))
    else showToast('Scrivi un numero da 0 a 99', { tone: 'error' })
  }
  const remove = async (x: GroupItem) => {
    await editGroup(g.id, (o) => ({ ...o, items: o.items.filter((y) => y.id !== x.id) }))
    showToast(`${x.name}: tolto dal gruppo`, { undo: () => void editGroup(g.id, (o) => ({ ...o, items: [...o.items, x] })) })
  }
  /** Lingua o condizione che mancavano: il prezzo si rifà, se non l'hai cambiato tu */
  const complete = async (x: GroupItem, part: { l?: string; c?: string }) => {
    const card = await db.cards.get(x.k!)
    const price = (l?: string, c?: string) => card && startPrice(lotValue(card, { id: '', variant: x.v as Variant, n: 1, lang: l, cond: c, firstEd: /1ª edizione/i.test(x.extra ?? '') }) ?? priceFor(card, x.v as Variant, l))
    await change(x.id, (o) => {
      const next = { ...o, ...part }
      return o.price === price(o.l, o.c) ? withPrice(next, price(next.l, next.c)) : next
    })
  }
  const close = async () => {
    if (!(await ask({ title: 'Chiudere il gruppo?', text: 'Prezzi e minimi si cancellano. Le carte restano nella tua collezione.', ok: 'Chiudi il gruppo', danger: true }))) return
    await closeGroup(g.id)
    showToast('Gruppo chiuso', { undo: () => void saveGroup(g) })
    navigate('/vendi', { replace: true })
  }
  const vague = new Set(unclear(g.items).map((x) => x.id))
  return (
    <div className="page-pad narrow-page sg-page">
      <Head title={groupName(g)} to="/vendi" />
      <p className="muted">Il minimo parte dall’80% del prezzo. Cambialo dove vuoi: chi compra non lo vede.</p>
      <div className="sg-items">
        {g.items.map((x) => {
          const b = bad.find((y) => y.item === x.id)
          const max = x.k ? (info?.have(x.k, x.copy ?? '') ?? 1) : 99
          return (
            <section key={x.id} className="sg-item" aria-label={x.name}>
              <div className="sg-item-h">
                <span>
                  <b>{x.name}</b>
                  <small>{x.k ? describe(x) : [x.sub, 'scritto da te'].filter(Boolean).join(' · ')}</small>
                </span>
                {(max > 1 || x.n > 1) && (
                  <span className="sg-n">
                    <button onClick={() => change(x.id, (o) => ({ ...o, n: Math.max(1, o.n - 1) }))} disabled={x.n <= 1} aria-label={`Una copia in meno di ${x.name}`}>
                      <Minus />
                    </button>
                    <b className="num">{x.n}</b>
                    <button onClick={() => change(x.id, (o) => ({ ...o, n: o.n + 1 }))} disabled={x.n >= max} aria-label={`Una copia in più di ${x.name}`}>
                      <Plus />
                    </button>
                  </span>
                )}
                <button className="sg-x" onClick={() => void remove(x)} aria-label={`Togli ${x.name} dal gruppo`}>
                  <X />
                </button>
              </div>
              {b && <p className="sg-warn">{b.kind === 'doppia' ? `È anche in «${b.other}»: non prometterla due volte.` : 'Questa copia non è più nella collezione: l’hai venduta o ne hai cambiato i dettagli.'}</p>}
              {vague.has(x.id) && (
                <div className="sg-two">
                  {!x.l && (
                    <label className="field">
                      <span>Lingua</span>
                      <select value="" onChange={(e) => void complete(x, { l: e.target.value })}>
                        <option value="">Scegli</option>
                        {LANGS.map((l) => (
                          <option key={l}>{l}</option>
                        ))}
                      </select>
                    </label>
                  )}
                  {!x.c && !x.extra && (
                    <label className="field">
                      <span>Condizione</span>
                      <select value="" onChange={(e) => void complete(x, { c: e.target.value })}>
                        <option value="">Scegli</option>
                        {CONDS.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>
              )}
              <div className="sg-two">
                <label className="field">
                  <span>Prezzo €{x.n > 1 ? ' (l’una)' : ''}</span>
                  <Euro label={`Prezzo di ${x.name}`} value={x.price} onSave={(p) => void change(x.id, (o) => withPrice(o, p))} />
                </label>
                <label className="field">
                  <span>Minimo €{x.n > 1 ? ' (l’una)' : ''}</span>
                  <Euro label={`Minimo di ${x.name}`} value={x.min} onSave={(m) => void change(x.id, (o) => withMin(o, m))} />
                </label>
              </div>
            </section>
          )
        })}
      </div>
      <Link to={`/vendi/nuovo?in=${g.id}`} className="btn ghost">
        <Plus />
        Aggiungi articoli
      </Link>
      <div className="buy-box sg-sum">
        <div>
          <span>Tutto insieme</span>
          <b className="num">{euro(t.full)}</b>
        </div>
        {t.n > 1 && (
          <button onClick={() => void setDisc()}>
            <span>
              Con lo sconto lotto di Vinted, <u>{String(disc).replace('.', ',')}%</u>
            </span>
            <b className="num">{euro(t.shown)}</b>
          </button>
        )}
        <div>
          <span>Il tuo minimo</span>
          <b className="num">{euro(t.min)}</b>
        </div>
        {t.noPrice.length > 0 && <p className="sg-warn">Manca il prezzo di {t.noPrice.map((x) => x.name).join(', ')}: non è nel totale.</p>}
        {!t.noPrice.length && t.shown < t.min && <p className="sg-warn">Con lo sconto lotto il prezzo scende sotto il tuo minimo: alza i prezzi o togli lo sconto.</p>}
      </div>
      {g.items.length > 0 && (
        <div className="sg-two">
          <Link to={`/vendi/gruppo/${g.id}/annuncio`} className="btn ghost">
            Annuncio
          </Link>
          <Link to={`/vendi/gruppo/${g.id}/offerta`} className="btn">
            Mi offrono…
          </Link>
        </div>
      )}
      {g.items.length > 0 && (
        <Link to={`/vendi/gruppo/${g.id}/venduta`} className="btn gold">
          <Check />
          Venduta
        </Link>
      )}
      <div className="sg-links">
        <button className="link-btn" onClick={() => void rename()}>
          Cambia nome
        </button>
        <button className="link-btn" onClick={() => void close()}>
          Chiudi il gruppo
        </button>
      </div>
      <p className="muted small sg-foot">Le carte restano nella tua collezione finché non premi «Venduta».</p>
    </div>
  )
}

// ---------- annuncio ----------
export function SellAdPage() {
  const g = useGroup()
  const [one, setOne] = useState<string>()
  if (g === null) return <Gone />
  if (!g) return <div className="page-pad" />
  const items = one ? g.items.filter((x) => x.id === one) : g.items
  const vague = unclear(items)
  const title = adTitle(items)
  const body = adText(items)
  return (
    <div className="page-pad narrow-page sg-page">
      <Head title="Annuncio" to={`/vendi/gruppo/${g.id}`} />
      {g.items.length > 1 && (
        <div className="sg-chips" role="radiogroup" aria-label="Per cosa">
          <button role="radio" aria-checked={!one} className={`chip ${one ? '' : 'active'}`} onClick={() => setOne(undefined)}>
            Tutto insieme
          </button>
          {g.items.map((x) => (
            <button key={x.id} role="radio" aria-checked={one === x.id} className={`chip ${one === x.id ? 'active' : ''}`} onClick={() => setOne(x.id)}>
              {x.name}
            </button>
          ))}
        </div>
      )}
      {vague.length > 0 && (
        <p className="lang-warn">
          <b>Manca qualcosa</b>
          Non so lingua o condizione di {vague.map((x) => x.name).join(', ')}. <Link to={`/vendi/gruppo/${g.id}`}>Scrivile nel gruppo</Link>: chi compra le chiede sempre.
        </p>
      )}
      <section className="buy-box sg-ad">
        <small className="muted">Titolo</small>
        <b>{title}</b>
        <button className="btn ghost" onClick={() => void copy('Titolo', title)}>
          <ClipboardCopy />
          Copia il titolo
        </button>
      </section>
      <section className="buy-box sg-ad">
        <small className="muted">Testo</small>
        <p className="sg-text">{body}</p>
        <button className="btn" onClick={() => void copy('Testo', body)}>
          <ClipboardCopy />
          Copia il testo
        </button>
      </section>
      <section className="seen-tip sg-photos">
        <b>Foto da fare</b>
        <ol>
          {photoList(items).map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ol>
      </section>
      <p className="muted small">Il minimo non compare mai nell’annuncio. Su Vinted lo incolli tu.</p>
    </div>
  )
}

// ---------- mi offrono ----------
export function SellOfferPage() {
  const g = useGroup()
  const [s, setS] = useState('')
  const [off, setOff] = useState<Set<string>>(new Set())
  if (g === null) return <Gone />
  if (!g) return <div className="page-pad" />
  const items = g.items.filter((x) => !off.has(x.id))
  const offer = readEuro(s)
  const j = judge(items, offer, g.disc)
  const n = pieces(items)
  const answer = j && j.verdict !== 'manca' ? reply(j, n) : ''
  return (
    <div className="page-pad narrow-page sg-page">
      <Head title="Mi offrono…" to={`/vendi/gruppo/${g.id}`} meta={groupName(g)} />
      <label className="field seen-price sg-offer">
        <span>Quanto ti offrono (€)</span>
        <input inputMode="decimal" value={s} placeholder="0,00" onChange={(e) => setS(e.target.value.replace(/[^\d.,]/g, ''))} />
      </label>
      <div className="sg-list">
        <b>Per quali articoli</b>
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
              </span>
              <small className={x.min == null ? 'sg-warn' : ''}>{x.min == null ? 'manca il minimo' : `minimo ${euro(Math.round(x.min * x.n * 100) / 100)}`}</small>
            </button>
          )
        })}
      </div>
      <div aria-live="polite">
        {!j ? (
          <p className="seen-tip">Scrivi l’offerta e scegli almeno un articolo.</p>
        ) : (
          <div className={`sg-verdict ${j.verdict}`}>
            <b>{j.verdict === 'accetta' ? 'Accetta' : j.verdict === 'rilancia' ? `Rilancia a ${euro(j.counter)}` : j.verdict === 'rifiuta' ? 'Rifiuta' : 'Non lo so'}</b>
            <p>
              {j.verdict === 'accetta' && `${euro(offer)} copre il tuo minimo di ${euro(j.t.min)}.`}
              {j.verdict === 'rilancia' &&
                `${j.short === 0.01 ? 'Manca' : 'Mancano'} ${euro(j.short)} al tuo minimo di ${euro(j.t.min)}. ${j.counter! > j.t.min ? `La cifra è a metà tra il minimo e i ${euro(j.t.shown)} che vede chi compra.` : 'Più giù non scendere.'}`}
              {j.verdict === 'rifiuta' && `È troppo lontana dal tuo minimo di ${euro(j.t.min)}: mancano ${euro(j.short)}.`}
              {j.verdict === 'manca' && (
                <>
                  Manca il minimo di {j.t.noMin.map((x) => x.name).join(', ')}. <Link to={`/vendi/gruppo/${g.id}`}>Scrivilo nel gruppo</Link> e te lo dico.
                </>
              )}
            </p>
          </div>
        )}
      </div>
      {answer && (
        <section className="buy-box sg-ad">
          <small className="muted">Risposta pronta</small>
          <p className="sg-text">{answer}</p>
          <button className="btn" onClick={() => void copy('Risposta', answer)}>
            <ClipboardCopy />
            Copia la risposta
          </button>
        </section>
      )}
      {j && (
        <Link to={`/vendi/gruppo/${g.id}/venduta?euro=${encodeURIComponent(s)}&senza=${[...off].join(',')}`} className="btn ghost">
          <Check />
          Venduta a {euro(offer)}
        </Link>
      )}
    </div>
  )
}
