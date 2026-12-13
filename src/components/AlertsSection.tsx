import { Bell, BellOff, Loader2 } from 'lucide-react'
import { useState } from 'react'
import { disablePush, enablePush, pushSupported, setPrefs, useAlerts, type AlertPrefs } from '../lib/alerts'
import { showToast } from '../lib/toast'

const LABELS: [keyof AlertPrefs, string][] = [
  ['wishes', 'Un desiderio (carta o sigillato) scende sotto il tuo prezzo'],
  ['risers', 'Una tua carta sale molto, raggiunge il tuo obiettivo di vendita o un tuo sigillato rischia una ristampa'],
  ['ebay', 'Un desiderio è in vendita su eBay sotto il tuo prezzo'],
  ['sets', 'Esce un nuovo set Tomodachi Press'],
]

/** Profilo: avvisi sul telefono anche ad app chiusa */
export function AlertsSection() {
  const { on, prefs } = useAlerts()
  const [busy, setBusy] = useState(false)
  const toggle = async () => {
    setBusy(true)
    try {
      if (on) {
        await disablePush()
        showToast('Avvisi spenti')
      } else {
        await enablePush()
        showToast('Avvisi attivi: il controllo dei prezzi è ogni mattina')
      }
    } catch (e) {
      showToast((e as Error).message, { tone: 'error' })
    }
    setBusy(false)
  }
  return (
    <div className="lp alerts-box" id="avvisi">
      <div className="lp-row">
        {busy ? <Loader2 className="spin" /> : on ? <Bell /> : <BellOff />}
        <span className="lp-t">
          <b>Avvisi sul telefono</b>
          <small>
            {pushSupported()
              ? 'ogni mattina controllo i prezzi delle tue carte e dei desideri, anche ad app chiusa'
              : "su iPhone funzionano solo con l'app installata sulla schermata Home"}
          </small>
        </span>
        {pushSupported() && <button className="sw" role="switch" aria-checked={on} aria-label="Avvisi sul telefono" onClick={toggle} disabled={busy} />}
      </div>
      {on && (
        <div className="lp-body alert-prefs">
          {LABELS.map(([k, label]) => (
            <label key={k} className="check">
              <input type="checkbox" checked={prefs[k]} onChange={(e) => setPrefs({ ...prefs, [k]: e.target.checked })} />
              {label}
            </label>
          ))}
        </div>
      )}
    </div>
  )
}
