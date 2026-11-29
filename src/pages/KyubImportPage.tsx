import { useLiveQuery } from 'dexie-react-hooks'
import { AlertTriangle, Check, ChevronDown, ChevronLeft, ImagePlus, Loader2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { db, getMeta } from '../db'
import { setUrl } from '../components/common'
import type { Catalog } from '../lib/catalogs'
import { applyKyub, groupBySet, readKyubShot, reconcile, resolveByName, summarize, type KyubItem } from '../lib/kyubImport'
import { showToast } from '../lib/toast'

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

type Step = 'pick' | 'reading' | 'review'

/** Importa le tue liste di Kyub (possedute / scambiabili / mancanti) dagli screenshot "Condividi" */
export function KyubImportPage() {
  const navigate = useNavigate()
  const fileRef = useRef<HTMLInputElement>(null)
  const [step, setStep] = useState<Step>('pick')
  const [progress, setProgress] = useState({ page: 0, pages: 0, card: 0, cards: 0 })
  // screenshot di set diversi: un gruppo per set, si importa un set alla volta
  const [groups, setGroups] = useState<{ title: string; items: KyubItem[] }[]>([])
  const [gi, setGi] = useState(0)
  const raw = groups[gi]?.items ?? []
  const title = groups[gi]?.title
  const setItems = (f: (l: KyubItem[]) => KyubItem[]) => setGroups((gs) => gs.map((g, i) => (i === gi ? { ...g, items: f(g.items) } : g)))
  const [skipped, setSkipped] = useState(0)
  const [target, setTarget] = useState<string>('') // chiave del set, oppure "new"
  const [newName, setNewName] = useState('')
  const [photos, setPhotos] = useState<'missing' | 'all' | 'none'>('missing')
  const [quantities, setQuantities] = useState(true)
  const [showAll, setShowAll] = useState(false)
  const [saving, setSaving] = useState(false)

  const customSets = useLiveQuery(() => db.sets.where('game').equals('custom').sortBy('name'))
  const catalog = useLiveQuery(() => getMeta<Catalog>('catalog:tomodachi'))

  // libera le anteprime quando esci
  const itemsRef = useRef(groups)
  itemsRef.current = groups
  useEffect(() => () => itemsRef.current.forEach((g) => g.items.forEach((i) => URL.revokeObjectURL(i.thumb))), [])

  // il set giusto, dal titolo dello screenshot ("Release the Creat…")
  const guess = useMemo(() => {
    if (!title) return undefined
    const t = norm(title)
    if (t.length < 4) return undefined
    const set = customSets?.find((s) => norm(s.name).startsWith(t) || t.startsWith(norm(s.name)))
    const cat = catalog?.sets.find((c) => norm(c.name).startsWith(t) || (c.aliases ?? []).some((a) => norm(a).startsWith(t)))
    return { set, cat }
  }, [title, customSets, catalog])
  useEffect(() => {
    if (step !== 'review' || target) return
    if (guess?.set) setTarget(guess.set.key)
    else {
      setTarget('new')
      setNewName(guess?.cat?.name ?? title ?? '')
    }
  }, [step, guess, title, target])

  const read = async (files: FileList | null) => {
    if (!files?.length) return
    setStep('reading')
    const all: KyubItem[] = []
    let notKyub = 0
    const list = [...files]
    for (const [i, f] of list.entries()) {
      setProgress({ page: i + 1, pages: list.length, card: 0, cards: 0 })
      try {
        const r = await readKyubShot(f, (card, cards) => setProgress({ page: i + 1, pages: list.length, card, cards }))
        if (!r.list) notKyub++
        all.push(...r.items)
      } catch {
        notKyub++
      }
    }
    setSkipped(notKyub)
    setGroups(groupBySet(all).map((g) => ({ ...g, items: reconcile(g.items) })))
    setGi(0)
    setTarget('')
    setStep('review')
  }

  // le carte con solo il nome si abbinano a quelle del set scelto
  const targetCards = useLiveQuery(() => (target && target !== 'new' ? db.cards.where('setKey').equals(target).toArray() : []), [target])
  const items = useMemo(() => resolveByName(raw, targetCards ?? []), [raw, targetCards])
  const sum = useMemo(() => summarize(items), [items])
  const toCheck = items.filter((i) => i.check)
  const setItem = (id: string, num: string) =>
    setItems((l) => l.map((x) => (x.id === id ? { ...x, num: num.trim().toUpperCase() || undefined, check: x.check } : x)))

  const apply = async () => {
    setSaving(true)
    try {
      const r = await applyKyub(
        sum,
        target === 'new' ? { newName: newName.trim() || title, catalogId: guess?.cat?.id } : { setKey: target },
        { photos, quantities },
      )
      showToast(`Fatto: ${r.photos} immagini, ${r.added} carte aggiunte al set, ${r.qtyChanged} quantità aggiornate`)
      if (groups.length > 1) {
        // restano altri set da importare
        setGroups((gs) => gs.filter((_, i) => i !== gi))
        setGi(0)
        setTarget('')
        setSaving(false)
        window.scrollTo({ top: 0, behavior: 'smooth' })
      } else navigate(setUrl(r.setKey), { replace: true })
    } catch (e) {
      showToast((e as Error).message, { tone: 'error' })
      setSaving(false)
    }
  }

  return (
    <div className="page-pad narrow-page kyub-page">
      <header className="set-head" style={{ marginBottom: 18 }}>
        <button className="btn ghost icon" onClick={() => navigate(-1)} aria-label="Indietro">
          <ChevronLeft />
        </button>
        <div>
          <div className="eyebrow">Carte</div>
          <h1>Importa da Kyub</h1>
        </div>
      </header>

      {step === 'pick' && (
        <section className="card-box">
          <p className="muted" style={{ marginTop: 0 }}>
            Su Kyub apri il set, scegli <b>Condividi</b> per le liste <b>possedute</b>, <b>scambiabili</b> e <b>mancanti</b> e salva
            le immagini. Poi selezionale qui tutte insieme: leggo numeri, nomi e copie e prendo le immagini delle carte.
          </p>
          <p className="muted small">
            Tutto avviene sul tuo dispositivo. Le immagini restano nella tua collezione, non vengono pubblicate da nessuna parte.
          </p>
          <button className="btn" onClick={() => fileRef.current?.click()}>
            <ImagePlus />
            Scegli gli screenshot
          </button>
          <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => read(e.target.files)} />
        </section>
      )}

      {step === 'reading' && (
        <section className="card-box kyub-reading">
          <Loader2 className="spin" />
          <div>
            <b>
              Leggo la pagina {progress.page} di {progress.pages}
            </b>
            <small className="muted">{progress.cards ? `carta ${progress.card + 1} di ${progress.cards}` : 'cerco le carte…'}</small>
            <div className="kyub-bar">
              <span style={{ width: `${((progress.page - 1 + (progress.cards ? progress.card / progress.cards : 0)) / Math.max(1, progress.pages)) * 100}%` }} />
            </div>
          </div>
        </section>
      )}

      {step === 'review' && (
        <>
          {groups.length > 1 && (
            <section className="card-box">
              <p className="muted small" style={{ marginTop: 0 }}>
                Gli screenshot sono di {groups.length} set diversi: li importi uno alla volta.
              </p>
              <div className="chip-row">
                {groups.map((g, i) => (
                  <button
                    key={g.title + i}
                    className={`chip ${i === gi ? 'active' : ''}`}
                    onClick={() => {
                      setGi(i)
                      setTarget('')
                    }}
                  >
                    {g.title} · {g.items.length}
                  </button>
                ))}
              </div>
            </section>
          )}
          <section className="card-box">
            <div className="kyub-stats">
              <span>
                <b>{sum.owned}</b>
                <small>possedute</small>
              </span>
              <span>
                <b>{sum.spares}</b>
                <small>copie scambiabili</small>
              </span>
              <span>
                <b>{sum.missing}</b>
                <small>mancanti</small>
              </span>
            </div>
            <p className="muted small" style={{ marginBottom: 0 }}>
              {items.length} carte lette{groups.length > 1 ? ` per questo set` : ` in ${progress.pages} immagini`}
              {skipped ? ` · ${skipped} immagini non sembrano di Kyub e le ho saltate` : ''}. Quantità: 1 copia per le possedute, più le copie
              che hai tra le scambiabili.
            </p>
          </section>

          {toCheck.length > 0 && (
            <section className="card-box">
              <h2>
                <AlertTriangle />
                Da controllare ({toCheck.length})
              </h2>
              <p className="muted small">Correggi il numero se serve. Lascia vuoto per saltare la carta.</p>
              <div className="kyub-check">
                {toCheck.map((it) => (
                  <label key={it.id} className="kyub-check-row">
                    <img src={it.thumb} alt="" />
                    <span>
                      <small className="muted">
                        {it.check}
                        {it.section ? ` · ${it.section}` : ''}
                      </small>
                      <input value={it.num ?? ''} placeholder="numero" onChange={(e) => setItem(it.id, e.target.value)} />
                      {it.name && <small>{it.name}</small>}
                    </span>
                  </label>
                ))}
              </div>
            </section>
          )}

          <section className="card-box">
            <h2>Dove le metto</h2>
            <label className="field">
              <span>Set</span>
              <select value={target} onChange={(e) => setTarget(e.target.value)}>
                {customSets?.map((s) => (
                  <option key={s.key} value={s.key}>
                    {s.name}
                  </option>
                ))}
                <option value="new">+ Nuovo set…</option>
              </select>
            </label>
            {target === 'new' && (
              <label className="field">
                <span>Nome del nuovo set</span>
                <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="es. Release the Creatures: Dinosaurs!" />
              </label>
            )}
            <label className="field">
              <span>Immagini delle carte</span>
              <select value={photos} onChange={(e) => setPhotos(e.target.value as typeof photos)}>
                <option value="missing">Solo per le carte senza foto</option>
                <option value="all">Per tutte (sostituisce le foto che hai)</option>
                <option value="none">Non usarle</option>
              </select>
            </label>
            <label className="check">
              <input type="checkbox" checked={quantities} onChange={(e) => setQuantities(e.target.checked)} />
              Aggiorna le quantità come su Kyub (le mancanti vanno a zero)
            </label>
            <div className="row gap" style={{ marginTop: 14 }}>
              <button className="btn" onClick={apply} disabled={saving || sum.cards.length === 0 || (target === 'new' && !newName.trim() && !title)}>
                {saving ? <Loader2 className="spin" /> : <Check />}
                Importa {sum.cards.length}
              </button>
              <button className="btn ghost" onClick={() => setShowAll(!showAll)}>
                <ChevronDown style={{ transform: showAll ? 'rotate(180deg)' : undefined }} />
                {showAll ? "Nascondi" : "Vedi tutte"}
              </button>
            </div>
          </section>

          {showAll && (
            <div className="kyub-grid">
              {sum.cards.map((c) => (
                <figure key={c.num} className={`kyub-cell st-${c.status}`}>
                  <KyubThumb blob={c.image} />
                  <figcaption>
                    <b>{c.num}</b>
                    <small>{c.qty === 0 ? 'manca' : `×${c.qty}`}</small>
                  </figcaption>
                </figure>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  )
}

function KyubThumb({ blob }: { blob: Blob }) {
  const url = useMemo(() => URL.createObjectURL(blob), [blob])
  useEffect(() => () => URL.revokeObjectURL(url), [url])
  return <img src={url} alt="" loading="lazy" />
}
