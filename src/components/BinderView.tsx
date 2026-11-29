import { ChevronLeft, ChevronRight, Ghost, X } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { CardRec, OwnedRec, SetRec } from '../db'
import { euro, ownedValue } from '../lib/value'
import { CardImage } from './CardImage'
import { CardSheet } from './CardSheet'

const LAYOUTS = {
  4: { cols: 2, rows: 2 },
  9: { cols: 3, rows: 3 },
  12: { cols: 3, rows: 4 },
} as const
type Pockets = keyof typeof LAYOUTS
const FLIP_MS = 700

/**
 * Raccoglitore a schermo intero: copertina, pagine da 4/9/12 tasche,
 * pagine che si girano in 3D. Due pagine affiancate in orizzontale, una in verticale.
 */
export function BinderView({
  set,
  cards,
  owned,
  onClose,
}: {
  set: SetRec
  cards: CardRec[]
  owned: Map<string, OwnedRec>
  onClose: () => void
}) {
  const [pockets, setPockets] = useState<Pockets>(() => (Number(localStorage.getItem('binderPockets')) as Pockets) || 9)
  const [ghost, setGhost] = useState(() => localStorage.getItem('ghost') === '1')
  const [view, setView] = useState({ w: window.innerWidth, h: window.innerHeight })
  const [spread, setSpread] = useState(0)
  const [flip, setFlip] = useState<{ from: number; to: number; dir: 1 | -1 } | null>(null)
  const [open, setOpen] = useState<string>()
  const touch = useRef<{ x: number; y: number } | null>(null)

  useEffect(() => localStorage.setItem('binderPockets', String(pockets)), [pockets])

  // schermo intero (dove il browser lo permette) e niente scorrimento sotto
  useEffect(() => {
    document.documentElement.requestFullscreen?.().catch(() => {})
    document.body.classList.add('binder-open')
    const onResize = () => setView({ w: window.innerWidth, h: window.innerHeight })
    window.addEventListener('resize', onResize)
    return () => {
      window.removeEventListener('resize', onResize)
      document.body.classList.remove('binder-open')
      if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {})
    }
  }, [])

  const { cols, rows } = LAYOUTS[pockets]
  const perPage = cols * rows
  const pageCount = 1 + Math.ceil(cards.length / perPage) // copertina + pagine
  const two = view.w / view.h > 1.15 // orizzontale o PC: due pagine affiancate
  const spreads = two ? Math.ceil((pageCount + 1) / 2) : pageCount
  const pagesOf = (s: number): [number, number | null] => (two ? [s * 2 - 1, s * 2 < pageCount ? s * 2 : null] : [s, null])
  // in doppia pagina: spread 0 = [interno copertina (vuoto), copertina]
  const leftOf = (s: number) => (two ? (s === 0 ? -1 : pagesOf(s)[0]) : s)
  const rightOf = (s: number) => (two ? (s === 0 ? 0 : pagesOf(s)[1]) : null)

  // dimensioni della pagina: entra tutta nello schermo
  const barH = 128
  const ar = (cols * 63 + (cols + 1) * 6) / (rows * 88 + (rows + 1) * 6 + 22)
  const availW = two ? (view.w - 48) / 2 : view.w - 24
  const availH = view.h - barH
  const pageH = Math.min(availH, availW / ar)
  const pageW = pageH * ar

  const go = useCallback(
    (dir: 1 | -1) => {
      if (flip) return
      const to = spread + dir
      if (to < 0 || to >= spreads) return
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return setSpread(to)
      setFlip({ from: spread, to, dir })
      navigator.vibrate?.(8)
    },
    [flip, spread, spreads],
  )

  useEffect(() => {
    if (!flip) return
    const t = setTimeout(() => {
      setSpread(flip.to)
      setFlip(null)
    }, FLIP_MS)
    return () => clearTimeout(t)
  }, [flip])

  // cambiando formato o orientamento restiamo vicino alla stessa carta
  const firstCard = useRef(-1)
  const mounted = useRef(false)
  useLayoutEffect(() => {
    if (!mounted.current) {
      mounted.current = true
      return
    }
    if (firstCard.current < 0) return setSpread(0) // eravamo sulla copertina
    const p = Math.floor(firstCard.current / perPage) + 1
    setSpread(two ? Math.floor((p + 1) / 2) : p)
  }, [perPage, two])
  useEffect(() => {
    const l = leftOf(spread)
    firstCard.current = l > 0 ? (l - 1) * perPage : -1
  })

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector('.sheet')) return
      if (e.key === 'ArrowRight') go(1)
      if (e.key === 'ArrowLeft') go(-1)
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [go, onClose])

  const unique = cards.filter((c) => (owned.get(c.key)?.total ?? 0) > 0).length
  const value = cards.reduce((a, c) => a + ownedValue(c, owned.get(c.key)), 0)
  const pct = cards.length ? Math.round((unique / cards.length) * 100) : 0

  const renderPage = (p: number | null, side: 'left' | 'right' | 'single'): ReactNode => {
    if (p == null) return <div className={`bpage blank ${side}`} />
    if (p === -1) return <div className={`bpage inner-cover ${side}`} />
    if (p === 0)
      return (
        <div className={`bpage cover ${side}`}>
          <div className="cover-stitch">
            {set.logo || set.symbol ? <img className="cover-logo" src={set.logo ?? set.symbol} alt="" crossOrigin="anonymous" /> : null}
            <div className="cover-title">{set.name}</div>
            <div className="cover-sub">{[set.code, set.publisher, set.releaseDate?.slice(0, 4)].filter(Boolean).join(' · ')}</div>
            <div className="cover-ring" style={{ ['--p' as string]: pct }}>
              <span>{pct}%</span>
            </div>
            <div className="cover-stats">
              <b>
                {unique}/{cards.length}
              </b>{' '}
              carte · <b>{euro(value)}</b>
            </div>
          </div>
        </div>
      )
    const slice = cards.slice((p - 1) * perPage, p * perPage)
    const have = slice.filter((c) => (owned.get(c.key)?.total ?? 0) > 0).length
    return (
      <div className={`bpage sheet-page ${side}`}>
        <div className="bpockets" style={{ gridTemplateColumns: `repeat(${cols}, 1fr)`, gridTemplateRows: `repeat(${rows}, 1fr)` }}>
          {Array.from({ length: perPage }, (_, i) => {
            const c = slice[i]
            if (!c) return <div key={i} className="bpocket unused" />
            const o = owned.get(c.key)
            const has = (o?.total ?? 0) > 0
            return (
              <button key={c.key} className={`bpocket ${has ? 'filled' : ghost && c.img ? 'ghost' : 'empty'}`} onClick={() => setOpen(c.key)}>
                {has || (ghost && c.img) ? <CardImage card={c} /> : null}
                {!has && (
                  <span className="bslot">
                    <b>{c.num}</b>
                    {!ghost && <small>{c.name}</small>}
                  </span>
                )}
                {has && o!.total > 1 && <span className="badge">×{o!.total}</span>}
              </button>
            )
          })}
        </div>
        <div className="bpage-foot">
          <span>Pagina {p}</span>
          <span>
            {have}/{slice.length}
          </span>
        </div>
      </div>
    )
  }

  // durante il giro di pagina: sotto la pagina "nuova", sopra il foglio che gira
  const cur = flip ? flip.from : spread
  const nxt = flip ? flip.to : spread
  const baseLeft = flip ? (flip.dir === 1 ? leftOf(cur) : leftOf(nxt)) : leftOf(spread)
  const baseRight = flip ? (flip.dir === 1 ? rightOf(nxt) : rightOf(cur)) : rightOf(spread)

  return createPortal(
    <div className="binder-view" style={{ ['--pw' as string]: `${pageW}px`, ['--ph' as string]: `${pageH}px` }}>
      <div className="binder-bar">
        <button className="bbtn" onClick={onClose} aria-label="Chiudi raccoglitore">
          <X />
        </button>
        <div className="binder-title">
          <b>{set.name}</b>
          <small>
            {unique}/{cards.length} · {pct}%
          </small>
        </div>
        <div className="binder-opts">
          {([4, 9, 12] as Pockets[]).map((n) => (
            <button key={n} className={`bchip ${pockets === n ? 'on' : ''}`} onClick={() => setPockets(n)} aria-label={`${n} tasche per pagina`}>
              {n}
            </button>
          ))}
          <button
            className={`bbtn ${ghost ? 'on' : ''}`}
            onClick={() => {
              setGhost((g) => !g)
              localStorage.setItem('ghost', ghost ? '0' : '1')
            }}
            aria-label="Carte mancanti sbiadite"
          >
            <Ghost />
          </button>
        </div>
      </div>

      <div
        className={`book ${two ? 'two' : 'one'}`}
        onTouchStart={(e) => (touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY })}
        onTouchEnd={(e) => {
          if (!touch.current) return
          const dx = e.changedTouches[0].clientX - touch.current.x
          const dy = e.changedTouches[0].clientY - touch.current.y
          touch.current = null
          if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)) go(dx < 0 ? 1 : -1)
        }}
      >
        {two ? (
          <>
            {renderPage(baseLeft, 'left')}
            {renderPage(baseRight, 'right')}
            {two && <span className="spine" />}
            {flip && (
              <div className={`leaf ${flip.dir === 1 ? 'next' : 'prev'}`}>
                <div className="leaf-face front">{renderPage(flip.dir === 1 ? rightOf(cur) : leftOf(cur), flip.dir === 1 ? 'right' : 'left')}</div>
                <div className="leaf-face back">{renderPage(flip.dir === 1 ? leftOf(nxt) : rightOf(nxt), flip.dir === 1 ? 'left' : 'right')}</div>
              </div>
            )}
          </>
        ) : (
          <>
            {renderPage(flip ? (flip.dir === 1 ? nxt : cur) : spread, 'single')}
            {flip && (
              <div className={`leaf single ${flip.dir === 1 ? 'next' : 'prev'}`}>
                <div className="leaf-face front">{renderPage(flip.dir === 1 ? cur : nxt, 'single')}</div>
                <div className="leaf-face back paper" />
              </div>
            )}
          </>
        )}
      </div>

      <div className="binder-nav">
        <button className="bbtn big" onClick={() => go(-1)} disabled={nxt === 0 && !flip} aria-label="Pagina precedente">
          <ChevronLeft />
        </button>
        <input
          type="range"
          min={0}
          max={spreads - 1}
          value={nxt}
          onChange={(e) => !flip && setSpread(Number(e.target.value))}
          aria-label="Vai alla pagina"
        />
        <span className="binder-count">
          {nxt + 1}/{spreads}
        </span>
        <button className="bbtn big" onClick={() => go(1)} disabled={nxt >= spreads - 1 && !flip} aria-label="Pagina successiva">
          <ChevronRight />
        </button>
      </div>

      {open && <CardSheet cardKey={open} onClose={() => setOpen(undefined)} />}
    </div>,
    document.body,
  )
}
