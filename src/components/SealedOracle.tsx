// Il consiglio dell'Oracolo dei sigillati (idea 59), nella scheda di un sigillato.
// Se la prova sul passato non è andata abbastanza bene, l'Oracolo non dà consigli e lo dice.
import { Radar } from 'lucide-react'
import { month } from '../lib/oracle2Card'
import { sealedAdvice } from '../lib/sealed'
import { useSealedOracle } from '../lib/useReprint'
import { euro } from '../lib/value'

export function SealedOracleBox({ tcg, price, mine }: { tcg?: number; price?: number; mine?: boolean }) {
  const o = useSealedOracle()
  if (!o || !tcg) return null
  if (!o.ok)
    return (
      <p className="muted small sor-wait">
        <Radar aria-hidden="true" /> L’Oracolo dei sigillati sta ancora imparando: per dare consigli gli servono più settimane di prezzi{o.weeks ? ` (ne ha ${o.weeks})` : ''}.
      </p>
    )
  const a = sealedAdvice(o, tcg, price)
  if (!a) return null
  const when = month(o.h * 7)
  return (
    <section className={`sor ${a.buy ? 'buy' : ''}`} aria-label="L’Oracolo">
      <div className="sor-head">
        <span className="mono-label">L’Oracolo</span>
        <b>{a.buy ? (mine ? 'Tieni' : 'Compra') : 'Nessun consiglio forte'}</b>
      </div>
      {a.buy && a.lo != null && a.hi != null ? (
        <p>
          Entro {when} è più probabile che salga: <b className="num">tra {euro(Math.max(a.lo, price ?? 0))} e {euro(a.hi)}</b>.
        </p>
      ) : (
        <p>Per i prossimi 3 mesi non vede una salita abbastanza probabile ({a.p} su 100).</p>
      )}
      {a.why.length > 0 && (
        <ul className="sor-why">
          {a.why.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}
      <p className="muted small">
        Messo alla prova su {Math.round((o.weeks ?? 0) / 4.3)} mesi di prezzi dei sigillati: quando dice «compra», ha avuto ragione <b>{o.score} volte su 100</b> (a caso: {o.base}). I prezzi passati vengono dal mercato americano: l’Oracolo guarda come si muovono, non il prezzo in dollari.
      </p>
    </section>
  )
}
