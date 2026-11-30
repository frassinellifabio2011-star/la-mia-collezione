import { Link, useLocation } from 'react-router-dom'

interface Item {
  label: string
  to: string
  match: (path: string, search: string) => boolean
}

const SECTIONS: Record<'collezione' | 'scambi', { title: string; items: Item[] }> = {
  collezione: {
    title: 'Collezione',
    items: [
      { label: 'Carte', to: '/collezione', match: (p) => p === '/collezione' },
      { label: 'Blu-ray', to: '/bluray', match: (p) => p === '/bluray' },
      { label: 'Unici e sigillati', to: '/unici', match: (p) => p === '/unici' },
      { label: 'Raccoglitori', to: '/raccoglitori', match: (p) => p === '/raccoglitori' },
    ],
  },
  scambi: {
    title: 'Scambi',
    items: [
      { label: 'Mancolista', to: '/liste', match: (p, s) => p === '/liste' && !/tab=(doppie|desideri)/.test(s) },
      { label: 'Doppie', to: '/liste?tab=doppie', match: (p, s) => p === '/liste' && s.includes('tab=doppie') },
      { label: 'Desideri', to: '/liste?tab=desideri', match: (p, s) => p === '/liste' && s.includes('tab=desideri') },
      { label: 'Spedizioni', to: '/spedizioni', match: (p) => p === '/spedizioni' },
      { label: 'Bilancia', to: '/bilancia', match: (p) => p === '/bilancia' },
      { label: 'Mi conviene?', to: '/conviene', match: (p) => p === '/conviene' },
    ],
  },
}

/** Schede in cima alle sezioni (Collezione: Carte / Blu-ray / Unici; Scambi: liste, spedizioni…) */
export function SectionNav({ section }: { section: keyof typeof SECTIONS }) {
  const { pathname, search } = useLocation()
  const s = SECTIONS[section]
  return (
    <nav className="section-nav" aria-label={s.title}>
      <div className="section-nav-title">{s.title}</div>
      <div className="section-tabs" role="tablist">
        {s.items.map((it) => {
          const active = it.match(pathname, search)
          return (
            <Link key={it.to} to={it.to} replace className={`section-tab ${active ? 'active' : ''}`} role="tab" aria-selected={active}>
              {it.label}
            </Link>
          )
        })}
      </div>
    </nav>
  )
}
