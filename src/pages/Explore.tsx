import { useLiveQuery } from 'dexie-react-hooks'
import { Camera, FileSpreadsheet, Plus, RefreshCw, Search } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link, NavLink, useParams, useSearchParams } from 'react-router-dom'
import { db, type Game, type SetRec } from '../db'
import { SearchInput, SetRow } from '../components/common'
import { CatalogSection } from '../components/CatalogSection'
import { ensureSetList } from '../lib/catalog'
import { GAME_LABEL } from '../lib/value'

const GAMES: Game[] = ['pokemon', 'magic', 'custom']

export function Explore() {
  const game = (useParams().game as Game) ?? 'pokemon'
  const [q, setQ] = useState('')
  const [params, setParams] = useSearchParams()
  const jp = game === 'pokemon' && params.get('lingua') === 'jp'
  const [status, setStatus] = useState<'idle' | 'loading' | 'error'>(game === 'custom' ? 'idle' : 'loading')

  const sets = useLiveQuery(() => db.sets.where('game').equals(game).toArray(), [game])
  const ownedCounts = useLiveQuery(async () => {
    const m = new Map<string, number>()
    await db.owned.where('game').equals(game).each((o) => {
      if (o.total > 0) m.set(o.setKey, (m.get(o.setKey) ?? 0) + 1)
    })
    return m
  }, [game])

  const load = (force = false) => {
    if (game === 'custom') return
    setStatus('loading')
    ensureSetList(game, force).then(
      () => setStatus('idle'),
      () => setStatus('error'),
    )
  }
  useEffect(() => {
    if (game === 'custom') return
    ensureSetList(game).then(
      () => setStatus('idle'),
      () => setStatus('error'),
    )
  }, [game])

  const groups = useMemo(() => {
    if (!sets) return []
    const needle = q.trim().toLowerCase()
    const filtered = sets
      .filter((s) => game !== 'pokemon' || !!s.jp === jp)
      .filter((s) => !needle || s.name.toLowerCase().includes(needle) || s.code?.toLowerCase() === needle)
      .sort((a, b) => (b.order ?? 0) - (a.order ?? 0))
    const map = new Map<string, SetRec[]>()
    for (const s of filtered) {
      const g = game === 'custom' ? s.publisher || 'Senza editore' : s.serieName || 'Altro'
      if (!map.has(g)) map.set(g, [])
      map.get(g)!.push(s)
    }
    return [...map.entries()]
  }, [sets, q, game, jp])

  let i = 0

  return (
    <div className="page-pad">
      <div className="explore-top">
        <Link to="/cerca" className="global-search">
          <Search />
          <span>Cerca una carta in tutti i set…</span>
        </Link>
        <Link to="/riconosci" className="btn ghost icon" aria-label="Riconosci una carta dalla foto" title="Riconosci dalla foto">
          <Camera />
        </Link>
        <Link to="/importa" className="btn ghost icon" aria-label="Importa da file" title="Importa da file">
          <FileSpreadsheet />
        </Link>
      </div>

      <div className="tabs">
        {GAMES.map((g) => (
          <NavLink key={g} to={`/esplora/${g}`} className={({ isActive }) => `tab ${isActive ? 'active' : ''}`}>
            {GAME_LABEL[g]}
          </NavLink>
        ))}
      </div>

      {game === 'pokemon' && (
        <div className="segmented explore-lang" role="radiogroup" aria-label="Lingua delle carte">
          <span className="seg-pill" style={{ transform: `translateX(${jp ? 100 : 0}%)` }} />
          <button role="radio" aria-checked={!jp} className={jp ? '' : 'active'} onClick={() => setParams({}, { replace: true })}>
            Occidentali
          </button>
          <button role="radio" aria-checked={jp} className={jp ? 'active' : ''} onClick={() => setParams({ lingua: 'jp' }, { replace: true })}>
            Giapponesi
          </button>
        </div>
      )}

      <div className="row gap">
        <SearchInput
          value={q}
          onChange={setQ}
          placeholder={game === 'magic' ? 'Cerca set o sigla (es. FDN)' : jp ? 'Cerca un set (es. 151 o SV2a)' : 'Cerca un set'}
        />
        {game === 'custom' ? (
          <Link to="/nuovo-set" className="btn">
            <Plus />
            Nuovo
          </Link>
        ) : (
          <button
            className="btn ghost icon"
            onClick={() => load(true)}
            disabled={status === 'loading'}
            aria-label="Aggiorna elenco"
          >
            <RefreshCw className={status === 'loading' ? 'spin' : ''} />
          </button>
        )}
      </div>

      {status === 'loading' && !sets?.length && <p className="muted">Scarico l'elenco dei set…</p>}
      {status === 'error' && <p className="error">Non riesco a scaricare l'elenco. Sei connesso a internet?</p>}

      {game === 'custom' && <CatalogSection />}

      {game === 'custom' && sets && sets.length > 0 && (
        <div className="section-head" style={{ marginTop: 28 }}>
          <h2>I tuoi set</h2>
        </div>
      )}

      {groups.map(([name, list]) => (
        <section key={name} className="section">
          <h3 className="group-title eyebrow">{name}</h3>
          <div className="set-list">
            {list.map((s) => (
              <SetRow
                key={s.key}
                i={i++}
                set={s}
                unique={ownedCounts?.get(s.key) ?? (game === 'custom' ? 0 : undefined)}
              />
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}
