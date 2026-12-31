import { ask } from '../components/Ask'
import { ArrowDownLeft, ArrowUpRight, ChevronLeft, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { db, type ShipDirection } from '../db'
import { CARRIERS, deleteShipment, guessCarrier, PLATFORMS, saveShipment, STEPS } from '../lib/shipments'
import { showToast } from '../lib/toast'

const toNum = (v: string) => (v.trim() === '' ? undefined : Number(v.replace(',', '.')) || 0)

export function ShipmentForm() {
  const param = useParams().key
  const editKey = param ? decodeURIComponent(param) : undefined
  const [params] = useSearchParams()
  const navigate = useNavigate()

  const [loaded, setLoaded] = useState(!editKey)
  const [direction, setDirection] = useState<ShipDirection>(params.get('dir') === 'out' ? 'out' : 'in')
  const [title, setTitle] = useState('')
  const [counterpart, setCounterpart] = useState('')
  const [platform, setPlatform] = useState('Vinted')
  const [carrier, setCarrier] = useState('poste')
  const [carrierTouched, setCarrierTouched] = useState(false)
  const [tracking, setTracking] = useState('')
  const [cost, setCost] = useState('')
  const [amount, setAmount] = useState('')
  const [status, setStatus] = useState(0)
  const [notes, setNotes] = useState('')
  const [by, setBy] = useState('')

  useEffect(() => {
    if (!editKey) return
    db.shipments.get(editKey).then((s) => {
      if (!s) return navigate('/spedizioni', { replace: true })
      setDirection(s.direction)
      setTitle(s.title)
      setCounterpart(s.counterpart ?? '')
      setPlatform(s.platform ?? 'Altro')
      setCarrier(s.carrier ?? 'altro')
      setCarrierTouched(true)
      setTracking(s.tracking ?? '')
      setCost(s.cost?.toString() ?? '')
      setAmount(s.amount?.toString() ?? '')
      setStatus(s.status)
      setNotes(s.notes ?? '')
      setBy(s.by ? new Date(s.by - new Date(s.by).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '')
      setLoaded(true)
    })
  }, [editKey, navigate])

  const steps = STEPS[direction]

  const save = async () => {
    if (!title.trim()) return
    await saveShipment({
      key: editKey,
      direction,
      title: title.trim(),
      counterpart: counterpart.trim() || undefined,
      platform,
      carrier,
      tracking: tracking.trim() || undefined,
      cost: toNum(cost),
      amount: toNum(amount),
      status: Math.min(status, steps.length - 1),
      notes: notes.trim() || undefined,
      by: direction === 'out' && by ? new Date(by).getTime() : undefined,
    })
    showToast(editKey ? 'Spedizione aggiornata' : 'Spedizione aggiunta')
    navigate(`/spedizioni?tab=${direction}`, { replace: true })
  }

  if (!loaded) return <div className="page-pad" />

  return (
    <div className="page-pad narrow-page">
      <header className="set-head" style={{ marginBottom: 18 }}>
        <button className="btn ghost icon" onClick={() => navigate(-1)} aria-label="Indietro">
          <ChevronLeft />
        </button>
        <div>
          <div className="eyebrow">Spedizioni</div>
          <h1>{editKey ? 'Modifica spedizione' : 'Nuova spedizione'}</h1>
        </div>
      </header>

      <div className="segmented" style={{ marginBottom: 18 }}>
        <span className="seg-pill" style={{ transform: direction === 'out' ? 'translateX(100%)' : 'none' }} />
        <button className={direction === 'in' ? 'active' : ''} onClick={() => setDirection('in')}>
          <ArrowDownLeft />
          In arrivo
        </button>
        <button className={direction === 'out' ? 'active' : ''} onClick={() => setDirection('out')}>
          <ArrowUpRight />
          In partenza
        </button>
      </div>

      <label className="field">
        <span>Cosa contiene *</span>
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={direction === 'in' ? 'es. Lotto 20 carte Pokémon 151' : 'es. Charizard ex venduto'} />
      </label>

      <div className="field">
        <span>Dove</span>
        <div className="row gap wrap">
          {PLATFORMS.map((p) => (
            <button key={p} type="button" className={`chip ${platform === p ? 'active' : ''}`} onClick={() => setPlatform(p)}>
              {p}
            </button>
          ))}
        </div>
      </div>

      <label className="field">
        <span>{direction === 'in' ? 'Venditore' : 'Acquirente'}</span>
        <input value={counterpart} onChange={(e) => setCounterpart(e.target.value)} placeholder="Nome utente o negozio" />
      </label>

      <label className="field">
        <span>Codice di tracciamento</span>
        <input
          value={tracking}
          autoCapitalize="characters"
          onChange={(e) => {
            const v = e.target.value
            setTracking(v)
            const g = guessCarrier(v)
            if (g && !carrierTouched) setCarrier(g)
          }}
          placeholder="Puoi aggiungerlo anche dopo"
        />
      </label>

      <div className="field">
        <span>Corriere</span>
        <div className="row gap wrap">
          {CARRIERS.map((c) => (
            <button
              key={c.id}
              type="button"
              className={`chip ${carrier === c.id ? 'active' : ''}`}
              onClick={() => {
                setCarrier(c.id)
                setCarrierTouched(true)
              }}
            >
              {c.name}
            </button>
          ))}
        </div>
      </div>

      <div className="field">
        <span>Stato</span>
        <div className="row gap wrap">
          {steps.map((s, n) => (
            <button key={s} type="button" className={`chip ${status === n ? 'active' : ''}`} onClick={() => setStatus(n)}>
              {s}
            </button>
          ))}
        </div>
      </div>

      {direction === 'out' && (
        <label className="field">
          <span>Spedisci entro</span>
          <input type="datetime-local" value={by} onChange={(e) => setBy(e.target.value)} />
        </label>
      )}

      <div className="two-col">
        <label className="field">
          <span>Spese di spedizione (€)</span>
          <input inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} placeholder="0,00" />
        </label>
        <label className="field">
          <span>{direction === 'in' ? 'Prezzo pagato (€)' : 'Incasso (€)'}</span>
          <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0,00" />
        </label>
      </div>

      <label className="field">
        <span>Note</span>
        <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Punto di ritiro, accordi…" />
      </label>

      <div className="row gap form-actions wrap">
        <button className="btn" onClick={save} disabled={!title.trim()}>
          {editKey ? 'Salva' : 'Aggiungi spedizione'}
        </button>
        <button className="btn ghost" onClick={() => navigate(-1)}>
          Annulla
        </button>
        {editKey && (
          <button
            className="btn danger"
            onClick={async () => {
              if (!(await ask({ title: 'Eliminare questa spedizione?', ok: 'Elimina', danger: true }))) return
              await deleteShipment(editKey)
              showToast('Spedizione eliminata')
              navigate('/spedizioni', { replace: true })
            }}
          >
            <Trash2 />
            Elimina
          </button>
        )}
      </div>
    </div>
  )
}
