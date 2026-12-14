// Lista della spesa per la fiera: con un budget, l'app sceglie cosa cercare e quanto pagarlo al massimo.
// La lista si salva sul telefono e compare anche nella Modalità fiera (con le spunte di cosa hai preso).
import { CmWantsButton } from '../components/CmWants'
import { useLiveQuery } from 'dexie-react-hooks'
import { Check, ChevronLeft, ClipboardCopy } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { db, type CardRec, type SetRec } from '../db'
import { CardSheet } from '../components/CardSheet'
import { idx } from '../components/common'
import { DEFAULT_PREFS, isDeal, planFair, type FairCand, type FairPrefs, type FairSet } from '../lib/fairList'
import { cardOracle, useOracle } from '../lib/oracleData'
import { euro, fitVariant, priceFor } from '../lib/value'
import { getExtra, putExtra } from '../lib/extras'
import { TrustDot } from '../components/PriceTrust'

const BUDGETS = [20, 50, 100, 200]
export interface SavedFairList {
  at: number
  budget: number
  items: { key: string; name: string; num: string; setName: string; max: number; why: string; kind: string; done?: boolean }[]
}
export const loadFairList = (): SavedFairList | undefined => {
  try {
    return JSON.parse(localStorage.getItem('fair-list') ?? 'null') ?? undefined
  } catch {
    return undefined
  }
}
/** Salva la lista sul telefono e nei dati sincronizzati (così la ritrovi sul PC, e viceversa) */
export const saveFairList = (l: SavedFairList) => {
  const next = { ...l, at: Date.now() }
  localStorage.setItem('fair-list', JSON.stringify(next))
  void putExtra('x:fairList', next)
}
/** Se dall'altro dispositivo è arrivata una lista più recente, la usiamo */
export async function pullFairList(): Promise<SavedFairList | undefined> {
  const remote = await getExtra<SavedFairList>('x:fairList')
  const local = loadFairList()
  if (remote && (!local || remote.at > local.at)) {
    localStorage.setItem('fair-list', JSON.stringify(remote))
    return remote
  }
  return local
}

const PREF_LABEL: [keyof FairPrefs, string][] = [
  ['sets', 'Completare i set'],
  ['wishes', 'Desideri'],
  ['up', 'In salita'],
  ['onlyDeals', 'Solo sotto prezzo'],
]

export function FairListPage() {
  const navigate = useNavigate()
  const m = useOracle()
  const [budget, setBudgetState] = useState(() => Number(localStorage.getItem('fair-budget')) || 50)
  const [prefs, setPrefsState] = useState<FairPrefs>(() => ({ ...DEFAULT_PREFS, ...JSON.parse(localStorage.getItem('fair-prefs') ?? '{}') }))
  const [custom, setCustom] = useState('')
  const [open, setOpen] = useState<string>()
  const [copied, setCopied] = useState(false)
  const setBudget = (b: number) => {
    setBudgetState(b)
    localStorage.setItem('fair-budget', String(b))
  }
  const togglePref = (k: keyof FairPrefs) => {
    const next = { ...prefs, [k]: !prefs[k] }
    setPrefsState(next)
    localStorage.setItem('fair-prefs', JSON.stringify(next))
  }

  // le carte che ti mancano nei set che collezioni, più i desideri
  const data = useLiveQuery(async () => {
    const owned = (await db.owned.toArray()).filter((o) => o.total > 0)
    const ownedKeys = new Set(owned.map((o) => o.cardKey))
    const setKeys = [...new Set(owned.filter((o) => o.game !== 'custom').map((o) => o.setKey))]
    const setRecs = (await db.sets.bulkGet(setKeys)).filter(Boolean) as SetRec[]
    const cards = setKeys.length ? await db.cards.where('setKey').anyOf(setKeys).toArray() : []
    const wishes = await db.wishlist.toArray()
    const wishCards = ((await db.cards.bulkGet(wishes.map((w) => w.cardKey))).filter(Boolean) as CardRec[]).filter((c) => !cards.some((x) => x.key === c.key))
    const extraSets = (await db.sets.bulkGet([...new Set(wishCards.map((c) => c.setKey))].filter((k) => !setKeys.includes(k)))).filter(Boolean) as SetRec[]
    const hist = await db.prices.bulkGet([...cards, ...wishCards].map((c) => c.key))
    return { ownedKeys, sets: [...setRecs, ...extraSets], cards: [...cards, ...wishCards], wishes, hist }
  })

  const plan = useMemo(() => {
    if (!data) return undefined
    const setMap = new Map(data.sets.map((s) => [s.key, s]))
    const wishMap = new Map(data.wishes.map((w) => [w.cardKey, w]))
    const cardMap = new Map(data.cards.map((c) => [c.key, c]))
    const sets: FairSet[] = []
    const bySet = new Map<string, CardRec[]>()
    for (const c of data.cards) bySet.set(c.setKey, [...(bySet.get(c.setKey) ?? []), c])
    for (const [k, cs] of bySet) {
      const s = setMap.get(k)
      if (!s) continue
      const owned = cs.filter((c) => data.ownedKeys.has(c.key)).length
      if (!owned) continue // set dei soli desideri: non si completa
      sets.push({ key: k, name: s.name, total: cs.length, owned, missing: cs.filter((c) => !data.ownedKeys.has(c.key)).map((c) => c.key) })
    }
    const cands: FairCand[] = data.cards
      .filter((c) => !data.ownedKeys.has(c.key))
      .map((c, i) => {
        const w = wishMap.get(c.key)
        const o = cardOracle(m, c, setMap.get(c.setKey), data.hist[i]?.points)
        return {
          key: c.key,
          setKey: c.setKey,
          price: c.prices?.[fitVariant(c, 'normal')] ?? priceFor(c) ?? 0,
          low: c.market?.low,
          wish: !!w,
          wishMax: w?.targetPrice,
          up: o?.f.verdict === 'compra',
        }
      })
    const candMap = new Map(cands.map((c) => [c.key, c]))
    return { ...planFair(cands, sets, budget, prefs), cardMap, setMap, candMap }
  }, [data, m, budget, prefs])

  const save = () => {
    if (!plan) return
    const old = loadFairList()
    const done = new Set(old?.items.filter((i) => i.done).map((i) => i.key))
    saveFairList({
      at: Date.now(),
      budget,
      items: plan.picks.map((p) => {
        const c = plan.cardMap.get(p.key)!
        return { key: p.key, name: c.name, num: c.num, setName: plan.setMap.get(c.setKey)?.name ?? '', max: p.max, why: p.label, kind: p.why, done: done.has(p.key) || undefined }
      }),
    })
  }

  const copy = async () => {
    if (!plan) return
    const text = [`Cerco (budget ${euro(budget)}):`, ...plan.picks.map((p) => {
      const c = plan.cardMap.get(p.key)!
      return `• ${c.name} ${c.num} – ${plan.setMap.get(c.setKey)?.name ?? ''} (max ${euro(p.max)})`
    })].join('\n')
    await navigator.clipboard.writeText(text)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const pct = plan ? Math.min(100, (plan.used / budget) * 100) : 0
  return (
    <div className="page-pad narrow-page fair-list-page">
      <header className="set-head" style={{ marginBottom: 14 }}>
        <button className="btn ghost icon" onClick={() => navigate(-1)} aria-label="Indietro">
          <ChevronLeft />
        </button>
        <div>
          <h1>Lista per la fiera</h1>
          <div className="eyebrow">Cosa cercare con il tuo budget</div>
        </div>
      </header>

      <section className="fl-budget" aria-label="Budget">
        <div className="fl-top">
          <div>
            <span className="mono-label">Budget</span>
            <b className="fl-big num">{euro(budget)}</b>
          </div>
          <div className="right">
            <span className="mono-label">Usati</span>
            <b className="num">{euro(plan?.used ?? 0)}</b>
          </div>
        </div>
        <div className="fl-bar" role="img" aria-label={`Usati ${euro(plan?.used ?? 0)} su ${euro(budget)}`}>
          <span style={{ width: `${pct}%` }} />
        </div>
        <div className="fl-budgets">
          {BUDGETS.map((b) => (
            <button key={b} className={budget === b ? 'on' : ''} aria-pressed={budget === b} onClick={() => setBudget(b)}>
              {b} €
            </button>
          ))}
          <input
            inputMode="decimal"
            placeholder="altro"
            value={custom}
            onChange={(e) => setCustom(e.target.value)}
            onBlur={() => {
              const n = Number(custom.replace(',', '.'))
              if (n > 0) setBudget(n)
            }}
            aria-label="Altro budget in euro"
          />
        </div>
        {plan && (
          <p>
            {plan.picks.length} {plan.picks.length === 1 ? 'carta' : 'carte'}
            {plan.closed.length ? (
              <>
                {' · completi '}
                <b>{plan.closed.join(' e ')}</b>
              </>
            ) : null}
            {plan.deals ? ` · ${plan.deals} sotto il prezzo di mercato` : ''}
          </p>
        )}
      </section>

      <div className="fl-prefs">
        <span className="mono-label">Prima di tutto</span>
        <div>
          {PREF_LABEL.map(([k, label]) => (
            <button key={k} className={`chip ${prefs[k] ? 'active' : ''}`} aria-pressed={prefs[k]} onClick={() => togglePref(k)}>
              {label}
            </button>
          ))}
        </div>
      </div>

      {plan && plan.picks.length === 0 && (
        <div className="empty-state">
          <p>Niente da proporre con queste scelte. Prova un budget più alto o accendi “Desideri”. Servono i prezzi delle carte che mancano: apri i tuoi set per scaricarli.</p>
        </div>
      )}

      {plan && plan.picks.length > 0 && (
        <section className="fl-list" aria-label="Da cercare">
          {plan.picks.map((p, i) => {
            const c = plan.cardMap.get(p.key)!
            const deal = isDeal(plan.candMap.get(p.key)!)
            return (
              <button key={p.key} className="fl-row" style={idx(i)} onClick={() => setOpen(p.key)}>
                <span className="fl-n num">{i + 1}</span>
                <span className="fl-info">
                  <b>{c.name}</b>
                  <span>
                    <span className="muted small">
                      {plan.setMap.get(c.setKey)?.name} · {c.num}
                    </span>
                    <span className={`fl-why k-${p.why}`}>{p.label}</span>
                  </span>
                </span>
                <span className="fl-max">
                  <span className="muted small">max</span>
                  <b className="num">
                    {euro(p.max)}
                    <TrustDot card={c} />
                  </b>
                  {deal && <span className="muted small">oggi</span>}
                </span>
              </button>
            )
          })}
        </section>
      )}

      {plan && plan.picks.length > 0 && (
        <div className="sell-actions">
          <Link to="/fiera" className="btn" onClick={save}>
            Vai in fiera
          </Link>
          <button className="btn ghost" onClick={copy}>
            {copied ? <Check /> : <ClipboardCopy />}
            {copied ? 'Copiata' : 'Copia la lista'}
          </button>
          <CmWantsButton
            where="la lista della fiera"
            label="Cardmarket"
            className="btn ghost"
            get={() => plan.picks.map((p) => {
              const c = plan.cardMap.get(p.key)!
              return { game: c.game, apiId: c.apiId, name: c.name, n: 1 }
            })}
          />
        </div>
      )}
      <p className="muted small" style={{ marginTop: 12 }}>
        Prima le carte che chiudono un set (tutte insieme), poi desideri e carte sotto prezzo. Il “max” è quanto pagarla al massimo: l’offerta buona di oggi se c’è, o il tuo prezzo dei desideri.
      </p>
      {open && <CardSheet cardKey={open} onClose={() => setOpen(undefined)} />}
    </div>
  )
}
