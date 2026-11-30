import { Brush, Loader2, Search } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { db, type OwnedRec, type UniqueRec } from '../db'
import { CardImage } from '../components/CardImage'
import { CardSheet } from '../components/CardSheet'
import { Photo } from '../components/Photo'
import { matches, ownedMap, prepareHit, searchMagic, type SearchHit } from '../lib/search'
import { showToast } from '../lib/toast'

const LIST_KEY = 'tcgdex-illustrators'
/** Elenco degli illustratori Pokémon (TCGdex), tenuto una settimana */
async function illustrators(): Promise<string[]> {
  try {
    const c = JSON.parse(localStorage.getItem(LIST_KEY) ?? 'null')
    if (c && Date.now() - c.at < 7 * 86400e3) return c.list
  } catch {
    /* rifacciamo */
  }
  const list: string[] = await fetch('https://api.tcgdex.net/v2/it/illustrators').then((r) => r.json())
  localStorage.setItem(LIST_KEY, JSON.stringify({ at: Date.now(), list }))
  return list
}

/** Una fonte che non risponde entro 20 secondi non blocca le altre */
const withTimeout = <T,>(p: Promise<T>, ms = 20000) => Promise.race([p, new Promise<T>((_, ko) => setTimeout(() => ko(new Error('timeout')), ms))])

type Filter = 'tutte' | 'mie' | 'mancanti'
interface Result {
  name: string
  hits: SearchHit[] // carte Pokémon e Magic dell'illustratore
  uniques: UniqueRec[] // sketch e alterazioni
  owned: Map<string, OwnedRec>
  failed: string[] // fonti che non hanno risposto
}

/** Tutte le carte di un illustratore: quelle che hai e quelle che ti mancano */
export function ArtistPage() {
  const [params, setParams] = useSearchParams()
  const [q, setQ] = useState(params.get('nome') ?? '')
  const [names, setNames] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [res, setRes] = useState<Result>()
  const [filter, setFilter] = useState<Filter>('tutte')
  const [open, setOpen] = useState<string>()
  const [opening, setOpening] = useState<string>()

  useEffect(() => {
    illustrators().then(setNames).catch(() => {})
  }, [])
  useEffect(() => {
    const n = params.get('nome')
    if (n) run(n)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params])

  const run = async (name: string) => {
    const n = name.trim()
    if (n.length < 2) return
    setBusy(true)
    const exact = (names.length ? names : await illustrators().catch(() => [])).find((x) => x.toLowerCase() === n.toLowerCase())
    const [poke, magic] = await Promise.allSettled([
      withTimeout(exact
        ? fetch(`https://api.tcgdex.net/v2/it/illustrators/${encodeURIComponent(exact)}`)
            .then((r) => r.json())
            .then((d: { cards?: { id: string; localId: string; name: string; image?: string }[] }) =>
              (d.cards ?? []).map(
                (c): SearchHit => ({
                  key: `pokemon:${c.id}`,
                  setKey: `pokemon:${c.id.slice(0, c.id.lastIndexOf('-'))}`,
                  game: 'pokemon',
                  name: c.name,
                  num: c.localId,
                  img: c.image ? `${c.image}/low.webp` : undefined,
                }),
              ),
            )
        : Promise.resolve([] as SearchHit[])),
      withTimeout(searchMagic(`a:"${n}"`)),
    ])
    // anche le carte dei tuoi set (personalizzati compresi) con quell'artista
    const local = await db.cards.filter((c) => matches(c.artist, n)).toArray()
    const hits = new Map<string, SearchHit>()
    for (const h of [...(poke.status === 'fulfilled' ? poke.value : []), ...(magic.status === 'fulfilled' ? magic.value : [])]) hits.set(h.key, h)
    for (const c of local) if (!hits.has(c.key)) hits.set(c.key, { key: c.key, setKey: c.setKey, game: c.game, name: c.name, num: c.num, img: c.img, imgAlt: c.imgAlt })
    const setNames = new Map((await db.sets.bulkGet([...new Set([...hits.values()].map((h) => h.setKey))])).filter(Boolean).map((s) => [s!.key, s!.name]))
    for (const h of hits.values()) h.setName ??= setNames.get(h.setKey)
    const uniques = await db.uniques.filter((u) => matches(u.artist, n)).toArray()
    const failed = [poke.status === 'rejected' && 'Pokémon (TCGdex)', magic.status === 'rejected' && 'Magic (Scryfall)'].filter(Boolean) as string[]
    setRes({ name: exact ?? n, hits: [...hits.values()], uniques, owned: await ownedMap(), failed })
    setBusy(false)
  }

  const shown = useMemo(() => {
    if (!res) return []
    const has = (h: SearchHit) => (res.owned.get(h.key)?.total ?? 0) > 0
    return res.hits.filter((h) => filter === 'tutte' || (filter === 'mie' ? has(h) : !has(h))).sort((a, b) => Number(has(b)) - Number(has(a)))
  }, [res, filter])
  const mine = res ? res.hits.filter((h) => (res.owned.get(h.key)?.total ?? 0) > 0).length : 0

  const openHit = async (h: SearchHit) => {
    setOpening(h.key)
    try {
      if (h.game !== 'custom' && !(await db.cards.get(h.key))) await prepareHit(h)
      setOpen(h.key)
    } catch {
      showToast('Non riesco a scaricare la carta: sei offline?', { tone: 'error' })
    }
    setOpening(undefined)
  }

  return (
    <div className="page-pad artist-page">
      <header className="set-head" style={{ marginBottom: 12 }}>
        <div>
          <div className="eyebrow">Cerca per illustratore</div>
          <h1>{res?.name ?? 'Illustratori'}</h1>
        </div>
      </header>
      <form
        className="row gap"
        onSubmit={(e) => {
          e.preventDefault()
          setParams({ nome: q.trim() })
        }}
      >
        <label className="search-wrap">
          <Brush />
          <input value={q} onChange={(e) => setQ(e.target.value)} list="illustratori" placeholder="es. Mitsuhiro Arita, Rebecca Guay" autoFocus={!q} />
        </label>
        <datalist id="illustratori">
          {names.map((n) => (
            <option key={n} value={n} />
          ))}
        </datalist>
        <button className="btn" disabled={busy || q.trim().length < 2}>
          {busy ? <Loader2 className="spin" /> : <Search />} Cerca
        </button>
      </form>
      <p className="muted small">Pokémon (elenco degli illustratori di TCGdex), Magic (Scryfall), le carte dei tuoi set e i tuoi pezzi unici.</p>

      {res && (
        <>
          <div className="artist-summary">
            <span>
              <b className="num">{res.hits.length}</b> carte
            </span>
            <span>
              <b className="num">{mine}</b> ce l'hai
            </span>
            {res.uniques.length > 0 && (
              <span>
                <b className="num">{res.uniques.length}</b> pezzi unici
              </span>
            )}
          </div>
          {res.failed.length > 0 && <p className="muted small">{res.failed.join(' e ')} non risponde in questo momento: riprova tra poco.</p>}
          <div className="row gap wrap" style={{ margin: '10px 0' }}>
            {(['tutte', 'mie', 'mancanti'] as Filter[]).map((f) => (
              <button key={f} className={`chip ${filter === f ? 'active' : ''}`} onClick={() => setFilter(f)}>
                {f === 'tutte' ? 'Tutte' : f === 'mie' ? 'Ce l’ho' : 'Mi mancano'}
              </button>
            ))}
          </div>
          {res.uniques.length > 0 && filter !== 'mancanti' && (
            <div className="mini-grid">
              {res.uniques.map((u) => (
                <a key={u.key} className="mini-card owned" href={`#/unici/${encodeURIComponent(u.key)}`}>
                  {u.photos[0] ? <Photo imageKey={u.photos[0]} className="card-img" /> : <span className="card-img" />}
                  <span className="mini-label">
                    <b>{u.title}</b>
                    <br />
                    pezzo unico
                  </span>
                </a>
              ))}
            </div>
          )}
          {res.hits.length === 0 && res.uniques.length === 0 && <p className="muted">Nessuna carta trovata con questo nome. Prova a sceglierlo dall'elenco dei suggerimenti.</p>}
          <div className="mini-grid">
            {shown.map((h) => {
              const have = (res.owned.get(h.key)?.total ?? 0) > 0
              return (
                <button key={h.key} className={`mini-card ${have ? 'owned' : 'missing'}`} onClick={() => openHit(h)} disabled={!!opening}>
                  <CardImage card={h} />
                  {opening === h.key && (
                    <span className="tile-loading">
                      <Loader2 className="spin" />
                    </span>
                  )}
                  {have && <span className="have-badge">×{res.owned.get(h.key)?.total}</span>}
                  <span className="mini-label">
                    <b>{h.name}</b>
                    <br />
                    {h.setName ?? h.setKey.split(':')[1]} · {h.num}
                  </span>
                </button>
              )
            })}
          </div>
        </>
      )}
      {open && (
        <CardSheet
          cardKey={open}
          onClose={async () => {
            setOpen(undefined)
            if (res) setRes({ ...res, owned: await ownedMap() })
          }}
        />
      )}
    </div>
  )
}
