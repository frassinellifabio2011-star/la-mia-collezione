import { Camera, ChevronLeft, ChevronRight, FileSpreadsheet, Layers, Plus, Search } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useState, type CSSProperties } from 'react'
import { flushSync } from 'react-dom'
import { CardsTable } from '../components/CardsTable'
import type { Game } from '../db'
import { SetIcon, SetRow, useWide } from '../components/common'
import { useCollectionSummary, type SetSummary } from '../lib/summary'
import { euro, GAME_LABEL } from '../lib/value'

const ORDER: Game[] = ['pokemon', 'magic', 'custom']
type Sort = 'completi' | 'recenti' | 'valore'
const SORTS: { v: Sort; label: string }[] = [
  { v: 'completi', label: 'Più completi' },
  { v: 'recenti', label: 'Recenti' },
  { v: 'valore', label: 'Valore' },
]

/** Collezione → Carte: i set che stai collezionando */
export function MyCards() {
  const sum = useCollectionSummary()
  const wide = useWide()
  const [view, setViewState] = useState<'set' | 'tabella'>(() => (localStorage.getItem('cards-view') === 'tabella' ? 'tabella' : 'set'))
  const setView = (v: 'set' | 'tabella') => {
    setViewState(v)
    localStorage.setItem('cards-view', v)
  }
  let i = 0

  const [sort, setSortState] = useState<Sort>(() => (localStorage.getItem('cards-sort') as Sort) || 'completi')
  const setSort = (v: Sort) => {
    const go = () => {
      setSortState(v)
      localStorage.setItem('cards-sort', v)
    }
    // le righe scivolano al loro nuovo posto (dove il browser lo sa fare)
    const d = document as Document & { startViewTransition?: (cb: () => void) => unknown }
    if (d.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) d.startViewTransition(() => flushSync(go))
    else go()
  }
  const copies = sum?.sets.reduce((a, s) => a + s.copies, 0) ?? 0
  const value = sum?.sets.reduce((a, s) => a + s.value, 0) ?? 0
  const sorter = (x: SetSummary, y: SetSummary) =>
    sort === 'recenti' ? y.updatedAt - x.updatedAt : sort === 'valore' ? y.value - x.value : y.unique / (y.set.total || 1) - x.unique / (x.set.total || 1)

  return (
    <div className={`page-pad narrow-page cards-page${wide && view === 'tabella' ? ' is-table' : ''}`}>
      <header className="pg-head">
        <Link to="/collezione" className="pg-back" aria-label="Torna a Collezione">
          <ChevronLeft />
        </Link>
        <div>
          <h1>Carte</h1>
          <p className="pg-meta">
            <span className="num">{copies.toLocaleString('it-IT')}</span> carte<span className="sp">, valore <span className="num">{euro(value)}</span></span>
          </p>
        </div>
        {wide && (
          <div className="segmented" role="radiogroup" aria-label="Vista" style={{ width: 220 }}>
            <span className="seg-pill" style={{ transform: `translateX(${view === 'tabella' ? 100 : 0}%)` }} />
            <button role="radio" aria-checked={view === 'set'} className={view === 'set' ? 'active' : ''} onClick={() => setView('set')}>
              Per set
            </button>
            <button role="radio" aria-checked={view === 'tabella'} className={view === 'tabella' ? 'active' : ''} onClick={() => setView('tabella')}>
              Tabella
            </button>
          </div>
        )}
      </header>
      {wide && view === 'tabella' ? (
        <CardsTable />
      ) : (
        <>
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

          <section className="pg-sec" aria-label="Sfoglia" style={{ '--d': 0, marginTop: 16 } as CSSProperties}>
            <div className="lp">
              {(['pokemon', 'magic', 'custom'] as Game[]).map((g) => {
                const mine = sum?.sets.filter((s) => s.set.game === g && s.unique > 0) ?? []
                const face = [...mine].sort((a, b) => b.updatedAt - a.updatedAt)[0]
                return (
                  <Link key={g} to={`/esplora/${g}`} className="lp-row cards-game">
                    {g !== 'custom' && face ? <SetIcon set={face.set} /> : g === 'custom' ? <Layers /> : <span className={`dot ${g}`} />}
                    <span className="lp-t">
                      <b>{g === 'custom' ? 'Le mie serie' : GAME_LABEL[g]}</b>
                      <small>
                        {g === 'custom'
                          ? 'catalogo Tomodachi Press e set tuoi'
                          : mine.length
                            ? `${mine.length} set in corso, sfoglia tutti`
                            : 'sfoglia tutti i set'}
                      </small>
                    </span>
                    <ChevronRight className="chev" />
                  </Link>
                )
              })}
            </div>
          </section>

          {sum && sum.sets.some((s) => s.unique > 0) && (
            <div className="tseg cards-sort" role="radiogroup" aria-label="Ordina i set" style={{ '--i': SORTS.findIndex((x) => x.v === sort) } as CSSProperties}>
              <span className="tseg-ind" aria-hidden="true" />
              {SORTS.map((x) => (
                <button key={x.v} role="radio" aria-checked={sort === x.v} onClick={() => setSort(x.v)}>
                  {x.label}
                </button>
              ))}
            </div>
          )}

          {sum &&
            ORDER.map((g) => {
              const list = sum.sets.filter((s) => s.set.game === g && (s.unique > 0 || g === 'custom')).sort(sorter)
              if (list.length === 0) return null
              const total = list.reduce((a, s) => a + s.value, 0)
              return (
                <section key={g} className="section">
                  <div className="section-head">
                    <h2>
                      <span className={`dot ${g}`} />
                      {GAME_LABEL[g]}
                    </h2>
                    <span className="value num small sp">{euro(total)}</span>
                  </div>
                  <div className="set-list">
                    {list.map((s) => (
                      <div key={s.set.key} style={{ viewTransitionName: `set-${s.set.key.replace(/[^a-z0-9]/gi, '-')}` } as CSSProperties}>
                        <SetRow i={i++} set={s.set} unique={s.unique} extra={<span className="value-tag num sp">{s.value > 0 ? euro(s.value) : ''}</span>} />
                      </div>
                    ))}
                  </div>
                </section>
              )
            })}
        </>
      )}

      {sum && sum.sets.every((s) => s.unique === 0 && s.set.game !== 'custom') && (
        <div className="empty-state big-empty">
          <h2>Inizia la tua collezione</h2>
          <p>Apri un set e segna le carte che hai, fotografane una, oppure importa un file da Cardmarket.</p>
          <div className="row gap wrap center">
            <Link to="/esplora/pokemon" className="btn">
              <Plus />
              Scegli un set
            </Link>
            <Link to="/importa" className="btn ghost">
              <FileSpreadsheet />
              Importa
            </Link>
          </div>
        </div>
      )}
    </div>
  )
}
