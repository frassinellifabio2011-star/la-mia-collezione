import { ChevronRight, Search, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { idx } from './common'

export interface HubTile {
  to: string
  label: string
  Icon: LucideIcon
  count?: ReactNode
  sub?: ReactNode
  alert?: boolean // pallino rosso: c'è qualcosa da guardare
}

/** Pagina a riquadri grandi (Collezione, Scambi): niente schede, ogni cosa ha il suo riquadro */
export function Hub({ title, tiles, extra }: { title: string; tiles: HubTile[]; extra?: { to: string; label: string; Icon: LucideIcon }[] }) {
  return (
    <div className="page-pad hub">
      <h1 className="hub-title">{title}</h1>
      <Link to="/cerca" className="global-search hub-search">
        <Search />
        <span>Cerca carte, film, funzioni…</span>
      </Link>
      <div className="hub-grid">
        {tiles.map((t, i) => (
          <Link key={t.to} to={t.to} className="hub-tile" style={idx(i)}>
            <span className="hub-tile-top">
              <t.Icon />
              {t.alert && <i className="hub-dot" aria-label="Da guardare" />}
            </span>
            <b>{t.label}</b>
            {t.count != null && <span className="hub-count num">{t.count}</span>}
            {t.sub && <small>{t.sub}</small>}
          </Link>
        ))}
      </div>
      {extra && extra.length > 0 && (
        <nav className="hub-extra" aria-label="Altro">
          {extra.map((e) => (
            <Link key={e.to} to={e.to} className="hub-extra-row">
              <e.Icon />
              <span>{e.label}</span>
              <ChevronRight />
            </Link>
          ))}
        </nav>
      )}
    </div>
  )
}
