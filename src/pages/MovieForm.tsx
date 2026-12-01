import { useLiveQuery } from 'dexie-react-hooks'
import { Camera, Check, ChevronLeft, ImagePlus, Loader2, ScanBarcode, Search, Star, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { db, type MovieFormat } from '../db'
import { LOCATIONS_LIST_ID } from '../lib/locations'
import { BarcodeScanner } from '../components/BarcodeScanner'
import { Photo } from '../components/Photo'
import { CONDITIONS, EDITIONS, FORMAT_LABEL, lookupEan, readCoverTitle, saveCoverFromUrl, saveMovie, searchFilms, type EanInfo, type FilmHit } from '../lib/movies'
import { showToast } from '../lib/toast'
import { savePhoto } from '../lib/uniques'

const FORMATS: MovieFormat[] = ['bluray', '4k', 'dvd', '3d']
const toNum = (v: string) => (v.trim() === '' ? undefined : Number(v.replace(',', '.')) || 0)

/** Aggiunta / modifica di un Blu-ray */
export function MovieForm() {
  const param = useParams().key
  const editKey = param ? decodeURIComponent(param) : undefined
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const camRef = useRef<HTMLInputElement>(null)
  const galRef = useRef<HTMLInputElement>(null)

  const [loaded, setLoaded] = useState(!editKey)
  const [ean, setEan] = useState(params.get('ean') ?? '')
  const [title, setTitle] = useState('')
  const [year, setYear] = useState('')
  const [director, setDirector] = useState('')
  const [format, setFormat] = useState<MovieFormat>('bluray')
  const [edition, setEdition] = useState('Standard')
  const [condition, setCondition] = useState('Come nuovo')
  const [paid, setPaid] = useState('')
  const [value, setValue] = useState('')
  const [notes, setNotes] = useState('')
  const [location, setLocation] = useState('')
  const [photos, setPhotos] = useState<string[]>([])
  const [wikiId, setWikiId] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [scan, setScan] = useState(false)

  // ricerca del film su Wikipedia
  const [q, setQ] = useState('')
  const [hits, setHits] = useState<FilmHit[]>()
  const [searching, setSearching] = useState(false)
  const [picking, setPicking] = useState<string>()
  const [known, setKnown] = useState<EanInfo>()
  const [reading, setReading] = useState<string>()
  const coverRef = useRef<HTMLInputElement>(null)

  // foto caricate in questa sessione: se annulli le cancelliamo
  const added = useRef<string[]>([])
  const saved = useRef(false)
  useEffect(
    () => () => {
      if (!saved.current && added.current.length) db.images.bulkDelete(added.current)
    },
    [],
  )

  const duplicate = useLiveQuery(
    () => (ean.length >= 8 ? db.movies.where('ean').equals(ean).filter((m) => m.key !== editKey).first() : undefined),
    [ean, editKey],
  )

  useEffect(() => {
    if (!editKey) return
    db.movies.get(editKey).then((m) => {
      if (!m) return navigate('/bluray', { replace: true })
      setEan(m.ean ?? '')
      setTitle(m.title)
      setYear(m.year ?? '')
      setDirector(m.director ?? '')
      setFormat(m.format)
      setEdition(m.edition ?? 'Standard')
      setCondition(m.condition ?? 'Come nuovo')
      setPaid(m.paid?.toString() ?? '')
      setValue(m.value?.toString() ?? '')
      setNotes(m.notes ?? '')
      setLocation(m.location ?? '')
      setPhotos(m.photos)
      setWikiId(m.wikiId)
      setLoaded(true)
    })
  }, [editKey, navigate])

  const search = async (query = q) => {
    if (!query.trim()) return
    setSearching(true)
    try {
      setHits(await searchFilms(query.trim()))
    } catch {
      showToast('Ricerca non disponibile: sei offline?', { tone: 'error' })
    }
    setSearching(false)
  }

  const pick = async (h: FilmHit) => {
    setPicking(h.id)
    setTitle(h.title)
    if (h.year) setYear(h.year)
    if (h.director) setDirector(h.director)
    setWikiId(h.id)
    if (h.image) {
      try {
        const key = await saveCoverFromUrl(h.image)
        added.current.push(key)
        setPhotos((p) => [key, ...p])
      } catch {
        /* immagine non disponibile: puoi fotografare la copertina */
      }
    }
    setPicking(undefined)
    setHits(undefined)
    setQ('')
  }

  // codice a barre nuovo: lo cerchiamo nell'archivio dei codici
  useEffect(() => {
    if (editKey || title || ean.length < 8) return
    let stop = false
    lookupEan(ean).then((info) => {
      if (stop || !info) return
      setKnown(info)
      if (info.format) setFormat(info.format)
      if (info.source !== 'open-products-facts') {
        // già visto: titolo, anno e regista sono quelli che avevi salvato
        setYear(info.year ?? '')
        setDirector(info.director ?? '')
      }
      setQ(info.title)
      search(info.title)
    })
    return () => {
      stop = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ean, editKey])

  /** Foto della copertina: la teniamo come copertina e leggiamo il titolo */
  const fromCover = async (f?: File) => {
    if (!f) return
    setReading('Leggo la copertina… (la prima volta scarico il lettore)')
    try {
      const key = await savePhoto(f)
      added.current.push(key)
      setPhotos((p) => [key, ...p])
      const lines = await readCoverTitle(f, (p) => setReading(`Leggo la copertina… ${Math.round(p * 100)}%`))
      setReading(undefined)
      if (!lines.length) return showToast('Non riesco a leggere il titolo: scrivilo tu', { tone: 'error' })
      const query = lines.slice(0, 2).join(' ')
      setQ(query)
      await search(query)
    } catch {
      setReading(undefined)
      showToast('Lettura non riuscita: la prima volta serve internet', { tone: 'error' })
    }
  }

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
    const key = await saveMovie({
      key: editKey,
      title: title.trim(),
      ean: ean.trim() || undefined,
      year: year.trim() || undefined,
      director: director.trim() || undefined,
      format,
      edition,
      condition,
      photos,
      wikiId,
      paid: toNum(paid),
      value: toNum(value),
      notes: notes.trim() || undefined,
      location: location.trim() || undefined,
    })
    showToast(editKey ? 'Modifiche salvate' : 'Aggiunto alla videoteca')
    sessionStorage.setItem('openMovie', key)
    navigate('/bluray', { replace: true })
  }

  const onDetect = useCallback((code: string) => {
    setScan(false)
    setEan(code)
  }, [])
  const closeScan = useCallback(() => setScan(false), [])

  if (!loaded) return <div className="page-pad" />

  return (
    <div className="page-pad narrow-page">
      <header className="set-head" style={{ marginBottom: 18 }}>
        <button className="btn ghost icon" onClick={() => navigate(-1)} aria-label="Indietro">
          <ChevronLeft />
        </button>
        <div>
          <div className="eyebrow">Blu-ray</div>
          <h1>{editKey ? 'Modifica film' : 'Nuovo film'}</h1>
        </div>
      </header>

      <label className="field">
        <span>Codice a barre (EAN)</span>
        <div className="row gap">
          <input inputMode="numeric" value={ean} onChange={(e) => setEan(e.target.value.replace(/\D/g, ''))} placeholder="es. 8031179951243" />
          <button className="btn ghost icon" onClick={() => setScan(true)} aria-label="Scansiona" type="button">
            <ScanBarcode />
          </button>
        </div>
      </label>
      {duplicate && (
        <p className="warn-box">
          Hai già questo codice: <b>{duplicate.title}</b> ({FORMAT_LABEL[duplicate.format]}).
        </p>
      )}

      {!title && !editKey && (
        <div className="film-search">
          <form
            className="row gap"
            onSubmit={(e) => {
              e.preventDefault()
              search()
            }}
          >
            <label className="search-wrap">
              <Search />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cerca il film (es. Il gladiatore)" autoFocus={!ean} />
            </label>
            <button className="btn" disabled={!q.trim() || searching}>
              {searching ? <Loader2 className="spin" /> : 'Cerca'}
            </button>
          </form>
          {known && (
            <p className="known-ean small">
              <ScanBarcode />
              <span>
                Codice riconosciuto: <b>{known.title}</b>
                {known.format ? ` · ${FORMAT_LABEL[known.format]}` : ''}
                <span className="muted">
                  {' '}
                  ({known.source === 'collezione' ? 'ce l’hai già' : known.source === 'archivio' ? 'visto da te in passato' : known.source === 'condiviso' ? 'archivio condiviso dei collezionisti' : 'archivio Open Products Facts'})
                </span>
              </span>
            </p>
          )}
          <button type="button" className="btn ghost small cover-read" onClick={() => coverRef.current?.click()} disabled={!!reading}>
            {reading ? <Loader2 className="spin" /> : <Camera />}
            {reading ?? 'Fotografa la copertina: leggo il titolo'}
          </button>
          <input ref={coverRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => fromCover(e.target.files?.[0])} />
          {hits && hits.length === 0 && <p className="muted small">Nessun film trovato: prova un altro titolo o compila a mano qui sotto.</p>}
          {hits && hits.length > 0 && (
            <div className="film-hits">
              {hits.map((h) => (
                <button key={h.id} className="film-hit" onClick={() => pick(h)} disabled={!!picking}>
                  {h.image ? <img src={h.image} alt="" loading="lazy" /> : <span className="film-noimg" />}
                  <span className="film-info">
                    <b>{h.title}</b>
                    <span className="muted small">{h.description}</span>
                  </span>
                  {picking === h.id ? <Loader2 className="spin" /> : <Check className="film-pick" />}
                </button>
              ))}
            </div>
          )}
          <p className="muted small">I dati arrivano da Wikipedia. Puoi sempre correggerli o fotografare la tua copertina.</p>
        </div>
      )}

      <div className="field">
        <span>Copertina e foto (la prima è la copertina)</span>
        <div className="photo-strip">
          {photos.map((p, i) => (
            <div key={p} className={`photo-thumb ${i === 0 ? 'cover' : ''}`}>
              <Photo imageKey={p} />
              <button className="thumb-btn remove" onClick={() => setPhotos((ps) => ps.filter((x) => x !== p))} aria-label="Togli foto">
                <X />
              </button>
              {i > 0 ? (
                <button className="thumb-btn star" onClick={() => setPhotos((ps) => [p, ...ps.filter((x) => x !== p)])} aria-label="Usa come copertina">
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
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Titolo del film" />
      </label>
      <div className="two-col">
        <label className="field narrow">
          <span>Anno</span>
          <input inputMode="numeric" value={year} onChange={(e) => setYear(e.target.value.replace(/\D/g, '').slice(0, 4))} />
        </label>
        <label className="field">
          <span>Regia</span>
          <input value={director} onChange={(e) => setDirector(e.target.value)} />
        </label>
      </div>

      <div className="field">
        <span>Formato</span>
        <div className="row gap wrap">
          {FORMATS.map((f) => (
            <button key={f} type="button" className={`chip ${format === f ? 'active' : ''}`} onClick={() => setFormat(f)}>
              {FORMAT_LABEL[f]}
            </button>
          ))}
        </div>
      </div>
      <div className="field">
        <span>Edizione</span>
        <div className="row gap wrap">
          {EDITIONS.map((e) => (
            <button key={e} type="button" className={`chip ${edition === e ? 'active' : ''}`} onClick={() => setEdition(e)}>
              {e}
            </button>
          ))}
        </div>
      </div>
      <div className="field">
        <span>Condizioni</span>
        <div className="row gap wrap">
          {CONDITIONS.map((c) => (
            <button key={c} type="button" className={`chip ${condition === c ? 'active' : ''}`} onClick={() => setCondition(c)}>
              {c}
            </button>
          ))}
        </div>
      </div>

      <div className="two-col">
        <label className="field">
          <span>Pagato (€)</span>
          <input inputMode="decimal" value={paid} onChange={(e) => setPaid(e.target.value)} placeholder="0,00" />
        </label>
        <label className="field">
          <span>Valore stimato (€)</span>
          <input inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} placeholder="0,00" />
        </label>
      </div>
      <p className="muted small" style={{ marginTop: -4 }}>
        Per il valore guarda gli annunci venduti su eBay: trovi i link nella scheda del film.
      </p>

      <label className="field">
        <span>Dove si trova</span>
        <input list={LOCATIONS_LIST_ID} value={location} onChange={(e) => setLocation(e.target.value)} placeholder="es. Scaffale soggiorno" />
      </label>

      <label className="field">
        <span>Note</span>
        <textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Lingue, contenuti speciali, dove l'hai preso…" />
      </label>

      <div className="row gap form-actions">
        <button className="btn" onClick={save} disabled={!title.trim() || busy}>
          {editKey ? 'Salva modifiche' : 'Aggiungi alla videoteca'}
        </button>
        <button className="btn ghost" onClick={() => navigate(-1)}>
          Annulla
        </button>
      </div>

      {scan && <BarcodeScanner onDetect={onDetect} onClose={closeScan} />}
    </div>
  )
}
