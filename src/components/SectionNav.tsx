import { ChevronLeft } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

/** Intestazione delle pagine dentro Collezione e Scambi: indietro, titolo, una riga che dice a cosa serve, pulsanti a destra */
export function PageHead({ section, title, meta, children }: { section: 'collezione' | 'scambi'; title: ReactNode; meta?: ReactNode; children?: ReactNode }) {
  const to = section === 'scambi' ? '/scambi' : '/collezione'
  return (
    <header className="pg-head">
      <Link to={to} className="pg-back" aria-label={`Torna a ${section === 'scambi' ? 'Scambi' : 'Collezione'}`}>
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
