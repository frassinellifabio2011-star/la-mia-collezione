import { ask } from '../components/Ask'
import { useLiveQuery } from 'dexie-react-hooks'
import { ArrowDown, ArrowUp, Check, ChevronRight, Heart, Plus, Search, Trash2, X, Library } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { db, type BinderRec, type SetRec } from '../db'
import { BinderView } from '../components/BinderView'
import { PageHead } from '../components/SectionNav'
import { Sheet } from '../components/Sheet'
import { COLS, COVERS, coverColor, deleteBinder, saveBinder, useBinderLayouts, type Layout } from '../lib/binders'
import { useWide } from '../components/common'
import { CardImage } from '../components/CardImage'
import { loadSetCards } from '../lib/catalog'
import { Photo } from '../components/Photo'
import { showToast } from '../lib/toast'

/** Raccoglitori fisici: dove va ogni carta, pagina per pagina */
export function BindersPage() {
  const data = useBinderLayouts()
  const [form, setForm] = useState<BinderRec | 'new'>()
  const [params, setParams] = useSearchParams()
  // dalla ricerca: si apre subito il raccoglitore scelto
  const [open, setOpen] = useState<string | undefined>(params.get('apri') ?? undefined)
  useEffect(() => {
    if (params.get('apri')) setParams({}, { replace: true })
  }, [params, setParams])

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
  // PC: il raccoglitore scelto si vede in anteprima accanto all'elenco
  const wide = useWide()
  const [preview, setPreview] = useState<string>()
  const shown = data?.layouts.find((l) => l.binder.key === preview) ?? data?.layouts[0]
  return (
    <div className={`page-pad binders-page ${wide ? 'binders-wide' : 'narrow-page'}`}>
      <PageHead section="collezione" title="Raccoglitori" meta="sfogliali come quelli veri" />
      {data && data.layouts.length === 0 && (
        <div className="lp empty-lp">
          <div className="lp-row">
            <Library />
            <span className="lp-t">
              <b>Nessun raccoglitore ancora</b>
              <small>dimmi quante pagine e tasche ha e quali set contiene: saprai in che pagina e tasca va ogni carta, anche dalla sua scheda</small>
            </span>
          </div>
        </div>
      )}
      <div className="binder-list">
        {data?.layouts.map((l) => {
          const cap = l.binder.pages * l.binder.pockets
          const owned = l.slots.filter((s) => s.owned).length
          const wishes = l.slots.filter((s) => s.wish).length
          return (
            <button
              key={l.binder.key}
              className={`binder-card ${wide && shown?.binder.key === l.binder.key ? 'sel' : ''}`}
              onClick={() => (wide ? setPreview(l.binder.key) : setOpen(l.binder.key))}
              onDoubleClick={() => setOpen(l.binder.key)}
            >
              <span className="binder-spine" style={{ ['--cover' as string]: coverColor(l.binder.color) }} aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
              <span>
                <b>{l.binder.name}</b>
                <small>
                  {l.binder.manual
                    ? 'Sistemato a mano'
                    : [...l.binder.sets.map((k) => data.sets.get(k)?.name ?? '…'), ...(l.binder.wishes ? ['Desideri'] : [])].join(' · ')}
                </small>
                <small>
                  {l.binder.pockets} tasche · {owned} carte{wishes ? ` · ${wishes} desideri` : ''} · {l.usedPages}/{l.binder.pages} pagine usate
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
      {wide && shown && <BinderPreview layout={shown} onOpen={() => setOpen(shown.binder.key)} onEdit={() => setForm(shown.binder)} />}
      {!!data?.layouts.length && (
        <Link to="/nfc" className="fl-cta" style={{ marginTop: 14 }}>
          Etichette NFC: appoggi il telefono sul raccoglitore e si apre
        </Link>
      )}

      {current && (
        <BinderView
          layout={current}
          sets={data!.sets}
          ownedMap={data!.ownedMap}
          onClose={() => setOpen(undefined)}
          onEdit={() => (setOpen(undefined), setForm(current.binder))}
        />
      )}
      {form && <BinderForm binder={form === 'new' ? undefined : form} onClose={() => setForm(undefined)} />}
    </div>
  )
}

function BinderForm({ binder, onClose }: { binder?: BinderRec; onClose: () => void }) {
  const [name, setName] = useState(binder?.name ?? '')
  const [pockets, setPockets] = useState<BinderRec['pockets']>(binder?.pockets ?? 9)
  const [pages, setPages] = useState(String(binder?.pages ?? 40))
  const [chosen, setChosen] = useState<string[]>(binder?.sets ?? [])
  const [reserve, setReserve] = useState(binder?.reserve ?? true)
  const [newPage, setNewPage] = useState(binder?.newPage ?? true)
  const [color, setColor] = useState(binder?.color ?? 'nero')
  const [wishes, setWishes] = useState(binder?.wishes ?? false)
  const [stack, setStack] = useState(binder?.stack ?? false)
  const [manual, setManual] = useState(binder?.manual ?? false)
  const [uniqueKeys, setUniqueKeys] = useState<string[]>(binder?.uniques ?? [])
  const allUniques = useLiveQuery(async () => (await db.uniques.orderBy('createdAt').reverse().toArray()).filter((u) => u.kind !== 'sigillato'))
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
  const ok = name.trim() && (manual || chosen.length || wishes || uniqueKeys.length) && Number(pages) > 0
  const save = async () => {
    if (!ok) return
    await saveBinder({ key: binder?.key, name: name.trim(), pockets, pages: Number(pages), sets: chosen, reserve, newPage, color, wishes, stack: stack || undefined, manual: manual || undefined, slots: manual ? (binder?.slots ?? []) : undefined, uniques: !manual && uniqueKeys.length ? uniqueKeys : undefined })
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
            <span>Copertina</span>
            <div className="row gap wrap">
              {COVERS.map((c) => (
                <button
                  key={c.id}
                  className={`cover-swatch ${color === c.id ? 'active' : ''}`}
                  style={{ ['--cover' as string]: c.c }}
                  onClick={() => setColor(c.id)}
                  aria-label={c.label}
                  aria-pressed={color === c.id}
                  title={c.label}
                />
              ))}
            </div>
          </div>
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
            <span>Come lo riempi</span>
            <div className="segmented-choice">
              <button className={`chip ${!manual ? 'active' : ''}`} onClick={() => setManual(false)} aria-pressed={!manual}>
                Per set
              </button>
              <button className={`chip ${manual ? 'active' : ''}`} onClick={() => setManual(true)} aria-pressed={manual}>
                A mano, carta per carta
              </button>
            </div>
            <small className="muted">
              {manual
                ? binder?.manual
                  ? 'Le carte stanno dove le hai messe. Per aggiungerle o spostarle apri il raccoglitore e tocca l’icona con le frecce.'
                  : 'Dopo averlo creato aprilo e tocca l’icona con le frecce: scegli le carte che vuoi, da qualsiasi set, e spostale dove preferisci.'
                : binder?.manual
                  ? 'Attenzione: tornando "per set" perdi la disposizione fatta a mano.'
                  : 'Le carte dei set scelti si sistemano da sole, in ordine di numero. Puoi sempre spostarle a mano dopo.'}
            </small>
          </div>
          {!manual && (
          <>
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
          <label className="check">
            <input type="checkbox" checked={wishes} onChange={(e) => setWishes(e.target.checked)} />
            <span>
              <Heart className="inline-icon" /> In fondo, la sezione <b>Lista dei desideri</b>: le carte che cerchi, pronte da mostrare in fiera
            </span>
          </label>
          {(allUniques?.length ?? 0) > 0 && (
            <div className="field">
              <span>Pezzi unici in fondo al raccoglitore (tocca per scegliere, nell'ordine)</span>
              <div className="binder-uniques">
                {allUniques!.map((u) => {
                  const n = uniqueKeys.indexOf(u.key)
                  return (
                    <button
                      key={u.key}
                      type="button"
                      className={`binder-unique ${n >= 0 ? 'on' : ''}`}
                      aria-pressed={n >= 0}
                      onClick={() => setUniqueKeys((ks) => (n >= 0 ? ks.filter((k) => k !== u.key) : [...ks, u.key]))}
                    >
                      <Photo imageKey={u.photos[0]} alt="" />
                      {n >= 0 && <span className="bu-n">{n + 1}</span>}
                      <span>{u.title}</span>
                    </button>
                  )
                })}
              </div>
            </div>
          )}
          <label className="check">
            <input type="checkbox" checked={stack} onChange={(e) => setStack(e.target.checked)} />
            <span>
              <b>Cel a strati</b>: le carte con la lettera nel numero vanno nella stessa tasca, una sopra l'altra (1b sopra 1a, 1c sopra 1b)
            </span>
          </label>
          </>
          )}
          <div className="row gap wrap">
            <button className="btn" onClick={save} disabled={!ok}>
              <Check /> Salva
            </button>
            {binder && (
              <button
                className="btn ghost danger"
                onClick={async () => {
                  if (!(await ask({ title: `Eliminare il raccoglitore "${binder.name}"?`, text: 'Le carte restano nella collezione.', ok: 'Elimina', danger: true }))) return
                  await deleteBinder(binder.key)
                  onClose()
                }}
              >
                <Trash2 /> Elimina
              </button>
            )}
          </div>
        </div>
      )}
    </Sheet>
  )
}

/** PC: anteprima del raccoglitore su due pagine affiancate, sfogliabile */
function BinderPreview({ layout, onOpen, onEdit }: { layout: Layout; onOpen: () => void; onEdit: () => void }) {
  const [spread, setSpread] = useState(0)
  const b = layout.binder
  const P = b.pockets
  const pages = Math.max(2, layout.usedPages + (layout.usedPages % 2))
  const spreads = Math.ceil(pages / 2)
  useEffect(() => setSpread(0), [b.key])
  const page = (n: number) =>
    Array.from({ length: P }, (_, i) => layout.slots.filter((s) => s.page === n && s.pocket === i + 1 && !s.over)[0])
  const left = spread * 2 + 1
  return (
    <section className="binder-preview" aria-label={`Anteprima di ${b.name}`}>
      <div className="bp-head">
        <h2>{b.name}</h2>
        <span className="muted small mono">
          pagine {left}–{left + 1} di {b.pages}
        </span>
        <button className="btn ghost small" onClick={onEdit}>
          Modifica
        </button>
        <button className="btn small" onClick={onOpen}>
          Apri il raccoglitore
        </button>
      </div>
      <div className="bp-book" style={{ ['--cover' as string]: coverColor(b.color) }}>
        {[left, left + 1].map((n, k) => (
          <div key={n} className={`bp-page ${k ? 'r' : 'l'}`} style={{ gridTemplateColumns: `repeat(${COLS[P]}, minmax(0, 1fr))` }}>
            {page(n).map((s, i) => (
              <span key={i} className={`bp-pocket ${s ? (s.owned ? 'has' : 'miss') : 'empty'}`}>
                {s && s.owned && <CardImage card={s.card} />}
                {s && !s.owned && <i className="mono">{s.card.num}</i>}
              </span>
            ))}
          </div>
        ))}
        <span className="bp-rings" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
      </div>
      <div className="bp-nav">
        <button className="btn ghost icon" onClick={() => setSpread((x) => Math.max(0, x - 1))} disabled={spread === 0} aria-label="Pagine precedenti">
          ←
        </button>
        <input type="range" min={0} max={Math.max(0, spreads - 1)} value={spread} onChange={(e) => setSpread(Number(e.target.value))} aria-label="Vai alle pagine" />
        <button className="btn ghost icon" onClick={() => setSpread((x) => Math.min(spreads - 1, x + 1))} disabled={spread >= spreads - 1} aria-label="Pagine successive">
          →
        </button>
      </div>
    </section>
  )
}
