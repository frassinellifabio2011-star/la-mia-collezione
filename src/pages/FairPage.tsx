import { useLiveQuery } from 'dexie-react-hooks'
import { Camera, Check, ChevronLeft, ExternalLink, Heart, Loader2, MapPin, ScanBarcode, Search, ShoppingBag, Wifi, WifiOff, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { loadFairList, pullFairList, saveFairList } from './FairListPage'
import { db, type CardRec, type MovieRec } from '../db'
import { BarcodeScanner } from '../components/BarcodeScanner'
import { CardImage, type CardLike } from '../components/CardImage'
import { CardSheet } from '../components/CardSheet'
import { Photo } from '../components/Photo'
import { changeQty, refreshCard, updateOwnedInfo } from '../lib/catalog'
import { findByEan, FORMAT_LABEL, movieLinks, movieValue } from '../lib/movies'
import { findCandidates, readCard } from '../lib/recognize'
import { prepareHit, searchCatalogLocal, searchLocal, searchMagic, searchPokemon, type SearchHit } from '../lib/search'
import { rankByLook } from '../lib/visual'
import { loadFairReady, prepareFair } from '../lib/fairPrep'
import { timeAgo } from '../lib/value'
import { haptic, showToast } from '../lib/toast'
import { addWish } from '../lib/wishlist'
import { euro, priceFor } from '../lib/value'

type Found = { kind: 'cards'; hits: SearchHit[] } | { kind: 'movie'; ean: string; movie?: MovieRec }

const num = (v: string) => Number(v.replace(',', '.')) || 0

/** Modalità fiera: controllo al volo di carte e Blu-ray in negozio o in fiera */
export function FairPage() {
  const navigate = useNavigate()
  const camRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState<string>()
  const [scan, setScan] = useState(false)
  const [q, setQ] = useState('')
  const [found, setFound] = useState<Found>()
  const [picked, setPicked] = useState<string>()

  // se una carta è chiaramente la più probabile la apriamo subito (in fiera si va di fretta)
  const fromHits = async (hits: SearchHit[], clearWinner = hits.length === 1) => {
    setFound({ kind: 'cards', hits })
    if (hits.length && clearWinner) await pick(hits[0])
  }

  const onPhoto = async (f?: File) => {
    if (!f) return
    setFound(undefined)
    setPicked(undefined)
    setBusy('Leggo la carta…')
    try {
      const r = await readCard(f, (p) => setBusy(`Leggo la carta… ${Math.round(p * 100)}%`))
      const c = r.num ? (setBusy('Cerco la carta…'), await findCandidates(r)) : []
      if (c.length === 1) {
        await fromHits(c.map((x) => ({ ...x.card, setName: x.set.name })), true)
      } else {
        // più carte possibili, o numero illeggibile: decide il disegno (funziona anche senza rete, se hai preparato la fiera)
        setBusy('Confronto il disegno…')
        let pool: (CardRec & { setName?: string })[] = c.map((x) => ({ ...x.card, setName: x.set.name }))
        if (!pool.length) {
          const sets = new Map((await db.sets.toArray()).map((x) => [x.key, x.name]))
          const keys = [...new Set((await db.owned.toArray()).filter((o) => o.total > 0).map((o) => o.setKey))]
          pool = (keys.length ? await db.cards.where('setKey').anyOf(keys).toArray() : []).slice(0, 4000).map((x) => ({ ...x, setName: sets.get(x.setKey) }))
        }
        const ranked = pool.length ? await rankByLook(f, pool) : []
        if (!ranked.length) showToast('Non riesco a riconoscerla: prova con più luce o cerca per nome', { tone: 'error' })
        else await fromHits(ranked.slice(0, 6).map((x) => x.card as SearchHit), ranked.length === 1 || ranked[0].d < 0.75)
      }
    } catch {
      showToast('Lettura non riuscita: serve internet la prima volta', { tone: 'error' })
    }
    setBusy(undefined)
  }

  const onSearch = async () => {
    if (q.trim().length < 2) return
    setFound(undefined)
    setPicked(undefined)
    setBusy('Cerco…')
    const local = await searchLocal(q.trim())
    const mine: SearchHit[] = local.mine.map((c) => ({ ...c, setName: local.setNames.get(c.setKey) }))
    const [p, m] = navigator.onLine ? await Promise.allSettled([searchPokemon(q.trim()), searchMagic(q.trim())]) : []
    let online = [...(p?.status === 'fulfilled' ? p.value : []), ...(m?.status === 'fulfilled' ? m.value : [])]
    // senza rete (o se la ricerca online non risponde): tutte le carte dei set già sul telefono
    if (!online.length) online = await searchCatalogLocal(q.trim())
    const seen = new Set(mine.map((h) => h.key))
    await fromHits([...mine, ...online.filter((h) => !seen.has(h.key))].slice(0, 40))
    setBusy(undefined)
  }

  const onDetect = useCallback(async (code: string) => {
    setScan(false)
    setPicked(undefined)
    const movie = await findByEan(code)
    haptic(30)
    setFound({ kind: 'movie', ean: code, movie })
  }, [])
  const closeScan = useCallback(() => setScan(false), [])

  const pick = async (h: SearchHit) => {
    setBusy('Controllo il prezzo…')
    try {
      if (h.game !== 'custom') {
        await prepareHit(h)
        await refreshCard(h.key).catch(() => {})
      }
      setPicked(h.key)
    } catch {
      showToast('Non riesco a scaricare la carta: sei offline?', { tone: 'error' })
    }
    setBusy(undefined)
  }

  return (
    <div className="page-pad narrow-page fair">
      <header className="pg-head">
        <button className="pg-back" onClick={() => navigate(-1)} aria-label="Indietro">
          <ChevronLeft />
        </button>
        <div>
          <h1>Fiera</h1>
          <p className="pg-meta">al banco, anche senza rete</p>
        </div>
      </header>

      <FairPrepBox />

      <div className="fair-actions">
        <button className="fair-btn" onClick={() => camRef.current?.click()} disabled={!!busy}>
          <Camera />
          <span>
            <b>Foto carta</b>
            <small>ce l'hai? quanto vale?</small>
          </span>
        </button>
        <button className="fair-btn" onClick={() => setScan(true)} disabled={!!busy}>
          <ScanBarcode />
          <span>
            <b>Codice Blu-ray</b>
            <small>scansiona il retro</small>
          </span>
        </button>
      </div>
      <input ref={camRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => onPhoto(e.target.files?.[0])} />
      <form
        className="row gap fair-search"
        onSubmit={(e) => {
          e.preventDefault()
          onSearch()
        }}
      >
        <label className="search-wrap">
          <Search />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cerca per nome o numero" aria-label="Cerca per nome o numero" />
        </label>
        <button className="btn" disabled={!!busy || q.trim().length < 2}>
          Cerca
        </button>
      </form>

      {!found && !busy && !picked && <FairListPanel />}

      {busy && (
        <p className="fair-busy">
          <Loader2 className="spin" /> {busy}
        </p>
      )}

      {found?.kind === 'cards' && !picked && found.hits.length > 0 && (
        <section className="section">
          <h2 className="box-title">{found.hits.length === 1 ? 'Trovata' : 'Quale di queste?'}</h2>
          <div className="mini-grid">
            {found.hits.map((h) => (
              <button key={h.key} className="mini-card" onClick={() => pick(h)} disabled={!!busy}>
                <CardImage card={h} />
                <span className="mini-label">
                  <b>{h.name}</b>
                  <br />
                  {h.setName} · {h.num}
                </span>
              </button>
            ))}
          </div>
        </section>
      )}
      {found?.kind === 'cards' && found.hits.length === 0 && <p className="muted center">Nessuna carta trovata.</p>}

      {picked && (
        <>
          <CardVerdict cardKey={picked} onReset={() => setPicked(undefined)} />
          {found?.kind === 'cards' && found.hits.length > 1 && (
            <button className="link-btn fair-other" onClick={() => setPicked(undefined)}>
              Non è questa? Vedi le altre {found.hits.length - 1}
            </button>
          )}
        </>
      )}
      {found?.kind === 'movie' && <MovieVerdict ean={found.ean} movie={found.movie} />}

      {scan && <BarcodeScanner onDetect={onDetect} onClose={closeScan} />}
    </div>
  )
}

/** Giudizio sul prezzo richiesto rispetto al valore */
function verdictOf(price: number, market?: number) {
  if (!market || !price) return null
  const r = price / market
  return r <= 0.8
    ? { id: 'great', label: 'Affare!' }
    : r <= 1
      ? { id: 'good', label: 'Buon prezzo' }
      : r <= 1.15
        ? { id: 'fair', label: 'Nella media' }
        : { id: 'bad', label: 'Caro' }
}

function CardVerdict({ cardKey, onReset }: { cardKey: string; onReset: () => void }) {
  const card = useLiveQuery(() => db.cards.get(cardKey), [cardKey])
  const owned = useLiveQuery(() => db.owned.get(cardKey), [cardKey])
  const wish = useLiveQuery(() => db.wishlist.get(cardKey), [cardKey])
  const set = useLiveQuery(() => (card ? db.sets.get(card.setKey) : undefined), [card?.setKey])
  const [price, setPrice] = useState('')
  const [sheet, setSheet] = useState(false)
  if (!card) return null
  const market = priceFor(card)
  const v = verdictOf(num(price), market)
  const have = owned?.total ?? 0

  const bought = async () => {
    await changeQty(card, 'normal', 1)
    if (num(price) > 0) await updateOwnedInfo(card, { paid: Math.round(((owned?.paid ?? 0) + num(price)) * 100) / 100 })
    haptic(30)
    showToast(`${card.name} aggiunta${num(price) ? ` (pagata ${euro(num(price))})` : ''}`)
  }

  return (
    <section className="fair-card">
      <button className="fair-close" onClick={onReset} aria-label="Chiudi">
        <X />
      </button>
      <div className="fair-top">
        <button className="fair-img" onClick={() => setSheet(true)}>
          <CardImage card={card as CardLike} />
        </button>
        <div className="fair-info">
          <div className="eyebrow">
            {set?.name} · {card.num}
          </div>
          <h2>{card.name}</h2>
          <div className={`have ${have ? 'yes' : 'no'}`}>
            {have ? <Check /> : <X />}
            {have ? `Ce l'hai già: ${have} ${have === 1 ? 'copia' : 'copie'}` : 'Non ce l’hai'}
          </div>
          {owned?.location && (
            <div className="muted small fair-loc">
              <MapPin size={14} /> {owned.location}
            </div>
          )}
          {wish && (
            <div className="muted small">
              <Heart size={14} className="filled" /> Nei desideri{wish.targetPrice != null ? ` · max ${euro(wish.targetPrice)}` : ''}
            </div>
          )}
        </div>
      </div>

      <div className="fair-market">
        <div>
          <small>Valore</small>
          <b className="num">{euro(market)}</b>
        </div>
        {card.market?.low != null && (
          <div>
            <small>Minimo</small>
            <b className="num">{euro(card.market.low)}</b>
          </div>
        )}
        {card.market?.avg30 != null && (
          <div>
            <small>Media 30 gg</small>
            <b className="num">{euro(card.market.avg30)}</b>
          </div>
        )}
      </div>

      <label className="field fair-price">
        <span>Quanto chiedono? (€)</span>
        <input inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="0,00" autoFocus />
      </label>
      {v && (
        <div className={`fair-verdict v-${v.id}`} key={v.id}>
          {v.label}
          <small>
            {num(price) <= (market ?? 0) ? `risparmi ${euro((market ?? 0) - num(price))}` : `${euro(num(price) - (market ?? 0))} sopra il valore`}
          </small>
        </div>
      )}

      <div className="fair-buttons">
        <button className="btn" onClick={bought}>
          <ShoppingBag />
          Comprata
        </button>
        {!wish && (
          <button
            className="btn ghost"
            onClick={async () => {
              await addWish(card, num(price) || undefined)
              showToast('Aggiunta ai desideri')
            }}
          >
            <Heart />
            Desideri
          </button>
        )}
        <button className="btn ghost" onClick={() => setSheet(true)}>
          Scheda
        </button>
      </div>
      {sheet && <CardSheet cardKey={card.key} onClose={() => setSheet(false)} />}
    </section>
  )
}

function MovieVerdict({ ean, movie }: { ean: string; movie?: MovieRec }) {
  const navigate = useNavigate()
  const links = movie ? movieLinks(movie) : movieLinks({ title: ean, format: 'bluray', ean })
  return (
    <section className="fair-card">
      {movie ? (
        <div className="fair-top">
          <div className="fair-img movie">
            <Photo imageKey={movie.photos[0]} alt={movie.title} />
          </div>
          <div className="fair-info">
            <div className="eyebrow">
              {FORMAT_LABEL[movie.format]}
              {movie.edition && movie.edition !== 'Standard' ? ` · ${movie.edition}` : ''}
            </div>
            <h2>{movie.title}</h2>
            <div className="have yes">
              <Check /> Ce l'hai già
            </div>
            {movie.location && (
              <div className="muted small fair-loc">
                <MapPin size={14} /> {movie.location}
              </div>
            )}
            {movieValue(movie) > 0 && <div className="gold-text num">Valore {euro(movieValue(movie))}</div>}
          </div>
        </div>
      ) : (
        <div className="fair-info">
          <div className="eyebrow">Codice {ean}</div>
          <h2>Non ce l'hai</h2>
          <p className="muted">Questo Blu-ray non è nella tua videoteca.</p>
        </div>
      )}
      <div className="links" style={{ margin: '12px 0' }}>
        {links.slice(0, 3).map((l) => (
          <a key={l.label} href={l.url} target="_blank" rel="noreferrer" className="chip">
            {l.label} <ExternalLink />
          </a>
        ))}
      </div>
      {!movie && (
        <button className="btn" onClick={() => navigate(`/bluray/nuovo?ean=${ean}`)}>
          Comprato: aggiungilo
        </button>
      )}
    </section>
  )
}

/** La lista della spesa preparata a casa, con le spunte di cosa hai già trovato */
function FairListPanel() {
  const [list, setList] = useState(loadFairList)
  const [open, setOpen] = useState(true)
  // lista preparata sull'altro dispositivo (es. al PC): arriva con la sincronizzazione
  useEffect(() => {
    void pullFairList().then((l) => l && setList(l))
  }, [])
  if (!list?.items.length)
    return (
      <Link to="/fiera/lista" className="lp lp-row fl-cta-row">
        <ShoppingBag />
        <span className="lp-t">
          <b>Prepara la lista per la fiera</b>
          <small>dai un budget: scelgo io cosa cercare e quanto pagarlo al massimo</small>
        </span>
      </Link>
    )
  const toggle = (key: string) => {
    const next = { ...list, items: list.items.map((i) => (i.key === key ? { ...i, done: !i.done || undefined } : i)) }
    saveFairList(next)
    setList(next)
  }
  const left = list.items.filter((i) => !i.done)
  const spent = list.items.filter((i) => i.done).reduce((a, i) => a + i.max, 0)
  const share = list.budget ? Math.min(1, spent / list.budget) : 0
  const C = 2 * Math.PI * 27
  return (
    <section className="pg-sec fl-sec" aria-label="La tua lista">
      <div className="pg-sec-h">
        <h2>Lista per la fiera</h2>
        <Link to="/fiera/lista">Modifica</Link>
      </div>
      <div className="lp">
        <button className="lp-row fl-ring-row" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
          <svg width="56" height="56" viewBox="0 0 64 64" aria-hidden="true" className="fl-ring">
            <circle cx="32" cy="32" r="27" className="fl-ring-track" />
            <circle cx="32" cy="32" r="27" className="fl-ring-fill" strokeDasharray={C} style={{ strokeDashoffset: C * (1 - share) }} />
          </svg>
          <span className="lp-t">
            <small>Speso finora</small>
            <span className="fl-spent num">{euro(spent)}</span>
            <small className="num">
              budget {euro(list.budget)} · {left.length ? `${left.length} da trovare` : 'tutto trovato'}
            </small>
          </span>
        </button>
        {open &&
          list.items.map((i) => {
            const over = !i.done && i.max > list.budget - spent
            return (
              <label key={i.key} className={`lp-row fl-row ${i.done ? 'done' : ''}`}>
                <input type="checkbox" checked={!!i.done} onChange={() => toggle(i.key)} aria-label={`Preso: ${i.name}`} />
                <span className="lp-t">
                  <b>{i.name}</b>
                  <small className="num">
                    {i.setName} · {i.num} · al massimo {euro(i.max)}
                  </small>
                </span>
                <span className={`pill ${i.done ? 'good' : over ? 'wait' : 'calm'}`}>{i.done ? 'Preso' : over ? 'Sopra budget' : 'Da cercare'}</span>
              </label>
            )
          })}
      </div>
    </section>
  )
}

/** Fiera senza rete: prepara tutto prima di partire, e dice quando l'hai fatto */
function FairPrepBox() {
  const ready = useLiveQuery(() => loadFairReady())
  const [step, setStep] = useState<{ text: string; pct: number }>()
  const run = async () => {
    if (!navigator.onLine) return showToast('Serve internet per preparare la fiera', { tone: 'error' })
    try {
      await prepareFair((text, pct) => setStep({ text, pct }))
      showToast('Pronta: in fiera funziona anche senza rete')
    } catch {
      showToast('Preparazione interrotta: riprova con la connessione', { tone: 'error' })
    }
    setStep(undefined)
  }
  const old = ready && Date.now() - ready.at > 3 * 86400000
  const ok = !!ready && !old
  return (
    <section className="lp fair-prep-row" aria-label="Fiera senza rete">
      {step ? (
        <div className="lp-row">
          <Loader2 className="spin" />
          <span className="lp-t">
            <b>Preparo la fiera…</b>
            <small>{step.text}</small>
            <span className="fl-bar" role="progressbar" aria-valuenow={Math.round(step.pct * 100)} aria-valuemin={0} aria-valuemax={100}>
              <span style={{ width: `${step.pct * 100}%` }} />
            </span>
          </span>
        </div>
      ) : (
        <div className="lp-row">
          <span className={`stamp ${ok ? 'good' : 'wait'}`}>{ok ? <Wifi /> : <WifiOff />}</span>
          <span className="lp-t">
            <b>{ready ? (old ? 'Da aggiornare prima di partire' : 'Pronta senza rete') : 'Non ancora pronta senza rete'}</b>
            <small>
              {ready
                ? `${ready.sets} set, prezzi di ${ready.prices}, preparata ${timeAgo(ready.at)}`
                : 'scarica set, prezzi e immagini prima di partire'}
            </small>
          </span>
          <button className="btn ghost small" onClick={run}>
            {ready ? 'Aggiorna' : 'Prepara'}
          </button>
        </div>
      )}
    </section>
  )
}
