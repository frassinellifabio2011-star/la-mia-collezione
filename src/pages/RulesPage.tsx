// Valore › Le tue regole: /regole (elenco), /regole/nuova e /regole/:id (componi la frase, con la prova sull'ultimo anno)
import { useLiveQuery } from 'dexie-react-hooks'
import { BellRing, ChevronRight, Plus, Trash2, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ask } from '../components/Ask'
import { CardSheet } from '../components/CardSheet'
import { PageHead } from '../components/SectionNav'
import { db } from '../db'
import { getPrefs } from '../lib/alerts'
import { cardNames, listRules, pullRuleOff, removeRule, saveRule, tryRule } from '../lib/rules'
import { DAYS_LABEL, EXAMPLES, pace, ruleParts, ruleProblem, ruleText, type Days, type Rule, type Who } from '../lib/rulesCore'
import { tgLinkedHere } from '../lib/telegram'
import { euro } from '../lib/value'

type Slot = 'who' | 'move' | 'days' | 'price' | 'oracle' | 'dup'
const blank = (): Rule => ({ id: '', on: true, at: 0, who: 'name', v: '', move: { d: 'down', pct: 15, days: 30 }, via: tgLinkedHere() ? 'tg' : 'push', every: 7 })
/** Le parti che si possono cambiare in grassetto */
const Bold = ({ r }: { r: Rule }) => (
  <>
    {ruleParts(r).map((p, i) => (
      <span key={i}>
        {i ? ' ' : ''}
        {p.k ? <b>{p.t}</b> : p.t}
      </span>
    ))}
  </>
)

export function RulesPage() {
  const { id } = useParams()
  return id ? <Editor key={id} id={id} /> : <RuleList />
}

function RuleList() {
  const nav = useNavigate()
  const rules = useLiveQuery(() => listRules(), [])
  useEffect(() => {
    if (navigator.onLine) void pullRuleOff().catch(() => undefined)
  }, [])
  return (
    <div className="page-pad narrow-page rule-page">
      <PageHead section="valore" title="Le tue regole" meta="avvisi fatti da te" />
      {rules?.map((r) => (
        <section key={r.id} className="buy-box rule-card">
          <button className="rule-open" onClick={() => nav(`/regole/${r.id}`)}>
            <span>
              <Bold r={r} />
            </span>
            <small>{r.on ? (r.via === 'tg' ? 'Su Telegram' : 'Sul telefono') : 'Spenta'}</small>
          </button>
          <button className="sw" role="switch" aria-checked={r.on} aria-label={`Regola: ${ruleText(r)}`} onClick={() => void saveRule({ ...r, on: !r.on })} />
        </section>
      ))}
      {rules && !rules.length && <p className="muted">Scegli tu quando essere avvisato: un Pokémon che scende, una doppia che sale, l’Oracolo che cambia idea.</p>}
      <button className="btn goal-new" onClick={() => nav('/regole/nuova')}>
        <Plus /> Crea una regola
      </button>
      <h2 className="rule-h2">Parti da un esempio</h2>
      <div className="lp">
        {EXAMPLES.map((e, i) => (
          <button key={e.title} className="lp-row" onClick={() => nav(`/regole/nuova?es=${i}`)}>
            <BellRing />
            <span className="lp-t">
              <b>{e.title}</b>
              <small>{e.sub}</small>
            </span>
            <ChevronRight />
          </button>
        ))}
      </div>
      <p className="muted small">Le regole si controllano ogni notte, con i prezzi del listino Cardmarket.</p>
    </div>
  )
}

const WHO: [Who, string][] = [
  ['name', 'Un Pokémon o una carta'],
  ['mine', 'Le carte che ho'],
  ['wish', 'I miei desideri'],
  ['set', 'Un set'],
  ['sealed', 'I sigillati che seguo'],
]
const Chips = <T extends string | number>({ list, value, onPick, label }: { list: [T, string][]; value: T | undefined; onPick: (v: T) => void; label: string }) => (
  <div className="buy-where" role="radiogroup" aria-label={label}>
    {list.map(([v, t]) => (
      <button key={v} role="radio" aria-checked={v === value} className={`chip ${v === value ? 'active' : ''}`} onClick={() => onPick(v)}>
        {t}
      </button>
    ))}
  </div>
)

function Editor({ id }: { id: string }) {
  const nav = useNavigate()
  const [params] = useSearchParams()
  const isNew = id === 'nuova'
  const [r, setR] = useState<Rule | null | undefined>(() => {
    if (!isNew) return undefined
    const ex = EXAMPLES[Number(params.get('es') ?? -1)]
    return ex ? { id: '', on: true, at: 0, via: tgLinkedHere() ? 'tg' : 'push', ...ex.rule } : blank()
  })
  const [slot, setSlot] = useState<Slot | 'add' | undefined>(isNew && !params.get('es') ? 'who' : undefined)
  const [detail, setDetail] = useState(false)
  useEffect(() => {
    if (!isNew) void listRules().then((l) => setR(l.find((x) => x.id === id) ?? null))
  }, [id, isNew])
  const [res, setRes] = useState<{ sig: string; t: Awaited<ReturnType<typeof tryRule>> | null }>()
  const [step, setStep] = useState<[number, number]>()
  const problem = r ? ruleProblem(r) : undefined
  // la prova dipende solo da queste parti della regola
  const sig = r && !problem && r.who !== 'sealed' && (r.move || r.price) ? JSON.stringify([r.who, r.v, r.move, r.price, r.dup, r.every]) : ''
  useEffect(() => {
    if (!sig || !r) return
    let on = true
    const t = setTimeout(() => {
      tryRule(r, (a, b) => on && setStep([a, b]))
        .then((x) => on && setRes({ sig, t: x ?? null }))
        .catch(() => on && setRes({ sig, t: null }))
        .finally(() => on && setStep(undefined))
    }, 500)
    return () => {
      on = false
      clearTimeout(t)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig])

  if (r === undefined) return null
  if (r === null)
    return (
      <div className="page-pad narrow-page">
        <PageHead section="valore" title="Regola" />
        <p className="muted">Questa regola non c’è più.</p>
      </div>
    )
  const up = (x: Partial<Rule>) => setR({ ...r, ...x })
  const now = res?.sig === sig ? res.t : undefined
  const save = async () => {
    await saveRule({ ...r, v: r.v?.trim(), on: true })
    nav('/regole', { replace: true })
  }
  const remove = async () => {
    if (!(await ask({ title: 'Togliere la regola?', text: ruleText(r), ok: 'Togli', danger: true }))) return
    await removeRule(r.id)
    nav('/regole', { replace: true })
  }
  if (detail && now) return <TrialView r={r} t={now} onBack={() => setDetail(false)} onSave={save} />

  const sealed = r.who === 'sealed'
  const adds: [Slot, string, Partial<Rule>][] = [
    ...(!r.move && !sealed ? [['move', 'Scende o sale', { move: { d: 'down', pct: 15, days: 30 } }] as [Slot, string, Partial<Rule>]] : []),
    ...(!r.price ? [['price', 'Prezzo', { price: { d: 'under', v: 30 } }] as [Slot, string, Partial<Rule>]] : []),
    ...(!r.oracle && !sealed ? [['oracle', 'Oracolo', { oracle: 'compra' }] as [Slot, string, Partial<Rule>]] : []),
    ...(!r.dup && r.who === 'mine' ? [['dup', 'Solo le doppie', { dup: true }] as [Slot, string, Partial<Rule>]] : []),
  ]
  const noPush = r.via === 'push' && !localStorage.getItem('pushSub')
  return (
    <div className="page-pad narrow-page rule-page">
      <PageHead section="valore" title={isNew ? 'Nuova regola' : 'La regola'} meta="tocca le parole evidenziate per cambiarle">
        {!isNew && (
          <button className="pg-back" onClick={remove} aria-label="Togli la regola" title="Togli la regola">
            <Trash2 />
          </button>
        )}
      </PageHead>
      <section className="buy-box rule-sentence" aria-label="La tua regola">
        {ruleParts(r).map((p, i) =>
          p.k ? (
            <button key={i} className={`rule-slot ${slot === p.k ? 'on' : ''}`} aria-expanded={slot === p.k} onClick={() => setSlot(slot === p.k ? undefined : p.k)}>
              {p.t}
            </button>
          ) : (
            <span key={i}>{p.t}</span>
          ),
        )}
      </section>
      {slot && <SlotPanel r={r} slot={slot} adds={adds} up={up} onSlot={setSlot} />}
      {slot !== 'add' && adds.length > 0 && (
        <button className="rule-add" onClick={() => setSlot('add')}>
          <Plus /> Aggiungi una condizione
        </button>
      )}

      <h2 className="rule-h2">Avvisami</h2>
      <Chips label="Dove" list={[['tg', 'Su Telegram'], ['push', 'Sul telefono']]} value={r.via} onPick={(via) => up({ via })} />
      {r.via === 'tg' && !tgLinkedHere() && <p className="muted small">Il bot non è ancora collegato: fallo in Profilo › Telegram. Intanto uso le notifiche del telefono.</p>}
      {noPush && <p className="muted small">Le notifiche del telefono sono spente: accendile in Profilo{tgLinkedHere() ? ', oppure scegli Telegram' : ''}.</p>}
      <h2 className="rule-h2">Per la stessa carta</h2>
      <Chips label="Ogni quanto" list={[[7, 'Una volta a settimana'], [30, 'Una volta al mese']]} value={r.every} onPick={(every) => up({ every })} />

      {problem ? (
        <p className="muted rule-problem">{problem}</p>
      ) : sealed ? (
        <p className="muted small">Ti avviso quando il prezzo di un sigillato che segui passa questa soglia. Per i sigillati la prova sull’ultimo anno non c’è ancora.</p>
      ) : !sig ? (
        <p className="muted small">Ti avviso quando l’Oracolo passa a «{r.oracle}». I suoi consigli li salvo dal 2 dicembre 2026, quindi non posso provarla sul passato.</p>
      ) : (
        <section className="acq-hero rule-try">
          <small>Se l’avessi avuta nell’ultimo anno</small>
          {now === undefined ? (
            <p aria-live="polite">Guardo i prezzi passati{step && step[1] > 8 ? `: ${step[0]} set su ${step[1]}` : ''}…</p>
          ) : !now ? (
            <p>Non ho lo storico di queste carte{navigator.onLine ? '' : ': serve internet'}.</p>
          ) : (
            <>
              <div className="rule-n">{now.hits.length ? `Sarebbe scattata ${now.hits.length} ${now.hits.length === 1 ? 'volta' : 'volte'}` : 'Non sarebbe mai scattata'}</div>
              <p>
                {pace(now.hits.length).text} Ho guardato {now.cards} {now.cards === 1 ? 'carta' : 'carte'}.{r.oracle && ' Conta solo il prezzo: i consigli dell’Oracolo li salvo dal 2 dicembre, quindi gli avvisi veri saranno meno.'}
              </p>
              {now.hits.length > 0 && (
                <button className="rule-see" onClick={() => setDetail(true)}>
                  Guarda com’è andata
                </button>
              )}
            </>
          )}
        </section>
      )}
      <button className="btn goal-new" disabled={!!problem} onClick={save}>
        {isNew || !r.on ? 'Accendi la regola' : 'Salva'}
      </button>
      {getPrefs().wishes === false && r.who === 'wish' && <p className="muted small">Gli altri avvisi sui desideri sono spenti: questa regola funziona lo stesso.</p>}
    </div>
  )
}

function SlotPanel({ r, slot, adds, up, onSlot }: { r: Rule; slot: Slot | 'add'; adds: [Slot, string, Partial<Rule>][]; up: (x: Partial<Rule>) => void; onSlot: (s: Slot | undefined) => void }) {
  const sets = useLiveQuery(async () => {
    const own = new Set((await db.owned.toArray()).filter((o) => o.total > 0 && o.game === 'pokemon').map((o) => o.setKey))
    return (await db.sets.where('game').equals('pokemon').toArray()).filter((s) => !s.key.includes(':jp-')).sort((a, b) => Number(own.has(b.key)) - Number(own.has(a.key)) || a.name.localeCompare(b.name))
  }, [])
  const num = (s: string) => Math.max(0, Number(s.replace(',', '.')) || 0)
  const many = [r.move, r.price, r.oracle].filter(Boolean).length > 1
  const drop = (x: Partial<Rule>) => (
    <button
      className="rule-drop"
      onClick={() => {
        up(x)
        onSlot(undefined)
      }}
    >
      <X /> Togli questa condizione
    </button>
  )
  return (
    <section className="buy-box rule-panel">
      {slot === 'add' && (
        <div className="buy-where">
          {adds.map(([k, t, x]) => (
            <button
              key={k}
              className="chip"
              onClick={() => {
                up(x)
                onSlot(k === 'dup' ? undefined : k)
              }}
            >
              {t}
            </button>
          ))}
        </div>
      )}
      {slot === 'who' && (
        <>
          <Chips label="Quali carte" list={WHO} value={r.who} onPick={(who) => up({ who, v: '', label: undefined, dup: undefined, ...(who === 'sealed' ? { move: undefined, oracle: undefined, price: r.price ?? { d: 'under', v: 50 } } : {}) })} />
          {r.who === 'name' && <NameField value={r.v ?? ''} onChange={(v) => up({ v })} />}
          {r.who === 'set' && (
            <label className="field">
              <span>Set</span>
              <select value={r.v} onChange={(e) => up({ v: e.target.value, label: sets?.find((s) => s.key === e.target.value)?.name })}>
                <option value="">Scegli…</option>
                {sets?.map((s) => (
                  <option key={s.key} value={s.key}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {r.who === 'sealed' && <p className="muted small">I sigillati nei tuoi desideri.</p>}
        </>
      )}
      {slot === 'move' && r.move && (
        <>
          <Chips label="Verso" list={[['down', 'scende'], ['up', 'sale']]} value={r.move.d} onPick={(d) => up({ move: { ...r.move!, d } })} />
          <Chips label="Di quanto" list={[10, 15, 20, 30, 50].map((x) => [x, `${x}%`] as [number, string])} value={r.move.pct} onPick={(pct) => up({ move: { ...r.move!, pct } })} />
          {many && drop({ move: undefined })}
        </>
      )}
      {slot === 'days' && r.move && <Chips label="In quanto tempo" list={([7, 30, 90] as Days[]).map((d) => [d, DAYS_LABEL[d]] as [Days, string])} value={r.move.days} onPick={(days) => up({ move: { ...r.move!, days } })} />}
      {slot === 'price' && r.price && (
        <>
          <Chips label="Prezzo" list={[['under', 'meno di'], ['over', 'più di']]} value={r.price.d} onPick={(d) => up({ price: { ...r.price!, d } })} />
          <label className="field">
            <span>Prezzo (€)</span>
            <input type="text" inputMode="decimal" defaultValue={String(r.price.v).replace('.', ',')} onChange={(e) => up({ price: { ...r.price!, v: num(e.target.value) } })} />
          </label>
          {many && drop({ price: undefined })}
        </>
      )}
      {slot === 'oracle' && (
        <>
          <Chips label="Oracolo" list={[['compra', 'compra'], ['aspetta', 'aspetta']]} value={r.oracle} onPick={(oracle) => up({ oracle })} />
          {many && drop({ oracle: undefined })}
        </>
      )}
      {slot === 'dup' && drop({ dup: undefined })}
    </section>
  )
}

function NameField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [names, setNames] = useState<string[]>([])
  useEffect(() => {
    void cardNames().then((n) => setNames(Object.entries(n ?? {}).sort((a, b) => b[1].length - a[1].length).map(([x]) => x)))
  }, [])
  const q = value.trim().toLowerCase()
  const tips = useMemo(() => (q.length < 2 ? [] : names.filter((n) => n.toLowerCase().startsWith(q) && n.toLowerCase() !== q).slice(0, 4)), [names, q])
  return (
    <>
      <label className="field">
        <span>Nome (prende tutte le sue versioni)</span>
        <input type="text" value={value} placeholder="es. Umbreon" autoComplete="off" onChange={(e) => onChange(e.target.value)} />
      </label>
      {tips.length > 0 && (
        <div className="buy-where">
          {tips.map((t) => (
            <button key={t} className="chip" onClick={() => onChange(t)}>
              {t}
            </button>
          ))}
        </div>
      )}
      {q.length > 2 && names.length > 0 && !names.some((n) => n.toLowerCase().includes(q)) && <p className="muted small">Non trovo questo nome: per Allenatori ed Energie scrivilo in inglese.</p>}
    </>
  )
}

const monthOf = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('it-IT', { month: 'long', year: 'numeric' })
function TrialView({ r, t, onBack, onSave }: { r: Rule; t: NonNullable<Awaited<ReturnType<typeof tryRule>>>; onBack: () => void; onSave: () => void }) {
  const [all, setAll] = useState(false)
  useEffect(() => window.scrollTo(0, 0), [])
  const [open, setOpen] = useState<string>()
  const n = t.weeks.length
  const pts = t.hits.filter((h) => h.to != null).map((h) => ({ x: 8 + ((h.i - (n - 52)) / 52) * 314, ch: h.to! / h.from - 1 }))
  const top = Math.max(0.15, ...pts.map((p) => Math.min(1, Math.abs(p.ch))))
  const list = all ? t.hits.slice(0, 200) : t.hits.slice(0, 6)
  return (
    <div className="page-pad narrow-page rule-page">
      <PageHead section="valore" title="Com’è andata" meta={ruleText(r)} />
      <section className="acq-hero rule-try">
        <div className="rule-n">{t.done ? `${t.up} ${t.up === 1 ? 'volta' : 'volte'} su ${t.done} la carta è poi salita` : 'È presto per dirlo'}</div>
        <p>{t.done ? 'prezzo 3 mesi dopo l’avviso' : 'Gli avvisi sono tutti degli ultimi tre mesi.'}</p>
        {pts.length > 0 && (
          <svg viewBox="0 0 330 112" role="img" aria-label={`${t.up} salite e ${t.done - t.up} non salite, dopo tre mesi`}>
            <line x1="0" y1="48" x2="330" y2="48" className="rule-zero" />
            {pts.map((p, i) => {
              const y = 48 - (Math.max(-1, Math.min(1, p.ch)) / top) * 38
              return (
                <g key={i} className={p.ch > 0 ? 'up' : 'down'}>
                  <line x1={p.x} y1="48" x2={p.x} y2={y} />
                  <circle cx={p.x} cy={y} r={pts.length > 40 ? 3 : 5} />
                </g>
              )
            })}
            <text x="0" y="108">
              un anno fa
            </text>
            <text x="330" y="108" textAnchor="end">
              oggi
            </text>
          </svg>
        )}
      </section>
      <h2 className="rule-h2">
        Gli avvisi <span>{t.hits.length}</span>
      </h2>
      <div className="lp">
        {list.map((h) => {
          const ch = h.to != null ? Math.round((h.to / h.from - 1) * 100) : undefined
          return (
            <button key={`${h.k}${h.i}`} className="lp-row" onClick={() => setOpen(h.k)}>
              <span className="lp-t">
                <b>{h.name}</b>
                <small>
                  {h.sub} · {monthOf(t.weeks[h.i])}
                </small>
                <small className="num">
                  {euro(h.from)}
                  {h.to != null ? ` → ${euro(h.to)}` : ' · troppo recente'}
                </small>
              </span>
              {ch != null && <b className={`num rule-ch ${ch > 0 ? 'up' : ch < 0 ? 'down' : ''}`}>{`${ch > 0 ? '+' : ch < 0 ? '−' : ''}${Math.abs(ch)}%`}</b>}
            </button>
          )
        })}
        {!all && t.hits.length > list.length && (
          <button className="lp-row rule-more" onClick={() => setAll(true)}>
            {t.hits.length > 200 ? 'Mostra gli ultimi 200' : `Mostra tutti e ${t.hits.length}`}
          </button>
        )}
      </div>
      <section className="buy-box">
        <p>
          <b>Attento:</b> {t.done < 20 ? `${t.done} ${t.done === 1 ? 'caso è poco' : 'casi sono pochi'}. ` : ''}È un’indicazione, non una garanzia. Il passato viene dai prezzi americani, riportati al prezzo europeo di oggi.
        </p>
      </section>
      <button className="btn goal-new" onClick={onSave}>
        {r.id && r.on ? 'Salva la regola' : 'Accendi la regola'}
      </button>
      <button className="btn ghost goal-new" onClick={onBack}>
        Cambia la regola
      </button>
      {open && <CardSheet cardKey={open} onClose={() => setOpen(undefined)} />}
    </div>
  )
}
