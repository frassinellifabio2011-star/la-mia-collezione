import { Bell, BellOff, Loader2 } from 'lucide-react'
import { useState } from 'react'
import { disablePush, enablePush, pushSupported, setPrefs, useAlerts, type AlertPrefs } from '../lib/alerts'
import { showToast } from '../lib/toast'

const LABELS: [keyof AlertPrefs, string][] = [
  ['wishes', 'Un desiderio scende sotto il tuo prezzo'],
  ['risers', 'Una tua carta sale molto di valore'],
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
    <section className="card-box alerts-box" id="avvisi">
      <h2>
        <Bell />
        Avvisi sul telefono
      </h2>
      <p className="muted small">
        Ogni mattina controllo i prezzi delle tue carte e dei tuoi desideri e, se c'è qualcosa da sapere, ti mando una notifica anche ad app chiusa.
      </p>
      {pushSupported() ? (
        <button className={`btn ${on ? 'ghost' : ''}`} onClick={toggle} disabled={busy}>
          {busy ? <Loader2 className="spin" /> : on ? <BellOff /> : <Bell />}
          {on ? 'Spegni gli avvisi' : 'Attiva gli avvisi'}
        </button>
      ) : (
        <p className="muted small">Su iPhone gli avvisi funzionano solo con l'app installata sulla schermata Home.</p>
      )}
      {on && (
        <div className="alert-prefs">
          {LABELS.map(([k, label]) => (
            <label key={k} className="check">
              <input type="checkbox" checked={prefs[k]} onChange={(e) => setPrefs({ ...prefs, [k]: e.target.checked })} />
              {label}
            </label>
          ))}
        </div>
      )}
    </section>
  )
}
