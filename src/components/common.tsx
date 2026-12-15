import { AlertCircle, Check, Search, Undo2 } from 'lucide-react'
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import type { SetRec } from '../db'
import { hideToast, useToast } from '../lib/toast'

export const setUrl = (key: string) => `/set/${encodeURIComponent(key)}`

/** Variabile CSS --i per animazioni "a cascata" */
export const idx = (i: number) => ({ '--i': i }) as CSSProperties

/** Il logo: un oblò con una carta sospesa sopra un pianeta */
export function BrandMark() {
  return (
    <svg className="brand-mark" viewBox="0 0 64 64" aria-hidden="true">
      <circle cx="32" cy="32" r="30" fill="#16181b" />
      <circle cx="32" cy="32" r="24" fill="#030405" />
      <clipPath id="bm-glass">
        <circle cx="32" cy="32" r="24" />
      </clipPath>
      <g clipPath="url(#bm-glass)">
        <ellipse cx="32" cy="70" rx="46" ry="30" fill="#2b5a92" />
        <rect x="23" y="17" width="17" height="23" rx="2" fill="#f2f2f0" transform="rotate(-8 32 28)" />
        <circle cx="31" cy="23" r="3" fill="#e9b02a" />
      </g>
      <circle cx="53" cy="11" r="3.2" fill="#d6281f" />
    </svg>
  )
}

export function SetIcon({ set }: { set: SetRec }) {
  const [broken, setBroken] = useState(false)
  const src = set.logo ?? set.symbol
  if (!src || broken) {
    return <div className={`set-icon fallback g-${set.game}`}>{set.name.slice(0, 2).toUpperCase()}</div>
  }
  return (
    <div className={`set-icon ${set.logo ? 'logo' : 'symbol'} g-${set.game}`}>
      <img src={src} alt="" crossOrigin="anonymous" loading="lazy" onError={() => setBroken(true)} />
    </div>
  )
}

export function Progress({ value, total }: { value: number; total: number }) {
  const pct = total > 0 ? Math.min(100, (value / total) * 100) : 0
  return (
    <div className={`progress ${pct >= 100 ? 'done' : pct >= 90 ? 'near' : ''}`} aria-label={`${Math.round(pct)}%`}>
      <div style={{ width: `${pct}%` }} />
    </div>
  )
}

export function SetRow({ set, unique, extra, i = 0 }: { set: SetRec; unique?: number; extra?: ReactNode; i?: number }) {
  return (
    <Link to={setUrl(set.key)} className="set-row" style={idx(i)}>
      <SetIcon set={set} />
      <div className="set-row-main">
        <div className="set-row-title">
          <span>{set.name}</span>
          {extra}
        </div>
        <div className="muted small">
          {set.code ? `${set.code} · ` : ''}
          {set.publisher ? `${set.publisher} · ` : ''}
          {set.enOnly ? 'italiano da verificare · ' : ''}
          {unique != null ? `${unique}/${set.total} carte` : `${set.total} carte`}
          {set.releaseDate ? ` · ${set.releaseDate.slice(0, 4)}` : ''}
        </div>
        {unique != null && unique > 0 && <Progress value={unique} total={set.total} />}
      </div>
    </Link>
  )
}

export function SearchInput({
  value,
  onChange,
  placeholder,
  small,
  autoFocus,
}: {
  value: string
  onChange: (v: string) => void
  placeholder: string
  small?: boolean
  autoFocus?: boolean
}) {
  return (
    <label className={`search-wrap ${small ? 'small' : ''}`}>
      <Search />
      <input type="search" value={value} placeholder={placeholder} autoFocus={autoFocus} onChange={(e) => onChange(e.target.value)} />
    </label>
  )
}

/** Numero che "sale" contando quando cambia */
export function useCountUp(target: number, ms = 900) {
  const [v, setV] = useState(0)
  const from = useRef(0)
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      from.current = target
      setV(target)
      return
    }
    const start = performance.now()
    const a = from.current
    let raf = 0
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / ms)
      const e = 1 - Math.pow(1 - p, 4)
      const cur = a + (target - a) * e
      setV(cur)
      from.current = cur
      if (p < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [target, ms])
  return v
}

/** Mostra la notifica corrente (montato una volta sola in App) */
export function ToastHost() {
  const t = useToast()
  if (!t) return null
  return createPortal(
    <div className={`toast ${t.tone === 'error' ? 'error' : ''}`} role="status" key={t.id}>
      {t.tone === 'error' ? <AlertCircle /> : <Check strokeWidth={3} />}
      <span className="toast-text">{t.text}</span>
      {t.undo && (
        <button
          className="toast-undo"
          onClick={() => {
            t.undo!()
            hideToast()
          }}
        >
          <Undo2 />
          Annulla
        </button>
      )}
    </div>,
    document.body,
  )
}

/** true su schermi larghi (PC): barra laterale, cruscotto, schede agganciate */
export function useWide(query = '(min-width: 1000px)') {
  const [wide, setWide] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches)
  useEffect(() => {
    const mq = window.matchMedia(query)
    const fn = () => setWide(mq.matches)
    mq.addEventListener('change', fn)
    return () => mq.removeEventListener('change', fn)
  }, [query])
  return wide
}
