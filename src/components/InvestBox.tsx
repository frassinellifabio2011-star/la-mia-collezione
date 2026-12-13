// Nella scheda della carta: «È un investimento», guadagno netto se la vendi oggi, obiettivo di vendita.
// Lo stesso riquadro serve per i sigillati (UniqueSheet).
import { Check, ClipboardCopy, TrendingUp } from 'lucide-react'
import { useState } from 'react'
import type { CardRec, InvInfo, OwnedRec, UniqueRec } from '../db'
import { holdingOfCard, holdingOfSealed, netSale, sellOne, setCardInvest, setSealedInvest, today, type Holding } from '../lib/invest'
import { cardV2 } from '../lib/oracle2Card'
import { DEFAULT_FEES, type Fees, type Platform } from '../lib/sell'
import { showToast } from '../lib/toast'
import { euro } from '../lib/value'
import { askText } from './Ask'

const cmFees = (): Fees => ({ ...DEFAULT_FEES.cardmarket, ...(JSON.parse(localStorage.getItem('sell-fees') ?? '{}') as Partial<Record<Platform, Fees>>).cardmarket })
const num = (s: string) => Number(s.replace(',', '.'))
const VERDICT = { aspetta: 'Aspetta', compra: 'Compra ora', fermo: 'Nessun consiglio' } as const

export function InvestBox({ card, owned, unique, listing }: { card?: CardRec; owned?: OwnedRec; unique?: UniqueRec; listing?: string }) {
  const inv = card ? owned?.inv : unique?.inv
  const [copied, setCopied] = useState(false)
  const save = (next: InvInfo | undefined) => (card ? setCardInvest(card, next) : setSealedInvest(unique!.key, next))
  const h: Holding | undefined = inv ? (card && owned ? holdingOfCard(card, owned) : unique ? holdingOfSealed(unique) : undefined) : undefined
  const fees = cmFees()

  if (!inv || !h) {
    return (
      <div className="inv-box">
        <div className="inv-toggle">
          <span>È un investimento</span>
          <button className="sw" role="switch" aria-checked={false} aria-label="È un investimento" onClick={() => save({ at: today() })} />
        </div>
      </div>
    )
  }

  const netEach = netSale(h.each, fees)
  const net = h.paid != null ? Math.round((netEach * h.n - h.paid) * 100) / 100 : undefined
  const pct = net != null && h.paid ? Math.round((net / h.paid) * 100) : undefined
  const hit = h.target != null && h.each >= h.target
  const v = card?.game === 'pokemon' ? cardV2(card.apiId, h.each) : undefined

  const sell = async () => {
    const s = await askText({ title: 'Quanto hai incassato?', text: `Per ${h.n > 1 ? 'un pezzo' : 'questo pezzo'}, già tolte commissioni e spese.`, initial: String(netEach).replace('.', ','), ok: 'Segna venduta' })
    if (s == null) return
    const got = num(s)
    if (!(got >= 0)) return
    await sellOne(h, got)
    showToast(h.paid != null ? `Venduta: ${got - h.paid / h.n >= 0 ? 'guadagnati' : 'persi'} ${euro(Math.abs(got - h.paid / h.n))}` : 'Vendita segnata')
  }
  const copyAd = async () => {
    await navigator.clipboard.writeText(`Vendo ${listing ?? h.name} – ${euro(h.target != null && h.target > h.each ? h.target : h.each)}`)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <div className="inv-box on">
      <div className="inv-toggle">
        <span>È un investimento</span>
        <button className="sw" role="switch" aria-checked={true} aria-label="È un investimento" onClick={() => save(undefined)} />
      </div>
      <div className="inv-kv">
        <span>Comprata il</span>
        <input type="date" value={inv.at} max={today()} onChange={(e) => e.target.value && save({ ...inv, at: e.target.value })} aria-label="Data d'acquisto" />
      </div>
      <div className="inv-kv">
        <span>Pagata{h.n > 1 ? ` (${h.n} pezzi)` : ''}</span>
        <b className="num">{h.paid != null ? euro(h.paid) : '—'}</b>
      </div>
      <div className="inv-kv">
        <span>Valore oggi</span>
        <b className="num gold-text">{euro(h.value)}</b>
      </div>
      <div className="inv-kv">
        <span>Commissione Cardmarket ({Math.round(fees.pct * 1000) / 10}%)</span>
        <b className="num">−{euro(Math.round(h.each * fees.pct * h.n * 100) / 100)}</b>
      </div>
      <div className="inv-kv">
        <span>Imballo{fees.fixed ? ' e costo fisso' : ''}</span>
        <b className="num">−{euro((fees.pack + fees.fixed) * h.n)}</b>
      </div>
      <div className="inv-kv total">
        <span>Guadagno netto se vendi oggi</span>
        <b className={`num ${net != null && net < 0 ? 'down' : 'up'}`}>{net != null ? `${net >= 0 ? '+' : '−'}${euro(Math.abs(net))}${pct != null ? ` · ${pct >= 0 ? '+' : ''}${pct}%` : ''}` : 'scrivi quanto l’hai pagata'}</b>
      </div>

      <label className="inv-kv">
        <span>Obiettivo di vendita{h.n > 1 ? ' (per pezzo)' : ''}</span>
        <input
          type="number"
          inputMode="decimal"
          step="0.01"
          min="0"
          placeholder="es. 95"
          defaultValue={inv.target ?? ''}
          key={`t-${h.key}-${inv.target ?? ''}`}
          onBlur={(e) => {
            const t = e.target.value === '' ? undefined : num(e.target.value)
            if (t !== inv.target) save({ ...inv, target: t })
          }}
        />
      </label>
      {hit && (
        <p className="inv-hit">
          <TrendingUp aria-hidden="true" /> Ha superato il tuo obiettivo ({euro(h.target!)}). Buon momento per venderla.
        </p>
      )}
      {v && (
        <p className="muted small inv-oracle">
          <b>L’Oracolo: {VERDICT[v.verdict]}.</b> {v.headline.charAt(0).toUpperCase() + v.headline.slice(1).replace(/\.$/, '')}.
        </p>
      )}
      <div className="inv-actions">
        <button className="btn ghost" onClick={copyAd}>
          {copied ? <Check aria-hidden="true" /> : <ClipboardCopy aria-hidden="true" />} {copied ? 'Copiato' : 'Copia annuncio'}
        </button>
        <button className="btn" onClick={sell}>
          Segna venduta
        </button>
      </div>
    </div>
  )
}
