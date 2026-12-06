import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { CSSProperties } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { PLACES, PLACE_GROUPS } from '../lib/places'

/** Tutte le funzioni dell'app, a gruppi: così nessuna pagina resta nascosta */
export function FeatureMap({ compact }: { compact?: boolean }) {
  const seen = new Set<string>()
  return (
    <div className={`fmap ${compact ? 'compact' : ''}`}>
      {PLACE_GROUPS.map((g, gi) => {
        const items = PLACES.filter((p) => p.group === g.id && !seen.has(p.to) && seen.add(p.to))
        return (
          <section key={g.id} className="pg-sec" aria-label={g.label} style={{ '--d': gi } as CSSProperties}>
            <div className="pg-sec-h">
              <h2>{g.label}</h2>
            </div>
            <div className="lp">
              {items.map((p) => (
                <Link key={p.to} to={p.to} className="lp-row">
                  <p.Icon />
                  <span className="lp-t">
                    <b>{p.label}</b>
                    <small>{p.hint}</small>
                  </span>
                  <ChevronRight className="chev" />
                </Link>
              ))}
            </div>
          </section>
        )
      })}
    </div>
  )
}

export function FeaturesPage() {
  const navigate = useNavigate()
  return (
    <div className="page-pad narrow-page">
      <header className="pg-head">
        <button className="pg-back" onClick={() => navigate(-1)} aria-label="Indietro">
          <ChevronLeft />
        </button>
        <div>
          <h1>Funzioni</h1>
          <p className="pg-meta">tutto quello che l'app sa fare</p>
        </div>
      </header>
      <FeatureMap />
    </div>
  )
}
