import { Loader2 } from 'lucide-react'
import { usePriceStatus } from '../lib/autoPrices'

/** "Aggiorno i prezzi… 120/3400": compare solo mentre lavora */
export function PriceStatus() {
  const st = usePriceStatus()
  if (!st.running || !st.total) return null
  return (
    <div className="price-status" role="status">
      <Loader2 className="spin" />
      <span>
        Aggiorno i prezzi… <b className="num">{Math.min(st.done, st.total).toLocaleString('it-IT')}</b> / {st.total.toLocaleString('it-IT')}
      </span>
    </div>
  )
}
