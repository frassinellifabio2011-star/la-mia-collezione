import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { setUrl } from '../components/common'
import { createCustomSet, parseChecklist } from '../lib/catalog'

/** Crea un set personalizzato (es. Tomodachi Press) */
export function NewSet() {
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [publisher, setPublisher] = useState('Tomodachi Press')
  const [year, setYear] = useState('')
  const [count, setCount] = useState('')
  const [list, setList] = useState('')
  const [saving, setSaving] = useState(false)

  const entries = parseChecklist(list, Number(count) || 0)
  const canSave = name.trim() && entries.length > 0

  const save = async () => {
    if (!canSave) return
    setSaving(true)
    const key = await createCustomSet({
      name,
      publisher,
      releaseDate: year ? `${year}-01-01` : undefined,
      entries,
    })
    navigate(setUrl(key), { replace: true })
  }

  return (
    <div className="page-pad narrow-page">
      <h1>Nuovo set</h1>
      <p className="muted">
        Per le collezioni senza database pubblico. Crei la checklist una volta, poi segni le carte come negli altri
        set: album, mancolista, doppie e prezzi a mano.
      </p>

      <label className="field">
        <span>Nome del set *</span>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="es. Cuphead – Out of the Cards" />
      </label>
      <div className="presets row gap wrap">
        {['Cuphead – Out of the Cards', 'Release the Creatures: Dinosaurs', 'Masterpiece Card Series', 'Masterpiece Card Series – Promo'].map(
          (p) => (
            <button key={p} className="chip" onClick={() => setName(p)}>
              {p}
            </button>
          ),
        )}
      </div>

      <div className="two-col">
        <label className="field">
          <span>Editore</span>
          <input value={publisher} onChange={(e) => setPublisher(e.target.value)} />
        </label>
        <label className="field narrow">
          <span>Anno</span>
          <input value={year} onChange={(e) => setYear(e.target.value.replace(/\D/g, '').slice(0, 4))} inputMode="numeric" />
        </label>
      </div>

      <label className="field">
        <span>Checklist (una carta per riga, facoltativa)</span>
        <textarea
          rows={8}
          value={list}
          onChange={(e) => setList(e.target.value)}
          placeholder={'1 Cuphead\n2 Mugman\n3 King Dice\n…\n\nPuoi incollarla da un elenco: il numero all’inizio viene riconosciuto da solo.'}
        />
      </label>

      {!list.trim() && (
        <label className="field narrow">
          <span>…oppure solo il numero di carte</span>
          <input value={count} onChange={(e) => setCount(e.target.value.replace(/\D/g, ''))} inputMode="numeric" placeholder="es. 120" />
        </label>
      )}

      {entries.length > 0 && (
        <p className="muted small">
          Verranno create <b>{entries.length}</b> carte
          {list.trim() ? `: ${entries.slice(0, 3).map((e) => `${e.num} ${e.name}`).join(', ')}${entries.length > 3 ? '…' : ''}` : ''}.
          Potrai rinominarle, aggiungerne altre e mettere le foto in seguito.
        </p>
      )}

      <div className="row gap">
        <button className="btn" onClick={save} disabled={!canSave || saving}>
          Crea set
        </button>
        <button className="btn ghost" onClick={() => navigate(-1)}>
          Annulla
        </button>
      </div>
    </div>
  )
}
