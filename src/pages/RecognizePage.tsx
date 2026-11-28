import { Camera, ChevronLeft, ImagePlus, Loader2, Plus, Search } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { Game } from '../db'
import { CardImage } from '../components/CardImage'
import { CardSheet } from '../components/CardSheet'
import { idx } from '../components/common'
import { quickAdd } from '../lib/catalog'
import { findCandidates, readCard, type Candidate } from '../lib/recognize'
import { showToast } from '../lib/toast'
import { euro, priceFor } from '../lib/value'

type GameChoice = 'pokemon' | 'magic' | 'both'

/** Riconosci una carta dalla foto (o scrivendo numero e sigla) */
export function RecognizePage() {
  const navigate = useNavigate()
  const camRef = useRef<HTMLInputElement>(null)
  const galRef = useRef<HTMLInputElement>(null)
  const [photo, setPhoto] = useState<string>()
  const [reading, setReading] = useState<string>()
  const [num, setNum] = useState('')
  const [total, setTotal] = useState('')
  const [code, setCode] = useState('')
  const [game, setGame] = useState<GameChoice>('pokemon')
  const [busy, setBusy] = useState<string>()
  const [cands, setCands] = useState<Candidate[]>()
  const [open, setOpen] = useState<string>()

  useEffect(
    () => () => {
      if (photo) URL.revokeObjectURL(photo)
    },
    [photo],
  )

  const games = (): Game[] => (game === 'both' ? ['pokemon', 'magic'] : [game])

  const search = async (n = num, t = total, c = code) => {
    if (!n.trim()) return showToast('Scrivi almeno il numero della carta', { tone: 'error' })
    setBusy('Cerco la carta…')
    setCands(undefined)
    try {
      setCands(await findCandidates({ num: n.trim(), total: t.trim() || undefined, codes: c.trim() ? c.trim().split(/[\s,]+/) : [] }, games()))
    } catch {
      showToast('Ricerca non riuscita: sei offline?', { tone: 'error' })
    }
    setBusy(undefined)
  }

  const onPhoto = async (f?: File) => {
    if (!f) return
    setPhoto(URL.createObjectURL(f))
    setCands(undefined)
    setReading(undefined)
    setBusy('Leggo la carta… (la prima volta scarico il lettore)')
    try {
      const r = await readCard(f, (p) => setBusy(`Leggo la carta… ${Math.round(p * 100)}%`))
      setReading(r.text.replace(/\s+/g, ' ').trim().slice(0, 120))
      setNum(r.num ?? '')
      setTotal(r.total ?? '')
      setCode(r.codes.slice(0, 3).join(' '))
      if (r.num) await search(r.num, r.total ?? '', r.codes.join(' '))
      else {
        setBusy(undefined)
        showToast('Non riesco a leggere il numero: scrivilo tu qui sotto', { tone: 'error' })
      }
    } catch {
      setBusy(undefined)
      showToast('Lettura non riuscita: sei offline? La prima volta serve internet', { tone: 'error' })
    }
  }

  return (
    <div className="page-pad narrow-page">
      <header className="set-head" style={{ marginBottom: 18 }}>
        <button className="btn ghost icon" onClick={() => navigate(-1)} aria-label="Indietro">
          <ChevronLeft />
        </button>
        <div>
          <div className="eyebrow">Carte</div>
          <h1>Riconosci dalla foto</h1>
        </div>
      </header>

      <section className="card-box recog-box">
        <p className="muted" style={{ marginTop: 0 }}>
          Fotografa la carta dritta e con buona luce: leggo il <b>numero</b> stampato in basso (es. 025/198) e la{' '}
          <b>sigla del set</b>. La foto resta sul telefono.
        </p>
        <div className="row gap wrap">
          <button className="btn" onClick={() => camRef.current?.click()} disabled={!!busy}>
            <Camera />
            Fotografa la carta
          </button>
          <button className="btn ghost" onClick={() => galRef.current?.click()} disabled={!!busy}>
            <ImagePlus />
            Dalla galleria
          </button>
        </div>
        <input ref={camRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => onPhoto(e.target.files?.[0])} />
        <input ref={galRef} type="file" accept="image/*" hidden onChange={(e) => onPhoto(e.target.files?.[0])} />
        {photo && (
          <div className="recog-photo">
            <img src={photo} alt="Foto della carta" />
            {busy && (
              <span className="recog-scan">
                <span />
              </span>
            )}
          </div>
        )}
        {reading && <p className="muted small">Letto: “{reading}”</p>}
      </section>

      <section className="card-box">
        <h2 className="box-title">{photo ? 'Controlla cosa ho letto' : 'Oppure scrivi tu'}</h2>
        <div className="row gap wrap" style={{ marginBottom: 12 }}>
          {(
            [
              ['pokemon', 'Pokémon'],
              ['magic', 'Magic'],
              ['both', 'Entrambi'],
            ] as [GameChoice, string][]
          ).map(([g, l]) => (
            <button key={g} className={`chip ${game === g ? 'active' : ''}`} onClick={() => setGame(g)}>
              {l}
            </button>
          ))}
        </div>
        <form
          className="recog-form"
          onSubmit={(e) => {
            e.preventDefault()
            search()
          }}
        >
          <label className="field">
            <span>Numero</span>
            <input value={num} onChange={(e) => setNum(e.target.value.toUpperCase())} placeholder="025" autoCapitalize="characters" />
          </label>
          <span className="recog-slash">/</span>
          <label className="field">
            <span>Totale</span>
            <input value={total} onChange={(e) => setTotal(e.target.value.toUpperCase())} placeholder="198" inputMode="numeric" />
          </label>
          <label className="field">
            <span>Sigla set</span>
            <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="SVI" autoCapitalize="characters" />
          </label>
          <button className="btn" disabled={!!busy || !num.trim()}>
            {busy ? <Loader2 className="spin" /> : <Search />}
          </button>
        </form>
        {busy && <p className="muted small">{busy}</p>}
      </section>

      {cands && (
        <section className="section">
          <div className="section-head">
            <h2>{cands.length ? (cands.length === 1 ? 'Trovata!' : 'È una di queste?') : 'Nessuna carta trovata'}</h2>
          </div>
          {cands.length === 0 && (
            <p className="muted">Controlla numero, totale e sigla (la sigla aiuta molto quando più set hanno lo stesso totale).</p>
          )}
          <div className="recog-grid">
            {cands.map((c, i) => (
              <div key={c.card.key} className="recog-cand" style={idx(i)}>
                <button className="recog-img" onClick={() => setOpen(c.card.key)}>
                  <CardImage card={c.card} />
                </button>
                <div className="recog-info">
                  <b>{c.card.name}</b>
                  <span className="muted small">
                    {c.set.name} · {c.card.num}
                    {priceFor(c.card) != null ? ` · ${euro(priceFor(c.card))}` : ''}
                  </span>
                  <button
                    className="btn small"
                    onClick={async () => {
                      await quickAdd(c.card)
                    }}
                  >
                    <Plus />
                    Aggiungi
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {open && <CardSheet cardKey={open} onClose={() => setOpen(undefined)} />}
    </div>
  )
}
