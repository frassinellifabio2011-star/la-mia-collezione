import { Brush, Clapperboard, Layers, Library, ListChecks, Settings2, WifiOff } from 'lucide-react'
import { lazy, Suspense, useEffect, useState, type ComponentType, type CSSProperties } from 'react'
import { HashRouter, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { BrandMark, ToastHost } from './components/common'
import { ErrorBoundary } from './components/ErrorBoundary'
import { applyUpdateIfReady, isChunkError, reloadOnce } from './lib/update'
import { SidebarBottom, SidebarTop } from './components/Sidebar'
import { useOnline } from './lib/install'
import { LOCATIONS_LIST_ID, useLocations } from './lib/locations'
import { Home } from './pages/Home'

// le schermate meno usate si scaricano solo quando servono: l'app si apre prima.
// Se il file di una schermata non si trova (succede dopo un aggiornamento), ricarichiamo
// l'app una volta invece di lasciare lo schermo vuoto.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function page(load: () => Promise<{ default: ComponentType<any> }>) {
  return lazy(() =>
    load().catch((e) => {
      if (isChunkError(e) && reloadOnce()) return new Promise<never>(() => {}) // la pagina si sta ricaricando
      throw e
    }),
  )
}
const Explore = page(() => import('./pages/Explore').then((m) => ({ default: m.Explore })))
const SetPage = page(() => import('./pages/SetPage').then((m) => ({ default: m.SetPage })))
const SearchPage = page(() => import('./pages/SearchPage').then((m) => ({ default: m.SearchPage })))
const Uniques = page(() => import('./pages/Uniques').then((m) => ({ default: m.Uniques })))
const UniqueForm = page(() => import('./pages/UniqueForm').then((m) => ({ default: m.UniqueForm })))
const Lists = page(() => import('./pages/Lists').then((m) => ({ default: m.Lists })))
const NewSet = page(() => import('./pages/NewSet').then((m) => ({ default: m.NewSet })))
const Movies = page(() => import('./pages/Movies').then((m) => ({ default: m.Movies })))
const MovieForm = page(() => import('./pages/MovieForm').then((m) => ({ default: m.MovieForm })))
const Shipments = page(() => import('./pages/Shipments').then((m) => ({ default: m.Shipments })))
const ShipmentForm = page(() => import('./pages/ShipmentForm').then((m) => ({ default: m.ShipmentForm })))
const DealPage = page(() => import('./pages/DealPage').then((m) => ({ default: m.DealPage })))
const ImportPage = page(() => import('./pages/ImportPage').then((m) => ({ default: m.ImportPage })))
const RecognizePage = page(() => import('./pages/RecognizePage').then((m) => ({ default: m.RecognizePage })))
const StatsPage = page(() => import('./pages/StatsPage').then((m) => ({ default: m.StatsPage })))
const Settings = page(() => import('./pages/Settings').then((m) => ({ default: m.Settings })))

const NAV = [
  { to: '/', label: 'Collezione', Icon: Library, match: (p: string) => p === '/' || p.startsWith('/statistiche') },
  {
    to: '/esplora/pokemon',
    label: 'Carte',
    Icon: Layers,
    match: (p: string) => /^\/(esplora|set|nuovo-set|cerca|riconosci)/.test(p),
  },
  { to: '/bluray', label: 'Blu-ray', Icon: Clapperboard, match: (p: string) => p.startsWith('/bluray') },
  { to: '/unici', label: 'Unici', Icon: Brush, match: (p: string) => p.startsWith('/unici') },
  { to: '/liste', label: 'Liste', Icon: ListChecks, match: (p: string) => p.startsWith('/liste') },
  { to: '/altro', label: 'Altro', Icon: Settings2, match: (p: string) => /^\/(altro|spedizioni|conviene|importa)/.test(p) },
]

/** Scorciatoie da tastiera (PC): "/" o Ctrl+K per cercare */
function useShortcuts() {
  const navigate = useNavigate()
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      const typing = t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        navigate('/cerca')
      } else if (e.key === '/' && !typing && !document.body.classList.contains('sheet-open')) {
        e.preventDefault()
        navigate('/cerca')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [navigate])
}

/** true su schermi larghi (PC): lì la navigazione diventa una barra laterale */
function useWide(query = '(min-width: 1000px)') {
  const [wide, setWide] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const mq = window.matchMedia(query)
    const fn = () => setWide(mq.matches)
    mq.addEventListener('change', fn)
    return () => mq.removeEventListener('change', fn)
  }, [query])
  return wide
}

function Shell() {
  const location = useLocation()
  const online = useOnline()
  useShortcuts()
  const wide = useWide()
  // nuova versione pronta? la carichiamo al cambio di pagina, così non resta mai a metà
  useEffect(() => {
    applyUpdateIfReady()
  }, [location.pathname])
  const active = Math.max(0, NAV.findIndex((n) => n.match(location.pathname)))
  const navStyle = { '--items': NAV.length, '--active': active } as CSSProperties

  return (
    <div className="app">
      <nav className="bottom-nav" style={navStyle} aria-label="Navigazione principale">
        <div className="rail-brand" aria-hidden="true">
          <BrandMark />
        </div>
        {wide && <SidebarTop />}
        <div className="nav-items">
          <span className="nav-pill" />
          {NAV.map(({ to, label, Icon }, i) => (
            <NavLink
              key={to}
              to={to}
              className={`nav-item ${i === active ? 'active' : ''}`}
              aria-current={i === active ? 'page' : undefined}
            >
              <Icon strokeWidth={i === active ? 2.3 : 1.8} />
              <span>{label}</span>
            </NavLink>
          ))}
        </div>
        {wide && <SidebarBottom />}
      </nav>
      <main>
        {!online && (
          <div className="offline-banner" role="status">
            <WifiOff />
            Sei offline: vedi i dati salvati, prezzi e nuovi set torneranno con la connessione.
          </div>
        )}
        {/* la chiave fa ripartire l'animazione d'ingresso a ogni cambio di schermata */}
        <div className="route" key={location.pathname}>
          <ErrorBoundary key={location.pathname}>
          <Suspense
            fallback={
              <div className="page-pad route-loading" aria-busy="true">
                <span className="route-spinner" />
              </div>
            }
          >
            <Routes location={location}>
              <Route path="/" element={<Home />} />
              <Route path="/esplora/:game" element={<Explore />} />
              <Route path="/set/:key" element={<SetPage />} />
              <Route path="/cerca" element={<SearchPage />} />
              <Route path="/unici" element={<Uniques />} />
              <Route path="/unici/nuovo" element={<UniqueForm />} />
              <Route path="/unici/:key" element={<UniqueForm />} />
              <Route path="/liste" element={<Lists />} />
              <Route path="/nuovo-set" element={<NewSet />} />
              <Route path="/altro" element={<Settings />} />
              <Route path="/statistiche" element={<StatsPage />} />
              <Route path="/bluray" element={<Movies />} />
              <Route path="/bluray/nuovo" element={<MovieForm />} />
              <Route path="/bluray/:key" element={<MovieForm />} />
              <Route path="/spedizioni" element={<Shipments />} />
              <Route path="/spedizioni/nuova" element={<ShipmentForm />} />
              <Route path="/spedizioni/:key" element={<ShipmentForm />} />
              <Route path="/conviene" element={<DealPage />} />
              <Route path="/importa" element={<ImportPage />} />
              <Route path="/riconosci" element={<RecognizePage />} />
              <Route path="*" element={<Home />} />
            </Routes>
          </Suspense>
          </ErrorBoundary>
        </div>
      </main>
      <ToastHost />
      <LocationsDatalist />
    </div>
  )
}

function LocationsDatalist() {
  const locs = useLocations()
  return (
    <datalist id={LOCATIONS_LIST_ID}>
      {locs.map((l) => (
        <option key={l} value={l} />
      ))}
    </datalist>
  )
}

export default function App() {
  return (
    <HashRouter>
      <Shell />
    </HashRouter>
  )
}
