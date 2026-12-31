// I pezzi in comune tra «Mi conviene?» e «Quanto offrire»: perché la compri, quale copia, la più bassa su Cardmarket, il verdetto
import { ExternalLink } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useRef, useState, type ReactNode } from 'react'
import type { CardRec, SetRec, Variant } from '../db'
import { RESALE_MAX, RESALE_MIN, RESALE_PCT } from '../lib/buyCore'
import { canRemember, getResalePct, RESALE_KEY, selLabel, versionsOf, type CopySel, type CopyTrust } from '../lib/copyPick'
import { putExtra } from '../lib/extras'
import { readEuro } from '../lib/flipCore'
import { CARD_LANGS, LANG_LABEL } from '../lib/langPriceCore'
import { langLink, marketLinks } from '../lib/links'
import { allSeen, removeSeen, restoreSeen, saveSeen, seenId, type Seen } from '../lib/seen'
import { showToast } from '../lib/toast'
import { CONDS, euro } from '../lib/value'

export type Why = 'tieni' | 'rivendi'

export function WhySwitch({ why, onChange }: { why: Why; onChange: (w: Why) => void }) {
  return (
    <div className="segmented auc-mode" role="radiogroup" aria-label="Perché la compri">
      <span className="seg-pill" style={{ transform: `translateX(${why === 'rivendi' ? 100 : 0}%)` }} />
      <button role="radio" aria-checked={why === 'tieni'} className={why === 'tieni' ? 'active' : ''} onClick={() => onChange('tieni')}>
        Per la collezione
      </button>
      <button role="radio" aria-checked={why === 'rivendi'} className={why === 'rivendi' ? 'active' : ''} onClick={() => onChange('rivendi')}>
        Per rivendere
      </button>
    </div>
  )
}

export function Chips<T extends string>({ label, now, onPick, xs }: { label: string; now?: T; onPick: (x: T) => void; xs: { id: T; label: string; long?: string }[] }) {
  return (
    <div className="seen-pick" role="radiogroup" aria-label={label}>
      <span>{label}</span>
      <div className="buy-where">
        {xs.map((x) => (
          <button key={x.id} type="button" role="radio" aria-checked={x.id === now} aria-label={x.long} className={`chip ${x.id === now ? 'active' : ''}`} onClick={() => onPick(x.id)}>
            {x.label}
          </button>
        ))}
      </div>
    </div>
  )
}

const COND_CHIPS = CONDS.filter((c) => c.id !== 'MT').map((c) => ({ id: c.id, label: c.id, long: c.label }))

export function CopyPick({ card, sel, onChange }: { card: CardRec; sel: CopySel; onChange: (s: CopySel) => void }) {
  const vs = versionsOf(card)
  return (
    <div className="copy-pick">
      {vs.length > 1 && <Chips label="Versione" now={sel.ver} onPick={(ver) => onChange({ ...sel, ver })} xs={vs} />}
      {sel.lang && <Chips label="Lingua" now={sel.lang} onPick={(lang) => onChange({ ...sel, lang })} xs={CARD_LANGS.map((id) => ({ id, label: LANG_LABEL[id] }))} />}
      <Chips label="Condizione" now={sel.cond} onPick={(cond) => onChange({ ...sel, cond })} xs={COND_CHIPS} />
    </div>
  )
}

/** La più bassa su Cardmarket, scritta da te. Da montare di nuovo (key) quando cambia la copia */
export function LowField({ card, set, sel, value, onChange, name }: { card?: CardRec; set?: SetRec; sel?: CopySel; value: string; onChange: (v: string) => void; name?: string }) {
  const [on, setOn] = useState(false)
  // cosa c'era prima di accendere la casella: se la spegni, torna
  const saved = useRef<{ p: number; before?: Seen } | undefined>(undefined)
  const link = card && (sel?.lang ? langLink(card, set, sel.lang) : marketLinks(card, set).find((l) => l.label === 'Cardmarket')?.url)
  const what = card && sel ? { v: sel.ver as Variant, l: sel.lang!, c: sel.cond } : undefined
  const canKeep = !!card && !!sel && canRemember(card, sel)
  const save = async () => {
    const p = readEuro(value)
    if (!canKeep || !card || !what || !p || saved.current?.p === p) return
    const id = seenId({ k: card.key, ...what })
    const before = saved.current ? saved.current.before : allSeen().find((s) => seenId(s) === id)
    saved.current = { p, before }
    await saveSeen(card, { ...what, p, s: 'annuncio' })
    showToast(`Ricordato per 60 giorni: ${euro(p)}`)
  }
  const undo = async () => {
    const x = saved.current
    saved.current = undefined
    if (!x || !card || !what) return
    if (x.before) await restoreSeen(x.before)
    else {
      const now = allSeen().find((s) => seenId(s) === seenId({ k: card.key, ...what }))
      if (now) await removeSeen(now)
    }
    showToast('Prezzo dimenticato')
  }
  return (
    <div className="low-field">
      <label className="field">
        <span>
          {name ? `${name}: la più bassa su Cardmarket (€)` : 'La più bassa su Cardmarket (€)'}
          {card && sel && <b> {selLabel(card, sel, false)}</b>}
        </span>
        <input inputMode="decimal" autoComplete="off" value={value} placeholder="0,00" onChange={(e) => onChange(e.target.value)} onBlur={() => on && void save()} />
      </label>
      {link && (
        <a className="btn ghost" href={link} target="_blank" rel="noreferrer">
          Cerca su Cardmarket
          <ExternalLink />
        </a>
      )}
      {canKeep && (
        <label className="low-keep">
          <input
            type="checkbox"
            checked={on}
            onChange={(e) => {
              setOn(e.target.checked)
              void (e.target.checked ? save() : undo())
            }}
          />
          <span>Ricorda questo prezzo per 60 giorni</span>
        </label>
      )}
    </div>
  )
}

export type Tone = 'yes' | 'mid' | 'no'
/** Il riquadro scuro: una risposta, il massimo da offrire e come ci si arriva */
export function Answer({ tone, title, max, maxLabel = 'Offri al massimo', rows = [], children }: { tone: Tone; title: string; max?: number; maxLabel?: string; rows?: [string, string][]; children?: ReactNode }) {
  return (
    <section className="acq-hero buy-answer" aria-live="polite">
      <div className={`buy-say ${tone}`}>{title}</div>
      {max != null && (
        <>
          <small>{maxLabel}</small>
          <div className="acq-big">
            <b className="num">{euro(max)}</b>
          </div>
        </>
      )}
      {rows.length > 0 && (
        <dl>
          {rows.map(([a, b]) => (
            <div key={a}>
              <dt>{a}</dt>
              <dd className="num">{b}</dd>
            </div>
          ))}
        </dl>
      )}
      {children}
    </section>
  )
}

export function TrustLine({ t }: { t: CopyTrust }) {
  return (
    <div className={`buy-trust ${t.level}`}>
      <i aria-hidden="true" />
      <span>
        <b>{t.title}</b>
        <small>{t.text}</small>
      </span>
    </div>
  )
}

export const useResalePct = () => useLiveQuery(getResalePct) ?? RESALE_PCT

/** Profilo: quanto puoi spendere quando compri per rivendere */
export function ResaleSection() {
  const pct = useResalePct()
  const set = (n: number) => void putExtra(RESALE_KEY, Math.min(RESALE_MAX, Math.max(RESALE_MIN, n)))
  return (
    <div className="resale-rule">
      <p className="muted small">Quanto puoi spendere, costi compresi, rispetto alla più bassa su Cardmarket. Vale per «Mi conviene?» e per «Quanto offrire».</p>
      <div className="stepper">
        <button onClick={() => set(pct - 5)} disabled={pct <= RESALE_MIN} aria-label="Meno 5">
          −
        </button>
        <b className="num" aria-live="polite">
          {pct}%
        </b>
        <button onClick={() => set(pct + 5)} disabled={pct >= RESALE_MAX} aria-label="Più 5">
          +
        </button>
      </div>
      <p className="muted small">
        Se la più bassa è 20 €, spendi al massimo <b className="num">{euro((20 * pct) / 100)}</b> in tutto.
      </p>
      {pct !== RESALE_PCT && (
        <button className="link-btn" onClick={() => set(RESALE_PCT)}>
          Torna a {RESALE_PCT}%
        </button>
      )}
    </div>
  )
}
