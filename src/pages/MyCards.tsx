import { Camera, ChevronRight, FileSpreadsheet, Plus, Search } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useState } from 'react'
import { CardsTable } from '../components/CardsTable'
import type { Game } from '../db'
import { SetRow, useWide } from '../components/common'
import { SectionNav } from '../components/SectionNav'
import { useCollectionSummary } from '../lib/summary'
import { euro, GAME_LABEL } from '../lib/value'

const ORDER: Game[] = ['pokemon', 'magic', 'custom']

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

  return (
    <div className="page-pad">
      <SectionNav section="collezione" />
      <div className="cards-title">
        <h1 className="page-title">Carte</h1>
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
      </div>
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

      <div className="browse-row">
        {(['pokemon', 'magic', 'custom'] as Game[]).map((g) => (
          <Link key={g} to={`/esplora/${g}`} className={`browse-card g-${g}`}>
            <span className={`dot ${g}`} />
            <span>
              <b>{g === 'custom' ? 'Le mie serie' : `Set ${GAME_LABEL[g]}`}</b>
              <small>{g === 'custom' ? 'Catalogo Tomodachi Press e set tuoi' : 'Sfoglia tutti i set'}</small>
            </span>
            <ChevronRight />
          </Link>
        ))}
      </div>

      {sum &&
        ORDER.map((g) => {
          const list = sum.sets.filter((s) => s.set.game === g && (s.unique > 0 || g === 'custom'))
          if (list.length === 0) return null
          const value = list.reduce((a, s) => a + s.value, 0)
          return (
            <section key={g} className="section">
              <div className="section-head">
                <h2>
                  <span className={`dot ${g}`} />
                  {GAME_LABEL[g]}
                </h2>
                <span className="value num small">{euro(value)}</span>
              </div>
              <div className="set-list">
                {list.map((s) => (
                  <SetRow
                    key={s.set.key}
                    i={i++}
                    set={s.set}
                    unique={s.unique}
                    extra={<span className="value-tag num">{s.value > 0 ? euro(s.value) : ''}</span>}
                  />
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
