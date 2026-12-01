import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronLeft, Package, Scale, Tags } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import { db } from '../db'
import { isDone } from '../lib/shipments'

interface Item {
  label: string
  to: string
  match: (path: string, search: string) => boolean
}

const COLLEZIONE: Item[] = [
  { label: 'Carte', to: '/collezione', match: (p) => p === '/collezione' },
  { label: 'Blu-ray', to: '/bluray', match: (p) => p === '/bluray' },
  { label: 'Pezzi unici', to: '/unici', match: (p) => p === '/unici' },
  { label: 'Raccoglitori', to: '/raccoglitori', match: (p) => p === '/raccoglitori' },
]

const LISTE: Item[] = [
  { label: 'Mancolista', to: '/liste', match: (p, s) => p === '/liste' && !/tab=(doppie|desideri)/.test(s) },
  { label: 'Doppie', to: '/liste?tab=doppie', match: (p, s) => p === '/liste' && s.includes('tab=doppie') },
  { label: 'Desideri', to: '/liste?tab=desideri', match: (p, s) => p === '/liste' && s.includes('tab=desideri') },
]

function Tabs({ items, label }: { items: Item[]; label: string }) {
  const { pathname, search } = useLocation()
  return (
    <div className="section-tabs" role="tablist" aria-label={label}>
      {items.map((it) => {
        const active = it.match(pathname, search)
        return (
          <Link key={it.to} to={it.to} replace className={`section-tab ${active ? 'active' : ''}`} role="tab" aria-selected={active}>
            {it.label}
          </Link>
        )
      })}
    </div>
  )
}

/** Scambi: tre strumenti in riquadri, poi le tre liste */
function ScambiHub() {
  const incoming = useLiveQuery(async () => (await db.shipments.toArray()).filter((s) => s.direction === 'in' && !isDone(s)).length)
  return (
    <>
      <div className="tool-tiles">
        <Link to="/spedizioni" className="tool-tile">
          <Package />
          <b>Spedizioni</b>
          <small className="mono">{incoming ? `${incoming} in arrivo` : 'Pacchi'}</small>
        </Link>
        <Link to="/bilancia" className="tool-tile">
          <Scale />
          <b>Bilancia</b>
          <small className="mono">Scambi equi</small>
        </Link>
        <Link to="/conviene" className="tool-tile">
          <Tags />
          <b>Mi conviene?</b>
          <small className="mono">Prezzi</small>
        </Link>
      </div>
      <div className="mono-label lists-label">Le tue liste</div>
      <Tabs items={LISTE} label="Le tue liste" />
    </>
  )
}

/** In cima alle sezioni: Collezione (Carte / Blu-ray / Unici / Raccoglitori) e Scambi */
export function SectionNav({ section }: { section: 'collezione' | 'scambi' }) {
  const { pathname } = useLocation()
  if (section === 'scambi' && pathname !== '/liste') {
    // negli strumenti (Spedizioni, Bilancia, Mi conviene?) basta tornare a Scambi
    return (
      <nav className="section-nav back-nav" aria-label="Scambi">
        <Link to="/liste" className="back-crumb">
          <ChevronLeft />
          Scambi
        </Link>
      </nav>
    )
  }
  return (
    <nav className="section-nav" aria-label={section === 'scambi' ? 'Scambi' : 'Collezione'}>
      <div className="section-nav-title">{section === 'scambi' ? 'Scambi' : 'Collezione'}</div>
      {section === 'scambi' ? <ScambiHub /> : <Tabs items={COLLEZIONE} label="Collezione" />}
    </nav>
  )
}
