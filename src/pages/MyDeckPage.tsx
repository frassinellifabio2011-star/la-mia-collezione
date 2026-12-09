// Un mio mazzo: carte con − e +, regole, cosa manca, mazzo montato, esportazione per TCG Live e foglio per il torneo.
import { useLiveQuery } from 'dexie-react-hooks'
import { AlertTriangle, Check, ChevronLeft, Heart, Minus, Nfc, Plus, Printer, Search, Share2, Trash2, Upload } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Sheet } from '../components/Sheet'
import { PageSkeleton } from '../components/Skeleton'
import { matchPokemon, ownedPokemon } from '../lib/decks'
import { cardForDeck, deckCount, deckRules, deleteMyDeck, division, enrichDeck, exportLive, getMyDeck, merge, saveMyDeck, season, wishMissing, type MyCard, type MyDeck } from '../lib/myDecks'
import { searchCatalogLocal, searchLocal, searchPokemon, type SearchHit } from '../lib/search'
import { showToast } from '../lib/toast'
import { euro } from '../lib/value'
import { ask } from '../components/Ask'

const GROUPS: { k: MyCard['k']; title: string }[] = [
  { k: 'p', title: 'Pokémon' },
  { k: 't', title: 'Allenatori' },
  { k: 'e', title: 'Energie' },
]

export function MyDeckPage() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const saved = useLiveQuery(() => getMyDeck(id).then((d) => d ?? null), [id])
  const mine = useLiveQuery(() => ownedPokemon(), [])
  const [deck, setDeck] = useState<MyDeck>()
  const [exporting, setExporting] = useState(false)
  const [busy, setBusy] = useState(false)
  const timer = useRef<number | undefined>(undefined)

  // la copia di lavoro segue quella salvata (anche quando arriva da un altro dispositivo)
  useEffect(() => {
    if (saved && (!deck || saved.at > deck.at)) setDeck(saved)
  }, [saved]) // eslint-disable-line react-hooks/exhaustive-deps
  // in sottofondo: segno di regolamento, validità e Pokémon Base
  useEffect(() => {
    if (!saved || !navigator.onLine) return
    void enrichDeck(saved).then((d) => d && saveMyDeck(d))
  }, [saved?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const change = (f: (d: MyDeck) => MyDeck) => {
    setDeck((d) => {
      if (!d) return d
      const next = { ...f(d), at: Date.now() }
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => void saveMyDeck(next), 350)
      return next
    })
  }
  useEffect(() => () => window.clearTimeout(timer.current), [])

  const m = useMemo(() => (deck && mine ? matchPokemon({ id: deck.id, name: deck.name, share: 0, trend: 'stabile', from: { tour: '', placing: null, players: 0, date: '' }, cards: deck.cards }, mine) : undefined), [deck, mine])

  if (saved === null)
    return (
      <div className="page-pad narrow-page">
        <p className="empty-lp">Questo mazzo non c’è più.</p>
        <Link to="/mazzi" className="btn ghost">
          I miei mazzi
        </Link>
      </div>
    )
  if (!deck || !m)
    return (
      <div className="page-pad narrow-page">
        <PageSkeleton kind="list" />
      </div>
    )

  const n = deckCount(deck)
  const counts = GROUPS.map((g) => deck.cards.filter((c) => c.k === g.k).reduce((a, c) => a + c.c, 0))
  const rules = deckRules(deck)
  const missingRows = m.rows.filter((r) => r.missing > 0 && !r.basic)
  const missing = missingRows.reduce((a, r) => a + r.missing, 0)
  const step = (i: number, d: number) =>
    change((x) => {
      const cards = x.cards.map((c, j) => (j === i ? { ...c, c: Math.max(0, Math.min(c.b ? 59 : 4, c.c + d)) } : c)).filter((c) => c.c > 0)
      return { ...x, cards }
    })
  const add = (c: MyCard) => change((x) => ({ ...x, cards: merge([...x.cards, c]) }))
  const toWish = async () => {
    setBusy(true)
    const ok = await wishMissing(missingRows)
    setBusy(false)
    showToast(ok ? `${ok} ${ok === 1 ? 'carta aggiunta' : 'carte aggiunte'} ai desideri` : 'Non riesco ad aggiungerle adesso')
  }
  const remove = async () => {
    if (!(await ask({ title: `Elimino “${deck.name}”?`, text: 'Le carte restano nella collezione: sparisce solo la lista del mazzo.', ok: 'Elimina', danger: true }))) return
    await deleteMyDeck(deck.id)
    navigate('/mazzi', { replace: true })
  }

  return (
    <div className="page-pad narrow-page deck-page my-deck">
      <header className="pg-head">
        <Link to="/mazzi" className="pg-back" aria-label="Torna ai mazzi">
          <ChevronLeft />
        </Link>
        <div className="md-title">
          <input className="md-name" value={deck.name} onChange={(e) => change((x) => ({ ...x, name: e.target.value }))} aria-label="Nome del mazzo" />
          <p className="pg-meta">Pokémon · tocca il nome per cambiarlo</p>
        </div>
      </header>

      <div className="tseg md-format" role="radiogroup" aria-label="Formato" style={{ '--i': deck.format === 'expanded' ? 1 : 0, '--n': 2 } as CSSProperties}>
        <span className="tseg-ind" aria-hidden="true" />
        {(['standard', 'expanded'] as const).map((f) => (
          <button key={f} role="radio" aria-checked={deck.format === f} onClick={() => change((x) => ({ ...x, format: f }))}>
            {f === 'standard' ? 'Standard' : 'Expanded'}
          </button>
        ))}
      </div>

      <section className="md-sum" aria-label="Riepilogo del mazzo">
        <div className="md-sum-top">
          <span>carte nel mazzo</span>
          <span>
            <b className={`num ${n === 60 ? '' : 'off'}`}>{n}</b>
            <small> / 60</small>
          </span>
        </div>
        <div className="md-bar" aria-hidden="true">
          {counts.map((c, i) => (
            <i key={i} className={`k${i}`} style={{ width: `${(c / Math.max(60, n)) * 100}%` }} />
          ))}
        </div>
        <div className="md-legend">
          {GROUPS.map((g, i) => (
            <span key={g.k}>
              <i className={`k${i}`} aria-hidden="true" />
              {g.title} <b className="num">{counts[i]}</b>
            </span>
          ))}
        </div>
        <ul className="md-rules">
          {rules.map((r) => (
            <li key={r.text} className={r.ok ? 'ok' : 'no'}>
              {r.ok ? <Check /> : <AlertTriangle />}
              {r.text}
            </li>
          ))}
        </ul>
        <div className="md-have">
          {missing ? (
            <>
              Hai <b className="num">{m.have}</b> carte su {m.total}: te ne mancano {missing}
              {m.cost > 0 && <span className="sp">, circa {euro(m.cost)}</span>}
            </>
          ) : (
            'Hai tutte le carte di questo mazzo'
          )}
        </div>
      </section>

      <div className="lp md-built">
        <div className="lp-row">
          <span className="lp-t">
            <b id="built-l">Mazzo montato</b>
            <small>le carte sono nella scatola del mazzo: Doppie, Scambi e Vendi non te le propongono</small>
          </span>
          <button className="sw" role="switch" aria-checked={!!deck.built} aria-labelledby="built-l" onClick={() => change((x) => ({ ...x, built: !x.built }))} />
        </div>
      </div>

      <AddCard onAdd={add} />

      {GROUPS.map((g, gi) => {
        const rows = deck.cards.map((c, i) => ({ c, i, r: m.rows[i] })).filter((x) => x.c.k === g.k)
        if (!rows.length) return null
        return (
          <section className="pg-sec" key={g.k} aria-label={g.title} style={{ '--d': gi } as CSSProperties}>
            <div className="pg-sec-h">
              <h2>{g.title}</h2>
              <span className="num">{counts[gi]} carte</span>
            </div>
            <div className="lp">
              {rows.map(({ c, i, r }) => (
                <div className="lp-row md-row" key={(c.id ?? c.n) + i}>
                  {c.img ? <img src={`${c.img}/low.webp`} alt="" loading="lazy" className="dk-thumb" /> : <span className="dk-thumb" />}
                  <span className="lp-t">
                    <b>{c.n}</b>
                    <small>
                      <span className="num">{c.s || (c.b ? 'energia base' : 'senza sigla')}</span>
                      {c.reg && <span className="md-reg">{c.reg}</span>}
                      {' · '}
                      <span className={`dk-own ${r.basic || r.missing === 0 ? 'ok' : r.have ? 'part' : 'no'}`}>
                        {r.basic ? 'le hai' : r.missing === 0 ? `ne hai ${r.have}` : r.have ? `ne hai ${r.have}, ne manca ${r.missing}` : 'non ce l’hai'}
                      </span>
                    </small>
                  </span>
                  <span className="md-step">
                    <button onClick={() => step(i, -1)} aria-label={`Una copia in meno di ${c.n}`}>
                      <Minus />
                    </button>
                    <b className="num" aria-live="polite">
                      {c.c}
                    </b>
                    <button onClick={() => step(i, 1)} aria-label={`Una copia in più di ${c.n}`} disabled={!c.b && c.c >= 4}>
                      <Plus />
                    </button>
                  </span>
                </div>
              ))}
            </div>
          </section>
        )
      })}
      {!deck.cards.length && <p className="empty-lp">Il mazzo è vuoto: cerca qui sopra le carte da mettere, prima quelle che hai.</p>}

      <div className="md-foot">
        <button className="btn ghost small" onClick={() => navigate(`/nfc?scrivi=${encodeURIComponent(`deck:${deck.id}`)}`)}>
          <Nfc /> Etichetta NFC
        </button>
        <button className="btn ghost small" onClick={remove}>
          <Trash2 /> Elimina mazzo
        </button>
      </div>

      <div className="md-actions">
        <button className="btn ghost" onClick={toWish} disabled={busy || !missingRows.length}>
          <Heart />
          {busy ? 'Aggiungo…' : missing ? `${missing} ai desideri` : 'Niente da prendere'}
        </button>
        <button className="btn" onClick={() => setExporting(true)} disabled={!n}>
          <Upload /> Esporta
        </button>
      </div>

      {exporting && <ExportSheet deck={deck} onClose={() => setExporting(false)} />}
    </div>
  )
}

/** Cerca una carta da aggiungere: prima quelle che hai, poi le altre già sul telefono, poi online */
function AddCard({ onAdd }: { onAdd: (c: MyCard) => void }) {
  const [q, setQ] = useState('')
  const [hits, setHits] = useState<(SearchHit & { mine?: boolean })[]>([])
  const [online, setOnline] = useState<'no' | 'wait' | 'done'>('no')
  const [adding, setAdding] = useState<string>()
  useEffect(() => {
    setOnline('no')
    if (q.trim().length < 2) return setHits([])
    let live = true
    const t = window.setTimeout(async () => {
      const [loc, cat] = await Promise.all([searchLocal(q), searchCatalogLocal(q, 30)])
      const mine = loc.mine.filter((c) => c.game === 'pokemon').slice(0, 12).map((c) => ({ key: c.key, setKey: c.setKey, game: c.game, name: c.name, num: c.num, img: c.img, setName: loc.setNames.get(c.setKey), mine: true }))
      const seen = new Set(mine.map((x) => x.key))
      if (live) setHits([...mine, ...cat.filter((c) => c.game === 'pokemon' && !seen.has(c.key)).slice(0, 12)])
    }, 200)
    return () => {
      live = false
      window.clearTimeout(t)
    }
  }, [q])
  const searchOnline = async () => {
    setOnline('wait')
    try {
      const res = await searchPokemon(q)
      const seen = new Set(hits.map((h) => h.key))
      setHits((h) => [...h, ...res.filter((x) => !seen.has(x.key)).slice(0, 24)])
    } catch {
      showToast('Ricerca online non riuscita')
    }
    setOnline('done')
  }
  const pick = async (h: SearchHit) => {
    setAdding(h.key)
    const c = await cardForDeck(h.key.replace(/^pokemon:/, ''))
    setAdding(undefined)
    if (!c) return showToast('Non trovo questa carta nel catalogo')
    onAdd(c)
    showToast(`${c.n} nel mazzo`)
  }
  return (
    <div className="md-add">
      <label className="md-search">
        <Search aria-hidden="true" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Aggiungi una carta" aria-label="Cerca una carta da aggiungere" />
      </label>
      {q.trim().length >= 2 && (
        <div className="lp md-hits">
          {hits.map((h) => (
            <button key={h.key} className="lp-row md-hit" onClick={() => pick(h)} disabled={adding === h.key}>
              {h.img ? <img src={h.img} alt="" loading="lazy" className="dk-thumb" /> : <span className="dk-thumb" />}
              <span className="lp-t">
                <b>{h.name}</b>
                <small>
                  {h.setName} · {h.num}
                  {h.mine && <span className="md-mine"> · ce l’hai</span>}
                </small>
              </span>
              <Plus aria-hidden="true" />
            </button>
          ))}
          {online !== 'done' && (
            <button className="lp-row md-hit more" onClick={searchOnline} disabled={online === 'wait'}>
              <Search aria-hidden="true" />
              <span className="lp-t">
                <b>{online === 'wait' ? 'Cerco in tutte le carte…' : hits.length ? 'Cerca anche tra le carte che non hai' : 'Nessuna carta sul telefono: cerca online'}</b>
              </span>
            </button>
          )}
        </div>
      )}
    </div>
  )
}

// ---------- esportazione ----------

interface Player {
  name: string
  pid: string
  dob: string // gg/mm/aaaa
}
const PLAYER_KEY = 'torneo-giocatore' // solo su questo telefono: non va su Drive
export const loadPlayer = (): Player => {
  try {
    return { name: '', pid: '', dob: '', ...JSON.parse(localStorage.getItem(PLAYER_KEY) ?? '{}') }
  } catch {
    return { name: '', pid: '', dob: '' }
  }
}
function ExportSheet({ deck, onClose }: { deck: MyDeck; onClose: () => void }) {
  const navigate = useNavigate()
  const [tab, setTab] = useState<'live' | 'tour'>('live')
  const [copied, setCopied] = useState(false)
  const [p, setP] = useState(loadPlayer)
  const text = exportLive(deck)
  const div = division(p.dob)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      showToast('Lista copiata: in Pokémon TCG Live apri Mazzi › Importa')
    } catch {
      showToast('Non riesco a copiare')
    }
  }
  const share = async () => {
    try {
      await navigator.share({ title: deck.name, text })
    } catch {
      /* annullato */
    }
  }
  const setField = (k: keyof Player, v: string) => {
    const next = { ...p, [k]: v }
    setP(next)
    localStorage.setItem(PLAYER_KEY, JSON.stringify(next))
  }
  return (
    <Sheet label="Esporta il mazzo" onClose={onClose}>
      {() => (
        <div className="md-export">
          <h2 className="md-sheet-h">Esporta il mazzo</h2>
          <div className="tseg" role="radiogroup" aria-label="Per cosa" style={{ '--i': tab === 'tour' ? 1 : 0, '--n': 2 } as CSSProperties}>
            <span className="tseg-ind" aria-hidden="true" />
            <button role="radio" aria-checked={tab === 'live'} onClick={() => setTab('live')}>
              Pokémon TCG Live
            </button>
            <button role="radio" aria-checked={tab === 'tour'} onClick={() => setTab('tour')}>
              Torneo
            </button>
          </div>
          {tab === 'live' ? (
            <>
              <p className="md-note">
                Copia la lista, poi in Pokémon TCG Live apri <b>Mazzi › Importa</b>: il gioco la legge dagli appunti.
              </p>
              <pre className="md-text">{text}</pre>
              <div className="md-actions inline">
                <button className="btn" onClick={copy}>
                  {copied ? <Check /> : null}
                  {copied ? 'Copiata' : 'Copia la lista'}
                </button>
                {'share' in navigator && (
                  <button className="btn ghost" onClick={share}>
                    <Share2 /> Condividi
                  </button>
                )}
              </div>
              <p className="md-note small">Nomi, sigle e numeri sono quelli inglesi, come li vuole il gioco, anche se le tue carte sono italiane.</p>
            </>
          ) : (
            <>
              <p className="md-note">Il foglio con la lista del mazzo, già compilato: lo stampi e lo consegni all’iscrizione.</p>
              <div className="form">
                <label className="field">
                  <span>Nome e cognome</span>
                  <input value={p.name} onChange={(e) => setField('name', e.target.value)} placeholder="come sul Player ID" autoComplete="name" />
                </label>
                <label className="field">
                  <span>Player ID</span>
                  <input value={p.pid} onChange={(e) => setField('pid', e.target.value.replace(/[^\d]/g, ''))} inputMode="numeric" placeholder="es. 1234567" />
                </label>
                <label className="field">
                  <span>Data di nascita</span>
                  <input value={p.dob} onChange={(e) => setField('dob', e.target.value)} inputMode="numeric" placeholder="gg/mm/aaaa" />
                </label>
              </div>
              <div className="md-div" aria-label="Categoria">
                {(['Junior', 'Senior', 'Masters'] as const).map((d) => (
                  <span key={d} className={div === d ? 'on' : ''}>
                    {d}
                  </span>
                ))}
              </div>
              <p className="md-note small">{div ? `Categoria calcolata per la stagione ${season()}.` : 'Scrivi la data di nascita e calcolo la categoria.'} Nome, Player ID e data restano solo su questo telefono: non vanno su Drive.</p>
              <button className="btn" onClick={() => navigate(`/mazzo/${deck.id}/foglio`)}>
                <Printer /> Stampa il foglio A4
              </button>
            </>
          )}
        </div>
      )}
    </Sheet>
  )
}

/** Foglio A4 per l'iscrizione al torneo */
export function DeckSheetPage() {
  const { id = '' } = useParams()
  const deck = useLiveQuery(() => getMyDeck(id).then((d) => d ?? null), [id])
  const p = loadPlayer()
  if (deck === undefined) return null
  if (deck === null) return <p className="empty-lp">Questo mazzo non c’è più.</p>
  const div = division(p.dob)
  const by = (k: MyCard['k']) => deck.cards.filter((c) => c.k === k)
  const sum = (k: MyCard['k']) => by(k).reduce((a, c) => a + c.c, 0)
  const split = (s: string) => {
    const m = /^(\S+)\s+(\S+)$/.exec(s)
    return m ? [m[1], m[2]] : ['', '']
  }
  const box = (on: boolean) => (on ? '☒' : '☐')
  return (
    <div className="print-page">
      <div className="print-bar">
        <Link to={`/mazzo/${deck.id}`} className="btn ghost">
          <ChevronLeft /> Torna al mazzo
        </Link>
        <button className="btn" onClick={() => window.print()}>
          <Printer /> Stampa
        </button>
      </div>
      <article className="print-sheet" aria-label="Foglio del mazzo per il torneo">
        <header className="ps-head">
          <h1>Deck List</h1>
          <span>Pokémon TCG · {deck.name}</span>
        </header>
        <div className="ps-who">
          <div>
            <small>Player name</small>
            <span>{p.name}</span>
          </div>
          <div>
            <small>Player ID</small>
            <span>{p.pid}</span>
          </div>
          <div>
            <small>Date of birth</small>
            <span>{p.dob}</span>
          </div>
        </div>
        <div className="ps-checks">
          <span>
            <b>Format:</b> {box(deck.format === 'standard')} Standard {box(deck.format === 'expanded')} Expanded
          </span>
          <span>
            <b>Age division:</b> {box(div === 'Junior')} Junior {box(div === 'Senior')} Senior {box(div === 'Masters')} Masters
          </span>
        </div>
        <div className="ps-cols">
          <div>
            <table>
              <thead>
                <tr>
                  <th colSpan={5}>Pokémon ({sum('p')})</th>
                </tr>
                <tr className="ps-sub">
                  <th>QTY</th>
                  <th>NAME</th>
                  <th>SET</th>
                  <th>COLL #</th>
                  <th>REG</th>
                </tr>
              </thead>
              <tbody>
                {by('p').map((c, i) => {
                  const [set, num] = split(c.s)
                  return (
                    <tr key={i}>
                      <td>{c.c}</td>
                      <td>{c.n}</td>
                      <td>{set}</td>
                      <td>{num}</td>
                      <td>{c.reg ?? ''}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            <table>
              <thead>
                <tr>
                  <th colSpan={2}>Energy ({sum('e')})</th>
                </tr>
              </thead>
              <tbody>
                {by('e').map((c, i) => (
                  <tr key={i}>
                    <td>{c.c}</td>
                    <td>{c.b && !/^basic/i.test(c.n) ? `Basic ${c.n}` : c.n}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <table>
            <thead>
              <tr>
                <th colSpan={2}>Trainer ({sum('t')})</th>
              </tr>
            </thead>
            <tbody>
              {by('t').map((c, i) => (
                <tr key={i}>
                  <td>{c.c}</td>
                  <td>{c.n}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <footer className="ps-foot">
          <span>
            Total cards: {deckCount(deck)} · Pokémon {sum('p')} · Trainer {sum('t')} · Energy {sum('e')}
          </span>
          <span>Signature: ______________________</span>
        </footer>
      </article>
    </div>
  )
}
