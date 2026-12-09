import { ask } from './Ask'
import { useLiveQuery } from 'dexie-react-hooks'
import { Check, ChevronLeft, ChevronRight, Ghost, Layers, Move, Pencil, Plus, Search, Trash2, X } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { db, type CardRec, type OwnedRec, type SetRec } from '../db'
import { addToBinder, COLS, coverColor, insertGap, layerOf, moveSlot, posOf, removeFromBinder, saveBinder, slotsFromLayout, UNIQUE_SECTION, WISH_SECTION, isUniqueKey, uniqueAsCard, type Layout, type Slot } from '../lib/binders'
import { showToast } from '../lib/toast'
import { euro, ownedValue } from '../lib/value'
import { CardImage } from './CardImage'
import { CardSheet } from './CardSheet'
import { UniqueSheet } from './UniqueSheet'
import { KIND_LABEL } from '../lib/uniques'
import type { UniqueRec } from '../db'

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
  // sistemare a mano: tocca una carta, poi la tasca dove metterla
  const [editing, setEditing] = useState(false)
  const [sel, setSel] = useState<number>()
  const [stackMode, setStackMode] = useState(false)
  const [adding, setAdding] = useState<{ at?: number }>()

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
  // mentre sistemi c'è sempre una pagina vuota in fondo, per spostare le carte più avanti
  const pages = Math.max(1, layout.usedPages + (editing ? 1 : 0))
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
    return k === WISH_SECTION ? 'Lista dei desideri' : k === UNIQUE_SECTION ? 'Pezzi unici' : k ? (sets.get(k)?.name ?? '') : ''
  }

  const two = view.w / view.h > 1.15 // orizzontale o PC: due facciate affiancate
  // doppia: 0 = chiuso [–, copertina]; s ≥ 1 = [pagina 2s-2 (o interno copertina), pagina 2s-1]
  const spreads = two ? Math.floor(pages / 2) + 2 : pages + 1
  const leftOf = (s: number): number => (two ? (s === 0 ? VOID : s === 1 ? INNER : 2 * s - 2) : s)
  const rightOf = (s: number): number | null => (two ? (s === 0 ? COVER : 2 * s - 1 <= pages ? 2 * s - 1 : INNER_BACK) : null)
  const spreadOf = (p: number) => (two ? Math.floor(p / 2) + 1 : p)

  // dimensioni della pagina: entra tutta nello schermo
  const barH = (searching ? 176 : 128) + (editing ? 92 : 0)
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
  // i pezzi unici contano con il loro valore stimato
  const value = owned.reduce((a, s) => a + (isUniqueKey(s.card.key) ? (s.card.manualPrice ?? 0) : ownedValue(s.card, ownedMap.get(s.card.key))), 0)
  const pct = setSlots ? Math.round((owned.length / setSlots) * 100) : 0
  const needle = q.trim().toLowerCase()
  const found = needle.length > 0 ? layout.slots.filter((s) => s.card.name.toLowerCase().includes(needle) || s.card.num.toLowerCase() === needle).slice(0, 6) : []

  // ---- sistemare a mano ----
  const startEdit = async () => {
    if (editing) {
      setEditing(false)
      setSel(undefined)
      return
    }
    if (!b.manual) {
      const ok = await ask({
        title: 'Sistemare il raccoglitore a mano?',
        text: 'Per spostare le carte una per una, il raccoglitore diventa "sistemato a mano". Le carte restano dove sono; le nuove carte dei set però non entreranno più da sole: le aggiungi tu.',
        ok: 'Sistema a mano',
      })
      if (!ok) return
      await saveBinder({ ...b, manual: true, slots: slotsFromLayout(layout) })
    }
    setEditing(true)
    // dalla copertina si va subito alla prima pagina di tasche
    if (spread === 0) setSpread(spreadOf(1))
  }
  const tap = async (pos: number, filled: boolean) => {
    if (sel == null) {
      if (filled) setSel(pos)
      else setAdding({ at: pos })
      return
    }
    if (pos === sel) return setSel(undefined)
    if (stackMode && !filled) return showToast('Per sovrapporre scegli una tasca con una carta', { tone: 'error' })
    await moveSlot(b, sel, pos, stackMode ? 'stack' : 'move')
    navigator.vibrate?.(8)
    setSel(undefined)
    setStackMode(false)
  }
  const selKeys = sel != null ? (b.slots?.[sel] ?? []) : []
  const selCard = selKeys.length ? layout.slots.find((x) => x.card.key === selKeys[selKeys.length - 1])?.card : undefined

  const jump = (s: Slot) => {
    setFlip(null)
    setSpread(spreadOf(s.page))
    setSearching(false)
    setQ('')
    setHl(s.card.key)
    setTimeout(() => setHl(undefined), 2200)
  }

  /** Una tasca della pagina p (i = 0…tasche-1) */
  const renderPocket = (p: number, i: number): ReactNode => {
    const slots = byPage.get(p)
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
              <div className="cover-sub">
                {b.manual ? 'Sistemato a mano' : [...b.sets.map((k) => sets.get(k)?.name ?? '…'), ...(b.wishes ? ['Desideri'] : [])].join(' · ')}
              </div>
            </div>
            <div className="cover-ring-wrap" style={{ ['--p' as string]: pct }}>
              <div className="cover-ring" />
              <span>{pct}%</span>
            </div>
            <div className="cover-stats">
              <b>
                {owned.length}/{setSlots}
              </b>{' '}
              carte<span className="sp"> · <b>{euro(value)}</b></span>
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
            const cell = renderPocket(p, i)
            if (!editing) return cell
            const pos = posOf(b, p, i + 1)
            const filled = !!slots?.get(i + 1)
            return (
              <div key={`e${i}`} className="bcell">
                {cell}
                <button
                  className={`bpick ${sel === pos ? 'sel' : ''} ${filled ? '' : 'free'} ${sel != null && sel !== pos ? 'target' : ''}`}
                  onClick={() => tap(pos, filled)}
                  aria-label={filled ? `Tasca ${i + 1}: ${sel === pos ? 'scelta' : 'scegli questa carta'}` : `Tasca ${i + 1} vuota`}
                >
                  {!filled && sel == null && <Plus />}
                </button>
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
                : [setOfPage(p), `${have}/${onPage.length}`].filter(Boolean).join(' · ')}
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
          <button className={`bbtn ${editing ? 'on' : ''}`} onClick={startEdit} aria-label="Sistema le carte a mano" title="Sistema le carte">
            <Move />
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

      {editing && (
        <div className="binder-edit" role="region" aria-label="Sistema le carte">
          {sel == null ? (
            <>
              <span className="binder-edit-hint">Tocca una carta per spostarla, o una tasca vuota per aggiungerne una.</span>
              <button className="bbtn wide" onClick={() => setAdding({})}>
                <Plus /> Aggiungi carte
              </button>
              <button className="bbtn wide on" onClick={() => setEditing(false)}>
                <Check /> Fatto
              </button>
            </>
          ) : (
            <>
              <span className="binder-edit-hint">
                <b>{selCard ? `${selCard.num} ${selCard.name}` : 'Carta scelta'}</b>
                {stackMode ? ' · tocca la carta su cui appoggiarla' : ' · tocca dove metterla (se è occupata, si scambiano)'}
              </span>
              <button className={`bbtn wide ${stackMode ? 'on' : ''}`} onClick={() => setStackMode((v) => !v)} aria-pressed={stackMode}>
                <Layers /> Sovrapponi
              </button>
              <button
                className="bbtn wide"
                onClick={async () => {
                  await insertGap(b, sel)
                  setSel(undefined)
                }}
                title="Inserisci una tasca vuota prima di questa carta"
              >
                <Plus /> Tasca vuota prima
              </button>
              {selCard && (
                <button
                  className="bbtn wide"
                  onClick={async () => {
                    await removeFromBinder(b, selCard.key)
                    setSel(undefined)
                    showToast('Tolta dal raccoglitore (resta nella collezione)')
                  }}
                >
                  <Trash2 /> Togli
                </button>
              )}
              <button className="bbtn wide" onClick={() => (setSel(undefined), setStackMode(false))}>
                <X /> Annulla
              </button>
            </>
          )}
        </div>
      )}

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

      {open && (isUniqueKey(open) ? <UniqueSheet uniqueKey={open} onClose={() => setOpen(undefined)} /> : <CardSheet cardKey={open} onClose={() => setOpen(undefined)} />)}
      {adding && (
        <CardPicker
          inBinder={new Set((b.slots ?? []).flat())}
          sets={sets}
          onPick={async (key) => {
            await addToBinder(b, [key], adding.at)
            setAdding({})
            navigator.vibrate?.(8)
          }}
          onClose={() => setAdding(undefined)}
        />
      )}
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

/** Scegli le carte da mettere nel raccoglitore: tutte quelle che possiedi, di qualsiasi set */
function CardPicker({
  inBinder,
  sets,
  onPick,
  onClose,
}: {
  inBinder: Set<string>
  sets: Map<string, SetRec>
  onPick: (key: string) => void
  onClose: () => void
}) {
  const [q, setQ] = useState('')
  const [tab, setTab] = useState<'carte' | 'unici'>('carte')
  const data = useLiveQuery(async () => {
    const owned = (await db.owned.toArray()).filter((o) => o.total > 0)
    const cards = (await db.cards.bulkGet(owned.map((o) => o.cardKey))).filter(Boolean) as CardRec[]
    const setRecs = new Map((await db.sets.bulkGet([...new Set(cards.map((c) => c.setKey))])).filter(Boolean).map((s) => [s!.key, s!]))
    const uniques = ((await db.uniques.orderBy('createdAt').reverse().toArray()) as UniqueRec[]).filter((u) => u.kind !== 'sigillato')
    return { cards: cards.sort((a, b) => a.setKey.localeCompare(b.setKey) || a.idx - b.idx), setRecs, uniques: uniques.map((u) => ({ u, card: uniqueAsCard(u) })) }
  })
  const needle = q.trim().toLowerCase()
  const cardList = (data?.cards ?? []).filter((c) => {
    if (!needle) return true
    const setName = (data?.setRecs.get(c.setKey) ?? sets.get(c.setKey))?.name ?? ''
    return c.name.toLowerCase().includes(needle) || c.num.toLowerCase() === needle || setName.toLowerCase().includes(needle)
  })
  const uniqueList = (data?.uniques ?? []).filter(({ u }) => !needle || [u.title, u.artist, u.baseCard, u.franchise].some((t) => t?.toLowerCase().includes(needle)))
  const list = tab === 'carte' ? cardList : uniqueList.map((x) => x.card)
  const caption = (c: CardRec) => {
    if (isUniqueKey(c.key)) {
      const u = data?.uniques.find((x) => x.card.key === c.key)?.u
      return u ? `${KIND_LABEL[u.kind]}${u.artist ? ` · ${u.artist}` : ''}` : ''
    }
    return `${c.num} · ${(data?.setRecs.get(c.setKey) ?? sets.get(c.setKey))?.code ?? (data?.setRecs.get(c.setKey) ?? sets.get(c.setKey))?.name ?? ''}`
  }
  const free = list.filter((c) => !inBinder.has(c.key))
  return (
    <div className="bpicker" role="dialog" aria-label="Aggiungi carte al raccoglitore">
      <div className="bpicker-head">
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={tab === 'carte' ? 'Cerca tra le tue carte: nome, numero o set' : 'Cerca tra i pezzi unici: titolo o artista'} />
        <button className="bbtn" onClick={onClose} aria-label="Chiudi">
          <X />
        </button>
      </div>
      {(data?.uniques.length ?? 0) > 0 && (
        <div className="bpicker-tabs" role="tablist">
          <button role="tab" aria-selected={tab === 'carte'} className={tab === 'carte' ? 'on' : ''} onClick={() => setTab('carte')}>
            Carte
          </button>
          <button role="tab" aria-selected={tab === 'unici'} className={tab === 'unici' ? 'on' : ''} onClick={() => setTab('unici')}>
            Pezzi unici · {data?.uniques.length}
          </button>
        </div>
      )}
      <p className="bpicker-hint">
        Tocca {tab === 'carte' ? 'le carte' : 'i pezzi'} da aggiungere: vanno nelle tasche libere, in ordine. {free.length} da sistemare
        {list.length - free.length > 0 ? ` · ${list.length - free.length} già dentro` : ''}.
      </p>
      <div className="bpicker-grid">
        {list.slice(0, 120).map((c) => {
          const inside = inBinder.has(c.key)
          return (
            <button key={c.key} className={`bpicker-card ${inside ? 'inside' : ''}`} onClick={() => !inside && onPick(c.key)} disabled={inside}>
              <CardImage card={c} />
              <span>{caption(c)}</span>
              {inside && <i>già dentro</i>}
            </button>
          )
        })}
      </div>
      {list.length > 120 && <p className="bpicker-hint">Scrivi qualcosa per trovare le altre {list.length - 120}.</p>}
    </div>
  )
}
