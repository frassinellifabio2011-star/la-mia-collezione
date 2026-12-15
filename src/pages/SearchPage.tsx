import { PriceText } from '../components/LangPrices'
import { cameoSearch, useCameo } from '../lib/cameo'
import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronLeft, ChevronRight, Library, Loader2, Brush, ScanSearch, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams, Link } from 'react-router-dom'
import { db, type CardRec } from '../db'
import { CardImage, type CardLike } from '../components/CardImage'
import { CardSheet } from '../components/CardSheet'
import { idx, SearchInput } from '../components/common'
import { Photo } from '../components/Photo'
import { applySuggestion, parseSmart, suggest, withoutPart } from '../lib/smartQuery'
import { UniqueSheet } from '../components/UniqueSheet'
import { MovieSheet } from '../components/MovieSheet'
import { FORMAT_LABEL } from '../lib/movies'
import { prepareHit, searchLocal, searchMagic, searchPokemon, type SearchHit, searchSmart, nameStats, knownArtists } from '../lib/search'
import { showToast } from '../lib/toast'
import { KIND_LABEL } from '../lib/uniques'
import { findPlaces, INTENTS, recentPlaces, TAB_OF } from '../lib/places'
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
  // filtri capiti dal testo ("chari rev sotto 5"): il resto è il nome da cercare
  const smart = useMemo(() => parseSmart(text), [text])
  const full = useDebounced(text.trim())
  const q = useDebounced(smart.name.trim())
  const artistPart = smart.parts.find((p) => p.f.kind === 'artist')
  const cardParts = smart.parts.filter((p) => p.f.kind !== 'artist')
  const filtered = cardParts.length > 0
  const partsKey = cardParts.map((p) => p.label).join('|')
  const stats = useLiveQuery(() => nameStats(), [])
  const sugg = useMemo(() => (stats ? suggest(text, stats, knownArtists()) : []), [text, stats])
  const [online, setOnline] = useState<Online>({ q: '' })
  const [openCard, setOpenCard] = useState<string>()
  const [openUnique, setOpenUnique] = useState<string>()
  const [openMovie, setOpenMovie] = useState<string>()
  const [opening, setOpening] = useState<string>()

  useEffect(() => setParams(full ? { q: full } : {}, { replace: true }), [full, setParams])

  const local = useLiveQuery(() => (q.length >= 2 && !filtered ? searchLocal(q) : undefined), [q, filtered])
  // con i filtri: carte tue e carte dei set sul telefono (che hanno il prezzo)
  const smartRes = useLiveQuery(() => (filtered ? searchSmart(q, cardParts) : undefined), [q, partsKey]) // eslint-disable-line react-hooks/exhaustive-deps
  const places = findPlaces(q)
  const [recent] = useState(() => recentPlaces(3))
  const binders = useLiveQuery(
    async () => (q.length >= 2 ? (await db.binders.toArray()).filter((b) => b.name.toLowerCase().includes(q.toLowerCase())) : []),
    [q],
  )
  const ownedRecs = useLiveQuery(async () => new Map((await db.owned.toArray()).map((o) => [o.cardKey, o])))
  const owned = ownedRecs && new Map([...ownedRecs].map(([k, o]) => [k, o.total]))

  // ricerca online (Pokémon in italiano + Magic), in parallelo
  useEffect(() => {
    if (q.length < 3 || filtered) return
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
  }, [q, filtered])
  const loadingOnline = q.length >= 3 && !filtered && online.q !== q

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
          {price != null && <span className="sp"> · {'game' in c ? <PriceText card={c as unknown as CardRec} variant={smartRes?.variant} /> : euro(price)}</span>}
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

  const pokemon = online.q === q && !filtered ? (online.pokemon ?? []) : []
  const magic = online.q === q && !filtered ? (online.magic ?? []) : []
  const pick = (t: string) => {
    setText(t)
    requestAnimationFrame(() => document.querySelector<HTMLInputElement>('.search-head input')?.focus())
  }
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
      {sugg.length > 0 && (
        <div className="sq-sug" role="listbox" aria-label="Suggerimenti">
          {sugg.map((g) => (
            <button key={g.kind + g.text} role="option" aria-selected="false" onClick={() => pick(applySuggestion(text, g))}>
              <span>
                {g.kind === 'artist' && <span className="sq-k">illustratore </span>}
                <b>{g.text.slice(0, g.head)}</b>
                {g.text.slice(g.head)}
              </span>
              <em>{g.kind === 'artist' ? 'illustratore' : `${g.n} ${g.n === 1 ? 'carta' : 'carte'}${g.mine ? ` · ${g.mine} tue` : ''}`}</em>
            </button>
          ))}
        </div>
      )}
      {smart.parts.length > 0 && (
        <div className="sq-chips" aria-label="Filtri capiti dal testo">
          <span className="muted small">Ho capito:</span>
          {smart.parts.map((p) => (
            <button key={p.label} className="chip active sq-chip" onClick={() => pick(withoutPart(smart, p))} aria-label={`Togli il filtro ${p.label}`}>
              {p.label}
              <X aria-hidden="true" />
            </button>
          ))}
        </div>
      )}
      {artistPart ? (
        <Link className="artist-link" to={`/illustratori?nome=${encodeURIComponent((artistPart.f as { name: string }).name)}`} style={{ margin: '0 0 10px' }}>
          <Brush /> Apri le carte di {(artistPart.f as { name: string }).name}
        </Link>
      ) : (
        <Link className="artist-link" to={text.trim().length > 1 ? `/illustratori?nome=${encodeURIComponent(text.trim())}` : '/illustratori'} style={{ margin: '0 0 10px' }}>
          <Brush /> Cerca per illustratore{text.trim().length > 1 ? `: "${text.trim()}"` : ''}
        </Link>
      )}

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
                <small>
                  <span className="place-tab">{TAB_OF[p.group]}</span> · {p.hint}
                </small>
              </span>
              <ChevronRight />
            </Link>
          ))}
        </nav>
      )}

      {filtered && smartRes && (
        <>
          {smartRes.mine.length > 0 && (
            <section className="section">
              <div className="section-head">
                <h2>Nella tua collezione</h2>
                <span className="muted small num">{smartRes.mine.length}</span>
              </div>
              <div className="mini-grid">
                {smartRes.mine.map((c, i) => tile({ ...c, setName: smartRes.setNames.get(c.setKey) }, () => setOpenCard(c.key), priceFor(c, smartRes.variant), i))}
              </div>
            </section>
          )}
          {smartRes.others.length > 0 && (
            <section className="section">
              <div className="section-head">
                <h2>Nei set sul telefono</h2>
                <span className="muted small num">{smartRes.others.length}</span>
              </div>
              <div className="mini-grid">
                {smartRes.others.map((c, i) => tile({ ...c, setName: smartRes.setNames.get(c.setKey) }, () => setOpenCard(c.key), priceFor(c, smartRes.variant), i))}
              </div>
            </section>
          )}
          {!smartRes.mine.length && !smartRes.others.length && <p className="muted center">Nessuna carta con questi filtri.</p>}
          <p className="muted small search-tip">Con i filtri cerco tra le tue carte e nei set già scaricati sul telefono, perché lì ci sono i prezzi. Tocca un filtro per toglierlo.</p>
        </>
      )}

      {q.length < 2 && !filtered && (
        <>
          <p className="muted small search-tip">Scrivi una carta, un film, un raccoglitore o una funzione dell'app (es. «vendere», «backup»).</p>
          <section className="section" aria-label="Cosa vuoi fare?">
            <div className="section-head">
              <h2>Cosa vuoi fare?</h2>
            </div>
            <div className="intents">
              {INTENTS.map(({ label, to, Icon }, i) => (
                <Link key={label} to={to} className="intent" style={idx(i)}>
                  <Icon />
                  {label}
                </Link>
              ))}
            </div>
          </section>
          {recent.length > 0 && (
            <section className="section" aria-label="Usate di recente">
              <div className="section-head">
                <h2>Usate di recente</h2>
              </div>
              <nav className="places">
                {recent.map((p) => (
                  <Link key={p.label} to={p.to} className="place-row">
                    <p.Icon />
                    <span>
                      <b>{p.label}</b>
                      <small>
                        <span className="place-tab">{TAB_OF[p.group]}</span> · {p.hint}
                      </small>
                    </span>
                    <ChevronRight />
                  </Link>
                ))}
              </nav>
            </section>
          )}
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

      {q.length >= 3 && !filtered && !loadingOnline && !online.error && pokemon.length + magic.length + mineCount === 0 && (
        <p className="muted center">Nessuna carta trovata per “{q}”.</p>
      )}

      {openCard && <CardSheet cardKey={openCard} onClose={() => setOpenCard(undefined)} />}
      {openMovie && <MovieSheet movieKey={openMovie} onClose={() => setOpenMovie(undefined)} />}
      {openUnique && <UniqueSheet uniqueKey={openUnique} onClose={() => setOpenUnique(undefined)} />}
    </div>
  )
}
