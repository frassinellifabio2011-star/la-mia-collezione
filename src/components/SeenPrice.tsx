// «Ho visto questo prezzo»: scrivi quanto costa davvero su Cardmarket, per versione, lingua e condizione
import { Check, ExternalLink, Eye } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { db, type CardRec, type OwnedRec, type SetRec, type Variant } from '../db'
import { CARD_LANGS, LANG_LABEL, type CardLang } from '../lib/langPriceCore'
import { langLink } from '../lib/links'
import { allSeen, daysLeft, isFresh, removeSeen, saveSeen, seenId, useSeenVersion, type Seen, type SeenKind } from '../lib/seen'
import { haptic, showToast } from '../lib/toast'
import { condFactor, CONDS, euro, fitVariant, isWest, lotValue, mainOf, priceFor, VARIANT_LABEL, variantsOf } from '../lib/value'
import { Sheet } from './Sheet'

const SEEN_CONDS = CONDS.filter((c) => c.id !== 'MT')
const condLabel = (id: string) => CONDS.find((c) => c.id === id)?.label ?? id
export const dayLabel = (t: number) => {
  const d = Math.round((new Date().setHours(12, 0, 0, 0) - new Date(t).setHours(12, 0, 0, 0)) / 86400000)
  return d <= 0 ? 'oggi' : d === 1 ? 'ieri' : new Date(t).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' })
}
export type SeenStart = Partial<{ v: Variant; l: CardLang; c: string }>

/** Da dove parte il modulo: la copia di maggior valore che hai, se ne hai segnato i dettagli */
export function startOf(card: CardRec, owned?: OwnedRec): SeenStart {
  const lot = (owned?.lots ?? []).filter((l) => !l.grade && (!l.lang || l.lang === 'IT' || l.lang === 'EN')).sort((a, b) => (lotValue(card, b) ?? 0) - (lotValue(card, a) ?? 0))[0]
  const v = lot?.variant ?? (Object.entries(owned?.qty ?? {}).find(([, n]) => (n ?? 0) > 0)?.[0] as Variant | undefined)
  return { v, l: lot?.lang as CardLang | undefined, c: lot?.cond === 'MT' ? 'NM' : lot?.cond }
}

/** Scheda carta: il pulsante, sempre in alto */
export function SeenButton({ card, set, owned }: { card: CardRec; set?: SetRec; owned?: OwnedRec }) {
  const [open, setOpen] = useState<SeenStart>()
  if (!isWest(card) || card.manualPrice != null) return null
  return (
    <>
      <button className="btn ghost seen-open" onClick={() => setOpen(startOf(card, owned))}>
        <Eye />
        Ho visto il prezzo
      </button>
      {open && <SeenSheet card={card} set={set} start={open} onClose={() => setOpen(undefined)} />}
    </>
  )
}

/** Scheda carta: i prezzi già visti */
export function SeenBox({ card, set }: { card: CardRec; set?: SetRec }) {
  useSeenVersion()
  const [open, setOpen] = useState<SeenStart>()
  if (!isWest(card) || card.manualPrice != null) return null
  const mine = allSeen()
    .filter((s) => s.k === card.key && isFresh(s))
    .sort((a, b) => a.v.localeCompare(b.v) || a.l.localeCompare(b.l) || SEEN_CONDS.findIndex((c) => c.id === a.c) - SEEN_CONDS.findIndex((c) => c.id === b.c))
  if (!mine.length) return null
  const many = variantsOf(card).length > 1
  return (
    <section className="seen-box" aria-label="Prezzi visti da te">
      <div className="seen-list">
        <h3>Prezzi visti</h3>
        <p className="muted small">Valgono 60 giorni. Poi torna la stima, già corretta con quello che hai visto.</p>
        <ul>
          {mine.map((s) => (
            <SeenRow key={seenId(s)} s={s} many={many} onEdit={() => setOpen({ v: s.v as Variant, l: s.l, c: s.c })} />
          ))}
        </ul>
      </div>
      {open && <SeenSheet card={card} set={set} start={open} onClose={() => setOpen(undefined)} />}
    </section>
  )
}

export function SeenRow({ s, many, name, onEdit }: { s: Seen; many?: boolean; name?: string; onEdit?: () => void }) {
  const what = [many || name ? VARIANT_LABEL[s.v as Variant] : '', LANG_LABEL[s.l], condLabel(s.c)].filter(Boolean).join(' · ')
  return (
    <li className="seen-row">
      <button onClick={onEdit} disabled={!onEdit} aria-label={`Aggiorna ${name ?? ''} ${what}`}>
        <span>
          <b>{name ?? what}</b>
          <small>
            {name ? `${what} · ` : ''}
            {s.s}, {dayLabel(s.t)}
            {isFresh(s) ? ` · ancora ${daysLeft(s)} giorni` : ' · scaduto, insegna ancora'}
          </small>
        </span>
        <b className="num">{euro(s.p)}</b>
      </button>
      <button className="link-btn" onClick={() => removeSeen(s).then(() => showToast('Prezzo tolto: torna la stima'))} aria-label={`Togli ${name ?? ''} ${what}`}>
        Togli
      </button>
    </li>
  )
}

/** Il modulo che sale dal basso */
export function SeenSheet({ card, set, start, onClose, onSaved }: { card: CardRec; set?: SetRec; start?: SeenStart; onClose: () => void; onSaved?: () => void }) {
  const variants = variantsOf(card)
  const [v, setV] = useState<Variant>(fitVariant(card, start?.v ?? 'normal'))
  const [l, setL] = useState<CardLang>(start?.l ?? mainOf(card))
  const [c, setC] = useState(start?.c && SEEN_CONDS.some((x) => x.id === start.c) ? start.c : 'NM')
  const [s, setS] = useState<SeenKind>('annuncio')
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const theSet = useLiveQuery(async () => set ?? (await db.sets.get(card.setKey)), [card.setKey, set])
  const p = Number(text.replace(',', '.'))
  const good = p > 0 && p < 1e6
  const before = lotValue(card, { id: '', variant: v, n: 1, lang: l, cond: c }) ?? (priceFor(card, v, l) ?? 0) * condFactor(c)
  const diff = good ? Math.round((p - before) * 100) / 100 : 0
  const save = async (close: () => void) => {
    if (!good || busy) return
    setBusy(true)
    try {
      await saveSeen(card, { v, l, c, p: Math.round(p * 100) / 100, s })
      haptic(20)
      showToast(`Salvato: ${euro(p)}`)
      close()
      onSaved?.()
    } catch {
      setBusy(false)
      showToast('Non sono riuscito a salvare: riprova', { tone: 'error' })
    }
  }
  const pick = <T extends string>(label: string, now: T, set: (x: T) => void, xs: { id: T; label: string }[]) => (
    <div className="seen-pick" role="radiogroup" aria-label={label}>
      <span>{label}</span>
      <div className="buy-where">
        {xs.map((x) => (
          <button key={x.id} type="button" role="radio" aria-checked={x.id === now} className={`chip ${x.id === now ? 'active' : ''}`} onClick={() => set(x.id)}>
            {x.label}
          </button>
        ))}
      </div>
    </div>
  )
  // il modulo sta sopra la scheda: i trascinamenti non devono arrivare a quella sotto
  const stop = (e: { stopPropagation: () => void }) => e.stopPropagation()
  return (
    <div onTouchStart={stop} onTouchMove={stop} onTouchEnd={stop}>
      <Sheet label="Quanto costa davvero?" onClose={onClose}>
        {(close) => (
          <form
            className="seen-form"
            onSubmit={(e) => {
              e.preventDefault()
              save(close)
            }}
          >
            <div>
              <h2>Quanto costa davvero?</h2>
              <p className="muted">
                {card.name}
                {theSet ? `, ${theSet.name}` : ''} · {card.num}
              </p>
            </div>
            {pick('Lingua', l, setL, CARD_LANGS.map((x) => ({ id: x, label: LANG_LABEL[x] })))}
            {variants.length > 1 && pick('Versione', v, setV, variants.map((x) => ({ id: x, label: VARIANT_LABEL[x] })))}
            {pick('Condizione', c, setC, SEEN_CONDS)}
            <a className="btn ghost" href={langLink(card, theSet, l)} target="_blank" rel="noreferrer">
              Apri su Cardmarket
              <ExternalLink />
            </a>
            <label className="field seen-price">
              <span>Prezzo di una copia {condLabel(c)} (€)</span>
              <input inputMode="decimal" value={text} onChange={(e) => setText(e.target.value.replace(/[^\d.,]/g, ''))} placeholder={before > 0 ? before.toFixed(2).replace('.', ',') : '0,00'} />
            </label>
            {pick('Dove l’hai visto', s, setS, [
              { id: 'annuncio', label: 'In un annuncio' },
              { id: 'vendita', label: 'Venduta a questo prezzo' },
            ])}
            {s === 'annuncio' && (
              <div className="seen-tip">
                <b>Quale annuncio guardare</b>
                <p>Il terzo più basso tra quelli {condLabel(c)} nella stessa lingua e versione, senza spedizione. Il primo spesso è un’occasione o un errore.</p>
              </div>
            )}
            {good && before > 0 && (
              <p className="seen-diff">
                La stima era {euro(before)}: {Math.abs(diff) < 0.01 ? 'era giusta.' : `avevo sbagliato di ${euro(Math.abs(diff))}.`}
              </p>
            )}
            <button className="btn" disabled={!good || busy}>
              <Check />
              Salva e correggi le stime
            </button>
          </form>
        )}
      </Sheet>
    </div>
  )
}
