import { BookOpen, Camera, ChevronLeft, Maximize2, ClipboardCopy, Download, Eraser, FileSpreadsheet, Ghost, ImageDown, List, MapPin, Minus, MoreHorizontal, Plus, RefreshCw, Trash2, Zap } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import type { CardRec, OwnedRec } from '../db'
import { Album } from '../components/Album'
import { BinderView } from '../components/BinderView'
import { CardImage } from '../components/CardImage'
import { CardSheet } from '../components/CardSheet'
import { Progress, SearchInput, SetIcon, useCountUp } from '../components/common'
import { QuickBar } from '../components/QuickBar'
import { addCustomCard, changeQty, clearSetCollection, deleteCustomSet, loadSetCards, quickAdd, refreshSetPrices, setSetLocation } from '../lib/catalog'
import { applyChecklist, readChecklistFiles } from '../lib/checklistFile'
import { haptic, showToast } from '../lib/toast'
import { shareAsImages } from '../lib/shareImage'
import { useSetData } from '../lib/summary'
import { CompleteCost } from '../components/CompleteCost'
import { euro, ownedValue, priceFor, VARIANTS } from '../lib/value'

type Filter = 'all' | 'have' | 'missing' | 'dupes'
type View = 'list' | 'album'

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'Tutte' },
  { id: 'have', label: 'Le ho' },
  { id: 'missing', label: 'Mancano' },
  { id: 'dupes', label: 'Doppie' },
]

export function SetPage() {
  const setKey = decodeURIComponent(useParams().key ?? '')
  const navigate = useNavigate()
  const checklistRef = useRef<HTMLInputElement>(null)
  const data = useSetData(setKey)
  const [status, setStatus] = useState<'idle' | 'loading' | 'error'>('loading')
  const [view, setView] = useState<View>(() => (localStorage.getItem('view') as View) ?? 'album')
  const [filter, setFilter] = useState<Filter>('all')
  const [q, setQ] = useState('')
  const [open, setOpen] = useState<string>()
  const [progress, setProgress] = useState<string>()
  const [params, setParams] = useSearchParams()
  const [quick, setQuick] = useState(params.get('rapido') === '1')
  const [binder, setBinder] = useState(false)
  useEffect(() => {
    if (params.get('rapido')) setParams({}, { replace: true })
  }, [params, setParams])
  const [ghost, setGhost] = useState(() => localStorage.getItem('ghost') === '1')
  const [focusKey, setFocusKey] = useState<string>()

  useEffect(() => localStorage.setItem('view', view), [view])
  useEffect(() => localStorage.setItem('ghost', ghost ? '1' : '0'), [ghost])

  useEffect(() => {
    loadSetCards(setKey).then(
      () => setStatus('idle'),
      () => setStatus('error'),
    )
  }, [setKey])

  const filtered = useMemo(() => {
    if (!data) return []
    const needle = q.trim().toLowerCase()
    return data.cards.filter((c) => {
      const t = data.owned.get(c.key)?.total ?? 0
      if (filter === 'have' && t === 0) return false
      if (filter === 'missing' && t > 0) return false
      if (filter === 'dupes' && t < 2) return false
      if (needle && !c.name.toLowerCase().includes(needle) && c.num.toLowerCase() !== needle) return false
      return true
    })
  }, [data, filter, q])

  const unique = data ? data.cards.filter((c) => (data.owned.get(c.key)?.total ?? 0) > 0).length : 0
  const value = data ? data.cards.reduce((a, c) => a + ownedValue(c, data.owned.get(c.key)), 0) : 0
  const animUnique = useCountUp(unique, 600)
  const animValue = useCountUp(value, 700)

  if (!data) return <div className="page-pad muted">Carico…</div>
  const { set, cards, owned } = data
  if (!set) return <div className="page-pad">{status === 'loading' ? 'Carico il set…' : 'Set non trovato.'}</div>

  const copies = [...owned.values()].reduce((a, o) => a + o.total, 0)
  const total = Math.max(set.total, cards.length)

  // nella vista album la navigazione segue l'ordine del raccoglitore
  const navList = view === 'album' ? cards : filtered
  const nav = (dir: -1 | 1) => {
    const i = navList.findIndex((c) => c.key === open)
    const next = navList[i + dir]
    if (next) setOpen(next.key)
  }

  const updatePrices = async () => {
    setProgress('Aggiorno i prezzi…')
    try {
      await refreshSetPrices(setKey, (d, t) => setProgress(t > 1 ? `Aggiorno i prezzi… ${d}/${t}` : 'Aggiorno i prezzi…'))
      showToast('Prezzi aggiornati')
    } catch {
      showToast('Errore: controlla la connessione')
    }
    setProgress(undefined)
  }

  const copyMissing = async () => {
    const miss = cards.filter((c) => !(owned.get(c.key)?.total ?? 0))
    const text = `Cerco – ${set.name}${set.code ? ` (${set.code})` : ''}:\n` + miss.map((c) => `${c.num} ${c.name}`).join('\n')
    await navigator.clipboard.writeText(text)
    showToast(`Copiate ${miss.length} carte mancanti`)
  }

  const addCard = async () => {
    const name = prompt('Nome della nuova carta?')
    if (!name) return
    const num = prompt('Numero della carta?', String(cards.length + 1)) ?? String(cards.length + 1)
    await addCustomCard(setKey, { num, name })
  }

  const closeMenu = (e: MouseEvent) => (e.currentTarget.closest('details') as HTMLDetailsElement | null)?.removeAttribute('open')

  return (
    <div className="page-pad set-page">
      <header className="set-head">
        <button className="btn ghost icon" onClick={() => navigate(-1)} aria-label="Indietro">
          <ChevronLeft />
        </button>
        <SetIcon set={set} />
        <div className="set-head-main">
          <div className="eyebrow">
            {[set.code, set.publisher, set.serieName !== set.name ? set.serieName : undefined, set.releaseDate?.slice(0, 4)]
              .filter(Boolean)
              .join(' · ')}
          </div>
          <h1>{set.name}</h1>
        </div>
      </header>

      <div className="set-stats">
        <div className="big-count num">
          {Math.round(animUnique)}
          <small>/{total}</small>
        </div>
        <div className="muted small">
          {total ? Math.round((unique / total) * 100) : 0}% · {copies} copie
        </div>
        <div className="gold num">{euro(animValue)}</div>
      </div>
      <Progress value={unique} total={total} />
      <CompleteCost cards={cards} owned={owned} onOpen={setOpen} />

      <div className="toolbar">
        <div className="segmented">
          <span className="seg-pill" style={{ transform: view === 'list' ? 'translateX(100%)' : 'none' }} />
          <button className={view === 'album' ? 'active' : ''} onClick={() => setView('album')}>
            <BookOpen />
            Album
          </button>
          <button className={view === 'list' ? 'active' : ''} onClick={() => setView('list')}>
            <List />
            Lista
          </button>
        </div>
        <div className="row gap wrap">
          <button className="btn ghost small" onClick={() => setBinder(true)} disabled={!cards.length} title="Raccoglitore a schermo intero">
            <Maximize2 />
            Raccoglitore
          </button>
          <button
            className={`btn small ${quick ? '' : 'ghost'}`}
            onClick={() => setQuick((v) => !v)}
            aria-pressed={quick}
            title="Inserimento rapido: scrivi il numero o tocca le tasche"
          >
            <Zap />
            Rapido
          </button>
          {view === 'album' && (
            <button
              className={`btn small icon ${ghost ? 'toggled' : 'ghost'}`}
              onClick={() => setGhost((v) => !v)}
              aria-pressed={ghost}
              aria-label="Mostra le carte mancanti sbiadite"
              title="Carte mancanti sbiadite"
            >
              <Ghost />
            </button>
          )}
          {set.game !== 'custom' && (
            <button className="btn ghost small icon" onClick={updatePrices} disabled={!!progress} aria-label="Aggiorna prezzi" title="Aggiorna prezzi">
              <RefreshCw className={progress ? 'spin' : ''} />
            </button>
          )}
          {set.game === 'custom' && (
            <button className="btn ghost small" onClick={() => navigate(`/set/${encodeURIComponent(setKey)}/foto`)} title="Aggiungi le foto delle carte">
              <Camera />
              Foto
            </button>
          )}
          {set.game === 'custom' && (
            <button className="btn ghost small" onClick={addCard}>
              <Plus />
              Carta
            </button>
          )}
          <details className="menu">
            <summary className="btn ghost small icon" aria-label="Altre azioni">
              <MoreHorizontal />
            </summary>
            <div className="menu-pop">
              <button
                onClick={(e) => {
                  closeMenu(e)
                  copyMissing()
                }}
              >
                <ClipboardCopy />
                Copia la lista delle mancanti
              </button>
              <button
                onClick={async (e) => {
                  closeMenu(e)
                  const loc = prompt('Dove tieni le carte di questo set? (es. Raccoglitore rosso)')
                  if (loc == null) return
                  await setSetLocation(setKey, loc)
                  showToast(loc.trim() ? `Carte del set in: ${loc.trim()}` : 'Posizione tolta')
                }}
              >
                <MapPin />
                Dove tieni questo set
              </button>
              <button
                onClick={async (e) => {
                  closeMenu(e)
                  const miss = cards.filter((c) => !(owned.get(c.key)?.total ?? 0))
                  if (!miss.length) return showToast('Non ti manca nessuna carta!')
                  showToast('Preparo l’immagine…')
                  await shareAsImages(
                    `Cerco: ${set.name}`,
                    `${miss.length} carte mancanti${set.code ? ` · ${set.code}` : ''}`,
                    miss.map((c) => ({ card: c, line1: `${c.num} ${c.name}`, line2: priceFor(c) != null ? euro(priceFor(c)) : undefined })),
                  ).catch(() => showToast('Non riesco a creare l’immagine', { tone: 'error' }))
                }}
              >
                <ImageDown />
                Condividi le mancanti come immagine
              </button>
              {set.game === 'custom' && (
                <button
                  onClick={(e) => {
                    closeMenu(e)
                    checklistRef.current?.click()
                  }}
                >
                  <FileSpreadsheet />
                  Aggiorna dalla checklist (CSV o Excel)
                </button>
              )}
              {set.game !== 'custom' && (
                <button
                  onClick={(e) => {
                    closeMenu(e)
                    loadSetCards(setKey, true).then(() => showToast('Set riscaricato'))
                  }}
                >
                  <Download />
                  Riscarica le carte del set
                </button>
              )}
              <button
                onClick={(e) => {
                  closeMenu(e)
                  if (confirm(`Togliere dalla collezione tutte le carte di "${set.name}"?`)) clearSetCollection(setKey)
                }}
              >
                <Eraser />
                Svuota la collezione di questo set
              </button>
              {set.game === 'custom' && (
                <button
                  className="danger"
                  onClick={async (e) => {
                    closeMenu(e)
                    if (confirm(`Eliminare definitivamente il set "${set.name}" e le sue carte?`)) {
                      await deleteCustomSet(setKey)
                      navigate('/esplora/custom')
                    }
                  }}
                >
                  <Trash2 />
                  Elimina il set
                </button>
              )}
            </div>
          </details>
          <input
            ref={checklistRef}
            type="file"
            accept=".csv,.tsv,.txt,.xlsx,text/csv"
            multiple
            hidden
            onChange={async (e) => {
              const files = [...(e.target.files ?? [])]
              e.target.value = ''
              if (!files.length) return
              try {
                const { entries, hasOwned } = await readChecklistFiles(files)
                const mine = entries.filter((x) => x.qty).length
                if (!confirm(`Nel${files.length > 1 ? ` ${files.length} file` : ' file'} ci sono ${entries.length} carte. Aggiorno nomi, rarità e artisti e aggiungo quelle che mancano al set?`)) return
                const owned = hasOwned && confirm(`Il file dice anche quali hai (${mine} carte). Segno le copie come nel file?`)
                const r = await applyChecklist(setKey, entries, { owned })
                showToast(`Checklist: ${r.added} carte aggiunte, ${r.renamed} aggiornate${owned ? `, ${r.qtyChanged} quantità cambiate` : ''}`)
              } catch (err) {
                showToast((err as Error).message, { tone: 'error' })
              }
            }}
          />
        </div>
      </div>

      {progress && <p className="muted small">{progress}</p>}
      {status === 'loading' && cards.length === 0 && <p className="muted">Scarico le carte del set…</p>}
      {status === 'error' && cards.length === 0 && (
        <p className="error">Non riesco a scaricare le carte. Controlla la connessione e riapri il set.</p>
      )}

      {view === 'album' ? (
        cards.length > 0 && (
          <Album
            cards={cards}
            owned={owned}
            onOpen={setOpen}
            quick={quick}
            ghost={ghost}
            focusKey={focusKey}
            onQuickAdd={(c) => quickAdd(c)}
            storageKey={setKey}
          />
        )
      ) : (
        <>
          <div className="row gap wrap filters">
            {FILTERS.map((f) => (
              <button key={f.id} className={`chip ${filter === f.id ? 'active' : ''}`} onClick={() => setFilter(f.id)}>
                {f.label}
              </button>
            ))}
            <SearchInput small value={q} onChange={setQ} placeholder="Nome o numero…" />
          </div>
          <div className="checklist">
            {filtered.map((c) => (
              <CheckRow key={c.key} card={c} owned={owned.get(c.key)} onOpen={() => setOpen(c.key)} />
            ))}
            {filtered.length === 0 && cards.length > 0 && <p className="muted center">Nessuna carta.</p>}
          </div>
        </>
      )}

      {open && <CardSheet cardKey={open} onClose={() => setOpen(undefined)} onNav={nav} />}
      {quick && cards.length > 0 && (
        <QuickBar
          cards={cards}
          variants={VARIANTS[set.game]}
          onAdded={(c) => setFocusKey(`${c.key}#${Date.now()}`)}
          onClose={() => setQuick(false)}
        />
      )}
      {quick && <div className="quick-spacer" />}
      {binder && <BinderView set={set} cards={cards} owned={owned} onClose={() => setBinder(false)} />}
    </div>
  )
}

function CheckRow({ card, owned, onOpen }: { card: CardRec; owned?: OwnedRec; onOpen: () => void }) {
  const t = owned?.total ?? 0
  const p = priceFor(card)
  const extraVariants = owned ? Object.keys(owned.qty).filter((v) => v !== 'normal') : []
  return (
    <div className={`check-row ${t > 0 ? 'has' : ''}`}>
      <button className="check-main" onClick={onOpen}>
        <CardImage card={card} className="thumb" />
        <span className="check-num num">{card.num}</span>
        <span className="check-name">
          {card.name}
          {extraVariants.length > 0 && <span className="muted small"> · {extraVariants.join(', ')}</span>}
        </span>
        <span className="check-price muted small num">{p != null ? euro(p) : ''}</span>
      </button>
      <div className="stepper compact">
        <button onClick={() => changeQty(card, 'normal', -1)} disabled={!(owned?.qty.normal ?? 0)} aria-label="Togli">
          <Minus />
        </button>
        <span className="qty num">
          <span key={t} className={t ? 'bump' : ''}>
            {t}
          </span>
        </span>
        <button
          className="add"
          onClick={() => {
            changeQty(card, 'normal', 1)
            haptic()
          }}
          aria-label="Aggiungi"
        >
          <Plus />
        </button>
      </div>
    </div>
  )
}
