import { pairText, PriceText } from '../components/LangPrices'
import { DropdownMenu } from 'radix-ui'
import { ask, askText } from '../components/Ask'
import { PageSkeleton } from '../components/Skeleton'
import { Camera, ChevronLeft, ClipboardCopy, Download, Eraser, Euro, FileSpreadsheet, ImageDown, MapPin, Minus, MoreHorizontal, Plus, RefreshCw, Trash2, Zap } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import type { CardRec, OwnedRec, Variant } from '../db'
import { CardImage } from '../components/CardImage'
import { CardSheet } from '../components/CardSheet'
import { SearchInput, SetIcon, useCountUp, useWide } from '../components/common'
import { QuickBar } from '../components/QuickBar'
import { addCustomCard, changeQty, clearSetCollection, deleteCustomSet, loadSetCards, refreshSetPrices, setSetLocation, updateCardByUser } from '../lib/catalog'
import { applyChecklist, readChecklistFiles } from '../lib/checklistFile'
import { haptic, showToast } from '../lib/toast'
import { shareAsImages } from '../lib/shareImage'
import { useSetData } from '../lib/summary'
import { refreshSetInBackground } from '../lib/autoPrices'
import { PriceStatus } from '../components/PriceStatus'
import { CompleteCost } from '../components/CompleteCost'
import { CmWantsButton } from '../components/CmWants'
import { euro, fitVariant, ownedValue, priceFor, VARIANT_LABEL, VARIANTS } from '../lib/value'

type Filter = 'all' | 'have' | 'missing' | 'dupes'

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
  const [filter, setFilter] = useState<Filter>('all')
  const [q, setQ] = useState('')
  const [params, setParams] = useSearchParams()
  const [open, setOpen] = useState<string | undefined>(() => params.get('carta') ?? undefined) // da un'etichetta NFC: #/set/…?carta=…
  const [progress, setProgress] = useState<string>()
  const [priceMode, setPriceMode] = useState(false) // prezzi a mano, tutti in elenco
  const [quick, setQuick] = useState(params.get('rapido') === '1')
  const wide = useWide() // PC: griglia delle carte e scheda agganciata a destra
  useEffect(() => {
    if (params.get('rapido') || params.get('carta')) setParams({}, { replace: true })
  }, [params, setParams])

  useEffect(() => {
    loadSetCards(setKey).then(
      () => {
        setStatus('idle')
        // i prezzi di tutte le carte del set arrivano da soli, uno dopo l'altro
        void refreshSetInBackground(setKey)
      },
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

  const counts = useMemo(() => {
    const c = { all: 0, have: 0, missing: 0, dupes: 0 }
    for (const card of data?.cards ?? []) {
      const t = data?.owned.get(card.key)?.total ?? 0
      c.all++
      if (t > 0) c.have++
      else c.missing++
      if (t > 1) c.dupes++
    }
    return c
  }, [data])
  const unique = data ? data.cards.filter((c) => (data.owned.get(c.key)?.total ?? 0) > 0).length : 0
  const value = data ? data.cards.reduce((a, c) => a + ownedValue(c, data.owned.get(c.key)), 0) : 0
  const animUnique = useCountUp(unique, 600)
  const animValue = useCountUp(value, 700)

  if (!data) return <PageSkeleton kind="grid" />
  const { set, cards, owned } = data
  if (!set) return status === 'loading' ? <PageSkeleton kind="grid" /> : <div className="page-pad">Set non trovato.</div>

  const copies = [...owned.values()].reduce((a, o) => a + o.total, 0)
  const total = Math.max(set.total, cards.length)

  const navList = filtered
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
    const name = (await askText({ title: 'Nuova carta', text: 'Come si chiama?', placeholder: 'es. Pikachu disegnato da me', ok: 'Avanti' }))?.trim()
    if (!name) return
    const num = (await askText({ title: 'Numero della carta', initial: String(cards.length + 1), ok: 'Aggiungi' }))?.trim() || String(cards.length + 1)
    await addCustomCard(setKey, { num, name })
  }

  return (
    <div className="page-pad set-page">
      <header className="set-head">
        <button className="btn ghost icon" onClick={() => navigate(-1)} aria-label="Indietro">
          <ChevronLeft />
        </button>
        <SetIcon set={set} />
        <div className="set-head-main">
          <h1>{set.name}</h1>
          <p className="pg-meta">
            {[set.code, set.serieName !== set.name ? set.serieName : set.publisher, set.releaseDate?.slice(0, 4)].filter(Boolean).join(', ')}
          </p>
        </div>
      </header>

      <section className="set-status" aria-label="Stato del set">
        <SetRing pct={total ? (unique / total) * 100 : 0} />
        <div className="set-status-nums">
          <div>
            <span className="mono-label">Possedute</span>
            <span className="big-count num">
              {Math.round(animUnique)}
              <small> / {total}</small>
            </span>
          </div>
          <div className="sp">
            <span className="mono-label">Valore</span>
            <span className="big-count gold-text num">{euro(animValue)}</span>
          </div>
          <span className="muted small num">{copies} copie in tutto</span>
        </div>
      </section>
      <CompleteCost cards={cards} owned={owned} onOpen={setOpen} />
      {set.game !== 'custom' && counts.missing > 0 && (
        <div className="cmw-row">
          <CmWantsButton where="questo set" label="Compra le mancanti su Cardmarket" get={() => cards.filter((c) => !(owned.get(c.key)?.total ?? 0)).map((c) => ({ game: c.game, apiId: c.apiId, name: c.name, n: 1 }))} />
        </div>
      )}

      <div className="toolbar">
        <div className="row gap wrap">
          <button
            className={`btn small ${quick ? '' : 'ghost'}`}
            onClick={() => setQuick((v) => !v)}
            aria-pressed={quick}
            title="Inserimento rapido: scrivi il numero della carta"
          >
            <Zap />
            Rapido
          </button>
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
          <DropdownMenu.Root modal={false}>
            <DropdownMenu.Trigger className="btn ghost small icon" aria-label="Altre azioni">
              <MoreHorizontal />
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content className="dmenu" align="end" sideOffset={6} collisionPadding={12}>
                <DropdownMenu.Item className="dmenu-item" onSelect={() => copyMissing()}>
                  <ClipboardCopy />
                  Copia la lista delle mancanti
                </DropdownMenu.Item>
                <DropdownMenu.Item
                  className="dmenu-item"
                  onSelect={async () => {
                    const loc = await askText({ title: 'Dove tieni questo set?', placeholder: 'es. Raccoglitore rosso', initial: '', ok: 'Salva' })
                    if (loc == null) return
                    await setSetLocation(setKey, loc)
                    showToast(loc.trim() ? `Carte del set in: ${loc.trim()}` : 'Posizione tolta')
                  }}
                >
                  <MapPin />
                  Dove tieni questo set
                </DropdownMenu.Item>
                <DropdownMenu.Item
                  className="dmenu-item"
                  onSelect={async () => {
                    const miss = cards.filter((c) => !(owned.get(c.key)?.total ?? 0))
                    if (!miss.length) return showToast('Non ti manca nessuna carta!')
                    showToast('Preparo l’immagine…')
                    await shareAsImages(
                      `Cerco: ${set.name}`,
                      `${miss.length} carte mancanti${set.code ? ` · ${set.code}` : ''}`,
                      miss.map((c) => ({ card: c, line1: `${c.num} ${c.name}`, line2: pairText(c) })),
                    ).catch(() => showToast('Non riesco a creare l’immagine', { tone: 'error' }))
                  }}
                >
                  <ImageDown />
                  Condividi le mancanti come immagine
                </DropdownMenu.Item>
                {set.game === 'custom' && (
                  <DropdownMenu.Item className="dmenu-item" onSelect={() => setPriceMode((v) => !v)}>
                    <Euro />
                    {priceMode ? 'Fine prezzi a mano' : 'Scrivi i prezzi a mano'}
                  </DropdownMenu.Item>
                )}
                {set.game === 'custom' && (
                  <DropdownMenu.Item className="dmenu-item" onSelect={() => checklistRef.current?.click()}>
                    <FileSpreadsheet />
                    Aggiorna dalla checklist (CSV o Excel)
                  </DropdownMenu.Item>
                )}
                {set.game !== 'custom' && (
                  <DropdownMenu.Item className="dmenu-item" onSelect={() => void loadSetCards(setKey, true).then(() => showToast('Set riscaricato'))}>
                    <Download />
                    Riscarica le carte del set
                  </DropdownMenu.Item>
                )}
                <DropdownMenu.Separator className="dmenu-sep" />
                <DropdownMenu.Item
                  className="dmenu-item danger"
                  onSelect={async () => {
                    if (await ask({ title: `Togliere dalla collezione tutte le carte di "${set.name}"?`, text: 'Il set resta, tornano a zero le copie.', ok: 'Svuota', danger: true })) clearSetCollection(setKey)
                  }}
                >
                  <Eraser />
                  Svuota la collezione di questo set
                </DropdownMenu.Item>
                {set.game === 'custom' && (
                  <DropdownMenu.Item
                    className="dmenu-item danger"
                    onSelect={async () => {
                      if (await ask({ title: `Eliminare il set "${set.name}"?`, text: 'Spariscono per sempre il set e le sue carte.', ok: 'Elimina', danger: true })) {
                        await deleteCustomSet(setKey)
                        navigate('/esplora/custom')
                      }
                    }}
                  >
                    <Trash2 />
                    Elimina il set
                  </DropdownMenu.Item>
                )}
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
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
                if (!(await ask({ title: `${entries.length} carte nel${files.length > 1 ? ` ${files.length} file` : ' file'}`, text: 'Aggiorno nomi, rarità e artisti e aggiungo quelle che mancano al set?', ok: 'Aggiorna il set' }))) return
                const owned = hasOwned && (await ask({ title: 'Segno anche le copie?', text: `Il file dice anche quali hai (${mine} carte). Segno le copie come nel file?`, ok: 'Sì, segnale', cancel: 'No' }))
                const r = await applyChecklist(setKey, entries, { owned })
                showToast(`Checklist: ${r.added} carte aggiunte, ${r.renamed} aggiornate${owned ? `, ${r.qtyChanged} quantità cambiate` : ''}`)
              } catch (err) {
                showToast((err as Error).message, { tone: 'error' })
              }
            }}
          />
        </div>
      </div>

      {progress ? <p className="muted small">{progress}</p> : <PriceStatus />}
      {status === 'loading' && cards.length === 0 && <p className="muted">Scarico le carte del set…</p>}
      {status === 'error' && cards.length === 0 && (
        <p className="error">Non riesco a scaricare le carte. Controlla la connessione e riapri il set.</p>
      )}

      {
        <>
          <div className="set-filters">
            <label className="show-select">
              <span>Mostra</span>
              <select value={filter} onChange={(e) => setFilter(e.target.value as Filter)}>
                {FILTERS.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.label} · {counts[f.id]}
                  </option>
                ))}
              </select>
            </label>
            <SearchInput small value={q} onChange={setQ} placeholder="Nome o numero…" />
          </div>
          {priceMode && (
            <div className="price-mode-bar">
              <span>Scrivi il valore di ogni carta: si salva da solo. Vale per tutte le copie.</span>
              <button className="btn small" onClick={() => setPriceMode(false)}>
                Fatto
              </button>
            </div>
          )}
          {wide && !priceMode ? (
            <div className="set-split">
              <div className="set-grid-pc" role="list">
                {filtered.map((c, i) => {
                  const t = owned.get(c.key)?.total ?? 0
                  return (
                    <button
                      key={c.key}
                      role="listitem"
                      className={`sg-card ${t ? 'have' : 'miss'} ${open === c.key ? 'sel' : ''}`}
                      style={{ '--i': Math.min(i, 40) } as CSSProperties}
                      onClick={() => setOpen(c.key)}
                      aria-label={`${c.num} ${c.name}${t ? `, ne hai ${t}` : ', manca'}`}
                      aria-pressed={open === c.key}
                    >
                      <CardImage card={c} />
                      <span className="sg-num mono">{c.num}</span>
                      {t > 1 && <span className="sg-dup mono">×{t}</span>}
                      {Object.values(owned.get(c.key)?.prints ?? {}).some(Boolean) && <span className="sg-print">{c.prints?.find((p) => owned.get(c.key)?.prints?.[p.id])?.tag ?? 'speciale'}</span>}
                    </button>
                  )
                })}
                {filtered.length === 0 && cards.length > 0 && <p className="muted center">Nessuna carta.</p>}
              </div>
              <div className="set-dock">
                {open ? (
                  <CardSheet key={open} cardKey={open} docked onClose={() => setOpen(undefined)} onNav={nav} />
                ) : (
                  <div className="dock-empty">
                    <span className="mono-label">Scheda</span>
                    <p>Scegli una carta per vedere prezzo, copie, oracolo e dove si trova. Con le frecce ← → passi alla successiva.</p>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="checklist">
              {filtered.map((c) => (
                <CheckRow key={c.key} card={c} owned={owned.get(c.key)} onOpen={() => setOpen(c.key)} priceMode={priceMode} />
              ))}
              {filtered.length === 0 && cards.length > 0 && <p className="muted center">Nessuna carta.</p>}
            </div>
          )}
        </>
      }

      {open && !(wide && !priceMode) && <CardSheet cardKey={open} onClose={() => setOpen(undefined)} onNav={nav} />}
      {quick && cards.length > 0 && (
        <QuickBar
          cards={cards}
          variants={VARIANTS[set.game]}
          onAdded={() => {}}
          onClose={() => setQuick(false)}
        />
      )}
      {quick && <div className="quick-spacer" />}
    </div>
  )
}

/** anello di completamento del set, si riempie piano all'apertura */
function SetRing({ pct }: { pct: number }) {
  const p = Math.min(100, Math.round(pct))
  return (
    <svg className={`set-ring ${p >= 100 ? 'done' : ''}`} viewBox="0 0 110 110" role="img" aria-label={`Completo al ${p} per cento`}>
      <circle className="set-ring-track" cx="55" cy="55" r="46" pathLength="100" />
      <circle className="set-ring-fill" cx="55" cy="55" r="46" pathLength="100" style={{ '--pct': p } as CSSProperties} />
      <text x="55" y="61" textAnchor="middle">
        {p}%
      </text>
    </svg>
  )
}

function CheckRow({ card, owned, onOpen, priceMode }: { card: CardRec; owned?: OwnedRec; onOpen: () => void; priceMode?: boolean }) {
  const t = owned?.total ?? 0
  const main = fitVariant(card, 'normal') // la versione "base" della carta (Holo per le carte solo holo)
  const p = priceFor(card, main)
  // stampe speciali che hai (prima edizione, timbri…)
  const printTags = [...new Set(Object.entries(owned?.prints ?? {}).filter(([, n]) => n).map(([id]) => card.prints?.find((p) => p.id === id)?.tag ?? 'speciale'))]
  const extraVariants = owned ? (Object.keys(owned.qty) as Variant[]).filter((v) => v !== main && owned.qty[v]).map((v) => VARIANT_LABEL[v].toLowerCase()) : []
  return (
    <div className={`check-row ${t > 0 ? 'has' : ''}`}>
      <button className="check-main" onClick={onOpen}>
        <CardImage card={card} className="thumb" />
        <span className="check-num num">{card.num}</span>
        <span className="check-name">
          <span className="check-name-text">
            {card.name}
            {extraVariants.length > 0 && <span className="muted small"> · {extraVariants.join(', ')}</span>}
            {printTags.length > 0 && <span className="print-tag on">{printTags.join(' · ')}</span>}
          </span>
          {!priceMode && p != null && <span className="check-price num sp"><PriceText card={card} variant={main} /></span>}
        </span>
      </button>
      {priceMode && (
        <label className="price-input">
          <span className="sr">Prezzo di {card.name}</span>
          <input
            inputMode="decimal"
            placeholder="€"
            defaultValue={card.manualPrice != null ? String(card.manualPrice).replace('.', ',') : ''}
            onBlur={(e) => {
              const v = e.target.value.trim().replace(',', '.')
              const n = v === '' ? undefined : Number(v)
              if (n !== undefined && (Number.isNaN(n) || n < 0)) return showToast('Prezzo non valido', { tone: 'error' })
              if (n !== card.manualPrice) updateCardByUser(card.key, { manualPrice: n })
            }}
          />
        </label>
      )}
      <div className="stepper compact">
        <button onClick={() => changeQty(card, main, -1)} disabled={!(owned?.qty[main] ?? 0)} aria-label="Togli">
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
            changeQty(card, main, 1)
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
