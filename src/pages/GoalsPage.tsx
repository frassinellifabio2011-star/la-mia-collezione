// Obiettivi con piano di più mesi (Valore › Obiettivi): /obiettivi (elenco e nuovo) e /obiettivi/:id (il piano)
import { useLiveQuery } from 'dexie-react-hooks'
import { Target, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ask } from '../components/Ask'
import { CardSheet } from '../components/CardSheet'
import { PageHead } from '../components/SectionNav'
import { db, type SetRec } from '../db'
import { addMonths, makeGoalPlan, monthName, type GoalCard, type GoalPlan } from '../lib/goalCore'
import { deleteGoal, goalCards, listGoals, saveGoal, toGoalCards, type Goal, type GoalKind } from '../lib/goals'
import { euro } from '../lib/value'

const thisYm = () => new Date().toLocaleDateString('sv-SE').slice(0, 7)

/** Carica le carte mancanti di un obiettivo (o di una bozza) e quante ne hai */
function useGoalData(g: Pick<Goal, 'kind' | 'setKey' | 'cardKey'> | undefined) {
  const [d, setD] = useState<{ miss: GoalCard[]; have: number; all: number }>()
  const sig = g ? `${g.kind}|${g.setKey ?? ''}|${g.cardKey ?? ''}` : ''
  useEffect(() => {
    if (!g) return
    let on = true
    setD(undefined)
    goalCards(g as Goal).then(async ({ all, have }) => {
      const miss = await toGoalCards(all.filter((c) => !have.has(c.key)))
      if (on) setD({ miss, have: have.size, all: all.length })
    })
    return () => {
      on = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig])
  return d
}

export function GoalsPage() {
  const { id } = useParams()
  return id && id !== 'nuovo' ? <GoalPlanView id={id} /> : id === 'nuovo' ? <NewGoal /> : <GoalList />
}

function GoalList() {
  const goals = useLiveQuery(() => listGoals(), [])
  return (
    <div className="page-pad narrow-page goal-page">
      <PageHead section="valore" title="Obiettivi" meta="un traguardo e un piano mese per mese" />
      {goals && !goals.length && (
        <div className="empty-state">
          <Target />
          <p>
            <b>Nessun obiettivo, per ora.</b>
          </p>
          <p className="muted">Per esempio: completare un set entro giugno spendendo 40 € al mese. L’app ti dice se ci arrivi e cosa comprare ogni mese, nell’ordine più furbo.</p>
        </div>
      )}
      {!!goals?.length && (
        <div className="lp">
          {goals.map((g) => (
            <Link key={g.id} to={`/obiettivi/${g.id}`} className="lp-row">
              <Target />
              <span className="lp-t">
                <b>{g.name}</b>
                <small>
                  entro {monthName(g.deadline)} · {euro(g.monthly)} al mese
                </small>
              </span>
            </Link>
          ))}
        </div>
      )}
      <Link to="/obiettivi/nuovo" className="btn goal-new">
        Nuovo obiettivo
      </Link>
    </div>
  )
}

const KINDS: { id: GoalKind; label: string }[] = [
  { id: 'set', label: 'Completare un set' },
  { id: 'list', label: 'La lista dei desideri' },
  { id: 'card', label: 'Una carta sola' },
]

function NewGoal() {
  const nav = useNavigate()
  const [kind, setKind] = useState<GoalKind>('set')
  const [pickedSet, setSetKey] = useState('')
  const [pickedCard, setCardKey] = useState('')
  const [deadline, setDeadline] = useState(addMonths(thisYm(), 6))
  const [monthly, setMonthly] = useState('40')
  const [last, setLast] = useState(0)
  // set dove hai almeno una carta, dal più completo
  const sets = useLiveQuery(async () => {
    const owned = (await db.owned.toArray()).filter((o) => o.total > 0)
    const n = new Map<string, number>()
    for (const o of owned) n.set(o.setKey, (n.get(o.setKey) ?? 0) + 1)
    const recs = (await db.sets.bulkGet([...n.keys()])).filter((s): s is SetRec => !!s && s.game !== 'custom')
    return recs.map((s) => ({ s, n: n.get(s.key)!, pct: n.get(s.key)! / (s.official ?? s.total ?? 1) })).sort((a, b) => b.pct - a.pct)
  }, [])
  const wish = useLiveQuery(() => db.wishlist.toArray(), [])
  // finché non scegli, il primo dell'elenco
  const setKey = pickedSet || sets?.[0]?.s.key || ''
  const cardKey = pickedCard || wish?.[0]?.cardKey || ''

  const draft = kind === 'set' ? (setKey ? { kind, setKey } : undefined) : kind === 'card' ? (cardKey ? { kind, cardKey } : undefined) : { kind }
  const d = useGoalData(draft)
  const m = Number(monthly.replace(',', '.')) || 0
  const plan = useMemo(() => (d && m > 0 ? makeGoalPlan(d.miss, thisYm(), deadline, m, last) : undefined), [d, m, deadline, last])
  const setName = sets?.find((x) => x.s.key === setKey)?.s.name
  const wishName = wish?.find((w) => w.cardKey === cardKey)?.name
  const name = kind === 'set' ? `Completare ${setName ?? 'il set'}` : kind === 'list' ? 'La lista dei desideri' : (wishName ?? 'Una carta')
  const top2 = d ? [...d.miss].filter((c) => c.eur > 0).sort((a, b) => b.eur - a.eur).slice(0, 2) : []

  const create = async () => {
    const g = await saveGoal({ kind, name, setKey: kind === 'set' ? setKey : undefined, cardKey: kind === 'card' ? cardKey : undefined, deadline, monthly: m, last: last || undefined })
    nav(`/obiettivi/${g.id}`, { replace: true })
  }

  return (
    <div className="page-pad narrow-page goal-page">
      <PageHead section="valore" title="Nuovo obiettivo" />
      <p className="goal-lab">Cosa vuoi raggiungere</p>
      <div className="buy-where" role="radiogroup" aria-label="Cosa vuoi raggiungere">
        {KINDS.map((k) => (
          <button key={k.id} role="radio" aria-checked={k.id === kind} className={`chip ${k.id === kind ? 'active' : ''}`} onClick={() => setKind(k.id)}>
            {k.label}
          </button>
        ))}
      </div>
      <section className="buy-box goal-form">
        {kind === 'set' && (
          <label className="field">
            <span>Set</span>
            <select value={setKey} onChange={(e) => setSetKey(e.target.value)}>
              {!sets?.length && <option value="">Prima aggiungi qualche carta di un set</option>}
              {sets?.map(({ s, n }) => (
                <option key={s.key} value={s.key}>
                  {s.name} · ne hai {n} di {s.official ?? s.total}
                </option>
              ))}
            </select>
          </label>
        )}
        {kind === 'card' && (
          <label className="field">
            <span>Carta (dalla lista dei desideri)</span>
            <select value={cardKey} onChange={(e) => setCardKey(e.target.value)}>
              {!wish?.length && <option value="">La lista dei desideri è vuota</option>}
              {wish?.map((w) => (
                <option key={w.key} value={w.cardKey}>
                  {w.name} {w.num} {w.setName ? `· ${w.setName}` : ''}
                </option>
              ))}
            </select>
          </label>
        )}
        {kind === 'list' && <p className="muted small">Tutte le carte della tua lista dei desideri che non hai ancora{wish ? ` (${wish.length})` : ''}.</p>}
        <div className="buy-row">
          <label className="field">
            <span>Entro</span>
            <input type="month" min={thisYm()} value={deadline} onChange={(e) => e.target.value && setDeadline(e.target.value)} />
          </label>
          <label className="field goal-m">
            <span>€ al mese</span>
            <input type="number" inputMode="decimal" min="1" value={monthly} onChange={(e) => setMonthly(e.target.value)} />
          </label>
        </div>
      </section>

      {!d ? (
        <p className="muted">Calcolo quanto ti manca…</p>
      ) : !d.miss.length ? (
        <p className="muted">Hai già tutto: non c’è niente da comprare.</p>
      ) : (
        plan && (
          <>
            <section className="acq-hero">
              <small>Ai prezzi di oggi ti servono</small>
              <div className="acq-big">
                <b className="num">{euro(plan.total)}</b>
                <span>
                  per {plan.priced} {plan.priced === 1 ? 'carta' : 'carte'}
                </span>
              </div>
              <p>
                {plan.onTime ? (
                  <>
                    Con {euro(m)} al mese arrivi a <b>{monthName(plan.end, false)}</b>: ce la fai.
                  </>
                ) : (
                  <>
                    Con {euro(m)} al mese arrivi a <b>{monthName(plan.end)}</b>, non a {monthName(deadline, false)}. Per farcela servono <b>{euro(plan.needed)} al mese</b>
                    {top2.length === 2 && <>, oppure lasci per ultime le 2 più care ({top2.map((c) => c.name).join(' e ')})</>}.
                  </>
                )}
                {plan.noPrice > 0 && <> {plan.noPrice} senza prezzo non sono nel conto.</>}
              </p>
            </section>
            {!plan.onTime && (
              <div className="buy-where">
                <button className="chip" onClick={() => setMonthly(String(plan.needed))}>
                  {euro(plan.needed)} al mese
                </button>
                {top2.length === 2 && (
                  <button className={`chip ${last === 2 ? 'active' : ''}`} aria-pressed={last === 2} onClick={() => setLast(last === 2 ? 0 : 2)}>
                    Le 2 care alla fine
                  </button>
                )}
                <button className="chip" onClick={() => setDeadline(plan.end)}>
                  Sposto a {monthName(plan.end, false)}
                </button>
              </div>
            )}
          </>
        )
      )}
      <button className="btn goal-new" disabled={!d?.miss.length || !(m > 0)} onClick={create}>
        Crea il piano
      </button>
    </div>
  )
}

const LABEL = { up: 'in salita: prendila ora', down: 'in calo: meglio aspettare' }

function GoalPlanView({ id }: { id: string }) {
  const nav = useNavigate()
  const g = useLiveQuery(async () => (await listGoals()).find((x) => x.id === id) ?? null, [id])
  const d = useGoalData(g ?? undefined)
  const [open, setOpen] = useState<string>()
  const [more, setMore] = useState<string>()
  const plan: GoalPlan | undefined = useMemo(() => (g && d ? makeGoalPlan(d.miss, thisYm(), g.deadline, g.monthly, g.last) : undefined), [g, d])
  if (g === undefined) return null
  if (!g)
    return (
      <div className="page-pad narrow-page">
        <PageHead section="valore" title="Obiettivo" />
        <p className="muted">Questo obiettivo non c’è più.</p>
      </div>
    )
  const remove = async () => {
    if (!(await ask({ title: 'Togliere l’obiettivo?', text: g.name, ok: 'Togli', danger: true }))) return
    await deleteGoal(g.id)
    nav('/obiettivi', { replace: true })
  }
  const pct = d && d.all ? Math.round((d.have / d.all) * 100) : 0
  return (
    <div className="page-pad narrow-page goal-page">
      <PageHead section="valore" title={g.name} meta={`entro ${monthName(g.deadline)} · ${euro(g.monthly)} al mese`}>
        <button className="pg-back" onClick={remove} aria-label="Togli l’obiettivo" title="Togli l’obiettivo">
          <Trash2 />
        </button>
      </PageHead>
      {!d || !plan ? (
        <p className="muted">Preparo il piano con i prezzi di oggi…</p>
      ) : (
        <>
          <section className="buy-box goal-prog">
            <div className="goal-prog-top">
              <span>
                {d.have} di {d.all}
              </span>
              <b className={plan.onTime ? 'ok' : 'late'}>{!d.miss.length ? 'fatto!' : plan.onTime ? 'sei in linea' : `finisci a ${monthName(plan.end, false)}`}</b>
            </div>
            <div className="acq-bar goal-bar" aria-hidden="true">
              <span className={plan.onTime ? 'under' : 'over'} style={{ width: `${Math.max(3, pct)}%` }} />
            </div>
            {!!d.miss.length && (
              <small className="muted">
                Restano {euro(plan.total)} in {plan.months.length} {plan.months.length === 1 ? 'mese' : 'mesi'}
                {!plan.onTime && ` · per finire entro ${monthName(g.deadline, false)} servono ${euro(plan.needed)} al mese`}
              </small>
            )}
          </section>
          {plan.months.map((mo, i) => {
            const shown = more === mo.ym ? mo.items : mo.items.slice(0, 4)
            return (
              <section key={mo.ym} className={`buy-box goal-month ${i === 0 && mo.ym === thisYm() ? 'now' : ''}`}>
                <div className="goal-month-h">
                  <b>{monthName(mo.ym, mo.ym.slice(0, 4) !== thisYm().slice(0, 4))}</b>
                  <span className="muted">
                    {mo.items.length} {mo.items.length === 1 ? 'carta' : 'carte'} · {euro(mo.total)}
                  </span>
                </div>
                {shown.map((c) => (
                  <button key={c.key} className="goal-row" onClick={() => setOpen(c.key)}>
                    <span>
                      {c.name} <span className="muted">{c.num}</span>
                      {c.trend && <small className={c.trend}>{LABEL[c.trend]}</small>}
                    </span>
                    <b className="num">{euro(c.eur)}</b>
                  </button>
                ))}
                {mo.items.length > shown.length && (
                  <button className="goal-row more" onClick={() => setMore(mo.ym)}>
                    + altre {mo.items.length - shown.length}
                  </button>
                )}
              </section>
            )
          })}
          <p className="muted small">Il piano si rifà ogni volta con i prezzi nuovi: se una carta sale o scende cambia mese da sola. Quando segni una carta come tua, sparisce dal piano.</p>
        </>
      )}
      {open && <CardSheet cardKey={open} onClose={() => setOpen(undefined)} />}
    </div>
  )
}

/** Nel Piano del mese: cosa comprare questo mese per ogni obiettivo */
export function GoalsThisMonth() {
  const goals = useLiveQuery(() => listGoals(), [])
  if (!goals?.length) return null
  return (
    <>
      {goals.map((g) => (
        <GoalMonthBox key={g.id} g={g} />
      ))}
    </>
  )
}
function GoalMonthBox({ g }: { g: Goal }) {
  const d = useGoalData(g)
  if (!d || !d.miss.length) return null
  const plan = makeGoalPlan(d.miss, thisYm(), g.deadline, g.monthly, g.last)
  const now = plan.months[0]?.ym === thisYm() ? plan.months[0] : undefined
  const up = now?.items.filter((c) => c.trend === 'up').slice(0, 2) ?? []
  return (
    <section className="buy-box goal-inplan">
      <small className="muted">Obiettivo · {g.name}</small>
      <b>{now ? `Questo mese: ${now.items.length} ${now.items.length === 1 ? 'carta' : 'carte'}, ${euro(now.total)}` : 'Questo mese metti da parte: la prossima carta arriva più avanti'}</b>
      {up.length > 0 && <p>{up.map((c) => c.name).join(' e ')} {up.length === 1 ? 'sta salendo: prendila' : 'stanno salendo: prendile'} per prima.</p>}
      {!plan.onTime && (
        <p className="goal-late">
          Sei indietro: così finisci a {monthName(plan.end, false)}. Per restare a {monthName(g.deadline, false)} servono {euro(plan.needed)} al mese.
        </p>
      )}
      <Link to={`/obiettivi/${g.id}`} className="chip">
        Apri il piano
      </Link>
    </section>
  )
}
