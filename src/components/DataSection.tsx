// Profilo: di quando sono i dati che arrivano da soli (prezzi, Oracolo, affari…)
import { useDataChecks } from '../lib/stato'

const when = (days: number) => (days === 0 ? 'oggi' : days === 1 ? 'ieri' : `${days} giorni fa`)

export function DataSection() {
  const list = useDataChecks()
  if (!list?.length) return null
  return (
    <div id="dati">
      <h3 className="cond-off-h">Dati automatici</h3>
      <div className="lp">
        {list.map((c) => (
          <div key={c.id} className="lp-row">
            <span className="lp-t">
              <b>{c.label}</b>
              <small>{c.late ? `fermo: ${c.why}` : 'a posto'}</small>
            </span>
            <span className={`num data-age ${c.late ? 'late' : ''}`}>{when(c.days)}</span>
          </div>
        ))}
      </div>
      <p className="muted small">Se qualcosa si ferma te lo dico in Home e con una notifica.</p>
    </div>
  )
}
