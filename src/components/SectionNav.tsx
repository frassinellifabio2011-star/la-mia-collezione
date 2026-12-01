import { ChevronLeft } from 'lucide-react'
import { Link } from 'react-router-dom'

/** In cima alle pagine di Collezione e Scambi: si torna alla pagina a riquadri */
export function SectionNav({ section }: { section: 'collezione' | 'scambi' }) {
  const to = section === 'scambi' ? '/scambi' : '/collezione'
  return (
    <nav className="section-nav back-nav" aria-label={section === 'scambi' ? 'Scambi' : 'Collezione'}>
      <Link to={to} className="back-crumb">
        <ChevronLeft />
        {section === 'scambi' ? 'Scambi' : 'Collezione'}
      </Link>
    </nav>
  )
}
