import { FeatureMap } from '../components/FeatureMap'
import { cameoSearch, useCameo } from '../lib/cameo'
import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronLeft, ChevronRight, Library, Loader2, Brush, ScanSearch } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams, Link } from 'react-router-dom'
import { db, type CardRec } from '../db'
import { CardImage, type CardLike } from '../components/CardImage'
import { CardSheet } from '../components/CardSheet'
import { idx, SearchInput } from '../components/common'
import { Photo } from '../components/Photo'
import { UniqueSheet } from '../components/UniqueSheet'
import { MovieSheet } from '../components/MovieSheet'
import { FORMAT_LABEL } from '../lib/movies'
import { prepareHit, searchLocal, searchMagic, searchPokemon, type SearchHit } from '../lib/search'
import { showToast } from '../lib/toast'
import { KIND_LABEL } from '../lib/uniques'
import { findPlaces } from '../lib/places'
import { euro, priceFor } from '../lib/value'

type Scope = 'all' | 'pokemon' | 'magic'

function useDebounced<T>(value: T, ms = 350) {
  const [v, setV] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms)
    return () => clearTimeout(t)
  }, [value, ms])
  return v
}

interface Online {
  q: string
  pokemon?: SearchHit[]
  magic?: SearchHit[]
  error?: string
}

/** Cerca una carta in tutti i set: nella collezione e online */
export function SearchPage() {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const [text, setText] = useState(params.get('q') ?? '')
  const [scope, setScope] = useState<Scope>('all')
  const q = useDebounced(text.trim())
  const [online, setOnline] = useState<Online>({ q: '' })
  const [openCard, setOpenCard] = useState<string>()
  const [openUnique, setOpenUnique] = useState<string>()
  const [openMovie, setOpenMovie] = useState<string>()
  const [opening, setOpening] = useState<string>()

  useEffect(() => setParams(q ? { q } : {}, { replace: true }), [q, setParams])

  const local = useLiveQuery(() => (q.length >= 2 ? searchLocal(q) : undefined), [q])
  const places = findPlaces(q)
  const binders = useLiveQuery(
    async () => (q.length >= 2 ? (await db.binders.toArray()).filter((b) => b.name.toLowerCase().includes(q.toLowerCase())) : []),
    [q],
  )
  const ownedRecs = useLiveQuery(async () => new Map((await db.owned.toArray()).map((o) => [o.cardKey, o])))
  const owned = ownedRecs && new Map([...ownedRecs].map(([k, o]) => [k, o.total]))

  // ricerca online (Pokémon in italiano + Magic), in parallelo
  useEffect(() => {
    if (q.length < 3) return
    let alive = true
    Promise.allSettled([searchPokemon(q), searchMagic(q)]).then(([p, m]) => {
      if (!alive) return
      setOnline({
        q,
        pokemon: p.status === 'fulfilled' ? p.value : [],
        magic: m.status === 'fulfilled' ? m.value : [],
        error: p.status === 'rejected' && m.status === 'rejected' ? 'Ricerca online non disponibile: sei offline?' : undefined,
      })
    })
    return () => {
      alive = false
    }
  }, [q])
  const loadingOnline = q.length >= 3 && online.q !== q

  const openHit = async (hit: SearchHit) => {
    setOpening(hit.key)
    try {
      if (await prepareHit(hit)) setOpenCard(hit.key)
      else showToast('Carta non trovata nel set', { tone: 'error' })
    } catch {
      showToast('Non riesco a scaricare il set: sei offline?', { tone: 'error' })
    }
    setOpening(undefined)
  }

  const tile = (c: CardLike & { setName?: string }, onClick: () => void, price?: number, i = 0) => {
    const n = owned?.get(c.key) ?? 0
    return (
      <button key={c.key} className={`mini-card ${n ? '' : 'not-owned'}`} style={idx(i)} onClick={onClick}>
        <CardImage card={c} />
        {n > 0 && <span className="badge">×{n}</span>}
        {opening === c.key && (
          <span className="tile-loading">
            <Loader2 className="spin" />
          </span>
        )}
        <span className="mini-label">
          <b>{c.name}</b>
          <br />
          {c.setName} · {c.num}
          {price != null && <span className="sp"> · {euro(price)}</span>}
          {n > 0 && ownedRecs?.get(c.key)?.location && (
            <>
              <br />
              <span className="loc-line">{ownedRecs.get(c.key)!.location}</span>
            </>
          )}
        </span>
      </button>
    )
  }

  const pokemon = online.q === q ? online.pokemon ?? [] : []
  const magic = online.q === q ? online.magic ?? [] : []
  const cameo = useCameo()
  const cameoHit = cameoSearch(cameo, text)
  const mineCount = (local?.mine.length ?? 0) + (local?.uniques.length ?? 0) + (local?.movies.length ?? 0)

  return (
    <div className="page-pad">
      <div className="search-head">
        <button className="btn ghost icon" onClick={() => navigate(-1)} aria-label="Indietro">
          <ChevronLeft />
        </button>
        <SearchInput value={text} onChange={setText} placeholder="Cerca carte, film, raccoglitori, funzioni…" autoFocus />
      </div>
      <Link className="artist-link" to={text.trim().length > 1 ? `/illustratori?nome=${encodeURIComponent(text.trim())}` : '/illustratori'} style={{ margin: '0 0 10px' }}>
        <Brush /> Cerca per illustratore{text.trim().length > 1 ? `: "${text.trim()}"` : ''}
      </Link>

      {cameoHit && (
        <Link className="artist-link" to={`/compare/${cameoHit.dex}`} style={{ margin: '0 0 10px' }}>
          <ScanSearch /> Dove compare {cameoHit.name}: carte in cui si vede nel disegno
        </Link>
      )}

      <div className="row gap wrap filters">
        {(
          [
            ['all', 'Tutto'],
            ['pokemon', 'Pokémon'],
            ['magic', 'Magic'],
          ] as [Scope, string][]
        ).map(([s, l]) => (
          <button key={s} className={`chip ${scope === s ? 'active' : ''}`} onClick={() => setScope(s)}>
            {l}
          </button>
        ))}
      </div>

      {(places.length > 0 || !!binders?.length) && (
        <nav className="places" aria-label="Funzioni dell'app">
          {binders?.map((b) => (
            <Link key={b.key} to={`/raccoglitori?apri=${encodeURIComponent(b.key)}`} className="place-row">
              <Library />
              <span>
                <b>{b.name}</b>
                <small>Raccoglitore · apri e sfoglia</small>
              </span>
              <ChevronRight />
            </Link>
          ))}
          {places.map((p) => (
            <Link key={p.label} to={p.to} className="place-row">
              <p.Icon />
              <span>
                <b>{p.label}</b>
                <small>{p.hint}</small>
              </span>
              <ChevronRight />
            </Link>
          ))}
        </nav>
      )}

      {q.length < 2 && (
        <>
          <p className="muted small search-tip">Scrivi una carta, un film, un raccoglitore o quello che vuoi fare. Oppure scegli da qui:</p>
          <FeatureMap compact />
        </>
      )}

      {q.length >= 2 && local && mineCount > 0 && scope === 'all' && (
        <section className="section">
          <div className="section-head">
            <h2>Nella tua collezione</h2>
            <span className="muted small num">{mineCount}</span>
          </div>
          <div className="mini-grid">
            {local.movies.map((m, i) => (
              <button key={m.key} className="mini-card" style={idx(i)} onClick={() => setOpenMovie(m.key)}>
                <Photo imageKey={m.photos[0]} className="card-img" />
                <span className="badge unique">{FORMAT_LABEL[m.format]}</span>
                <span className="mini-label">
                  <b>{m.title}</b>
                  <br />
                  {m.year ?? ''}
                </span>
              </button>
            ))}
            {local.uniques.map((u, i) => (
              <button key={u.key} className="mini-card" style={idx(i)} onClick={() => setOpenUnique(u.key)}>
                <Photo imageKey={u.photos[0]} className="card-img" />
                <span className="badge unique">{KIND_LABEL[u.kind]}</span>
                <span className="mini-label">
                  <b>{u.title}</b>
                  <br />
                  {u.artist ?? ''}
                </span>
              </button>
            ))}
            {local.mine.map((c: CardRec, i) =>
              tile({ ...c, setName: local.setNames.get(c.setKey) }, () => setOpenCard(c.key), priceFor(c), i + local.uniques.length),
            )}
          </div>
        </section>
      )}

      {q.length >= 2 && local && local.custom.length > 0 && scope === 'all' && (
        <section className="section">
          <div className="section-head">
            <h2>Le mie serie</h2>
            <span className="muted small num">{local.custom.length}</span>
          </div>
          <div className="mini-grid">
            {local.custom.map((c, i) => tile({ ...c, setName: local.setNames.get(c.setKey) }, () => setOpenCard(c.key), priceFor(c), i))}
          </div>
        </section>
      )}

      {loadingOnline && (
        <p className="muted row gap">
          <Loader2 className="spin" size={16} /> Cerco online…
        </p>
      )}
      {online.error && online.q === q && <p className="error">{online.error}</p>}

      {scope !== 'magic' && pokemon.length > 0 && (
        <section className="section">
          <div className="section-head">
            <h2>
              <span className="dot pokemon" />
              Pokémon
            </h2>
            <span className="muted small num">{pokemon.length}</span>
          </div>
          <div className="mini-grid">{pokemon.map((h, i) => tile(h, () => openHit(h), undefined, i))}</div>
        </section>
      )}

      {scope !== 'pokemon' && magic.length > 0 && (
        <section className="section">
          <div className="section-head">
            <h2>
              <span className="dot magic" />
              Magic
            </h2>
            <span className="muted small num">{magic.length}</span>
          </div>
          <div className="mini-grid">{magic.map((h, i) => tile(h, () => openHit(h), undefined, i))}</div>
        </section>
      )}

      {q.length >= 3 && !loadingOnline && !online.error && pokemon.length + magic.length + mineCount === 0 && (
        <p className="muted center">Nessuna carta trovata per “{q}”.</p>
      )}

      {openCard && <CardSheet cardKey={openCard} onClose={() => setOpenCard(undefined)} />}
      {openMovie && <MovieSheet movieKey={openMovie} onClose={() => setOpenMovie(undefined)} />}
      {openUnique && <UniqueSheet uniqueKey={openUnique} onClose={() => setOpenUnique(undefined)} />}
    </div>
  )
}
