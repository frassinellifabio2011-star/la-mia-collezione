import { useLiveQuery } from 'dexie-react-hooks'
import { Clapperboard, Plus, ScanBarcode } from 'lucide-react'
import { useEffect, useCallback, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { db, type MovieFormat } from '../db'
import { BarcodeScanner } from '../components/BarcodeScanner'
import { idx, SearchInput, useCountUp } from '../components/common'
import { MovieSheet } from '../components/MovieSheet'
import { Photo } from '../components/Photo'
import { findByEan, FORMAT_LABEL, movieValue } from '../lib/movies'
import { matches } from '../lib/search'
import { showToast } from '../lib/toast'
import { euro } from '../lib/value'
import { SectionNav } from '../components/SectionNav'

type Filter = 'all' | MovieFormat | 'steelbook'
type Sort = 'recent' | 'title' | 'value'

export function Movies() {
  const navigate = useNavigate()
  const all = useLiveQuery(() => db.movies.orderBy('addedAt').reverse().toArray())
  const [filter, setFilter] = useState<Filter>('all')
  const [sort, setSort] = useState<Sort>('recent')
  const [q, setQ] = useState('')
  const [params, setParams] = useSearchParams()
  const [scan, setScan] = useState(params.get('scan') === '1')
  useEffect(() => {
    if (params.get('scan')) setParams({}, { replace: true })
  }, [params, setParams])
  // dopo il salvataggio apriamo l'elemento appena creato. Il segnale si cancella solo
  // dopo che la pagina è davvero comparsa (React può scartare il primo disegno)
  const [open, setOpen] = useState<string | undefined>(() => sessionStorage.getItem('openMovie') ?? undefined)
  useEffect(() => sessionStorage.removeItem('openMovie'), [])

  const list = useMemo(() => {
    const out = (all ?? []).filter(
      (m) =>
        (filter === 'all' || (filter === 'steelbook' ? m.edition === 'Steelbook' : m.format === filter)) &&
        (!q.trim() || [m.title, m.director, m.ean, m.notes].some((t) => matches(t, q.trim()))),
    )
    if (sort === 'title') out.sort((a, b) => a.title.localeCompare(b.title, 'it'))
    if (sort === 'value') out.sort((a, b) => movieValue(b) - movieValue(a))
    return out
  }, [all, filter, q, sort])

  const total = (all ?? []).reduce((a, m) => a + movieValue(m), 0)
  const animTotal = useCountUp(total)
  const formats = [...new Set((all ?? []).map((m) => m.format))]
  const steel = (all ?? []).some((m) => m.edition === 'Steelbook')

  // codice letto: se ce l'hai già lo apriamo, altrimenti si aggiunge
  const onDetect = useCallback(
    async (code: string) => {
      setScan(false)
      const found = await findByEan(code)
      if (found) {
        showToast(`Ce l'hai già: ${found.title}`)
        setOpen(found.key)
      } else navigate(`/bluray/nuovo?ean=${code}`)
    },
    [navigate],
  )
  const closeScan = useCallback(() => setScan(false), [])

  return (
    <div className="page-pad">
      <SectionNav section="collezione" />
      <header className="uniques-head">
        <div>
          <div className="eyebrow">Film e serie</div>
          <h1>Blu-ray</h1>
        </div>
        <div className="row gap">
          <button className="btn ghost icon" onClick={() => setScan(true)} aria-label="Scansiona codice a barre" title="Scansiona codice a barre">
            <ScanBarcode />
          </button>
          <Link to="/bluray/nuovo" className="btn">
            <Plus />
            Aggiungi
          </Link>
        </div>
      </header>

      {all && all.length > 0 && (
        <div className="stats uniques-stats">
          <div className="stat">
            <div className="stat-num num">{all.length}</div>
            <div className="stat-label">film</div>
          </div>
          <div className="stat">
            <div className="stat-num num">{all.filter((m) => m.edition === 'Steelbook').length}</div>
            <div className="stat-label">steelbook</div>
          </div>
          <div className="stat">
            <div className="stat-num num gold-text">{euro(animTotal)}</div>
            <div className="stat-label">valore</div>
          </div>
        </div>
      )}

      {all?.length === 0 && (
        <div className="empty-state big-empty">
          <Clapperboard className="empty-icon" />
          <h2>La tua videoteca</h2>
          <p>
            Scansiona il codice a barre sul retro della custodia oppure cerca il titolo: copertina, anno e regia arrivano
            da soli. In negozio, scansionando un Blu-ray scopri subito se ce l'hai già.
          </p>
          <div className="row gap wrap center">
            <button className="btn" onClick={() => setScan(true)}>
              <ScanBarcode />
              Scansiona
            </button>
            <Link to="/bluray/nuovo" className="btn ghost">
              <Plus />
              Cerca per titolo
            </Link>
          </div>
        </div>
      )}

      {all && all.length > 0 && (
        <>
          <div className="row gap wrap filters movie-filters" style={{ marginTop: 18 }}>
            <button className={`chip ${filter === 'all' ? 'active' : ''}`} onClick={() => setFilter('all')}>
              Tutti
            </button>
            {formats.map((f) => (
              <button key={f} className={`chip ${filter === f ? 'active' : ''}`} onClick={() => setFilter(f)}>
                {FORMAT_LABEL[f]}
              </button>
            ))}
            {steel && (
              <button className={`chip ${filter === 'steelbook' ? 'active' : ''}`} onClick={() => setFilter('steelbook')}>
                Steelbook
              </button>
            )}
            <select className="chip select" value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Ordina">
              <option value="recent">Più recenti</option>
              <option value="title">Titolo A–Z</option>
              <option value="value">Più preziosi</option>
            </select>
            <SearchInput small value={q} onChange={setQ} placeholder="Titolo, regista, codice…" />
          </div>

          <div className="shelf">
            {list.map((m, i) => (
              <button key={m.key} className={`movie f-${m.format}`} style={idx(i)} onClick={() => setOpen(m.key)}>
                <div className="movie-cover">
                  {m.photos[0] ? <Photo imageKey={m.photos[0]} alt={m.title} /> : <span className="movie-nocover">{m.title}</span>}
                  <span className="movie-band">{FORMAT_LABEL[m.format]}</span>
                  {m.edition === 'Steelbook' && <span className="kind-tag steel">Steelbook</span>}
                </div>
                <div className="movie-title">{m.title}</div>
                <div className="muted small">
                  {m.year ?? ''}
                  {movieValue(m) > 0 ? ` · ${euro(movieValue(m))}` : ''}
                </div>
              </button>
            ))}
          </div>
          {list.length === 0 && <p className="muted center">Nessun film trovato.</p>}
        </>
      )}

      {scan && <BarcodeScanner onDetect={onDetect} onClose={closeScan} />}
      {open && (
        <MovieSheet
          movieKey={open}
          onClose={() => setOpen(undefined)}
          onNav={(dir) => {
            const i = list.findIndex((m) => m.key === open)
            const next = list[i + dir]
            if (next) setOpen(next.key)
          }}
        />
      )}
    </div>
  )
}
