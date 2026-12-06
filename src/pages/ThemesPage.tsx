// Collezioni a tema: "tutti i Charizard", "Eevee ed evoluzioni", "un illustratore"… attraverso tutti i set.
import { ask } from '../components/Ask'
import { PageSkeleton } from '../components/Skeleton'
import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronLeft, Heart, Loader2, RefreshCw, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { db, type CardRec } from '../db'
import { CardImage } from '../components/CardImage'
import { CardSheet } from '../components/CardSheet'
import { idx } from '../components/common'
import { loadSetCards } from '../lib/catalog'
import { cardKeyOf, deleteTheme, flushPrices, loadThemes, saveTheme, setIdOf, themeCards, themePrice, themeProgress, type Theme, type ThemeCard, type ThemeKind } from '../lib/themes'
import { showToast } from '../lib/toast'
import { euro } from '../lib/value'
import { addWish } from '../lib/wishlist'

const SUGGESTED: { title: string; kind: ThemeKind; terms: string[] }[] = [
  { title: 'Tutti i Charizard', kind: 'nome', terms: ['Charizard'] },
  { title: 'Eevee ed evoluzioni', kind: 'nome', terms: ['Eevee', 'Vaporeon', 'Jolteon', 'Flareon', 'Espeon', 'Umbreon', 'Leafeon', 'Glaceon', 'Sylveon'] },
  { title: 'Tutti i Pikachu', kind: 'nome', terms: ['Pikachu'] },
  { title: 'Illustratore: Mitsuhiro Arita', kind: 'illustratore', terms: ['Mitsuhiro Arita'] },
]

function Ring({ pct, size = 44, stroke = 4 }: { pct: number; size?: number; stroke?: number }) {
  const r = size / 2 - stroke
  const c = 2 * Math.PI * r
  return (
    <svg className="theme-ring" width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`Completata al ${Math.round(pct)} per cento`}>
      <circle cx={size / 2} cy={size / 2} r={r} className="tr-bg" strokeWidth={stroke} />
      <circle cx={size / 2} cy={size / 2} r={r} className="tr-fg" strokeWidth={stroke} strokeDasharray={c} strokeDashoffset={c * (1 - pct / 100)} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      {size >= 80 && (
        <text x="50%" y="54%" textAnchor="middle" className="tr-text">
          {Math.round(pct)}%
        </text>
      )}
    </svg>
  )
}

export function ThemesPage() {
  const { id } = useParams()
  return id ? <ThemeDetail id={id} /> : <ThemeList />
}

function ThemeList() {
  const navigate = useNavigate()
  const [adding, setAdding] = useState<ThemeKind>()
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const data = useLiveQuery(async () => {
    const themes = (await loadThemes()).sort((a, b) => a.createdAt - b.createdAt)
    return Promise.all(themes.map(async (t) => ({ t, p: await themeProgress(t) })))
  })

  const create = async (t: { title: string; kind: ThemeKind; terms: string[] }) => {
    setBusy(true)
    const rec = await saveTheme(t)
    const cards = await themeCards(rec, true)
    setBusy(false)
    if (!cards.length) {
      await deleteTheme(rec.id)
      return showToast(navigator.onLine ? `Nessuna carta trovata per “${t.terms.join(', ')}”` : 'Serve internet per creare un tema', { tone: 'error' })
    }
    setAdding(undefined)
    setText('')
    navigate(`/temi/${rec.id}`)
  }
  const submit = () => {
    const terms = text
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
    if (!terms.length || !adding) return
    const title = adding === 'illustratore' ? `Illustratore: ${terms[0]}` : terms.length === 1 ? `Tutti i ${terms[0]}` : terms.slice(0, 3).join(', ') + (terms.length > 3 ? '…' : '')
    void create({ title, kind: adding, terms })
  }

  const have = new Set(data?.map((x) => x.t.title))
  return (
    <div className="page-pad narrow-page themes-page">
      <header className="set-head" style={{ marginBottom: 14 }}>
        <button className="btn ghost icon" onClick={() => navigate(-1)} aria-label="Indietro">
          <ChevronLeft />
        </button>
        <div>
          <h1>Collezioni a tema</h1>
          <div className="eyebrow">Attraverso tutti i set</div>
        </div>
      </header>

      <div className="theme-add">
        {(['nome', 'illustratore'] as ThemeKind[]).map((k) => (
          <button key={k} className={`chip dashed ${adding === k ? 'active' : ''}`} onClick={() => setAdding(adding === k ? undefined : k)}>
            + {k === 'nome' ? 'Pokémon o parole nel nome' : 'Un illustratore'}
          </button>
        ))}
      </div>
      {adding && (
        <form
          className="theme-form"
          onSubmit={(e) => {
            e.preventDefault()
            submit()
          }}
        >
          <label className="field">
            <span>{adding === 'nome' ? 'Nomi (separati da virgola): es. Eevee, Umbreon' : 'Nome dell’illustratore: es. Mitsuhiro Arita'}</span>
            <input autoFocus value={text} onChange={(e) => setText(e.target.value)} />
          </label>
          <button className="btn" disabled={busy || !text.trim()}>
            {busy ? <Loader2 className="spin" /> : null}
            Crea il tema
          </button>
        </form>
      )}

      {data?.length === 0 && !adding && <p className="muted">Scegli un tema qui sotto o creane uno tuo: l’app trova le carte in tutti i set Pokémon e ti dice quante ne hai.</p>}

      <div className="theme-list">
        {data?.map(({ t, p }, i) => (
          <Link key={t.id} to={`/temi/${t.id}`} className="theme-row" style={idx(i)}>
            <Ring pct={p.total ? (p.have / p.total) * 100 : 0} />
            <span className="theme-info">
              <b>{t.title}</b>
              <span className="muted small">{p.loaded ? `${p.have} su ${p.total}` : 'da scaricare'}</span>
            </span>
            <span className="num theme-pct">{p.total ? `${Math.round((p.have / p.total) * 100)}%` : ''}</span>
          </Link>
        ))}
      </div>

      {SUGGESTED.some((s) => !have.has(s.title)) && (
        <>
          <div className="eyebrow" style={{ margin: '18px 0 8px' }}>
            Idee
          </div>
          <div className="theme-add">
            {SUGGESTED.filter((s) => !have.has(s.title)).map((s) => (
              <button key={s.title} className="chip" disabled={busy} onClick={() => create(s)}>
                {s.title}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  )
}

function ThemeDetail({ id }: { id: string }) {
  const navigate = useNavigate()
  const theme = useLiveQuery(async () => (await loadThemes()).find((t) => t.id === id), [id])
  const [cards, setCards] = useState<ThemeCard[]>()
  const [prices, setPrices] = useState<Map<string, number | undefined>>(new Map())
  const [filter, setFilter] = useState<'tutte' | 'mancano' | 'ho'>('tutte')
  const [open, setOpen] = useState<string>()
  const [busy, setBusy] = useState<string>()

  const load = async (t: Theme, force = false) => {
    setBusy(force ? 'Aggiorno il tema…' : undefined)
    setCards(await themeCards(t, force))
    setBusy(undefined)
  }
  useEffect(() => {
    if (theme) void load(theme)
  }, [theme?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const keys = useMemo(() => (cards ?? []).map(cardKeyOf), [cards])
  const local = useLiveQuery(async () => {
    const [owned, recs, sets] = await Promise.all([db.owned.bulkGet(keys), db.cards.bulkGet(keys), db.sets.where('game').equals('pokemon').toArray()])
    return { owned: new Map(keys.map((k, i) => [k, owned[i]?.total ?? 0])), recs: new Map(keys.map((k, i) => [k, recs[i]])), sets: new Map(sets.map((s) => [s.id, s])) }
  }, [keys.join('|')])

  // prezzi delle carte che mancano (in sottofondo, a gruppi)
  useEffect(() => {
    if (!cards || !local) return
    let alive = true
    const missing = cards.filter((c) => !(local.owned.get(cardKeyOf(c)) ?? 0) && !prices.has(c.id))
    ;(async () => {
      for (let i = 0; i < missing.length && alive; i += 6) {
        const batch = missing.slice(i, i + 6)
        const ps = await Promise.all(batch.map((c) => themePrice(c, local.recs.get(cardKeyOf(c)))))
        if (!alive) return
        setPrices((m) => {
          const n = new Map(m)
          batch.forEach((c, j) => n.set(c.id, ps[j]))
          return n
        })
      }
      await flushPrices()
    })()
    return () => {
      alive = false
    }
  }, [cards, local]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!theme) return <PageSkeleton kind="grid" />
  const all = cards ?? []
  const have = all.filter((c) => (local?.owned.get(cardKeyOf(c)) ?? 0) > 0)
  const missing = all.filter((c) => !(local?.owned.get(cardKeyOf(c)) ?? 0))
  const priced = missing.filter((c) => prices.get(c.id) != null)
  const cost = priced.reduce((a, c) => a + (prices.get(c.id) ?? 0), 0)
  const cheapest = [...priced].sort((a, b) => prices.get(a.id)! - prices.get(b.id)!).slice(0, 5)
  const pct = all.length ? (have.length / all.length) * 100 : 0
  // dal set più recente
  const order = (c: ThemeCard) => local?.sets.get(setIdOf(c))?.order ?? -1
  const shown = (filter === 'mancano' ? missing : filter === 'ho' ? have : all).slice().sort((a, b) => order(b) - order(a))

  const asCard = (c: ThemeCard): CardRec =>
    local?.recs.get(cardKeyOf(c)) ?? { key: cardKeyOf(c), game: 'pokemon', setKey: `pokemon:${setIdOf(c)}`, apiId: c.id, num: c.localId, idx: 0, name: c.name, img: c.image ? `${c.image}/low.webp` : undefined }

  const openCard = async (c: ThemeCard) => {
    const key = cardKeyOf(c)
    if (!(await db.cards.get(key))) {
      setBusy('Scarico il set della carta…')
      try {
        await loadSetCards(`pokemon:${setIdOf(c)}`)
      } catch {
        /* offline */
      }
      setBusy(undefined)
    }
    if (await db.cards.get(key)) setOpen(key)
    else showToast('Serve internet per aprire questa carta', { tone: 'error' })
  }
  const toWishes = async () => {
    for (const c of cheapest) await addWish(asCard(c), prices.get(c.id))
    showToast(`${cheapest.length} carte aggiunte ai desideri`)
  }

  return (
    <div className="page-pad narrow-page themes-page">
      <header className="set-head" style={{ marginBottom: 14 }}>
        <button className="btn ghost icon" onClick={() => navigate('/temi')} aria-label="Indietro">
          <ChevronLeft />
        </button>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h1>{theme.title}</h1>
          <div className="eyebrow">{theme.kind === 'illustratore' ? 'Illustratore' : theme.terms.length > 1 ? theme.terms.join(', ') : 'Tema per nome'}</div>
        </div>
        <button className="btn ghost icon" onClick={() => load(theme, true)} aria-label="Aggiorna le carte del tema" disabled={!!busy}>
          <RefreshCw className={busy ? 'spin' : ''} />
        </button>
      </header>

      <section className="theme-hero">
        <Ring pct={pct} size={96} stroke={7} />
        <div>
          <b className="num">
            {have.length} <span>su {all.length}</span>
          </b>
          <span className="muted small">in {new Set(all.map(setIdOf)).size} set</span>
          <span className="small">
            {missing.length ? (
              <>
                mancano {missing.length}
                {priced.length ? ` · circa ${euro(cost)}` : ''}
                {priced.length < missing.length ? ` (prezzi ${priced.length}/${missing.length})` : ''}
              </>
            ) : (
              'completa!'
            )}
          </span>
        </div>
      </section>

      {cheapest.length > 0 && (
        <div className="theme-cheap">
          <span>
            Le {cheapest.length} più economiche che mancano costano in tutto <b className="num">{euro(cheapest.reduce((a, c) => a + (prices.get(c.id) ?? 0), 0))}</b>
          </span>
          <button className="btn small" onClick={toWishes}>
            <Heart /> Ai desideri
          </button>
        </div>
      )}

      <div className="row gap wrap filters" style={{ margin: '14px 0 10px' }}>
        {(
          [
            ['tutte', `Tutte ${all.length}`],
            ['mancano', `Mancano ${missing.length}`],
            ['ho', `Ce l’ho ${have.length}`],
          ] as const
        ).map(([k, label]) => (
          <button key={k} className={`chip ${filter === k ? 'active' : ''}`} onClick={() => setFilter(k)}>
            {label}
          </button>
        ))}
      </div>
      {busy && <p className="muted small">{busy}</p>}
      {!cards && <p className="muted">Carico le carte del tema…</p>}

      <div className="theme-grid">
        {shown.map((c, i) => {
          const own = (local?.owned.get(cardKeyOf(c)) ?? 0) > 0
          const set = local?.sets.get(setIdOf(c))
          const p = prices.get(c.id)
          return (
            <button key={c.id} className={`theme-card ${own ? 'have' : 'miss'}`} style={idx(Math.min(i, 24))} onClick={() => openCard(c)}>
              <CardImage card={asCard(c)} />
              <span className="tc-meta">
                {set?.code ?? set?.name ?? setIdOf(c)} · {c.localId}
              </span>
              {!own && p != null && <span className="tc-price num">{euro(p)}</span>}
            </button>
          )
        })}
      </div>

      <button
        className="btn ghost danger-text"
        style={{ marginTop: 18 }}
        onClick={async () => {
          if (!(await ask({ title: `Eliminare il tema “${theme.title}”?`, text: 'Le carte restano nella collezione.', ok: 'Elimina', danger: true }))) return
          await deleteTheme(theme.id)
          navigate('/temi', { replace: true })
        }}
      >
        <Trash2 /> Elimina il tema
      </button>
      {open && <CardSheet cardKey={open} onClose={() => setOpen(undefined)} />}
    </div>
  )
}
