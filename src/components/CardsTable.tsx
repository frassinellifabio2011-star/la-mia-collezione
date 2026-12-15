// PC: tutte le tue carte in una tabella, con filtri, ordinamento, scelta multipla e azioni in blocco.
// Clic su una riga: la scheda si apre agganciata a destra.
import { useLiveQuery } from 'dexie-react-hooks'
import { ArrowDown, ArrowUp, Search } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { db, type CardRec, type Game, type OwnedRec, type SetRec } from '../db'
import { addToBinder, spotsFor, useBinderLayouts } from '../lib/binders'
import { parseQuery, scoreText } from '../lib/fuzzy'
import { cardOracle, useOracle } from '../lib/oracleData'
import { showToast } from '../lib/toast'
import { euro, fitVariant, GAME_LABEL, histOf, marketOf, priceFor } from '../lib/value'
import { CardImage } from './CardImage'
import { CardSheet } from './CardSheet'
import { PriceText } from './LangPrices'
import { TrustDot } from './PriceTrust'

type SortKey = 'name' | 'set' | 'num' | 'rarity' | 'qty' | 'price' | 'delta' | 'oracle'
const PAGE = 300

interface Row {
  card: CardRec
  owned: OwnedRec
  set?: SetRec
  price?: number
  delta?: number // variazione a 30 giorni (frazione)
  sell?: 'vendi' | 'tieni' | 'stabile'
}

export function CardsTable() {
  const navigate = useNavigate()
  const m = useOracle()
  const layouts = useBinderLayouts()
  const [q, setQ] = useState('')
  const [games, setGames] = useState<Set<Game>>(new Set(['pokemon', 'magic', 'custom']))
  const [onlyDupes, setOnlyDupes] = useState(false)
  const [onlySell, setOnlySell] = useState(false)
  const [sort, setSort] = useState<{ k: SortKey; dir: 1 | -1 }>({ k: 'price', dir: -1 })
  const [sel, setSel] = useState<Set<string>>(new Set())
  const [open, setOpen] = useState<string>()
  const [limit, setLimit] = useState(PAGE)
  const lastClick = useRef<number | undefined>(undefined)
  const tableRef = useRef<HTMLDivElement>(null)

  const data = useLiveQuery(async () => {
    const owned = (await db.owned.toArray()).filter((o) => o.total > 0)
    const [cards, hist, sets] = await Promise.all([
      db.cards.bulkGet(owned.map((o) => o.cardKey)),
      db.prices.bulkGet(owned.map((o) => o.cardKey)),
      db.sets.bulkGet([...new Set(owned.map((o) => o.setKey))]),
    ])
    const setMap = new Map((sets.filter(Boolean) as SetRec[]).map((s) => [s.key, s]))
    return owned.map((o, i) => ({ o, card: cards[i], hist: hist[i]?.points, set: setMap.get(o.setKey) })).filter((x) => x.card) as {
      o: OwnedRec
      card: CardRec
      hist?: { d: string; p: number }[]
      set?: SetRec
    }[]
  })

  const rows: Row[] = useMemo(() => {
    if (!data) return []
    return data.map(({ o, card, hist, set }) => {
      const price = priceFor(card, fitVariant(card, 'normal'))
      const ref = marketOf(card)?.avg30 ?? histOf(card, hist)?.[0]?.p
      const oracle = cardOracle(m, card, set, hist)
      return { card, owned: o, set, price, delta: price != null && ref ? price / ref - 1 : undefined, sell: oracle?.f.sell }
    })
  }, [data, m])

  const pq = useMemo(() => parseQuery(q), [q])
  const shown = useMemo(() => {
    const list = rows.filter(
      (r) =>
        games.has(r.card.game) &&
        (!onlyDupes || r.owned.total > 1) &&
        (!onlySell || r.sell === 'vendi') &&
        (!q.trim() || Math.max(scoreText(pq, r.card.name, r.card.num, r.set?.official), scoreText(pq, `${r.card.name} ${r.set?.name ?? ''} ${r.set?.code ?? ''}`, r.card.num)) > 0),
    )
    const val = (r: Row): string | number => {
      switch (sort.k) {
        case 'name':
          return r.card.name.toLowerCase()
        case 'set':
          return (r.set?.name ?? '').toLowerCase()
        case 'num':
          return Number.parseInt(r.card.num, 10) || 0
        case 'rarity':
          return (r.card.rarity ?? '').toLowerCase()
        case 'qty':
          return r.owned.total
        case 'price':
          return r.price ?? -1
        case 'delta':
          return r.delta ?? -9
        case 'oracle':
          return r.sell === 'vendi' ? 0 : r.sell === 'tieni' ? 1 : 2
      }
    }
    return list.sort((a, b) => {
      const x = val(a)
      const y = val(b)
      return (x < y ? -1 : x > y ? 1 : 0) * sort.dir
    })
  }, [rows, games, onlyDupes, onlySell, q, pq, sort])

  const visible = shown.slice(0, limit)
  const total = shown.reduce((a, r) => a + (r.price ?? 0) * r.owned.total, 0)

  // Ctrl+A con la tabella in uso: sceglie tutte le carte filtrate
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'a') return
      const t = e.target as HTMLElement
      if (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA') return
      if (!tableRef.current?.contains(document.activeElement) && document.activeElement !== document.body) return
      e.preventDefault()
      setSel(new Set(shown.map((r) => r.card.key)))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [shown])

  const toggle = (i: number, e: MouseEvent) => {
    const key = visible[i].card.key
    const next = new Set(sel)
    if (e.shiftKey && lastClick.current != null) {
      const [a, b] = [lastClick.current, i].sort((x, y) => x - y)
      const on = !sel.has(key)
      for (let k = a; k <= b; k++) on ? next.add(visible[k].card.key) : next.delete(visible[k].card.key)
    } else next.has(key) ? next.delete(key) : next.add(key)
    lastClick.current = i
    setSel(next)
  }
  const sortBy = (k: SortKey) => setSort((s) => ({ k, dir: s.k === k ? (s.dir === 1 ? -1 : 1) : k === 'price' || k === 'qty' || k === 'delta' ? -1 : 1 }))
  const head = (k: SortKey, label: string, right = false, cls = '') => (
    <th className={`${right ? 'r' : ''} ${cls}`.trim() || undefined} aria-sort={sort.k === k ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}>
      <button onClick={() => sortBy(k)}>
        {label}
        {sort.k === k && (sort.dir === 1 ? <ArrowUp /> : <ArrowDown />)}
      </button>
    </th>
  )

  const manualBinders = (layouts?.layouts ?? []).filter((l) => l.binder.manual).map((l) => l.binder)
  const toBinder = async (key: string) => {
    const b = manualBinders.find((x) => x.key === key)
    if (!b) return
    const inside = new Set((b.slots ?? []).flat())
    const keys = [...sel].filter((k) => !inside.has(k))
    await addToBinder(b, keys)
    showToast(`${keys.length} carte messe in “${b.name}”${keys.length < sel.size ? ` (${sel.size - keys.length} c’erano già)` : ''}`)
  }
  const markTradable = async (keep: boolean) => {
    const now = Date.now()
    await db.owned.bulkPut(rows.filter((r) => sel.has(r.card.key)).map((r) => ({ ...r.owned, keep: keep || undefined, updatedAt: now })))
    showToast(keep ? `${sel.size} carte segnate da tenere` : `${sel.size} carte segnate scambiabili`)
  }
  const where = (key: string, o: OwnedRec) => {
    const s = spotsFor(layouts?.layouts, key)[0]
    return s ? `${s.binderName} · p. ${s.page}` : (o.location ?? '')
  }
  const CHIP = { vendi: 'Vendi ora', tieni: 'Tieni', stabile: 'Stabile' }

  return (
    <div className={`ct-split ${open ? '' : 'no-dock'}`}>
      <div className="ct-main" ref={tableRef}>
        <div className="ct-bar">
          <label className="ct-search">
            <Search />
            <input value={q} onChange={(e) => (setQ(e.target.value), setLimit(PAGE))} placeholder="Filtra: nome, set, numero…" aria-label="Filtra le carte" />
          </label>
          {(['pokemon', 'magic', 'custom'] as Game[]).map((g) => (
            <button
              key={g}
              className={`chip ${games.has(g) ? 'active' : ''}`}
              aria-pressed={games.has(g)}
              onClick={() => {
                const n = new Set(games)
                n.has(g) ? n.delete(g) : n.add(g)
                setGames(n.size ? n : new Set([g]))
              }}
            >
              {GAME_LABEL[g]}
            </button>
          ))}
          <button className={`chip ${onlyDupes ? 'active' : ''}`} aria-pressed={onlyDupes} onClick={() => setOnlyDupes((v) => !v)}>
            Solo doppie
          </button>
          <button className={`chip ${onlySell ? 'active' : ''}`} aria-pressed={onlySell} onClick={() => setOnlySell((v) => !v)}>
            Oracolo: vendi
          </button>
          <span className="ct-count mono">
            {shown.length.toLocaleString('it-IT')} carte<span className="sp"> · {euro(total)}</span>
          </span>
        </div>

        {sel.size > 0 && (
          <div className="ct-actions" role="toolbar" aria-label="Azioni sulle carte scelte">
            <b>{sel.size} scelte</b>
            <button onClick={() => setSel(new Set())}>Annulla scelta</button>
            <span className="ct-spacer" />
            {manualBinders.length > 0 && (
              <select
                aria-label="Metti nel raccoglitore"
                value=""
                onChange={(e) => {
                  void toBinder(e.target.value)
                  e.target.value = ''
                }}
              >
                <option value="">Metti nel raccoglitore…</option>
                {manualBinders.map((b) => (
                  <option key={b.key} value={b.key}>
                    {b.name}
                  </option>
                ))}
              </select>
            )}
            <button onClick={() => markTradable(false)}>Segna scambiabili</button>
            <button onClick={() => markTradable(true)}>Da tenere</button>
            <button className="on" onClick={() => navigate('/vendi')}>
              Vendi
            </button>
          </div>
        )}

        <div className="ct-wrap">
          <table className="ct">
            <thead>
              <tr>
                <th className="ck">
                  <input
                    type="checkbox"
                    aria-label="Scegli tutte"
                    checked={shown.length > 0 && shown.every((r) => sel.has(r.card.key))}
                    onChange={(e) => setSel(e.target.checked ? new Set(shown.map((r) => r.card.key)) : new Set())}
                  />
                </th>
                {head('name', 'Carta')}
                {head('set', 'Set')}
                {head('num', 'N°')}
                <th className="ct-rar" aria-sort={sort.k === 'rarity' ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}>
                  <button onClick={() => sortBy('rarity')}>
                    Rarità
                    {sort.k === 'rarity' && (sort.dir === 1 ? <ArrowUp /> : <ArrowDown />)}
                  </button>
                </th>
                {head('qty', 'Copie', true)}
                {head('price', 'Prezzo', true, 'sp')}
                {head('delta', '30 gg', true, 'sp')}
                {head('oracle', 'Oracolo')}
                <th>Dove</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((r, i) => (
                <tr key={r.card.key} className={`${sel.has(r.card.key) ? 'on' : ''} ${open === r.card.key ? 'open' : ''}`} onClick={() => setOpen(r.card.key)}>
                  <td className="ck" onClick={(e) => e.stopPropagation()}>
                    <input type="checkbox" checked={sel.has(r.card.key)} onClick={(e) => toggle(i, e)} onChange={() => {}} aria-label={`Scegli ${r.card.name} ${r.card.num}`} />
                  </td>
                  <td>
                    <span className="ct-card">
                      <CardImage card={r.card} className="ct-thumb" />
                      <b>{r.card.name}</b>
                    </span>
                  </td>
                  <td className="ct-set">{r.set?.name}</td>
                  <td className="mono">{r.card.num}</td>
                  <td className="muted ct-rar">{r.card.rarity}</td>
                  <td className="r mono">{r.owned.total}</td>
                  <td className="r mono ct-price sp">
                    {r.price != null ? <PriceText card={r.card} variant={fitVariant(r.card, 'normal')} /> : '—'}
                    {r.price != null && <TrustDot card={r.card} />}
                  </td>
                  <td className={`r mono sp ${r.delta != null && r.delta > 0.005 ? 'ct-up' : 'muted'}`}>
                    {r.delta != null ? `${r.delta > 0 ? '+' : r.delta < 0 ? '−' : ''}${Math.abs(Math.round(r.delta * 100))} %` : ''}
                  </td>
                  <td>{r.sell && <span className={`oracle-chip s-${r.sell}`}>{CHIP[r.sell]}</span>}</td>
                  <td className="muted ct-where">{where(r.card.key, r.owned)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {shown.length > limit && (
          <button className="btn ghost" style={{ marginTop: 12 }} onClick={() => setLimit((l) => l + PAGE)}>
            Mostra altre {Math.min(PAGE, shown.length - limit)}
          </button>
        )}
        <p className="muted small mono" style={{ marginTop: 10 }}>
          Clic sulla riga: scheda a destra · Maiusc+clic sulle caselle: scegli un intervallo · Ctrl+A: tutte
        </p>
      </div>
      {open && (
      <div className="set-dock">
        {open ? (
          <CardSheet
            key={open}
            cardKey={open}
            docked
            onClose={() => setOpen(undefined)}
            onNav={(dir) => {
              const i = visible.findIndex((r) => r.card.key === open)
              const next = visible[i + dir]
              if (next) setOpen(next.card.key)
            }}
          />
        ) : (
          <div className="dock-empty">
            <span className="mono-label">Scheda</span>
            <p>Clic su una riga per vedere la carta qui. Con le frecce ← → passi alla successiva.</p>
          </div>
        )}
      </div>
      )}
    </div>
  )
}
