import { ask } from './Ask'
import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronLeft, ChevronRight, Package, Pencil, Trash2, Nfc } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { db } from '../db'
import { showToast } from '../lib/toast'
import { deleteUnique, KIND_LABEL, uniqueValue } from '../lib/uniques'
import { euro, timeAgo } from '../lib/value'
import { cmSealedUrl, sealedImg } from '../lib/sealed'
import { SealedHistory } from './SealedHistory'
import { SealedOracleBox } from './SealedOracle'
import { InvestBox } from './InvestBox'
import { Photo } from './Photo'
import { Sheet } from './Sheet'
import { TiltCard } from './TiltCard'
import { BinderSpot } from './CardSheetView'

/** Scheda di un pezzo unico, con le foto da sfogliare */
export function UniqueSheet({ uniqueKey, onClose, onNav, docked }: { uniqueKey: string; onClose: () => void; onNav?: (dir: -1 | 1) => void; docked?: boolean }) {
  const u = useLiveQuery(() => db.uniques.get(uniqueKey), [uniqueKey])
  const navigate = useNavigate()
  const [photo, setPhoto] = useState(0)
  const touch = useRef<number | null>(null)
  useEffect(() => setPhoto(0), [uniqueKey])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).tagName === 'INPUT') return
      if (e.key === 'ArrowLeft') onNav?.(-1)
      if (e.key === 'ArrowRight') onNav?.(1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onNav])

  if (!u) return null
  const n = u.photos.length
  const pieces = u.qty ?? 1
  // valore e pagato sono per pezzo: qui li mostriamo per tutti i pezzi insieme
  const diff = u.value != null && u.paid != null ? (u.value - u.paid) * pieces : undefined

  const remove = async (close: () => void) => {
    if (!(await ask({ title: `Eliminare "${u.title}" e le sue foto?`, ok: 'Elimina', danger: true }))) return
    await deleteUnique(u.key)
    showToast('Pezzo eliminato')
    close()
  }

  const rows: [string, string | undefined][] = [
    ['Artista', u.artist],
    ['Serie / gioco', u.franchise],
    ['Carta originale', u.baseCard],
    ['Numerazione', u.kind === 'sigillato' ? undefined : u.edition],
    ['Quantità', u.kind === 'sigillato' && (u.qty ?? 1) > 1 ? String(u.qty) : undefined],
    ['Dove si trova', u.location],
    ['Acquistato il', u.acquiredAt ? new Date(u.acquiredAt).toLocaleDateString('it-IT') : undefined],
  ]

  return (
    <Sheet label={u.title} onClose={onClose} docked={docked}>
      {(close) => (
        <div className="sheet-body" key={u.key}>
          {n === 0 && u.kind === 'sigillato' ? (
            <div className="sheet-image sealed-hero" aria-hidden="true">
              {u.tcgId ? <SealedImg src={sealedImg(u.tcgId, true)!} alt="" /> : <Package />}
            </div>
          ) : (
          <div className="sheet-image unique-image">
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
                <Photo imageKey={u.photos[photo]} alt={u.title} className="card-img" />
              </TiltCard>
              {n > 1 && (
                <div className="photo-dots">
                  {u.photos.map((p, i) => (
                    <button
                      key={p}
                      className={i === photo ? 'active' : ''}
                      onClick={() => setPhoto(i)}
                      aria-label={i === 0 ? 'Fronte' : `Foto ${i + 1}`}
                    />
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
          )}

          <div className="sheet-info stagger">
            <div>
              <div className="eyebrow">{KIND_LABEL[u.kind]}</div>
              <h2 className="meta">{u.title}</h2>
              <BinderSpot cardKey={u.key} />
            </div>

            <div className="price-box">
              <div>
                <div className="eyebrow">Valore stimato</div>
                <div className="big num">{euro(uniqueValue(u))}</div>
                {(u.qty ?? 1) > 1 && (
                  <div className="muted small num">
                    {u.qty} × {euro(u.value ?? u.paid)}
                  </div>
                )}
              </div>
              {u.paid != null && (
                <div className="right">
                  <div className="eyebrow">Pagato</div>
                  <div className="num paid">{euro(u.paid * pieces)}</div>
                  {diff != null && diff !== 0 && (
                    <div className={`num small ${diff > 0 ? 'up' : 'down'}`}>
                      {diff > 0 ? '+' : ''}
                      {euro(diff)}
                    </div>
                  )}
                </div>
              )}
            </div>

            {u.cmId && (
              <p className="muted small" style={{ marginTop: -6 }}>
                {u.valueManual ? 'Valore scritto da te.' : `Valore dal listino Cardmarket${u.priceAt ? `, aggiornato ${timeAgo(u.priceAt)}` : ''}.`}{' '}
                <a href={cmSealedUrl(u.title.split(' · ')[0])} target="_blank" rel="noopener noreferrer">
                  Vedi su Cardmarket
                </a>
              </p>
            )}
            {u.kind === 'sigillato' && <SealedHistory u={u} />}
            {u.kind === 'sigillato' && <SealedOracleBox tcg={u.tcgId} price={u.valueManual ? undefined : u.value} mine />}
            {u.kind === 'sigillato' && <InvestBox unique={u} />}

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

            {u.notes && <p className="notes">{u.notes}</p>}

            <div className="row gap">
              <button className="btn ghost small" onClick={() => navigate(`/unici/${encodeURIComponent(u.key)}`, { replace: true })}>
                <Pencil />
                Modifica
              </button>
              <button className="btn ghost small" onClick={() => navigate(`/nfc?scrivi=${encodeURIComponent(u.key)}`)}>
                <Nfc />
                Etichetta NFC
              </button>
              <button className="btn danger small" onClick={() => remove(close)}>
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

/** Foto di un prodotto sigillato dal catalogo: se non si carica, resta l'icona */
export function SealedImg({ src, alt, className }: { src: string; alt: string; className?: string }) {
  const [bad, setBad] = useState(false)
  if (bad) return <Package />
  return <img src={src} alt={alt} className={className} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setBad(true)} />
}
