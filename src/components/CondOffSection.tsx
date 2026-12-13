// Impostazioni: quanto vale una copia rovinata rispetto a una Near Mint (sconto sul prezzo Cardmarket)
import { useState } from 'react'
import { COND_OFF_DEFAULT, CONDS, getCondOff, setCondOff } from '../lib/value'

export function CondOffSection() {
  const [off, setOff] = useState(getCondOff)
  const change = (id: string, v: string) => {
    const n = Math.min(100, Math.max(0, Number(v.replace(',', '.')) || 0)) / 100
    const next = { ...off, [id]: n }
    setOff(next)
    setCondOff(next)
  }
  const isDefault = CONDS.every((c) => (off[c.id] ?? 0) === (COND_OFF_DEFAULT[c.id] ?? 0))
  return (
    <div className="cond-off">
      <p className="muted small">
        Sconto sul prezzo di Cardmarket per le copie in condizioni peggiori. Vale per il valore della collezione; le gradate e le carte con un tuo prezzo restano come sono.
      </p>
      <div className="cond-off-grid">
        {CONDS.map((c) => (
          <label key={c.id} className="cond-off-cell">
            <span className="mono-label">{c.id}</span>
            <span className="cond-off-in">
              −<input type="number" inputMode="numeric" min="0" max="100" step="5" defaultValue={Math.round((off[c.id] ?? 0) * 100)} key={`${c.id}-${isDefault}`} onBlur={(e) => change(c.id, e.target.value)} aria-label={`Sconto per ${c.label}`} />%
            </span>
          </label>
        ))}
      </div>
      {!isDefault && (
        <button
          className="link-btn"
          onClick={() => {
            setOff({ ...COND_OFF_DEFAULT })
            setCondOff({ ...COND_OFF_DEFAULT })
          }}
        >
          Torna ai valori di partenza
        </button>
      )}
    </div>
  )
}
