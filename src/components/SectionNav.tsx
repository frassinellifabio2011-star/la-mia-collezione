import { ChevronLeft, CircleUser, Search } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

/** Intestazione delle pagine dentro Collezione e Scambi: indietro, titolo, una riga che dice a cosa serve, pulsanti a destra */
export function PageHead({ section, title, meta, children }: { section: 'collezione' | 'scambi' | 'valore' | 'profilo'; title: ReactNode; meta?: ReactNode; children?: ReactNode }) {
  const to = section === 'scambi' ? '/scambi' : section === 'valore' ? '/valore' : section === 'profilo' ? '/profilo' : '/collezione'
  return (
    <header className="pg-head">
      <Link to={to} className="pg-back" aria-label={`Torna a ${section === 'scambi' ? 'Mercato' : section === 'valore' ? 'Valore' : section === 'profilo' ? 'Profilo' : 'Collezione'}`}>
        <ChevronLeft />
      </Link>
      <div className="pg-head-t">
        <h1>{title}</h1>
        {meta && <p className="pg-meta">{meta}</p>}
      </div>
      {children && <div className="pg-head-actions">{children}</div>}
    </header>
  )
}

/** In alto a destra nelle pagine principali: cerca (carte e funzioni) e profilo (impostazioni, copie, aspetto) */
export function TopActions() {
  return (
    <div className="top-actions">
      <Link to="/cerca" className="pg-back" aria-label="Cerca carte e funzioni" title="Cerca">
        <Search />
      </Link>
      <Link to="/profilo" className="pg-back" aria-label="Profilo e impostazioni" title="Profilo">
        <CircleUser />
      </Link>
    </div>
  )
}
