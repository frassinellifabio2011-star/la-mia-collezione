import { Camera, ChevronLeft, Crop, ImagePlus, Star, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { db, type UniqueKind } from '../db'
import { Photo } from '../components/Photo'
import { PhotoEditor, type EditState } from '../components/PhotoEditor'
import { showToast } from '../lib/toast'
import { KIND_LABEL, saveUnique, savePhoto } from '../lib/uniques'
import { LOCATIONS_LIST_ID } from '../lib/locations'

const TITLE_HINT: Record<UniqueKind, string> = {
  sketch: 'es. Cuphead – sketch a china',
  alterazione: 'es. Charizard full art alterato',
  custom: 'es. Umbreon custom full art',
  artistproof: 'es. Mew – artist proof',
  sigillato: 'es. Elite Trainer Box 151',
  altro: 'es. Cuphead – sketch a china',
}
const KINDS: UniqueKind[] = ['sketch', 'alterazione', 'custom', 'artistproof', 'altro']

const toNum = (v: string) => (v.trim() === '' ? undefined : Number(v.replace(',', '.')) || 0)

/** Aggiunta / modifica di una sketch card o alterazione */
export function UniqueForm() {
  const param = useParams().key
  const editKey = param ? decodeURIComponent(param) : undefined
  const navigate = useNavigate()
  const camRef = useRef<HTMLInputElement>(null)
  const galRef = useRef<HTMLInputElement>(null)

  const [loaded, setLoaded] = useState(!editKey)
  const [kind, setKind] = useState<UniqueKind>('sketch')
  // i sigillati non si aggiungono più: resta la scelta solo per quelli salvati prima
  const [oldSealed, setOldSealed] = useState(false)
  const kinds: UniqueKind[] = oldSealed ? [...KINDS, 'sigillato'] : KINDS
  const [title, setTitle] = useState('')
  const [artist, setArtist] = useState('')
  const [franchise, setFranchise] = useState('')
  const [baseCard, setBaseCard] = useState('')
  const [edition, setEdition] = useState('1/1')
  const [paid, setPaid] = useState('')
  const [value, setValue] = useState('')
  const [acquiredAt, setAcquiredAt] = useState('')
  const [notes, setNotes] = useState('')
  const [qty, setQty] = useState('1')
  const [location, setLocation] = useState('')
  const [photos, setPhotos] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  // foto caricate in questa sessione: se annulli le cancelliamo
  const added = useRef<string[]>([])
  // foto sistemate in questa modifica: si riparte sempre dall'originale, con le regolazioni di prima
  const edits = useRef(new Map<string, { orig: string; state: EditState }>())
  const [editing, setEditing] = useState<string>()
  const saved = useRef(false)
  useEffect(
    () => () => {
      if (!saved.current && added.current.length) db.images.bulkDelete(added.current)
    },
    [],
  )

  // in modifica: carichiamo i dati esistenti
  useEffect(() => {
    if (!editKey) return
    db.uniques.get(editKey).then((u) => {
      if (!u) return navigate('/unici', { replace: true })
      setKind(u.kind)
      setOldSealed(u.kind === 'sigillato')
      setTitle(u.title)
      setArtist(u.artist ?? '')
      setFranchise(u.franchise ?? '')
      setBaseCard(u.baseCard ?? '')
      setEdition(u.edition ?? '')
      setPaid(u.paid?.toString() ?? '')
      setValue(u.value?.toString() ?? '')
      setAcquiredAt(u.acquiredAt ?? '')
      setNotes(u.notes ?? '')
      setQty(String(u.qty ?? 1))
      setLocation(u.location ?? '')
      setPhotos(u.photos)
      setLoaded(true)
    })
  }, [editKey, navigate])

  const addFiles = async (files: FileList | null) => {
    if (!files?.length) return
    setBusy(true)
    try {
      const keys = await Promise.all([...files].map((f) => savePhoto(f)))
      added.current.push(...keys)
      setPhotos((p) => [...p, ...keys])
    } catch {
      showToast('Non riesco a leggere la foto', { tone: 'error' })
    }
    setBusy(false)
  }

  const save = async () => {
    if (!title.trim()) return
    setBusy(true)
    saved.current = true
    // copie intermedie delle foto sistemate e poi non usate
    const unused = added.current.filter((k) => !photos.includes(k))
    if (unused.length) await db.images.bulkDelete(unused)
    const key = await saveUnique({
      key: editKey,
      kind,
      title: title.trim(),
      artist: artist.trim() || undefined,
      franchise: franchise.trim() || undefined,
      baseCard: baseCard.trim() || undefined,
      edition: edition.trim() || undefined,
      paid: toNum(paid),
      value: toNum(value),
      acquiredAt: acquiredAt || undefined,
      notes: notes.trim() || undefined,
      qty: kind === 'sigillato' ? Math.max(1, Number(qty) || 1) : undefined,
      location: location.trim() || undefined,
      photos,
    })
    showToast(editKey ? 'Modifiche salvate' : 'Pezzo aggiunto alla galleria')
    sessionStorage.setItem('openUnique', key)
    navigate('/unici', { replace: true })
  }

  if (!loaded) return <div className="page-pad" />

  return (
    <div className="page-pad narrow-page">
      <header className="set-head" style={{ marginBottom: 18 }}>
        <button className="btn ghost icon" onClick={() => navigate(-1)} aria-label="Indietro">
          <ChevronLeft />
        </button>
        <div>
          <div className="eyebrow">Pezzi unici</div>
          <h1>{editKey ? 'Modifica pezzo' : 'Nuovo pezzo'}</h1>
        </div>
      </header>

      <div className="kind-picker" role="radiogroup" aria-label="Tipo di pezzo">
        {kinds.map((k) => (
          <button key={k} type="button" role="radio" aria-checked={kind === k} className={`chip ${kind === k ? 'active' : ''}`}
            onClick={() => {
              setKind(k)
              // gli artist proof hanno una numerazione loro (es. AP 3/10): via l'1/1 proposto
              if (k === 'artistproof' && edition === '1/1') setEdition('')
              if (k !== 'artistproof' && edition === '') setEdition('1/1')
            }}
          >
            {k === 'sketch' ? 'Sketch' : KIND_LABEL[k]}
          </button>
        ))}
      </div>

      <div className="field">
        <span>Foto (la prima è la copertina)</span>
        <div className="photo-strip">
          {photos.map((p, i) => (
            <div key={p} className={`photo-thumb ${i === 0 ? 'cover' : ''}`}>
              <button className="thumb-open" onClick={() => setEditing(p)} aria-label="Sistema la foto">
                <Photo imageKey={p} />
                <span className="thumb-btn edit" aria-hidden="true">
                  <Crop />
                </span>
              </button>
              <button
                className="thumb-btn remove"
                onClick={() => setPhotos((ps) => ps.filter((x) => x !== p))}
                aria-label="Togli foto"
              >
                <X />
              </button>
              {i > 0 ? (
                <button
                  className="thumb-btn star"
                  onClick={() => setPhotos((ps) => [p, ...ps.filter((x) => x !== p)])}
                  aria-label="Usa come copertina"
                >
                  <Star />
                </button>
              ) : (
                <span className="cover-tag">Copertina</span>
              )}
            </div>
          ))}
          <button className="photo-add" onClick={() => camRef.current?.click()} disabled={busy}>
            <Camera />
            <span>Scatta</span>
          </button>
          <button className="photo-add" onClick={() => galRef.current?.click()} disabled={busy}>
            <ImagePlus />
            <span>Galleria</span>
          </button>
        </div>
        <input ref={camRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => addFiles(e.target.files)} />
        <input ref={galRef} type="file" accept="image/*" multiple hidden onChange={(e) => addFiles(e.target.files)} />
      </div>

      <label className="field">
        <span>Titolo *</span>
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={TITLE_HINT[kind]}
        />
      </label>

      <div className="two-col">
        <label className="field">
          <span>Artista</span>
          <input value={artist} onChange={(e) => setArtist(e.target.value)} placeholder="Nome dell'artista" />
        </label>
        <label className="field">
          <span>Serie / gioco</span>
          <input value={franchise} onChange={(e) => setFranchise(e.target.value)} placeholder="Pokémon, Cuphead…" />
        </label>
      </div>

      {kind === 'sigillato' && (
        <label className="field narrow">
          <span>Quanti ne hai</span>
          <input inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value.replace(/\D/g, ''))} />
        </label>
      )}

      {(kind === 'alterazione' || kind === 'custom' || kind === 'artistproof') && (
        <label className="field">
          <span>{kind === 'alterazione' ? 'Carta originale' : 'Carta di riferimento (facoltativa)'}</span>
          <input value={baseCard} onChange={(e) => setBaseCard(e.target.value)} placeholder="es. Charizard ex 199/165 – 151" />
        </label>
      )}

      <div className="two-col">
        <label className="field">
          <span>Numerazione</span>
          <input value={edition} onChange={(e) => setEdition(e.target.value)} placeholder={kind === 'artistproof' ? 'es. AP 3/10' : '1/1'} />
        </label>
        <label className="field">
          <span>Data acquisto</span>
          <input type="date" value={acquiredAt} onChange={(e) => setAcquiredAt(e.target.value)} />
        </label>
      </div>

      <div className="two-col">
        <label className="field">
          <span>{kind === 'sigillato' ? 'Pagato per pezzo (€)' : 'Pagato (€)'}</span>
          <input inputMode="decimal" value={paid} onChange={(e) => setPaid(e.target.value)} placeholder="0,00" />
        </label>
        <label className="field">
          <span>{kind === 'sigillato' ? 'Valore per pezzo (€)' : 'Valore stimato (€)'}</span>
          <input inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} placeholder="0,00" />
        </label>
      </div>

      <label className="field">
        <span>Dove si trova</span>
        <input list={LOCATIONS_LIST_ID} value={location} onChange={(e) => setLocation(e.target.value)} placeholder="es. Vetrinetta" />
      </label>

      <label className="field">
        <span>Note</span>
        <textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Tecnica, dove l'hai preso, certificato…" />
      </label>

      <div className="row gap form-actions">
        <button className="btn" onClick={save} disabled={!title.trim() || busy}>
          {editKey ? 'Salva modifiche' : 'Aggiungi alla galleria'}
        </button>
        <button className="btn ghost" onClick={() => navigate(-1)}>
          Annulla
        </button>
      </div>
      {editing && (
        <PhotoEditor
          key={editing}
          imageKey={edits.current.get(editing)?.orig ?? editing}
          initial={edits.current.get(editing)?.state}
          onClose={() => setEditing(undefined)}
          onDone={async (blob, state) => {
            const key = await savePhoto(blob)
            added.current.push(key)
            edits.current.set(key, { orig: edits.current.get(editing)?.orig ?? editing, state })
            setPhotos((ps) => ps.map((x) => (x === editing ? key : x)))
            setEditing(undefined)
          }}
        />
      )}
    </div>
  )
}
