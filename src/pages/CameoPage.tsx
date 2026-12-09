// «Dove compare»: le carte in cui un Pokémon si vede nel disegno senza essere nel nome
// (strumenti, allenatori, altri Pokémon), con quelle che hai e quelle che ti mancano.
import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronLeft } from 'lucide-react'
import { useEffect, useState, type CSSProperties } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { db, type CardRec } from '../db'
import { CardImage, type CardLike } from '../components/CardImage'
import { CardSheet } from '../components/CardSheet'
import { idx } from '../components/common'
import { loadSetCards } from '../lib/catalog'
import { cameoImg, cameoPoke, linked, unlinked, useCameo, type CameoRow } from '../lib/cameo'
import { getExtra, putExtra } from '../lib/extras'
import { splitId } from '../lib/oracle2Data'
import { euro, priceFor } from '../lib/value'

type Filter = 'tutte' | 'mancano' | 'ho'
const FILTERS: [Filter, string][] = [
  ['tutte', 'Tutte'],
  ['mancano', 'Mi mancano'],
  ['ho', 'Le ho'],
]
const FIRST = 12

const rowKey = (r: CameoRow) => `${r[2]}|${r[3]}|${r[1]}`

export function CameoPage() {
  const { dex } = useParams()
  const navigate = useNavigate()
  const d = useCameo()
  const poke = cameoPoke(d, Number(dex))
  const [filter, setFilter] = useState<Filter>('tutte')
  const [all, setAll] = useState(false)
  const [open, setOpen] = useState<string>()
  const [busy, setBusy] = useState<string>()
  const [ticks, setTicks] = useState<string[]>([])
  const extraKey = `x:cameo:${dex}`
  useEffect(() => {
    getExtra<string[]>(extraKey).then((v) => setTicks(v ?? []))
  }, [extraKey])

  // una sola volta per carta (il foglio a volte la ripete)
  const rows = poke ? [...new Map(linked(poke).map((r) => [r[0], r])).values()] : []
  const keys = rows.map((r) => `pokemon:${r[0]}`)
  const local = useLiveQuery(async () => {
    const cards = (await db.cards.bulkGet(keys)).filter((c): c is CardRec => !!c)
    const owned = (await db.owned.bulkGet(keys)).filter((o) => o && o.total > 0)
    return { cards: new Map(cards.map((c) => [c.key, c])), owned: new Set(owned.map((o) => o!.cardKey)) }
  }, [keys.join()])

  if (!d) return <p className="page-pad muted">Scarico l’elenco delle carte…</p>
  if (!poke)
    return (
      <div className="page-pad narrow-page">
        <p className="muted">Per questo Pokémon l’elenco non ha carte in cui compare.</p>
      </div>
    )

  const items = rows.map((r) => {
    const key = `pokemon:${r[0]}`
    const c = local?.cards.get(key)
    const card: CardLike = c ?? { key, name: r[1], num: r[3], img: cameoImg(r), imgLarge: cameoImg(r, 'high') }
    return { key, r, card, inDb: !!c, own: !!local?.owned.has(key), price: c ? priceFor(c) : undefined }
  })
  const have = items.filter((x) => x.own).length
  const missing = items.filter((x) => !x.own)
  const priced = missing.filter((x) => x.price != null)
  const cost = priced.reduce((a, x) => a + x.price!, 0)
  const shown = items.filter((x) => filter === 'tutte' || (filter === 'ho' ? x.own : !x.own))
  const visible = all ? shown : shown.slice(0, FIRST)
  const outside = unlinked(poke)
  const fIdx = FILTERS.findIndex(([f]) => f === filter)

  const openItem = async (it: (typeof items)[number]) => {
    if (!it.inDb) {
      const id = splitId(it.r[0])
      if (!id) return
      setBusy(it.key)
      await loadSetCards(`pokemon:${id.set}`).catch(() => undefined)
      setBusy(undefined)
    }
    setOpen(it.key)
  }
  const tick = (k: string) => {
    const next = ticks.includes(k) ? ticks.filter((x) => x !== k) : [...ticks, k]
    setTicks(next)
    putExtra(extraKey, next).catch(() => {})
  }

  return (
    <div className="page-pad narrow-page cameo-page">
      <header className="pg-head">
        <button className="pg-back" onClick={() => navigate(-1)} aria-label="Indietro">
          <ChevronLeft />
        </button>
        <div>
          <p className="pg-meta">Dove compare</p>
          <h1>{poke.name}</h1>
        </div>
      </header>

      <p className="cm-intro">Carte in cui {poke.name} si vede nel disegno ma non è nel nome: strumenti, allenatori, altri Pokémon.</p>

      <section className="cm-sum" aria-label="Quante ne hai">
        <div className="cm-sum-h">
          <b>
            Ne hai {have} su {items.length}
          </b>
          <span>{missing.length ? `ti mancano ${missing.length}` : 'le hai tutte'}</span>
        </div>
        <span className="cm-bar" aria-hidden="true">
          <span style={{ width: `${items.length ? (have / items.length) * 100 : 0}%` }} />
        </span>
        {priced.length > 0 && (
          <small className="sp">
            Per prenderle: circa {euro(cost)}
            {priced.length < missing.length ? ` (${priced.length} su ${missing.length} hanno un prezzo sul telefono)` : ' (prezzi Cardmarket)'}
          </small>
        )}
      </section>

      {items.length > 0 && (
        <div className="tseg" role="radiogroup" aria-label="Quali carte" style={{ '--i': fIdx } as CSSProperties}>
          <span className="tseg-ind" aria-hidden="true" />
          {FILTERS.map(([f, label]) => (
            <button key={f} role="radio" aria-checked={filter === f} onClick={() => setFilter(f)}>
              {label}
            </button>
          ))}
        </div>
      )}

      {visible.length > 0 ? (
        <div className="cm-grid">
          {visible.map((it, i) => (
            <button
              key={it.key}
              className={`cm-card ${it.own ? 'own' : 'miss'}`}
              style={idx(Math.min(i, 12)) as CSSProperties}
              onClick={() => void openItem(it)}
              disabled={busy === it.key}
            >
              <CardImage card={it.card} />
              <span className="cm-name">{it.card.name}</span>
              <span className="cm-set">
                {it.r[2]} · {it.r[3]}
              </span>
              <span className="cm-state">{it.own ? 'Ce l’hai' : 'Manca'}</span>
            </button>
          ))}
        </div>
      ) : (
        <p className="muted small">{filter === 'ho' ? 'Non ne hai ancora nessuna.' : filter === 'mancano' ? 'Le hai tutte!' : 'Nessuna carta nel catalogo.'}</p>
      )}
      {!all && shown.length > FIRST && (
        <button className="btn ghost cm-more" onClick={() => setAll(true)}>
          Mostra le altre {shown.length - FIRST}
        </button>
      )}

      {outside.length > 0 && (
        <section className="pg-sec cm-out" aria-label="Fuori dal catalogo">
          <div className="pg-sec-h">
            <h2>Fuori dal catalogo</h2>
          </div>
          <p className="muted small">Carte giganti o uscite solo in Giappone. Non hanno foto né prezzo, ma puoi segnarle lo stesso.</p>
          <div className="lp">
            {outside.map((r) => {
              const k = rowKey(r)
              return (
                <label key={k} className="lp-row cm-tick">
                  <input type="checkbox" checked={ticks.includes(k)} onChange={() => tick(k)} />
                  <span className="lp-t">
                    <b>{r[1]}</b>
                    <small>
                      {r[2]}
                      {r[3] && r[3] !== '-' ? ` · ${r[3]}` : ''}
                      {r[4] ? ` · ${r[4]}` : ''}
                    </small>
                  </span>
                </label>
              )
            })}
          </div>
        </section>
      )}

      <p className="muted small cm-foot">
        Elenco tenuto a mano dai collezionisti (
        <a href={d.src} target="_blank" rel="noreferrer">
          Cameo Pokémon Card Database
        </a>
        ), aggiornato il {new Date(d.at).toLocaleDateString('it-IT', { day: 'numeric', month: 'long' })}. Nomi di carte ed espansioni in inglese, come nell’elenco.
      </p>

      {open && <CardSheet cardKey={open} onClose={() => setOpen(undefined)} />}
    </div>
  )
}
