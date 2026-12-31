// Valore › Prova una strategia: /strategie (elenco), /strategie/nuova e /strategie/:id
// Le viste (?vista=): componi, esito, carte, oggi. Disegni approvati il 15/12/2026.
import { useLiveQuery } from 'dexie-react-hooks'
import { CalendarClock, ChevronRight, FlaskConical, ShoppingBag, Tags, Trash2, TrendingUp } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ask } from '../components/Ask'
import { CardSheet } from '../components/CardSheet'
import { Chips } from '../components/Chips'
import { PageHead } from '../components/SectionNav'
import { ensureCard } from '../lib/deals'
import { listStrategies, priceNow, removeStrategy, saveStrategy, strategyData, type StratData } from '../lib/strategy'
import { backtest, EXAMPLES, HOLDS, holdText, rivals, stratParts, stratTitle, turns, WAITS, WHAT, whatLabel, whenText, type Bought, type Outcome, type Strategy, type Turn } from '../lib/strategyCore'
import { showToast } from '../lib/toast'
import { tgLinkedHere } from '../lib/telegram'
import { euro } from '../lib/value'

const BASE: Omit<Strategy, 'what' | 'min' | 'hold'> = { id: '', at: 0, fee: 5, stake: 100 }
const pc = (g: number) => `${g > 0.004 ? '+' : g < -0.004 ? '−' : ''}${Math.abs(Math.round(g * 100))}%`
const tone = (g: number) => (g > 0.004 ? 'up' : g < -0.004 ? 'down' : '')
const day = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('it-IT', { day: 'numeric', month: 'long' })
const few = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

export function StrategyPage() {
  const { id } = useParams()
  return id ? <One key={id} id={id} /> : <List />
}

function List() {
  const nav = useNavigate()
  const list = useLiveQuery(() => listStrategies(), [])
  const Icons = [CalendarClock, ShoppingBag, Tags, TrendingUp]
  return (
    <div className="page-pad narrow-page rule-page">
      <PageHead section="valore" title="Prova una strategia" meta="come sarebbe andata davvero" />
      <p className="muted">Descrivi un modo di comprare. L’app lo prova su tutti i set usciti da gennaio 2024, con i prezzi veri di ogni settimana.</p>
      <button className="btn goal-new" onClick={() => nav('/strategie/nuova')}>
        Componi la tua
      </button>
      <h2 className="rule-h2">Parti da un’idea</h2>
      <div className="lp">
        {EXAMPLES.map((e, i) => {
          const Icon = Icons[i]
          return (
            <button key={e.title} className="lp-row" onClick={() => nav(`/strategie/nuova?es=${i}`)}>
              <Icon />
              <span className="lp-t">
                <b>{e.title}</b>
                <small>{e.sub}</small>
              </span>
              <ChevronRight />
            </button>
          )
        })}
      </div>
      {!!list?.length && (
        <>
          <h2 className="rule-h2">
            Le tue prove <span>{list.length}</span>
          </h2>
          <div className="lp">
            {list.map((s) => (
              <button key={s.id} className="lp-row" onClick={() => nav(`/strategie/${s.id}?vista=esito`)}>
                <FlaskConical />
                <span className="lp-t">
                  <b>{stratTitle(s)}</b>
                  <small>
                    {holdText(s)}
                    {s.res ? ` · ${few(s.res.cards, 'carta', 'carte')} in ${s.res.sets} set` : ''}
                    {s.watch ? ' · ti avviso' : ''}
                  </small>
                </span>
                {s.res && s.res.sets > 0 && <b className={`num rule-ch ${tone(s.res.g)}`}>{pc(s.res.g)}</b>}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  )
}

type Slot = 'what' | 'price' | 'when' | 'hold'
function One({ id }: { id: string }) {
  const nav = useNavigate()
  const [params, setParams] = useSearchParams()
  const isNew = id === 'nuova'
  const [s, setS] = useState<Strategy | null | undefined>(() => (isNew ? { ...BASE, ...(EXAMPLES[Number(params.get('es') ?? 0)] ?? EXAMPLES[0]).s } : undefined))
  const [d, setD] = useState<StratData | null>()
  useEffect(() => {
    if (!isNew) void listStrategies().then((l) => setS(l.find((x) => x.id === id) ?? null))
  }, [id, isNew])
  useEffect(() => {
    void strategyData()
      .catch(() => undefined)
      .then((x) => setD(x ?? null))
  }, [])
  const view = params.get('vista') ?? 'componi'
  useEffect(() => window.scrollTo(0, 0), [view])
  const out = useMemo(() => (s && d && s.min >= 0 ? backtest(s, d.hists, d.rel, d.rate) : undefined), [s, d])

  if (s === undefined) return null
  if (s === null)
    return (
      <div className="page-pad narrow-page">
        <PageHead section="valore" title="Strategia" />
        <p className="muted">Questa strategia non c’è più.</p>
      </div>
    )
  const go = (v: string) => setParams({ vista: v })
  const run = async () => {
    const v = await saveStrategy({ ...s, res: out && { g: out.g, sets: out.sets.length, cards: out.cards.length } })
    if (isNew) nav(`/strategie/${v.id}?vista=esito`, { replace: true })
    else {
      setS(v)
      go('esito')
    }
  }
  const set = async (x: Partial<Strategy>) => setS(await saveStrategy({ ...s, ...x }))
  const remove = async () => {
    if (!(await ask({ title: 'Togliere la strategia?', text: stratTitle(s), ok: 'Togli', danger: true }))) return
    await removeStrategy(s.id)
    nav('/strategie', { replace: true })
  }

  if (view === 'componi' || isNew)
    return (
      <div className="page-pad narrow-page rule-page">
        <PageHead section="valore" title="La tua strategia" meta="tocca le parole evidenziate per cambiarle">
          {!isNew && (
            <button className="pg-back" onClick={remove} aria-label="Togli la strategia" title="Togli la strategia">
              <Trash2 />
            </button>
          )}
        </PageHead>
        <Composer s={s} up={(x) => setS({ ...s, ...x })} />
        <section className="buy-box strat-in">
          <b>Cosa entra nella prova</b>
          <p aria-live="polite">
            {d === undefined
              ? 'Scarico i prezzi di ogni settimana…'
              : !d
                ? 'Non riesco a leggere i prezzi passati: serve internet.'
                : !out?.cards.length
                  ? 'Nessuna carta: prova ad abbassare il prezzo o a cambiare tipo di carte.'
                  : `${few(out.cards.length, 'carta', 'carte')} di ${out.sets.length} set. ${out.early ? `${few(out.early, 'set uscito da poco resta', 'set usciti da poco restano')} fuori: non si sa ancora com’è finita.` : ''}`}
          </p>
        </section>
        <button className="btn goal-new" disabled={!out?.cards.length} onClick={run}>
          Prova sul passato
        </button>
      </div>
    )
  if (!d || !out)
    return (
      <div className="page-pad narrow-page rule-page">
        <PageHead section="valore" title="Com’è andata" meta={stratTitle(s)} />
        <p className="muted">{d === null ? 'Non riesco a leggere i prezzi passati: serve internet.' : 'Scarico i prezzi di ogni settimana…'}</p>
      </div>
    )
  if (view === 'carte' || view === 'oggi') return <Cards s={s} d={d} out={out} today={view === 'oggi'} onSet={set} onBack={() => go('esito')} />
  return <Result s={s} d={d} out={out} onCards={() => go('carte')} onEdit={() => go('componi')} />
}

function Composer({ s, up }: { s: Strategy; up: (x: Partial<Strategy>) => void }) {
  const [slot, setSlot] = useState<Slot>()
  const num = (v: string) => Math.max(0, Number(v.replace(',', '.')) || 0)
  return (
    <>
      <section className="buy-box rule-sentence" aria-label="La tua strategia">
        {stratParts(s).map((p, i) =>
          p.k ? (
            <button key={i} className={`rule-slot ${slot === p.k ? 'on' : ''}`} aria-expanded={slot === p.k} onClick={() => setSlot(slot === p.k ? undefined : p.k)}>
              {p.t}
            </button>
          ) : (
            <span key={i}>{p.t}</span>
          ),
        )}
      </section>
      {slot && (
        <section className="buy-box rule-panel">
          {slot === 'what' && <Chips label="Quali carte" list={WHAT} value={s.what} onPick={(what) => up({ what })} />}
          {slot === 'price' && (
            <div className="strat-two">
              <label className="field">
                <span>Almeno (€)</span>
                <input type="text" inputMode="decimal" defaultValue={String(s.min).replace('.', ',')} onChange={(e) => up({ min: num(e.target.value) })} />
              </label>
              <label className="field">
                <span>Al massimo (€)</span>
                <input type="text" inputMode="decimal" placeholder="senza limite" defaultValue={s.max ? String(s.max).replace('.', ',') : ''} onChange={(e) => up({ max: num(e.target.value) || undefined })} />
              </label>
            </div>
          )}
          {slot === 'when' && (
            <>
              <small className="muted">Dopo l’uscita del set</small>
              <Chips label="Dopo l’uscita" list={WAITS} value={s.drop ? undefined : s.wait} onPick={(wait) => up({ wait, drop: undefined })} />
              <small className="muted">Oppure appena la carta cala dal primo prezzo (entro sei mesi)</small>
              <Chips label="Dopo un calo" list={[20, 30, 40, 50].map((x) => [x, `−${x}%`] as [number, string])} value={s.drop} onPick={(drop) => up({ drop, wait: undefined })} />
            </>
          )}
          {slot === 'hold' && <Chips label="Quanto le tengo" list={HOLDS} value={s.hold} onPick={(hold) => up({ hold })} />}
        </section>
      )}
      <h2 className="rule-h2">Dove le vendo</h2>
      <Chips label="Dove le vendo" list={[[5, 'Cardmarket, 5%'], [0, 'A mano, senza costi']]} value={s.fee} onPick={(fee) => up({ fee: fee as 0 | 5 })} />
      <h2 className="rule-h2">Quanto metto per ogni set</h2>
      <Chips label="Quanto metto" list={[50, 100, 200].map((x) => [x, `${x} €`] as [number, string])} value={s.stake} onPick={(stake) => up({ stake })} />
    </>
  )
}

const round = (n: number) => (n >= 1000 ? Math.round(n / 10) * 10 : Math.round(n)).toLocaleString('it-IT')
function Result({ s, d, out, onCards, onEdit }: { s: Strategy; d: StratData; out: Outcome; onCards: () => void; onEdit: () => void }) {
  // stessi set per tutti, così il confronto è alla pari
  const others = useMemo(() => {
    const same = new Set(out.sets.map((x) => x.set))
    return rivals(s)
      .map((r) => ({ r, o: backtest(r, d.hists, d.rel, d.rate, same) }))
      .filter((x) => x.o.sets.length)
  }, [s, d, out])
  const top = Math.max(0.1, ...out.sets.map((x) => Math.abs(x.g)))
  const neg = Math.max(0, ...out.sets.map((x) => -x.g))
  return (
    <div className="page-pad narrow-page rule-page">
      <PageHead section="valore" title="Com’è andata" meta={`${stratTitle(s)}, ${holdText(s)}`} />
      {!out.sets.length ? (
        <p className="muted">Nessuna carta rientra in questa strategia.</p>
      ) : (
        <>
          <section className="acq-hero rule-try">
            <small>{out.sets.length === 1 ? `${s.stake} € su un solo set` : `${s.stake} € per ognuno dei ${out.sets.length} set`}</small>
            <div className="rule-n strat-n">
              {round(out.spent)} € → circa {round(out.back)} €
            </div>
            <p>
              In guadagno {out.win} set su {out.sets.length}
              {s.fee ? ', tolte le commissioni' : ''}. Spedizioni escluse.
            </p>
            <ul className="strat-bars">
              {out.sets.map((x) => (
                <li key={x.set}>
                  <span>{d.names[x.set] ?? x.set}</span>
                  <i aria-hidden="true">
                    <em className={x.g > 0 ? 'up' : 'down'} style={{ left: `${((x.g > 0 ? neg : neg + x.g) / (top + neg)) * 100}%`, width: `${Math.max(0.6, (Math.abs(x.g) / (top + neg)) * 100)}%` }} />
                  </i>
                  <b className="num">{pc(x.g)}</b>
                </li>
              ))}
            </ul>
          </section>
          <h2 className="rule-h2">
            Contro le altre strade <span>prima dei costi</span>
          </h2>
          <div className="lp">
            <Line t="La tua" sub={`${whenText(s)}, ${holdText(s)}`} g={out.g} />
            {others.map(({ r, o }) => (
              <Line key={`${r.what}${r.wait}${r.drop}`} t={r.what === s.what ? `Stesse carte, ${whenText(r)}` : `${whatLabel(r.what)}, ${whenText(r)}`} sub={`${few(o.cards.length, 'carta', 'carte')} in ${o.sets.length} set`} g={o.g} />
            ))}
          </div>
          <section className="buy-box">
            <p>
              <b>Attento:</b> {out.sets.length < 20 ? `${out.sets.length === 1 ? 'un solo set è' : `${out.sets.length} set sono`} pochi. ` : ''}
              {out.rest != null && out.g > 0 && out.rest < out.g * 0.6 ? `Gran parte del guadagno viene da tre set: senza quelli il risultato è ${pc(out.rest)}. ` : ''}I prezzi sono americani: in Europa può andare diversamente.
            </p>
          </section>
          <button className="btn goal-new" onClick={onCards}>
            Guarda le carte
          </button>
        </>
      )}
      <button className="btn ghost goal-new" onClick={onEdit}>
        Cambia la strategia
      </button>
    </div>
  )
}
const Line = ({ t, sub, g }: { t: string; sub: string; g: number }) => (
  <div className="lp-row">
    <span className="lp-t">
      <b>{t}</b>
      <small>{sub}</small>
    </span>
    <b className={`num rule-ch ${tone(g)}`}>{pc(g)}</b>
  </div>
)

function Cards({ s, d, out, today, onSet, onBack }: { s: Strategy; d: StratData; out: Outcome; today: boolean; onSet: (x: Partial<Strategy>) => Promise<void>; onBack: () => void }) {
  const [open, setOpen] = useState<string>()
  const [all, setAll] = useState(false)
  const next = useMemo(() => turns(s, d.hists, d.rel, new Date().toLocaleDateString('sv-SE'), d.rate), [s, d])
  const show = async (set: string, num: string) => {
    const c = d.card(set, num)
    if (c && (await ensureCard(`pokemon:${c.id}`, c.id))) setOpen(`pokemon:${c.id}`)
    else showToast('Non riesco ad aprire la carta: riprova con la connessione', { tone: 'error' })
  }
  const rows = (l: Bought[]) => (
    <div className="lp">
      {l.map((x) => (
        <button key={`${x.set}${x.num}`} className="lp-row" onClick={() => void show(x.set, x.num)}>
          <span className="lp-t">
            <b>
              {d.card(x.set, x.num)?.name ?? 'Carta'} {x.num}
            </b>
            <small>
              {d.names[x.set] ?? x.set} · {euro(x.from)} → {euro(x.to)}
            </small>
          </span>
          <b className={`num rule-ch ${tone(x.g)}`}>{pc(x.g)}</b>
        </button>
      ))}
    </div>
  )
  const many = out.cards.length > 8
  const past = (
    <>
      {many && !all ? (
        <>
          <h2 className="rule-h2">Andate meglio</h2>
          {rows(out.cards.slice(0, 3))}
          <h2 className="rule-h2">Andate peggio</h2>
          {rows(out.cards.slice(-3).reverse())}
          <button className="btn ghost goal-new" onClick={() => setAll(true)}>
            Mostra tutte e {out.cards.length}
          </button>
        </>
      ) : (
        rows(out.cards)
      )}
    </>
  )
  return (
    <div className="page-pad narrow-page rule-page">
      <PageHead section="valore" title={today ? 'Se la usassi da oggi' : 'Carta per carta'} meta={today ? `${stratTitle(s)}, ${holdText(s)}` : `${out.up} salite su ${out.cards.length}`} />
      {!today && past}
      {!today && <h2 className="rule-h2">Se la usassi da oggi</h2>}
      {next.length === 0 && <p className="muted">{s.drop ? 'Oggi nessuna carta è scesa abbastanza.' : 'Nessun set in arrivo per adesso: il prossimo uscito entra da solo.'}</p>}
      {next.map((t) => (
        <TurnBox key={t.set} t={t} d={d} onOpen={(num) => void show(t.set, num)} />
      ))}
      <button className="btn goal-new" aria-pressed={!!s.watch} onClick={() => void onSet({ watch: !s.watch }).then(() => showToast(s.watch ? 'Avviso tolto' : 'Ti avviso quando è il momento'))}>
        {s.watch ? 'Non avvisarmi più' : 'Avvisami quando è il momento'}
      </button>
      {s.watch && !tgLinkedHere() && !localStorage.getItem('pushSub') && <p className="muted small">Per ricevere l’avviso collega Telegram o accendi le notifiche, in Profilo.</p>}
      <button className="btn ghost goal-new" aria-pressed={!!s.plan} onClick={() => void onSet({ plan: !s.plan }).then(() => showToast(s.plan ? 'Tolta dal Piano del mese' : 'Aggiunta al Piano del mese'))}>
        {s.plan ? 'Toglila dal Piano del mese' : 'Mettila nel Piano del mese'}
      </button>
      <button className="btn ghost goal-new" onClick={onBack}>
        Torna al risultato
      </button>
      {open && <CardSheet start="prezzo" cardKey={open} onClose={() => setOpen(undefined)} />}
    </div>
  )
}

function TurnBox({ t, d, onOpen }: { t: Turn; d: StratData; onOpen: (num: string) => void }) {
  const [p, setP] = useState<Record<string, number>>({})
  const [more, setMore] = useState(false)
  const shown = more ? t.cards : t.cards.slice(0, 5)
  const n = shown.length
  useEffect(() => {
    let on = true
    void Promise.all(t.cards.slice(0, n).map(async (c) => [c.num, await priceNow(d.card(t.set, c.num)?.id, c.usd * d.rate)] as const)).then((l) => on && setP(Object.fromEntries(l)))
    return () => {
      on = false
    }
  }, [t, d, n])
  return (
    <>
      <section className="buy-box">
        <b>
          {d.names[t.set] ?? t.set}: {t.now ? 'è il momento' : `si compra dal ${day(t.date)}`}
        </b>
        <p className="muted small">
          È uscito il {day(d.rel[t.set])}. Oggi {t.cards.length === 1 ? 'ci rientra una carta' : `ci rientrano ${t.cards.length} carte`}
          {t.now ? '' : ', ma i prezzi cambieranno'}.
        </p>
      </section>
      <div className="lp">
        {shown.map((c) => (
          <button key={c.num} className="lp-row" onClick={() => onOpen(c.num)}>
            <span className="lp-t">
              <b>
                {d.card(t.set, c.num)?.name ?? 'Carta'} {c.num}
              </b>
            </span>
            <b className="num">{p[c.num] ? euro(p[c.num]) : '…'}</b>
          </button>
        ))}
        {t.cards.length > n && (
          <button className="lp-row rule-more" onClick={() => setMore(true)}>
            Mostra tutte e {t.cards.length}
          </button>
        )}
      </div>
    </>
  )
}
