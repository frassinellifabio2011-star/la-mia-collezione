import { ChevronLeft, ChevronRight, Ghost, Pencil, Search, X } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { OwnedRec, SetRec } from '../db'
import { COLS, coverColor, layerOf, WISH_SECTION, type Layout, type Slot } from '../lib/binders'
import { euro, ownedValue } from '../lib/value'
import { CardImage } from './CardImage'
import { CardSheet } from './CardSheet'

const FLIP_MS = 700
// segnaposto delle facciate che non sono pagine di carte
const COVER = 0
const INNER = -1 // interno della copertina
const INNER_BACK = -2 // interno del retro
const VOID = -3 // niente (libro chiuso)

/**
 * Il raccoglitore come un album vero: copertina, anelli, buste di plastica,
 * fogli che si girano. Due facciate affiancate in orizzontale, una in verticale.
 * Le pagine dispari sono il fronte del foglio (a destra), le pari il retro (a sinistra).
 */
export function BinderView({
  layout,
  sets,
  ownedMap,
  onClose,
  onEdit,
}: {
  layout: Layout
  sets: Map<string, SetRec>
  ownedMap: Map<string, OwnedRec>
  onClose: () => void
  onEdit: () => void
}) {
  const b = layout.binder
  const [ghost, setGhost] = useState(() => localStorage.getItem('ghost') === '1')
  const [view, setView] = useState({ w: window.innerWidth, h: window.innerHeight })
  const [spread, setSpread] = useState(0)
  const [flip, setFlip] = useState<{ from: number; to: number; dir: 1 | -1 } | null>(null)
  const [open, setOpen] = useState<string>()
  const [searching, setSearching] = useState(false)
  const [q, setQ] = useState('')
  const [hl, setHl] = useState<string>()
  const touch = useRef<{ x: number; y: number } | null>(null)

  useEffect(() => localStorage.setItem('ghost', ghost ? '1' : '0'), [ghost])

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

  const cols = COLS[b.pockets]
  const rows = b.pockets / cols
  const pages = Math.max(1, layout.usedPages)
  const byPage = useMemo(() => {
    const m = new Map<number, Map<number, Slot>>()
    for (const s of layout.slots) {
      if (s.over) continue
      if (!m.has(s.page)) m.set(s.page, new Map())
      m.get(s.page)!.set(s.pocket, s)
    }
    return m
  }, [layout])
  // cel sovrapposte, per tasca ("pagina:tasca")
  const overs = useMemo(() => {
    const m = new Map<string, Slot[]>()
    for (const s of layout.slots) if (s.over) m.set(`${s.page}:${s.pocket}`, [...(m.get(`${s.page}:${s.pocket}`) ?? []), s])
    return m
  }, [layout])
  // il set di ogni pagina, per l'intestazione in fondo
  const setOfPage = (p: number) => {
    const starts = layout.setStarts.filter((s) => s.page <= p)
    const k = starts[starts.length - 1]?.setKey
    return k === WISH_SECTION ? 'Lista dei desideri' : k ? (sets.get(k)?.name ?? '') : ''
  }

  const two = view.w / view.h > 1.15 // orizzontale o PC: due facciate affiancate
  // doppia: 0 = chiuso [–, copertina]; s ≥ 1 = [pagina 2s-2 (o interno copertina), pagina 2s-1]
  const spreads = two ? Math.floor(pages / 2) + 2 : pages + 1
  const leftOf = (s: number): number => (two ? (s === 0 ? VOID : s === 1 ? INNER : 2 * s - 2) : s)
  const rightOf = (s: number): number | null => (two ? (s === 0 ? COVER : 2 * s - 1 <= pages ? 2 * s - 1 : INNER_BACK) : null)
  const spreadOf = (p: number) => (two ? Math.floor(p / 2) + 1 : p)

  // dimensioni della pagina: entra tutta nello schermo
  const barH = searching ? 176 : 128
  const ar = (cols * 63 + (cols + 1) * 7 + 18) / (rows * 88 + (rows + 1) * 7 + 30)
  const availW = two ? (view.w - 56) / 2 : view.w - 34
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

  // girando il telefono restiamo sulla stessa pagina
  const lastPage = useRef(0)
  const mounted = useRef(false)
  useLayoutEffect(() => {
    if (!mounted.current) {
      mounted.current = true
      return
    }
    setSpread(lastPage.current > 0 ? spreadOf(lastPage.current) : 0)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [two])
  useEffect(() => {
    const l = leftOf(spread)
    const r = rightOf(spread)
    lastPage.current = l > 0 ? l : r && r > 0 ? r : 0
  })

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector('.sheet') || (e.target as HTMLElement).tagName === 'INPUT') return
      if (e.key === 'ArrowRight') go(1)
      if (e.key === 'ArrowLeft') go(-1)
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [go, onClose])

  const owned = layout.slots.filter((s) => s.owned)
  const setSlots = layout.slots.filter((s) => !s.wish).length
  const wishCount = layout.slots.length - setSlots
  const value = owned.reduce((a, s) => a + ownedValue(s.card, ownedMap.get(s.card.key)), 0)
  const pct = setSlots ? Math.round((owned.length / setSlots) * 100) : 0
  const needle = q.trim().toLowerCase()
  const found = needle.length > 0 ? layout.slots.filter((s) => s.card.name.toLowerCase().includes(needle) || s.card.num.toLowerCase() === needle).slice(0, 6) : []

  const jump = (s: Slot) => {
    setFlip(null)
    setSpread(spreadOf(s.page))
    setSearching(false)
    setQ('')
    setHl(s.card.key)
    setTimeout(() => setHl(undefined), 2200)
  }

  const renderPage = (p: number | null, side: 'left' | 'right' | 'single'): ReactNode => {
    if (p == null || p === VOID) return <div className={`bpage void ${side}`} />
    if (p === INNER || p === INNER_BACK) return <div className={`bpage inner-cover ${side}`} />
    if (p === COVER)
      return (
        <div className={`bpage cover ${side}`}>
          <div className="cover-stitch">
            <div className="cover-label">
              <div className="cover-title">{b.name}</div>
              <div className="cover-sub">{[...b.sets.map((k) => sets.get(k)?.name ?? '…'), ...(b.wishes ? ['Desideri'] : [])].join(' · ')}</div>
            </div>
            <div className="cover-ring-wrap" style={{ ['--p' as string]: pct }}>
              <div className="cover-ring" />
              <span>{pct}%</span>
            </div>
            <div className="cover-stats">
              <b>
                {owned.length}/{setSlots}
              </b>{' '}
              carte · <b>{euro(value)}</b>
              {wishCount > 0 && <> · {wishCount} desideri</>}
            </div>
            <div className="cover-foot">
              {b.pockets} tasche · {pages} {pages === 1 ? 'pagina' : 'pagine'}
            </div>
          </div>
        </div>
      )
    const slots = byPage.get(p)
    const onPage = layout.slots.filter((s) => s.page === p && !s.wish)
    const have = onPage.filter((s) => s.owned).length
    const out = p > b.pages
    return (
      <div className={`bpage sheet-page ${side} ${p % 2 ? 'front' : 'back'}`}>
        <span className="holes" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
        <div className="bpockets" style={{ gridTemplateColumns: `repeat(${cols}, 1fr)`, gridTemplateRows: `repeat(${rows}, 1fr)` }}>
          {Array.from({ length: b.pockets }, (_, i) => {
            const s = slots?.get(i + 1)
            if (!s) return <div key={i} className="bpocket unused" />
            const c = s.card
            if (s.wish)
              return (
                <button key={c.key} className={`bpocket wish ${hl === c.key ? 'hl' : ''}`} onClick={() => setOpen(c.key)} aria-label={`${c.num} ${c.name} (desiderio)`}>
                  {c.img || c.imgAlt || c.photoKey ? (
                    <CardImage card={c} />
                  ) : (
                    <span className="bslot">
                      <b>{c.num}</b>
                      <small>{c.name}</small>
                    </span>
                  )}
                  <span className="wish-tag">Cerco</span>
                </button>
              )
            const pocket = (s: Slot, extra = '', style?: CSSProperties) => {
              const c = s.card
              const o = ownedMap.get(c.key)
              const faded = !s.owned && ghost && (c.img || c.hasPhoto || c.photoKey)
              return (
                <button
                  key={c.key}
                  className={`bpocket ${s.owned ? 'filled' : faded ? 'ghost' : 'empty'} ${hl === c.key ? 'hl' : ''} ${extra}`}
                  style={style}
                  onClick={() => setOpen(c.key)}
                  aria-label={`${c.num} ${c.name}${s.owned ? '' : ' (manca)'}${s.over ? ' (cel sovrapposta)' : ''}`}
                >
                  {s.owned || faded ? <CardImage card={c} /> : null}
                  {!s.owned && (
                    <span className="bslot">
                      <b>{c.num}</b>
                      {!faded && <small>{c.name}</small>}
                    </span>
                  )}
                  {s.owned && o && o.total > 1 && <span className="badge">×{o.total}</span>}
                </button>
              )
            }
            const layers = overs.get(`${p}:${i + 1}`)
            if (!layers) return pocket(s)
            // cel a strati: tutte nello stesso punto, la più alta sopra; le linguette aprono ognuna
            const all = [s, ...layers]
            return (
              <div key={c.key} className="bstack" style={{ '--n': layers.length } as CSSProperties}>
                {pocket(s, 'under')}
                {layers.map((l, j) =>
                  l.card.img || l.card.imgAlt || l.card.hasPhoto || l.card.photoKey ? (
                    <span key={l.card.key} className="blayer" style={{ '--o': j + 1, '--n': layers.length } as CSSProperties} aria-hidden="true">
                      <CardImage card={l.card} />
                    </span>
                  ) : null,
                )}
                <span className="blayer-tabs">
                  {all.map((l) => (
                    <button
                      key={l.card.key}
                      className={`blayer-tab ${l.owned ? 'on' : ''} ${hl === l.card.key ? 'hl' : ''}`}
                      onClick={() => setOpen(l.card.key)}
                      aria-label={`${l.card.num} ${l.card.name}${l.owned ? '' : ' (manca)'}`}
                    >
                      {layerOf(l.card.num)?.layer ?? l.card.num}
                    </button>
                  ))}
                </span>
              </div>
            )
          })}
        </div>
        <div className="bpage-foot">
          <span>
            Pag. {p} · {p % 2 ? 'fronte' : 'retro'}
          </span>
          <span className={out ? 'out' : ''}>
            {out
              ? 'non ci sta: aggiungi fogli'
              : slots && [...slots.values()].every((x) => x.wish)
                ? `${setOfPage(p)} · ${slots.size} da cercare`
                : `${setOfPage(p)} · ${have}/${onPage.length}`}
          </span>
        </div>
      </div>
    )
  }

  // durante il giro: sotto le facciate "nuove", sopra il foglio che gira
  const cur = flip ? flip.from : spread
  const nxt = flip ? flip.to : spread
  const baseLeft = flip ? (flip.dir === 1 ? leftOf(cur) : leftOf(nxt)) : leftOf(spread)
  const baseRight = flip ? (flip.dir === 1 ? rightOf(nxt) : rightOf(cur)) : rightOf(spread)
  const closed = two && nxt === 0
  const label = (s: number) => {
    if (two) {
      if (s === 0) return 'Copertina'
      const l = leftOf(s)
      const r = rightOf(s)
      return [l > 0 ? l : null, r && r > 0 ? r : null].filter(Boolean).join('–') || 'Fine'
    }
    return s === 0 ? 'Copertina' : String(s)
  }

  return createPortal(
    <div
      className="binder-view"
      style={{ ['--pw' as string]: `${pageW}px`, ['--ph' as string]: `${pageH}px`, ['--cover' as string]: coverColor(b.color) }}
    >
      <div className="binder-bar">
        <button className="bbtn" onClick={onClose} aria-label="Chiudi raccoglitore">
          <X />
        </button>
        <div className="binder-title">
          <b>{b.name}</b>
          <small>
            {owned.length}/{setSlots} · {pct}%
          </small>
        </div>
        <div className="binder-opts">
          <button className={`bbtn ${searching ? 'on' : ''}`} onClick={() => setSearching((v) => !v)} aria-label="Dove va una carta">
            <Search />
          </button>
          <button className={`bbtn ${ghost ? 'on' : ''}`} onClick={() => setGhost((g) => !g)} aria-label="Carte mancanti sbiadite">
            <Ghost />
          </button>
          <button className="bbtn" onClick={onEdit} aria-label="Modifica raccoglitore">
            <Pencil />
          </button>
        </div>
      </div>
      {searching && (
        <div className="binder-search">
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Dove va una carta? Nome o numero" />
          {found.length > 0 && (
            <ul>
              {found.map((s) => (
                <li key={s.card.key}>
                  <button onClick={() => jump(s)}>
                    <b>{s.card.name}</b> <span>{s.card.num}</span>
                    <small>
                      pagina {s.page}, tasca {s.pocket}
                      {s.wish ? ' · desiderio' : s.owned ? '' : ' · ti manca'}
                    </small>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {needle && !found.length && <p>Non è in questo raccoglitore.</p>}
        </div>
      )}

      <div
        className={`book ${two ? 'two' : 'one'} ${closed ? 'closed' : ''}`}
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
            {!(closed && !flip) && <Rings />}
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
            {(flip ? Math.max(cur, nxt) : spread) > 0 && <Rings single />}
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
        <input type="range" min={0} max={spreads - 1} value={nxt} onChange={(e) => !flip && setSpread(Number(e.target.value))} aria-label="Vai alla pagina" />
        <span className="binder-count">{label(nxt)}</span>
        <button className="bbtn big" onClick={() => go(1)} disabled={nxt >= spreads - 1 && !flip} aria-label="Pagina successiva">
          <ChevronRight />
        </button>
      </div>

      {open && <CardSheet cardKey={open} onClose={() => setOpen(undefined)} />}
    </div>,
    document.body,
  )
}

/** Gli anelli di metallo del dorso */
function Rings({ single = false }: { single?: boolean }) {
  return (
    <span className={`rings ${single ? 'single' : ''}`} aria-hidden="true">
      <i />
      <i />
      <i />
    </span>
  )
}
