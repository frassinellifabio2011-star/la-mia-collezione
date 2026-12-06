import { ask } from './Ask'
import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronLeft, ChevronRight, ExternalLink, Pencil, Scale, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { db } from '../db'
import { deleteMovie, FORMAT_LABEL, movieLinks } from '../lib/movies'
import { showToast } from '../lib/toast'
import { euro } from '../lib/value'
import { Photo } from './Photo'
import { Sheet } from './Sheet'
import { TiltCard } from './TiltCard'

/** Scheda di un Blu-ray */
export function MovieSheet({ movieKey, onClose, onNav }: { movieKey: string; onClose: () => void; onNav?: (dir: -1 | 1) => void }) {
  const m = useLiveQuery(() => db.movies.get(movieKey), [movieKey])
  const navigate = useNavigate()
  const [photo, setPhoto] = useState(0)
  const touch = useRef<number | null>(null)
  useEffect(() => setPhoto(0), [movieKey])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).tagName === 'INPUT') return
      if (e.key === 'ArrowLeft') onNav?.(-1)
      if (e.key === 'ArrowRight') onNav?.(1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onNav])

  if (!m) return null
  const n = m.photos.length
  const diff = m.value != null && m.paid != null ? m.value - m.paid : undefined
  const rows: [string, string | undefined][] = [
    ['Formato', FORMAT_LABEL[m.format]],
    ['Edizione', m.edition],
    ['Condizioni', m.condition],
    ['Anno', m.year],
    ['Regia', m.director],
    ['Codice a barre', m.ean],
    ['Dove si trova', m.location],
  ]

  return (
    <Sheet label={m.title} onClose={onClose}>
      {(close) => (
        <div className="sheet-body" key={m.key}>
          <div className="sheet-image unique-image movie-image">
            {onNav && (
              <button className="nav-arrow left" onClick={() => onNav(-1)} aria-label="Precedente">
                <ChevronLeft />
              </button>
            )}
            <div
              className="photo-stage"
              onTouchStart={(e) => (touch.current = e.touches[0].clientX)}
              onTouchEnd={(e) => {
                if (touch.current == null || n < 2) return
                const dx = e.changedTouches[0].clientX - touch.current
                touch.current = null
                if (Math.abs(dx) > 40) setPhoto((p) => (p + (dx < 0 ? 1 : -1) + n) % n)
              }}
            >
              <TiltCard key={photo}>
                <Photo imageKey={m.photos[photo]} alt={m.title} className="card-img" />
              </TiltCard>
              {n > 1 && (
                <div className="photo-dots">
                  {m.photos.map((p, i) => (
                    <button key={p} className={i === photo ? 'active' : ''} onClick={() => setPhoto(i)} aria-label={`Foto ${i + 1}`} />
                  ))}
                </div>
              )}
            </div>
            {onNav && (
              <button className="nav-arrow right" onClick={() => onNav(1)} aria-label="Successivo">
                <ChevronRight />
              </button>
            )}
          </div>

          <div className="sheet-info stagger">
            <div>
              <div className="eyebrow">
                {FORMAT_LABEL[m.format]}
                {m.edition && m.edition !== 'Standard' ? ` · ${m.edition}` : ''}
              </div>
              <h2 className="meta">{m.title}</h2>
            </div>

            <div className="price-box">
              <div>
                <div className="eyebrow">Valore stimato</div>
                <div className="big num">{euro(m.value ?? m.paid)}</div>
              </div>
              {m.paid != null && (
                <div className="right">
                  <div className="eyebrow">Pagato</div>
                  <div className="num paid">{euro(m.paid)}</div>
                  {diff != null && diff !== 0 && (
                    <div className={`num small ${diff > 0 ? 'up' : 'down'}`}>
                      {diff > 0 ? '+' : ''}
                      {euro(diff)}
                    </div>
                  )}
                </div>
              )}
            </div>

            <dl className="info-list">
              {rows
                .filter(([, v]) => v)
                .map(([k, v]) => (
                  <div key={k}>
                    <dt>{k}</dt>
                    <dd>{v}</dd>
                  </div>
                ))}
            </dl>

            {m.notes && <p className="notes">{m.notes}</p>}

            <div>
              <div className="eyebrow" style={{ marginBottom: 8 }}>
                Controlla i prezzi
              </div>
              <div className="links">
                {movieLinks(m).map((l) => (
                  <a key={l.label} href={l.url} target="_blank" rel="noreferrer" className="chip">
                    {l.label}
                    <ExternalLink />
                  </a>
                ))}
              </div>
            </div>

            <div className="row gap wrap">
              <button className="btn ghost small" onClick={() => navigate(`/conviene?movie=${encodeURIComponent(m.key)}`, { replace: true })}>
                <Scale />
                Mi conviene?
              </button>
              <button className="btn ghost small" onClick={() => navigate(`/bluray/${encodeURIComponent(m.key)}`, { replace: true })}>
                <Pencil />
                Modifica
              </button>
              <button
                className="btn danger small"
                onClick={async () => {
                  if (!(await ask({ title: `Eliminare "${m.title}"?`, ok: 'Elimina', danger: true }))) return
                  await deleteMovie(m.key)
                  showToast('Blu-ray eliminato')
                  close()
                }}
              >
                <Trash2 />
                Elimina
              </button>
            </div>
          </div>
        </div>
      )}
    </Sheet>
  )
}
