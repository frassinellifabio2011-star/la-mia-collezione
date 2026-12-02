import { X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type ReactNode, type TouchEvent } from 'react'
import { createPortal } from 'react-dom'
import { useLocation, useNavigate } from 'react-router-dom'

/**
 * Pannello che sale dal basso (telefono) o finestra centrata (PC).
 * - il tasto Indietro di Android lo chiude invece di cambiare pagina
 * - sul telefono si chiude anche trascinandolo verso il basso
 * - Esc lo chiude sul PC
 */
export function Sheet({
  label,
  onClose,
  children,
  docked = false,
}: {
  label: string
  onClose: () => void
  children: (close: () => void) => ReactNode
  /** PC: pannello fisso accanto all'elenco, senza sfondo scuro né cronologia */
  docked?: boolean
}) {
  const navigate = useNavigate()
  const location = useLocation()
  const [closing, setClosing] = useState(false)
  const sheetRef = useRef<HTMLDivElement>(null)
  const drag = useRef<{ y: number; dy: number } | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const pushed = useRef(false) // abbiamo aggiunto una voce alla cronologia
  const seen = useRef(false) // la voce è diventata quella corrente
  const done = useRef(false)

  const finish = useCallback(() => {
    if (done.current) return
    done.current = true
    setClosing(true)
    timer.current = window.setTimeout(onClose, 200)
  }, [onClose])

  // chiusura richiesta dall'utente (X, sfondo, Esc, trascinamento)
  const close = useCallback(() => {
    if (docked) return onClose()
    if (pushed.current && seen.current) {
      pushed.current = false
      navigate(-1) // togliamo la voce: l'effetto qui sotto non richiude
    }
    finish()
  }, [navigate, finish, docked, onClose])

  // apertura: aggiungiamo una voce alla cronologia (per il tasto Indietro)
  useEffect(() => {
    if (docked) return
    const st = (window.history.state?.usr ?? {}) as Record<string, unknown>
    if (st.overlay) return
    pushed.current = true
    navigate(location.pathname + location.search, { state: { ...st, overlay: true } })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // tasto Indietro: la voce sparisce → chiudiamo
  useEffect(() => {
    if (docked) return
    const overlay = !!(location.state as { overlay?: boolean } | null)?.overlay
    if (overlay) seen.current = true
    else if (seen.current && pushed.current) {
      pushed.current = false
      finish()
    }
  }, [location, finish])

  useEffect(() => {
    if (docked) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close()
    window.addEventListener('keydown', onKey)
    document.body.classList.add('sheet-open')
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.classList.remove('sheet-open')
    }
  }, [close])
  // il timer della chiusura si annulla solo se il pannello sparisce davvero
  useEffect(() => () => clearTimeout(timer.current), [])

  // trascina verso il basso per chiudere (solo se il pannello è in cima)
  const onTouchStart = (e: TouchEvent) => {
    const el = sheetRef.current
    if (!el || el.scrollTop > 0 || window.matchMedia('(min-width: 900px)').matches) return
    if ((e.target as HTMLElement).closest('.tilt, input, textarea, .photo-stage')) return
    drag.current = { y: e.touches[0].clientY, dy: 0 }
  }
  const onTouchMove = (e: TouchEvent) => {
    const d = drag.current
    const el = sheetRef.current
    if (!d || !el) return
    d.dy = Math.max(0, e.touches[0].clientY - d.y)
    el.style.transition = 'none'
    el.style.transform = `translateY(${d.dy}px)`
  }
  const onTouchEnd = () => {
    const d = drag.current
    const el = sheetRef.current
    drag.current = null
    if (!d || !el) return
    el.style.transition = ''
    if (d.dy > 110) {
      el.style.transform = `translateY(100%)`
      close()
    } else el.style.transform = ''
  }

  if (docked)
    return (
      <aside className="sheet docked" aria-label={label}>
        <button className="sheet-close" onClick={close} aria-label="Chiudi">
          <X />
        </button>
        {children(close)}
      </aside>
    )

  return createPortal(
    <div className={`sheet-backdrop ${closing ? 'closing' : ''}`} onClick={close}>
      <div
        ref={sheetRef}
        className="sheet"
        onClick={(e) => e.stopPropagation()}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        role="dialog"
        aria-modal="true"
        aria-label={label}
      >
        <button className="sheet-close" onClick={close} aria-label="Chiudi">
          <X />
        </button>
        {children(close)}
      </div>
    </div>,
    document.body,
  )
}
