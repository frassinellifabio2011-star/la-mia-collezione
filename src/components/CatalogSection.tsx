import { Check, ChevronRight, FileSpreadsheet, Link2, Loader2, Plus, Sparkles } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { addFromCatalog, countOf, linkToCatalog, markCatalogSeen, rangeLabel, refreshCatalog, useCatalog, type CatalogSet } from '../lib/catalogs'
import { readChecklistFile } from '../lib/checklistFile'
import { showToast } from '../lib/toast'
import { setUrl } from './common'

/** "Catalogo Tomodachi Press": tutti i set ufficiali, da aggiungere con un tocco */
export function CatalogSection() {
  const data = useCatalog()
  const [open, setOpen] = useState<string>()

  useEffect(() => {
    refreshCatalog()
    // visto il catalogo, i set nuovi non sono più "nuovi"
    const t = setTimeout(markCatalogSeen, 4000)
    return () => clearTimeout(t)
  }, [])

  if (!data?.catalog) return null
  const series = [...new Set(data.items.map((i) => i.cs.series))]
  const added = data.items.filter((i) => i.existing).length

  return (
    <section className="section catalog">
      <div className="section-head">
        <h2>Catalogo Tomodachi Press</h2>
        <span className="muted small">
          {added}/{data.items.length} nella collezione
        </span>
      </div>
      <p className="muted small catalog-note">
        Si aggiorna da solo quando esce un nuovo set. Aggiornato al {new Date(data.catalog.updatedAt + 'T12:00:00').toLocaleDateString('it-IT')}.
      </p>
      {series.map((sr) => (
        <div key={sr} className="catalog-group">
          <h3 className="group-title eyebrow">{sr}</h3>
          <div className="catalog-list">
            {data.items
              .filter((i) => i.cs.series === sr)
              .map(({ cs, existing, isNew }) => (
                <CatalogRow
                  key={cs.id}
                  cs={cs}
                  existing={existing}
                  isNew={isNew}
                  open={open === cs.id}
                  onToggle={() => setOpen(open === cs.id ? undefined : cs.id)}
                />
              ))}
          </div>
        </div>
      ))}
    </section>
  )
}

function CatalogRow({
  cs,
  existing,
  isNew,
  open,
  onToggle,
}: {
  cs: CatalogSet
  existing?: { key: string; name: string; catalogId?: string }
  isNew: boolean
  open: boolean
  onToggle: () => void
}) {
  const navigate = useNavigate()
  const [count, setCount] = useState('')
  const [list, setList] = useState('')
  const [busy, setBusy] = useState(false)
  const known = countOf(cs)
  const fileRef = useRef<HTMLInputElement>(null)

  const add = async (file?: File) => {
    setBusy(true)
    try {
      const fromFile = file ? await readChecklistFile(file) : undefined
      const key = await addFromCatalog(cs, { count: Number(count) || undefined, checklist: list, file: fromFile })
      if (fromFile)
        showToast(
          `${fromFile.entries.length} carte dalla checklist` + (fromFile.hasOwned ? `, ${fromFile.entries.filter((e) => e.qty).length} segnate come tue` : ''),
        )
      showToast(`${cs.name} aggiunto`)
      navigate(setUrl(key))
    } catch (e) {
      showToast((e as Error).message, { tone: 'error' })
    }
    setBusy(false)
  }

  return (
    <div className={`catalog-row ${existing ? 'added' : ''} ${open ? 'open' : ''}`}>
      <div className="catalog-main">
        <span className="catalog-info">
          <b>
            {cs.name}
            {isNew && !existing && (
              <span className="new-tag">
                <Sparkles /> Nuovo
              </span>
            )}
          </b>
          <small className="muted">
            {known ? `${known} carte · ${rangeLabel(cs)}` : 'Numero di carte da indicare'}
            {cs.source === 'ufficiale' ? ' · dal sito ufficiale' : ''}
          </small>
          {existing && existing.catalogId !== cs.id && <small className="link-hint">Forse è il tuo “{existing.name}”</small>}
        </span>
        {existing ? (
          existing.catalogId === cs.id ? (
            <Link to={setUrl(existing.key)} className="btn ghost small">
              <Check /> Aperto <ChevronRight />
            </Link>
          ) : (
            <button
              className="btn ghost small"
              title={`Hai già "${existing.name}"`}
              onClick={async () => {
                await linkToCatalog(existing.key, cs)
                showToast(`Collegato a "${existing.name}"`)
              }}
            >
              <Link2 /> Collega
            </button>
          )
        ) : known ? (
          <button className="btn small" onClick={() => add()} disabled={busy}>
            {busy ? <Loader2 className="spin" /> : <Plus />}
            Aggiungi
          </button>
        ) : (
          <button className="btn small" onClick={onToggle}>
            <Plus /> Aggiungi
          </button>
        )}
      </div>
      {open && !existing && !known && (
        <div className="catalog-form">
          <p className="muted small">
            Il numero di carte di questo set non è pubblicato sul sito ufficiale: scrivilo tu (lo trovi sulla checklist della confezione),
            incolla l'elenco delle carte, una per riga, oppure carica il tuo foglio (numero, nome, rarità e "ce l'ho?").
          </p>
          <div className="two-col">
            <label className="field narrow">
              <span>Quante carte</span>
              <input inputMode="numeric" value={count} onChange={(e) => setCount(e.target.value.replace(/\D/g, ''))} placeholder="es. 60" />
            </label>
            <label className="field">
              <span>…oppure l'elenco</span>
              <textarea rows={2} value={list} onChange={(e) => setList(e.target.value)} placeholder={'1 Cuphead\n2 Mugman'} />
            </label>
          </div>
          <div className="row gap wrap">
            <button className="btn small" onClick={() => add()} disabled={busy || (!count && !list.trim())}>
              {busy ? <Loader2 className="spin" /> : <Plus />}
              Crea il set
            </button>
            <button className="btn ghost small" onClick={() => fileRef.current?.click()} disabled={busy}>
              <FileSpreadsheet />
              Carica la checklist (CSV o Excel)
            </button>
          </div>
          <input
            ref={fileRef}
            type="file"
            accept=".csv,.tsv,.txt,.xlsx,text/csv"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (f) add(f)
            }}
          />
        </div>
      )}
    </div>
  )
}
