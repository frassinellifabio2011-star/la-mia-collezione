import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { CardRec, OwnedRec } from '../db'
import { CardImage } from './CardImage'
import { idx } from './common'

const PER_PAGE = 9 // raccoglitore classico a 9 tasche
const LONG_PRESS = 450

function useWide() {
  const [wide, setWide] = useState(() => window.matchMedia('(min-width: 900px)').matches)
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 900px)')
    const fn = () => setWide(mq.matches)
    mq.addEventListener('change', fn)
    return () => mq.removeEventListener('change', fn)
  }, [])
  return wide
}

/**
 * Vista "raccoglitore": pagine da 9 tasche.
 * - ghost: le carte mancanti si vedono sbiadite invece della tasca vuota
 * - quick: un tocco aggiunge la carta, una pressione lunga apre la scheda
 * - focusKey: sfoglia fino alla pagina di quella carta (es. appena aggiunta)
 */
export function Album({
  cards,
  owned,
  onOpen,
  onQuickAdd,
  quick = false,
  ghost = false,
  focusKey,
  storageKey,
}: {
  cards: CardRec[]
  owned: Map<string, OwnedRec>
  onOpen: (key: string) => void
  onQuickAdd?: (card: CardRec) => void
  quick?: boolean
  ghost?: boolean
  focusKey?: string
  storageKey: string
}) {
  const wide = useWide()
  const perView = wide ? 2 : 1
  const pages = Math.max(1, Math.ceil(cards.length / PER_PAGE))
  const [page, setPage] = useState(() => Number(sessionStorage.getItem(`album:${storageKey}`)) || 0)
  const [turn, setTurn] = useState<'next' | 'prev' | null>(null)
  const touch = useRef<{ x: number; y: number } | null>(null)
  const press = useRef<{ timer?: number; long: boolean }>({ long: false })

  const first = Math.min(page - (page % perView), Math.max(0, pages - 1))
  useEffect(() => sessionStorage.setItem(`album:${storageKey}`, String(first)), [first, storageKey])

  const goTo = (target: number) => {
    const t = Math.max(0, Math.min(pages - 1, target))
    const tFirst = t - (t % perView)
    if (tFirst === first) return
    setTurn(tFirst > first ? 'next' : 'prev')
    setPage(tFirst)
  }
  const go = (delta: number) => goTo(first + delta * perView)

  // quando aggiungi una carta dal numero, l'album va alla sua pagina
  useEffect(() => {
    if (!focusKey) return
    const i = cards.findIndex((c) => c.key === focusKey.split('#')[0])
    if (i >= 0) goTo(Math.floor(i / PER_PAGE))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusKey])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector('.sheet') || (e.target as HTMLElement).tagName === 'INPUT') return
      if (e.key === 'ArrowLeft') go(-1)
      if (e.key === 'ArrowRight') go(1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const startPress = (key: string) => {
    press.current.long = false
    clearTimeout(press.current.timer)
    press.current.timer = window.setTimeout(() => {
      press.current.long = true
      navigator.vibrate?.(20)
      onOpen(key)
    }, LONG_PRESS)
  }
  const cancelPress = () => clearTimeout(press.current.timer)

  const visible = Array.from({ length: perView }, (_, i) => first + i).filter((p) => p < pages)

  return (
    <div className={`album ${quick ? 'quick' : ''}`}>
      <div
        key={first}
        className={`binder ${turn ? `turn-${turn}` : ''}`}
        onTouchStart={(e) => (touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY })}
        onTouchEnd={(e) => {
          if (!touch.current) return
          const dx = e.changedTouches[0].clientX - touch.current.x
          const dy = e.changedTouches[0].clientY - touch.current.y
          touch.current = null
          if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) {
            cancelPress()
            go(dx < 0 ? 1 : -1)
          }
        }}
      >
        {visible.map((p) => {
          const slice = cards.slice(p * PER_PAGE, p * PER_PAGE + PER_PAGE)
          const owned9 = slice.filter((c) => (owned.get(c.key)?.total ?? 0) > 0).length
          return (
            <div className="page" key={p}>
              <div className="pockets">
                {Array.from({ length: PER_PAGE }, (_, i) => {
                  const c = slice[i]
                  if (!c) return <div key={i} className="pocket unused" />
                  const o = owned.get(c.key)
                  const has = (o?.total ?? 0) > 0
                  const showGhost = !has && ghost && (c.img || c.hasPhoto || c.photoKey)
                  return (
                    <button
                      key={c.key}
                      className={`pocket ${has ? 'filled' : 'empty'} ${showGhost ? 'ghost' : ''}`}
                      style={idx(i)}
                      onPointerDown={() => quick && startPress(c.key)}
                      onPointerUp={cancelPress}
                      onPointerLeave={cancelPress}
                      onContextMenu={(e) => quick && e.preventDefault()}
                      onClick={() => {
                        if (press.current.long) return (press.current.long = false)
                        if (quick && onQuickAdd) onQuickAdd(c)
                        else onOpen(c.key)
                      }}
                      aria-label={`${c.num} ${c.name}${has ? '' : ' (manca)'}`}
                    >
                      {has ? (
                        <>
                          <CardImage card={c} key={`${c.key}-in`} />
                          {o!.lots?.some((l) => l.grade) && (
                            <span className="grade-badge">
                              {(() => {
                                const g = o!.lots!.filter((l) => l.grade).sort((a, b) => Number(b.grade!.score) - Number(a.grade!.score))[0].grade!
                                return `${g.by} ${g.score}`
                              })()}
                            </span>
                          )}
                          {o!.total > 1 && (
                            <span className="badge" key={o!.total}>
                              ×{o!.total}
                            </span>
                          )}
                        </>
                      ) : showGhost ? (
                        <>
                          <CardImage card={c} />
                          <span className="ghost-num">{c.num}</span>
                        </>
                      ) : (
                        <span className="slot">
                          <span className="slot-num">{c.num}</span>
                          <span className="slot-name">{c.name}</span>
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>
              <div className="page-foot">
                <span>Pagina {p + 1}</span>
                <span className="num">
                  {owned9}/{slice.length}
                </span>
              </div>
            </div>
          )
        })}
      </div>

      <div className="album-nav">
        <button className="btn ghost icon" onClick={() => go(-1)} disabled={first === 0} aria-label="Pagina precedente">
          <ChevronLeft />
        </button>
        <input
          type="range"
          min={0}
          max={pages - 1}
          value={first}
          onChange={(e) => goTo(Number(e.target.value))}
          aria-label="Vai alla pagina"
        />
        <span className="muted small nowrap num">
          {visible.map((p) => p + 1).join('–')} / {pages}
        </span>
        <button className="btn ghost icon" onClick={() => go(1)} disabled={first + perView >= pages} aria-label="Pagina successiva">
          <ChevronRight />
        </button>
      </div>
    </div>
  )
}
