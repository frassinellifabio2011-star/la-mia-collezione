import { useLiveQuery } from 'dexie-react-hooks'
import { ArrowDown, ArrowUp, BookOpen, Check, ChevronLeft, ChevronRight, Pencil, Plus, Search, Trash2, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { db, type BinderRec, type SetRec } from '../db'
import { CardImage } from '../components/CardImage'
import { CardSheet } from '../components/CardSheet'
import { SectionNav } from '../components/SectionNav'
import { Sheet } from '../components/Sheet'
import { COLS, deleteBinder, saveBinder, useBinderLayouts, type Layout } from '../lib/binders'
import { loadSetCards } from '../lib/catalog'
import { showToast } from '../lib/toast'

/** Raccoglitori fisici: dove va ogni carta, pagina per pagina */
export function BindersPage() {
  const data = useBinderLayouts()
  const [form, setForm] = useState<BinderRec | 'new'>()
  const [open, setOpen] = useState<string>()

  // i set del catalogo vanno scaricati per intero, per sapere anche dove vanno le carte che mancano
  useEffect(() => {
    if (!data) return
    for (const l of data.layouts)
      for (const k of l.binder.sets) {
        const s = data.sets.get(k)
        if (!k.startsWith('custom:') && (!s || !s.loadedAt)) loadSetCards(k).catch(() => {})
      }
  }, [data])

  const current = data?.layouts.find((l) => l.binder.key === open)
  return (
    <div className="page-pad narrow-page binders-page">
      <SectionNav section="collezione" />
      <header className="set-head" style={{ marginBottom: 12 }}>
        <div>
          <div className="eyebrow">Collezione fisica</div>
          <h1>Raccoglitori</h1>
        </div>
      </header>
      <p className="muted small">
        Dimmi come sono fatti i tuoi raccoglitori e quali set contengono: ti dico in che pagina e tasca va ogni carta. Lo vedi anche nella scheda di ogni carta.
      </p>
      {data && data.layouts.length === 0 && (
        <div className="empty-state">
          <p>Nessun raccoglitore ancora.</p>
        </div>
      )}
      <div className="binder-list">
        {data?.layouts.map((l) => {
          const cap = l.binder.pages * l.binder.pockets
          const owned = l.slots.filter((s) => s.owned).length
          return (
            <button key={l.binder.key} className="binder-card" onClick={() => setOpen(l.binder.key)}>
              <BookOpen />
              <span>
                <b>{l.binder.name}</b>
                <small>
                  {l.binder.sets.map((k) => data.sets.get(k)?.name ?? '…').join(' · ')}
                </small>
                <small>
                  {l.binder.pockets} tasche × {l.binder.pages} pagine · {owned} carte · {l.usedPages}/{l.binder.pages} pagine usate
                </small>
                <span className="progress-thin">
                  <i style={{ width: `${Math.min(100, (l.slots.length / cap) * 100)}%` }} />
                </span>
                {l.overflow > 0 && <small className="danger-text">Non ci stanno {l.overflow} carte: aggiungi pagine o sposta un set</small>}
              </span>
              <ChevronRight />
            </button>
          )
        })}
      </div>
      <button className="btn" onClick={() => setForm('new')} style={{ marginTop: 14 }}>
        <Plus /> Nuovo raccoglitore
      </button>

      {current && <BinderViewer layout={current} sets={data!.sets} onClose={() => setOpen(undefined)} onEdit={() => setForm(current.binder)} />}
      {form && <BinderForm binder={form === 'new' ? undefined : form} onClose={() => setForm(undefined)} />}
    </div>
  )
}

function BinderViewer({ layout, sets, onClose, onEdit }: { layout: Layout; sets: Map<string, SetRec>; onClose: () => void; onEdit: () => void }) {
  const b = layout.binder
  const pages = Math.max(1, Math.min(b.pages, Math.max(layout.usedPages, 1)))
  const [page, setPage] = useState(1)
  const [card, setCard] = useState<string>()
  const [q, setQ] = useState('')
  const cols = COLS[b.pockets]
  const onPage = layout.slots.filter((s) => s.page === page)
  const startsHere = layout.setStarts.filter((s) => s.page === page)
  const found = q.trim().length > 1 ? layout.slots.filter((s) => s.card.name.toLowerCase().includes(q.toLowerCase()) || s.card.num === q.trim()).slice(0, 6) : []
  return (
    <Sheet label={b.name} onClose={onClose}>
      {(close) => (
        <div className="binder-viewer">
          <label className="search-wrap small">
            <Search />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Dove va una carta? (nome o numero)" />
          </label>
          {found.length > 0 && (
            <ul className="binder-found">
              {found.map((s) => (
                <li key={s.card.key}>
                  <button onClick={() => (setPage(s.page), setQ(''))}>
                    <b>{s.card.name}</b> {s.card.num} → pagina {s.page}, tasca {s.pocket}
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="binder-pager">
            <button className="btn ghost icon" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page <= 1} aria-label="Pagina precedente">
              <ChevronLeft />
            </button>
            <span>
              <b>Pagina {page}</b> di {pages}
              <small>{page % 2 ? 'fronte' : 'retro'} del foglio {Math.ceil(page / 2)}</small>
            </span>
            <button className="btn ghost icon" onClick={() => setPage((p) => Math.min(pages, p + 1))} disabled={page >= pages} aria-label="Pagina successiva">
              <ChevronRight />
            </button>
          </div>
          {startsHere.map((s) => (
            <div key={s.setKey} className="binder-set-start">
              Inizia: {sets.get(s.setKey)?.name ?? s.setKey}
            </div>
          ))}
          <div className="binder-page" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
            {Array.from({ length: b.pockets }, (_, i) => {
              const s = onPage.find((x) => x.pocket === i + 1)
              return (
                <button key={i} className={`binder-pocket ${s ? (s.owned ? 'full' : 'ghost') : 'empty'}`} onClick={() => s && setCard(s.card.key)} disabled={!s}>
                  {s && (s.owned ? <CardImage card={s.card} /> : <span className="ghost-num">{s.card.num}</span>)}
                  <i>{i + 1}</i>
                </button>
              )
            })}
          </div>
          <p className="muted small">Le tasche tratteggiate sono riservate alle carte che ti mancano.</p>
          <div className="row gap">
            <button className="btn ghost small" onClick={() => (close(), setTimeout(onEdit, 280))}>
              <Pencil /> Modifica
            </button>
            <button
              className="btn ghost small danger"
              onClick={async () => {
                if (!confirm(`Eliminare il raccoglitore "${b.name}"? Le carte restano nella collezione.`)) return
                await deleteBinder(b.key)
                close()
              }}
            >
              <Trash2 /> Elimina
            </button>
          </div>
          {card && <CardSheet cardKey={card} onClose={() => setCard(undefined)} />}
        </div>
      )}
    </Sheet>
  )
}

function BinderForm({ binder, onClose }: { binder?: BinderRec; onClose: () => void }) {
  const [name, setName] = useState(binder?.name ?? '')
  const [pockets, setPockets] = useState<BinderRec['pockets']>(binder?.pockets ?? 9)
  const [pages, setPages] = useState(String(binder?.pages ?? 40))
  const [chosen, setChosen] = useState<string[]>(binder?.sets ?? [])
  const [reserve, setReserve] = useState(binder?.reserve ?? true)
  const [newPage, setNewPage] = useState(binder?.newPage ?? true)
  const [q, setQ] = useState('')
  // i tuoi set: quelli personalizzati e quelli in cui hai almeno una carta
  const mySets = useLiveQuery(async () => {
    const ownedSets = new Set((await db.owned.toArray()).filter((o) => o.total > 0).map((o) => o.setKey))
    const custom = await db.sets.where('game').equals('custom').toArray()
    const catalog = (await db.sets.bulkGet([...ownedSets])).filter(Boolean) as SetRec[]
    const all = new Map([...custom, ...catalog].map((s) => [s.key, s]))
    for (const k of chosen) if (!all.has(k)) {
      const s = await db.sets.get(k)
      if (s) all.set(k, s)
    }
    return [...all.values()].sort((a, b) => a.name.localeCompare(b.name))
  }, [chosen.length])
  const byKey = useMemo(() => new Map((mySets ?? []).map((s) => [s.key, s])), [mySets])
  const move = (i: number, d: number) => {
    const next = [...chosen]
    const [x] = next.splice(i, 1)
    next.splice(i + d, 0, x)
    setChosen(next)
  }
  const ok = name.trim() && chosen.length && Number(pages) > 0
  const save = async () => {
    if (!ok) return
    await saveBinder({ key: binder?.key, name: name.trim(), pockets, pages: Number(pages), sets: chosen, reserve, newPage })
    showToast(binder ? 'Raccoglitore aggiornato' : 'Raccoglitore creato')
    onClose()
  }
  const available = (mySets ?? []).filter((s) => !chosen.includes(s.key) && s.name.toLowerCase().includes(q.toLowerCase()))
  return (
    <Sheet label={binder ? 'Modifica raccoglitore' : 'Nuovo raccoglitore'} onClose={onClose}>
      {() => (
        <div className="form binder-form">
          <label className="field">
            <span>Nome</span>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="es. Raccoglitore rosso" />
          </label>
          <div className="field">
            <span>Tasche per pagina</span>
            <div className="row gap">
              {([4, 9, 12, 16] as const).map((n) => (
                <button key={n} className={`chip ${pockets === n ? 'active' : ''}`} onClick={() => setPockets(n)}>
                  {n}
                </button>
              ))}
            </div>
          </div>
          <label className="field">
            <span>Pagine (facciate) disponibili</span>
            <input inputMode="numeric" value={pages} onChange={(e) => setPages(e.target.value.replace(/\D/g, ''))} />
            <small className="muted">Un foglio ha due facciate: 20 fogli = 40 pagine.</small>
          </label>
          <div className="field">
            <span>Set nel raccoglitore, in ordine</span>
            {chosen.map((k, i) => (
              <div key={k} className="binder-set-row">
                <b>{byKey.get(k)?.name ?? k}</b>
                <button className="btn ghost icon small" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Su">
                  <ArrowUp />
                </button>
                <button className="btn ghost icon small" onClick={() => move(i, 1)} disabled={i === chosen.length - 1} aria-label="Giù">
                  <ArrowDown />
                </button>
                <button className="btn ghost icon small" onClick={() => setChosen(chosen.filter((x) => x !== k))} aria-label="Togli">
                  <X />
                </button>
              </div>
            ))}
            <label className="search-wrap small">
              <Search />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Aggiungi un set…" />
            </label>
            <div className="binder-set-pick">
              {available.slice(0, q ? 30 : 8).map((s) => (
                <button key={s.key} className="chip" onClick={() => (setChosen([...chosen, s.key]), setQ(''))}>
                  <Plus /> {s.name}
                </button>
              ))}
            </div>
          </div>
          <label className="check">
            <input type="checkbox" checked={reserve} onChange={(e) => setReserve(e.target.checked)} />
            Lascia la tasca vuota per le carte che mancano (le posizioni non cambiano quando ne aggiungi)
          </label>
          <label className="check">
            <input type="checkbox" checked={newPage} onChange={(e) => setNewPage(e.target.checked)} />
            Ogni set comincia su una pagina nuova
          </label>
          <button className="btn" onClick={save} disabled={!ok}>
            <Check /> Salva
          </button>
        </div>
      )}
    </Sheet>
  )
}
