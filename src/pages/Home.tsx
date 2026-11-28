import { BarChart3, Brush, ChevronRight, Clapperboard, Package, Plus, Search, TrendingDown } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import type { Game } from '../db'
import { BrandMark, idx, SetRow, useCountUp } from '../components/common'
import { Photo } from '../components/Photo'
import { UniqueSheet } from '../components/UniqueSheet'
import { MovieSheet } from '../components/MovieSheet'
import { isDone } from '../lib/shipments'
import { useCollectionSummary } from '../lib/summary'
import { useWishlist } from '../lib/wishlist'
import { recordSnapshot } from '../lib/stats'
import { euro, GAME_LABEL } from '../lib/value'

const ORDER: Game[] = ['pokemon', 'magic', 'custom']

function HeroValue({ value }: { value: number }) {
  const v = useCountUp(value, 1100)
  const [int, dec] = euro(v).replace(/\s?€/, '').split(',')
  return (
    <div className="hero-value num">
      {int}
      <span className="cents">,{dec} €</span>
    </div>
  )
}

function Stat({ value, label }: { value: number; label: string }) {
  const v = useCountUp(value)
  return (
    <>
      <div className="stat-num num">{Math.round(v).toLocaleString('it-IT')}</div>
      <div className="stat-label">{label}</div>
    </>
  )
}

export function Home() {
  const sum = useCollectionSummary()
  const [openUnique, setOpenUnique] = useState<string>()
  const [openMovie, setOpenMovie] = useState<string>()
  const wishes = useWishlist()
  const deals = wishes?.filter((w) => w.below) ?? []
  // ogni apertura aggiorna il punto di oggi nello storico del valore
  useEffect(() => {
    if (sum) recordSnapshot(sum.value, sum.copies)
  }, [sum])
  if (!sum) return <div className="page-pad" />

  const empty = sum.copies === 0 && sum.sets.length === 0 && sum.uniques.length === 0 && sum.movies.length === 0
  const incoming = sum.shipments.filter((s) => s.direction === 'in' && !isDone(s)).length
  const toShip = sum.shipments.filter((s) => s.direction === 'out' && s.status === 0).length
  let i = 0

  return (
    <div className="page-pad">
      <header className="hero">
        <div className="brand">
          <BrandMark />
          <h1>La Mia Collezione</h1>
          <Link to="/cerca" className="btn ghost icon brand-search" aria-label="Cerca una carta">
            <Search />
          </Link>
        </div>
        <div className="hero-top">
          <div>
            <div className="eyebrow">Valore della collezione</div>
            <HeroValue value={sum.value} />
          </div>
          {!empty && (
            <Link to="/statistiche" className="btn ghost small">
              <BarChart3 />
              Statistiche
            </Link>
          )}
        </div>
        <div className="stats">
          <div className="stat">
            <Stat value={sum.unique} label="carte diverse" />
          </div>
          <div className="stat">
            <Stat value={sum.copies} label="copie totali" />
          </div>
          <Link to="/liste?tab=doppie" className="stat">
            <div className="stat-num num">{sum.dupes.toLocaleString('it-IT')}</div>
            <div className="stat-label">
              doppie <ChevronRight />
            </div>
          </Link>
        </div>
      </header>

      {deals.length > 0 && (
        <Link to="/liste?tab=desideri" className="deal-banner">
          <TrendingDown />
          <span>
            <b>
              {deals.length === 1 ? `${deals[0].wish.name} è sotto il tuo prezzo` : `${deals.length} carte desiderate sono sotto il tuo prezzo`}
            </b>
            <small>È il momento buono per comprarle</small>
          </span>
          <ChevronRight />
        </Link>
      )}

      {(incoming > 0 || toShip > 0) && (
        <Link to={`/spedizioni?tab=${toShip > 0 ? 'out' : 'in'}`} className="deal-banner ship-banner">
          <Package />
          <span>
            <b>
              {[incoming > 0 && `${incoming} ${incoming === 1 ? 'pacco in arrivo' : 'pacchi in arrivo'}`, toShip > 0 && `${toShip} da spedire`]
                .filter(Boolean)
                .join(' · ')}
            </b>
            <small>Apri le spedizioni</small>
          </span>
          <ChevronRight />
        </Link>
      )}

      {empty && (
        <div className="empty-state">
          <p>La collezione è vuota. Apri un set e segna le carte che hai: le vedrai comparire qui.</p>
          <div className="row gap wrap center">
            <Link to="/esplora/pokemon" className="btn">
              Set Pokémon
            </Link>
            <Link to="/esplora/magic" className="btn ghost">
              Set Magic
            </Link>
            <Link to="/nuovo-set" className="btn ghost">
              <Plus />
              Crea set
            </Link>
          </div>
        </div>
      )}

      {sum.movies.length > 0 && (
        <section className="section">
          <div className="section-head">
            <Link to="/bluray">
              <h2>
                <span className="dot movies" />
                Blu-ray
              </h2>
            </Link>
            <span className="value num small">{euro(sum.moviesValue)}</span>
          </div>
          <div className="unique-strip">
            {sum.movies.slice(0, 12).map((m, i) => (
              <button key={m.key} className="strip-item movie-strip" style={idx(i)} onClick={() => setOpenMovie(m.key)}>
                <Photo imageKey={m.photos[0]} alt={m.title} />
              </button>
            ))}
            <Link to="/bluray/nuovo" className="strip-item movie-strip strip-add" aria-label="Aggiungi Blu-ray">
              <Clapperboard />
            </Link>
          </div>
        </section>
      )}

      {sum.uniques.length > 0 && (
        <section className="section">
          <div className="section-head">
            <Link to="/unici">
              <h2>
                <span className="dot unique" />
                Pezzi unici
              </h2>
            </Link>
            <span className="value num small">{euro(sum.uniquesValue)}</span>
          </div>
          <div className="unique-strip">
            {sum.uniques.slice(0, 12).map((u, i) => (
              <button key={u.key} className="strip-item" style={idx(i)} onClick={() => setOpenUnique(u.key)}>
                <Photo imageKey={u.photos[0]} alt={u.title} />
              </button>
            ))}
            <Link to="/unici/nuovo" className="strip-item strip-add" aria-label="Aggiungi pezzo unico">
              <Brush />
            </Link>
          </div>
        </section>
      )}

      {ORDER.map((g) => {
        const list = sum.sets.filter((s) => s.set.game === g)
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

      {openMovie && <MovieSheet movieKey={openMovie} onClose={() => setOpenMovie(undefined)} />}
      {openUnique && <UniqueSheet uniqueKey={openUnique} onClose={() => setOpenUnique(undefined)} />}

      {!empty && (
        <div className="row gap wrap center section">
          <Link to="/esplora/pokemon" className="btn ghost">
            <Plus />
            Aggiungi un set
          </Link>
        </div>
      )}
    </div>
  )
}
