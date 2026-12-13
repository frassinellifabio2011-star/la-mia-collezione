import { useLiveQuery } from 'dexie-react-hooks'
import { Brush, Plus } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { db, type UniqueKind } from '../db'
import { idx, SearchInput, useCountUp, useWide } from '../components/common'
import { Photo } from '../components/Photo'
import { UniqueSheet } from '../components/UniqueSheet'
import { matches } from '../lib/search'
import { KIND_LABEL, uniqueValue } from '../lib/uniques'
import { euro } from '../lib/value'
import { PageHead } from '../components/SectionNav'

type Filter = 'all' | UniqueKind

export function Uniques() {
  // i sigillati hanno la loro pagina (/sigillati)
  const all = useLiveQuery(async () => (await db.uniques.orderBy('createdAt').reverse().toArray()).filter((u) => u.kind !== 'sigillato'))
  const [filter, setFilter] = useState<Filter>('all')
  const wide = useWide() // PC: galleria larga e scheda agganciata a destra
  const [q, setQ] = useState('')
  // dopo il salvataggio apriamo l'elemento appena creato. Il segnale si cancella solo
  // dopo che la pagina è davvero comparsa (React può scartare il primo disegno)
  // …oppure quello chiesto nell'indirizzo (es. da un'etichetta NFC: #/unici?apri=unique:abc)
  const [params, setParams] = useSearchParams()
  const [open, setOpen] = useState<string | undefined>(() => params.get('apri') ?? sessionStorage.getItem('openUnique') ?? undefined)
  useEffect(() => {
    sessionStorage.removeItem('openUnique')
    if (params.get('apri')) setParams({}, { replace: true })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const list = useMemo(
    () =>
      (all ?? []).filter(
        (u) =>
          (filter === 'all' || u.kind === filter) &&
          (!q.trim() || [u.title, u.artist, u.baseCard, u.franchise].some((t) => matches(t, q.trim()))),
      ),
    [all, filter, q],
  )
  const nav = (dir: -1 | 1) => {
    const i = list.findIndex((u) => u.key === open)
    const next = list[i + dir]
    if (next) setOpen(next.key)
  }
  const total = (all ?? []).reduce((a, u) => a + uniqueValue(u), 0)
  const animTotal = useCountUp(total)

  const counts = (k: UniqueKind) => (all ?? []).filter((u) => u.kind === k).length

  return (
    <div className="page-pad">
      <PageHead section="collezione" title="Pezzi unici" meta="sketch, custom, artist proof">
        <Link to="/unici/nuovo" className="btn small">
          <Plus />
          Aggiungi
        </Link>
      </PageHead>

      {all && all.length > 0 && (
        <div className="stats uniques-stats">
          <div className="stat">
            <div className="stat-num num">{all.length}</div>
            <div className="stat-label">pezzi</div>
          </div>
          <div className="stat">
            <div className="stat-num num">{counts('sketch')}</div>
            <div className="stat-label">sketch</div>
          </div>
          <div className="stat sp">
            <div className="stat-num num gold-text">{euro(animTotal)}</div>
            <div className="stat-label">valore</div>
          </div>
        </div>
      )}

      {all?.length === 0 && (
        <div className="empty-state big-empty">
          <Brush className="empty-icon" />
          <h2>La tua galleria di pezzi unici</h2>
          <p>
            Fotografa le tue sketch card, le alterazioni, le custom e gli artist proof: fronte, retro, artista e valore. Ognuna avrà la sua
            scheda, come in una galleria.
          </p>
          <Link to="/unici/nuovo" className="btn">
            <Plus />
            Aggiungi il primo pezzo
          </Link>
        </div>
      )}

      {all && all.length > 0 && (
        <>
          <div className="row gap wrap filters uniques-filters" style={{ marginTop: 18 }}>
            {(['all', 'sketch', 'alterazione', 'custom', 'artistproof', 'altro', ...(counts('sigillato') ? ['sigillato'] : [])] as Filter[]).map((f) => (
              <button key={f} className={`chip ${filter === f ? 'active' : ''}`} onClick={() => setFilter(f)}>
                {f === 'all' ? 'Tutti' : KIND_LABEL[f]}
              </button>
            ))}
            <SearchInput small value={q} onChange={setQ} placeholder="Titolo, artista…" />
          </div>

          <div className={wide ? 'uniques-split' : undefined}>
          <div className="gallery">
            {list.map((u, i) => (
              <button key={u.key} className={`gallery-item ${wide && open === u.key ? 'sel' : ''}`} style={idx(i)} onClick={() => setOpen(u.key)}>
                <div className="gallery-photo">
                  <Photo imageKey={u.photos[0]} alt={u.title} />
                  <span className={`kind-tag k-${u.kind}`}>{KIND_LABEL[u.kind]}</span>
                  {u.photos.length > 1 && <span className="photo-count">{u.photos.length} foto</span>}
                </div>
                <div className="gallery-info">
                  <div className="gallery-title">{u.title}</div>
                  <div className="muted small">
                    {u.artist ? `di ${u.artist}` : 'Artista sconosciuto'}
                    {u.edition ? ` · ${u.edition}` : ''}
                  </div>
                  {uniqueValue(u) > 0 && <div className="value-tag num small sp">{euro(uniqueValue(u))}</div>}
                </div>
              </button>
            ))}
          </div>
          {wide && (
            <div className="set-dock">
              {open ? (
                <UniqueSheet key={open} uniqueKey={open} docked onClose={() => setOpen(undefined)} onNav={nav} />
              ) : (
                <div className="dock-empty">
                  <span className="mono-label">Scheda</span>
                  <p>Scegli un pezzo per vedere foto, artista, numerazione e dove si trova. Con le frecce ← → passi al successivo.</p>
                </div>
              )}
            </div>
          )}
          </div>
          {list.length === 0 && <p className="muted center">Nessun pezzo trovato.</p>}
        </>
      )}

      {open && !wide && <UniqueSheet uniqueKey={open} onClose={() => setOpen(undefined)} onNav={nav} />}
    </div>
  )
}
