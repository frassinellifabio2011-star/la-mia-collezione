// Quanto è sicuro il prezzo: etichetta con il perché (scheda carta) e pallino colorato (liste)
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type CardRec } from '../db'
import { priceTrust, TRUST_LABEL, type TrustResult } from '../lib/priceTrustCore'
import { euro, fitVariant, histOf, fromUs, marketOf, marketPrice, seenPrice } from '../lib/value'
import { daysLeft } from '../lib/seenCore'

/** Il giudizio sul prezzo di mercato della carta (niente per i prezzi scritti a mano e le carte personalizzate) */
export function trustOf(card: CardRec | undefined, hist?: { d: string; p: number }[]): TrustResult | undefined {
  if (!card || card.game === 'custom' || card.manualPrice != null) return undefined
  const seen = seenPrice(card, 'normal')
  if (seen?.exact) return { level: 'ok', reasons: [`Prezzo visto su Cardmarket per una copia Near Mint: ${euro(seen.p)}. Vale ancora ${daysLeft(seen.from)} giorni.`] }
  if (seen) return { level: 'check', reasons: [`Ricavato dal prezzo visto nell’altra lingua (${euro(seen.from.p)}).`] }
  const price = marketPrice(card, fitVariant(card, 'normal')) ?? card.prices?.holo
  if (price != null && fromUs(card))
    return {
      level: 'check',
      reasons: ['Carta vecchia: il listino di Cardmarket mescola copie rovinate e lingue diverse. Uso il prezzo americano delle copie Near Mint, ridotto al livello europeo.'],
      advice: 'prima di comprare o vendere guarda gli annunci veri in quella lingua e condizione.',
    }
  return priceTrust({ price, market: marketOf(card), note: card.priceNote, src: card.priceSrc, jp: card.apiId?.startsWith('jp-'), at: card.priceAt, hist: histOf(card, hist) })
}

export function TrustBox({ card }: { card: CardRec }) {
  const hist = useLiveQuery(() => db.prices.get(card.key), [card.key])
  const t = trustOf(card, hist?.points)
  if (!t) return null
  return (
    <details className={`trust-box ${t.level}`} open={t.level !== 'ok'}>
      <summary>
        <span className={`trust-badge ${t.level}`}>
          <i />
          {TRUST_LABEL[t.level]}
        </span>
        <span className="muted small">quanto è sicuro il prezzo</span>
      </summary>
      <ul>
        {t.reasons.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ul>
      {t.advice && (
        <p className="trust-advice">
          <b>Cosa fare:</b> {t.advice}
        </p>
      )}
    </details>
  )
}

export function TrustDot({ card }: { card: CardRec | undefined }) {
  const t = trustOf(card)
  if (!t || t.level === 'ok') return null
  return <i className={`trust-dot ${t.level}`} title={`Prezzo ${TRUST_LABEL[t.level].toLowerCase()}`} aria-label={`prezzo ${TRUST_LABEL[t.level].toLowerCase()}`} role="img" />
}
