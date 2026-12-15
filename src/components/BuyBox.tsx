// Scheda carta: segna un acquisto (prezzo, dove) per la pagella dei tuoi acquisti
import { ShoppingBag } from 'lucide-react'
import { useEffect, useState } from 'react'
import { db, type CardRec } from '../db'
import { changeQty, newLotId, saveLot } from '../lib/catalog'
import { CARD_LANGS, LANG_LABEL, type CardLang } from '../lib/langPriceCore'
import { addPurchase } from '../lib/purchases'
import { cachedCoach, ensureHist, riseBefore } from '../lib/coach'
import { coachWarning, type Coach } from '../lib/coachCore'
import { overPct, pctLabel, WHERE_LABEL, WHERES, type Where } from '../lib/purchasesCore'
import { haptic, showToast } from '../lib/toast'
import { euro, fitVariant, mainLang, pairOf, priceFor } from '../lib/value'

export function BuyBox({ card }: { card: CardRec }) {
  const [open, setOpen] = useState(false)
  const [price, setPrice] = useState('')
  const [n, setN] = useState(1)
  const [where, setWhere] = useState<Where>(() => (localStorage.getItem('acq-where') as Where) || 'cardmarket')
  const two = pairOf(card)?.IT != null // carta con prezzo italiano e inglese: conta la lingua che hai comprato
  const [lang, setLang] = useState<CardLang>(mainLang)
  const market = priceFor(card, 'normal', lang)
  const paid = Number(price.replace(',', '.'))
  const pct = market && paid > 0 ? overPct(paid, market * n) : undefined
  // l'allenatore: se stai per ripetere un'abitudine che ti è costata, te lo dice (una cosa sola)
  const [coach, setCoach] = useState<{ c: Coach; rise?: number }>()
  useEffect(() => {
    if (!open) return
    let on = true
    Promise.all([cachedCoach(), ensureHist([card])]).then(([c]) => {
      if (on) setCoach({ c, rise: card.game === 'pokemon' ? riseBefore(card.apiId, new Date().toLocaleDateString('sv-SE')) : undefined })
    })
    return () => {
      on = false
    }
  }, [open, card])
  const warn = coach ? coachWarning(coach.c, { w: where, paid: paid > 0 ? paid / n : 0, market, rise: coach.rise }) : undefined

  if (!open)
    return (
      <button className="btn ghost small buy-open" onClick={() => setOpen(true)}>
        <ShoppingBag />
        Segna un acquisto
      </button>
    )

  const save = async () => {
    if (!(paid > 0)) return
    // non l'avevi ancora: entra nella collezione
    const have = (await db.owned.get(card.key))?.total ?? 0
    if (!have) await changeQty(card, fitVariant(card, 'normal'), n)
    await addPurchase(card, paid, where, n, undefined, lang)
    // lingua diversa dalla principale: la copia va segnata, altrimenti conterebbe come le altre
    if (two && !have && lang !== mainLang()) await saveLot(card, { id: newLotId(), variant: fitVariant(card, 'normal'), n, lang })
    localStorage.setItem('acq-where', where)
    haptic(30)
    showToast(`Acquisto segnato: ${euro(paid)}`)
    setPrice('')
    setN(1)
    setOpen(false)
  }

  return (
    <section className="buy-box" aria-label="Segna un acquisto">
      <h3>L’hai appena comprata?</h3>
      <div className="buy-row">
        <label className="field">
          <span>Quanto l’hai pagata (€)</span>
          <input type="number" inputMode="decimal" step="0.01" min="0" autoFocus value={price} onChange={(e) => setPrice(e.target.value)} placeholder={market ? euro(market * n) : ''} />
        </label>
        <label className="field buy-n">
          <span>Copie</span>
          <input type="number" inputMode="numeric" min="1" value={n} onChange={(e) => setN(Math.max(1, Number(e.target.value) || 1))} />
        </label>
      </div>
      {two && (
        <div className="buy-where" role="radiogroup" aria-label="Lingua">
          {CARD_LANGS.map((l) => (
            <button key={l} role="radio" aria-checked={l === lang} className={`chip ${l === lang ? 'active' : ''}`} onClick={() => setLang(l)}>
              {LANG_LABEL[l]}
            </button>
          ))}
        </div>
      )}
      <div className="buy-where" role="radiogroup" aria-label="Dove">
        {WHERES.map((w) => (
          <button key={w} role="radio" aria-checked={w === where} className={`chip ${w === where ? 'active' : ''}`} onClick={() => setWhere(w)}>
            {WHERE_LABEL[w]}
          </button>
        ))}
      </div>
      {pct != null && market && (
        <p className={`buy-verdict ${pct > 0.04 ? 'over' : pct < -0.04 ? 'under' : ''}`}>
          {Math.abs(pct) < 0.02 ? (
            <>Hai pagato <b>come il mercato</b> di oggi ({euro(market * n)}).</>
          ) : (
            <>
              Hai pagato <b>{pct > 0 ? `il ${pctLabel(pct).slice(1)} sopra` : `il ${pctLabel(pct).slice(1)} sotto`}</b> il mercato di oggi ({euro(market * n)}).
            </>
          )}
        </p>
      )}
      {warn && (
        <p className="coach-warn" role="note">
          <b>Attento: la solita trappola.</b> {warn}
        </p>
      )}
      <div className="row gap">
        <button className="btn" onClick={save} disabled={!(paid > 0)}>
          Salva l’acquisto
        </button>
        <button className="btn ghost" onClick={() => setOpen(false)}>
          Annulla
        </button>
      </div>
    </section>
  )
}
