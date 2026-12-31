import { Store, House, Library, Plus, TrendingUp, WifiOff } from 'lucide-react'
import { Suspense, useEffect, useState, type CSSProperties } from 'react'
import { HashRouter, Navigate, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { BrandMark, ToastHost, useWide } from './components/common'
import { ErrorBoundary } from './components/ErrorBoundary'
import { applyUpdateIfReady } from './lib/update'
import { lazyPart, whenIdle } from './lib/lazyPart'
import { SidebarBottom, SidebarTop } from './components/Sidebar'
import { useOnline } from './lib/install'
import { LOCATIONS_LIST_ID, useLocations } from './lib/locations'
import { Home } from './pages/Home'
import { db } from './db'

// le schermate si scaricano solo quando servono: l'app si apre prima
const page = lazyPart
const loadAdd = () => import('./components/AddSheet').then((m) => ({ default: m.AddSheet }))
const loadAsk = () => import('./components/Ask').then((m) => ({ default: m.AskHost }))
const AddSheet = lazyPart(loadAdd)
const AskHost = lazyPart(loadAsk)
whenIdle(loadAdd)
const BindersPage = page(() => import('./pages/BindersPage').then((m) => ({ default: m.BindersPage })))
const ArtistPage = page(() => import('./pages/ArtistPage').then((m) => ({ default: m.ArtistPage })))
const TradePage = page(() => import('./pages/TradePage').then((m) => ({ default: m.TradePage })))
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
const MarkSoldPage = page(() => import('./pages/SoldPages').then((m) => ({ default: m.MarkSoldPage })))
const SoldPage = page(() => import('./pages/SoldPages').then((m) => ({ default: m.SoldPage })))
const DealPage = page(() => import('./pages/DealPage').then((m) => ({ default: m.DealPage })))
const ImportPage = page(() => import('./pages/ImportPage').then((m) => ({ default: m.ImportPage })))
const RecognizePage = page(() => import('./pages/RecognizePage').then((m) => ({ default: m.RecognizePage })))
const RecognizeSettingsPage = page(() => import('./pages/RecognizeSettingsPage').then((m) => ({ default: m.RecognizeSettingsPage })))
const ValueWhyPage = page(() => import('./pages/ValueWhyPage').then((m) => ({ default: m.ValueWhyPage })))
const PriceCheckPage = page(() => import('./pages/PriceCheckPage').then((m) => ({ default: m.PriceCheckPage })))
const PriceLearnPage = page(() => import('./pages/PriceCheckPage').then((m) => ({ default: m.PriceLearnPage })))
const SellPickPage = page(() => import('./pages/SellGroupPages').then((m) => ({ default: m.SellPickPage })))
const SellGroupPage = page(() => import('./pages/SellGroupPages').then((m) => ({ default: m.SellGroupPage })))
const SellAdPage = page(() => import('./pages/SellGroupPages').then((m) => ({ default: m.SellAdPage })))
const SellOfferPage = page(() => import('./pages/SellGroupPages').then((m) => ({ default: m.SellOfferPage })))
const BlockPage = page(() => import('./pages/BlockPage').then((m) => ({ default: m.BlockPage })))
const CoachPage = page(() => import('./pages/CoachPage').then((m) => ({ default: m.CoachPage })))
const RulesPage = page(() => import('./pages/RulesPage').then((m) => ({ default: m.RulesPage })))
const StrategyPage = page(() => import('./pages/StrategyPage').then((m) => ({ default: m.StrategyPage })))
const GoalsPage = page(() => import('./pages/GoalsPage').then((m) => ({ default: m.GoalsPage })))
const HypePage = page(() => import('./pages/HypePage').then((m) => ({ default: m.HypePage })))
const AuctionPage = page(() => import('./pages/AuctionPage').then((m) => ({ default: m.AuctionPage })))
const PurchasesPage = page(() => import('./pages/PurchasesPage').then((m) => ({ default: m.PurchasesPage })))
const StatsPage = page(() => import('./pages/StatsPage').then((m) => ({ default: m.StatsPage })))
const NfcPage = page(() => import('./pages/NfcPage').then((m) => ({ default: m.NfcPage })))
const ThemesPage = page(() => import('./pages/ThemesPage').then((m) => ({ default: m.ThemesPage })))
const FairListPage = page(() => import('./pages/FairListPage').then((m) => ({ default: m.FairListPage })))
const SellPage = page(() => import('./pages/SellPage').then((m) => ({ default: m.SellPage })))
const DecksPage = page(() => import('./pages/DecksPage').then((m) => ({ default: m.DecksPage })))
const DeckPage = page(() => import('./pages/DeckPage').then((m) => ({ default: m.DeckPage })))
const InvestPage = page(() => import('./pages/InvestPage').then((m) => ({ default: m.InvestPage })))
const InvestDealsPage = page(() => import('./pages/InvestDealsPage').then((m) => ({ default: m.InvestDealsPage })))
const SealedPage = page(() => import('./pages/Sealed').then((m) => ({ default: m.SealedPage })))
const SealedNewPage = page(() => import('./pages/Sealed').then((m) => ({ default: m.SealedNewPage })))
const BuyNowPage = page(() => import('./pages/BuyNowPage').then((m) => ({ default: m.BuyNowPage })))
const MyDeckPage = page(() => import('./pages/MyDeckPage').then((m) => ({ default: m.MyDeckPage })))
const DeckSheetPage = page(() => import('./pages/MyDeckPage').then((m) => ({ default: m.DeckSheetPage })))
const BoxPage = page(() => import('./pages/BoxPage').then((m) => ({ default: m.BoxPage })))
const CameoPage = page(() => import('./pages/CameoPage').then((m) => ({ default: m.CameoPage })))
const AdvicePage = page(() => import('./pages/AdvicePage').then((m) => ({ default: m.AdvicePage })))
const OraclePage = page(() => import('./pages/OraclePage').then((m) => ({ default: m.OraclePage })))
const MyCards = page(() => import('./pages/MyCards').then((m) => ({ default: m.MyCards })))
const FairPage = page(() => import('./pages/FairPage').then((m) => ({ default: m.FairPage })))
const ExportPage = page(() => import('./pages/ExportPage').then((m) => ({ default: m.ExportPage })))
const ReportPage = page(() => import('./pages/ReportPage').then((m) => ({ default: m.ReportPage })))
const BulkPhotosPage = page(() => import('./pages/BulkPhotosPage').then((m) => ({ default: m.BulkPhotosPage })))
const KyubImportPage = page(() => import('./pages/KyubImportPage').then((m) => ({ default: m.KyubImportPage })))
const CollectionHub = page(() => import('./pages/Hubs').then((m) => ({ default: m.CollectionHub })))
const TradeHub = page(() => import('./pages/Hubs').then((m) => ({ default: m.TradeHub })))
const ValuePage = page(() => import('./pages/ValuePage').then((m) => ({ default: m.ValuePage })))
const FuturePage = page(() => import('./pages/FuturePage').then((m) => ({ default: m.FuturePage })))
const TelegramPage = page(() => import('./pages/TelegramPage').then((m) => ({ default: m.TelegramPage })))
const WidgetPage = page(() => import('./pages/WidgetPage').then((m) => ({ default: m.WidgetPage })))
const AskPage = page(() => import('./pages/AskPage').then((m) => ({ default: m.AskPage })))
const PlanPage = page(() => import('./pages/PlanPage').then((m) => ({ default: m.PlanPage })))
const Settings = page(() => import('./pages/Settings').then((m) => ({ default: m.Settings })))

// Navigazione per attività: Home · Collezione · ＋ · Mercato · Valore (ogni funzione sta in una scheda sola).
// Il profilo (impostazioni, copie, aspetto) è il pulsante rotondo in alto a destra delle pagine principali.
type NavItem = { to: string; label: string; Icon: typeof House; match: (p: string) => boolean; add?: boolean }
const NAV: NavItem[] = [
  { to: '/', label: 'Oggi', Icon: House, match: (p) => p === '/' },
  {
    to: '/collezione',
    label: 'Collezione',
    Icon: Library,
    match: (p) => /^\/(collezione|carte|esplora|set|nuovo-set|cerca|riconosci|importa|bluray|unici|sigillati|raccoglitori|illustratori|temi|mazz|nfc|scatola|compare|rapido)/.test(p),
  },
  { to: '#aggiungi', label: 'Aggiungi', Icon: Plus, match: () => false, add: true },
  { to: '/scambi', label: 'Mercato', Icon: Store, match: (p) => /^\/(scambi|liste|spedizioni|conviene|asta|blocco|bilancia|fiera|vendi)/.test(p) },
  { to: '/valore', label: 'Valore', Icon: TrendingUp, match: (p) => /^\/(valore|consigli|futuro|piano|statistiche|oracolo|investimenti|chiedi|perche-valore|prezzi|allenatore|obiettivi|regole|strategie|acquisti|hype)/.test(p) },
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

/** Aperta da un'etichetta NFC (…?nfc=id): conta l'uso e toglie il segno dall'indirizzo */
function useNfcCount() {
  const location = useLocation()
  const navigate = useNavigate()
  useEffect(() => {
    const p = new URLSearchParams(location.search)
    const id = p.get('nfc')
    if (!id) return
    p.delete('nfc')
    void import('./lib/nfc').then((m) => m.countUse(id))
    const rest = p.toString()
    navigate(location.pathname + (rest ? `?${rest}` : ''), { replace: true })
  }, [location.search]) // eslint-disable-line react-hooks/exhaustive-deps
}

function Shell() {
  const location = useLocation()
  const online = useOnline()
  useShortcuts()
  useNfcCount()
  const wide = useWide()
  // nuova versione pronta? la carichiamo al cambio di pagina, così non resta mai a metà
  useEffect(() => {
    applyUpdateIfReady()
    const path = location.pathname
    const search = location.search
    import('./lib/places').then((m) => m.rememberPlace(path)).catch(() => undefined)
    import('./lib/menu').then((m) => m.countOpen(path, search)).catch(() => undefined)
  }, [location.pathname]) // eslint-disable-line react-hooks/exhaustive-deps
  const [adding, setAdding] = useState(false)
  const activeIdx = NAV.findIndex((n) => n.match(location.pathname))
  const active = activeIdx < 0 ? 0 : activeIdx
  // sul PC il pulsante Aggiungi sta in cima: la pillola delle voci prima di lui scende di una riga
  const navStyle = {
    '--items': NAV.length,
    '--active': active,
    // sul PC "Aggiungi" sta in fondo alla barra (non tra le voci): la pillola salta solo la sua casella
    '--pillpos': wide ? (active < 2 ? active : active - 1) : active < 2 ? active + 1 : active,
    '--pill': activeIdx < 0 ? 0 : 1,
  } as CSSProperties

  return (
    <div className="app">
      <nav className="bottom-nav" style={navStyle} aria-label="Navigazione principale">
        <div className="rail-brand" aria-hidden="true">
          <BrandMark />
        </div>
        {wide && <SidebarTop />}
        <div className="nav-items">
          <span className="nav-pill" />
          {NAV.map(({ to, label, Icon, add }, i) =>
            add ? (
              <button key={to} className="nav-item nav-add" onClick={() => setAdding(true)} aria-label="Aggiungi">
                <span className="nav-add-btn">
                  <Icon strokeWidth={2.4} />
                </span>
                <span className="nav-add-label">{label}</span>
              </button>
            ) : (
              <NavLink
                key={to}
                to={to}
                className={`nav-item ${i === activeIdx ? 'active' : ''}`}
                aria-current={i === activeIdx ? 'page' : undefined}
              >
                <Icon strokeWidth={i === activeIdx ? 2.3 : 1.8} />
                <span>{label}</span>
              </NavLink>
            ),
          )}
        </div>
        {wide && <SidebarBottom onAdd={() => setAdding(true)} />}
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
              <Route path="/rapido" element={<QuickStart />} />
              <Route path="/esplora/:game" element={<Explore />} />
              <Route path="/set/:key" element={<SetPage />} />
              <Route path="/set/:key/foto" element={<BulkPhotosPage />} />
              <Route path="/importa/kyub" element={<KyubImportPage />} />
              <Route path="/cerca" element={<SearchPage />} />
              <Route path="/unici" element={<Uniques />} />
              <Route path="/unici/nuovo" element={<UniqueForm />} />
              <Route path="/unici/:key" element={<UniqueForm />} />
              <Route path="/liste" element={<Lists />} />
              <Route path="/nuovo-set" element={<NewSet />} />
              <Route path="/collezione" element={<CollectionHub />} />
              <Route path="/carte" element={<MyCards />} />
              <Route path="/scambi" element={<TradeHub />} />
              <Route path="/profilo" element={<Settings />} />
              <Route path="/altro" element={<Navigate to="/cerca" replace />} />
              <Route path="/fiera" element={<FairPage />} />
              <Route path="/esporta" element={<ExportPage />} />
              <Route path="/report" element={<ReportPage />} />
              <Route path="/valore" element={<ValuePage />} />
              <Route path="/futuro" element={<FuturePage />} />
              <Route path="/chiedi" element={<AskPage />} />
              <Route path="/telegram" element={<TelegramPage />} />
              <Route path="/widget" element={<WidgetPage />} />
              <Route path="/piano" element={<PlanPage />} />
              <Route path="/statistiche" element={<StatsPage />} />
              <Route path="/acquisti" element={<PurchasesPage />} />
              <Route path="/hype" element={<HypePage />} />
              <Route path="/allenatore" element={<CoachPage />} />
              <Route path="/blocco" element={<BlockPage />} />
              <Route path="/prezzi" element={<PriceCheckPage />} />
              <Route path="/prezzi/imparato" element={<PriceLearnPage />} />
              <Route path="/perche-valore" element={<ValueWhyPage />} />
              <Route path="/regole" element={<RulesPage />} />
              <Route path="/regole/:id" element={<RulesPage />} />
              <Route path="/strategie" element={<StrategyPage />} />
              <Route path="/strategie/:id" element={<StrategyPage />} />
              <Route path="/obiettivi" element={<GoalsPage />} />
              <Route path="/obiettivi/:id" element={<GoalsPage />} />
              <Route path="/asta" element={<AuctionPage />} />
              <Route path="/consigli" element={<AdvicePage />} />
              <Route path="/oracolo" element={<OraclePage />} />
              <Route path="/oracolo/compra" element={<BuyNowPage />} />
              <Route path="/investimenti" element={<InvestPage />} />
              <Route path="/investimenti/occasioni" element={<InvestDealsPage />} />
              <Route path="/sigillati" element={<SealedPage />} />
              <Route path="/sigillati/nuovo" element={<SealedNewPage />} />
              <Route path="/compare/:dex" element={<CameoPage />} />
              <Route path="/mazzi" element={<DecksPage />} />
              <Route path="/mazzi/:game/:id" element={<DeckPage />} />
              <Route path="/mazzo/:id" element={<MyDeckPage />} />
              <Route path="/mazzo/:id/foglio" element={<DeckSheetPage />} />
              <Route path="/vendi" element={<SellPage />} />
              <Route path="/vendi/nuovo" element={<SellPickPage />} />
              <Route path="/vendi/gruppo/:id" element={<SellGroupPage />} />
              <Route path="/vendi/gruppo/:id/annuncio" element={<SellAdPage />} />
              <Route path="/vendi/gruppo/:id/offerta" element={<SellOfferPage />} />
              <Route path="/vendi/gruppo/:id/venduta" element={<MarkSoldPage />} />
              <Route path="/vendi/venduta/:id" element={<SoldPage />} />
              <Route path="/fiera/lista" element={<FairListPage />} />
              <Route path="/temi" element={<ThemesPage />} />
              <Route path="/nfc" element={<NfcPage />} />
              <Route path="/scatola/:name" element={<BoxPage />} />
              <Route path="/temi/:id" element={<ThemesPage />} />
              <Route path="/bluray" element={<Movies />} />
              <Route path="/bluray/nuovo" element={<MovieForm />} />
              <Route path="/bluray/:key" element={<MovieForm />} />
              <Route path="/spedizioni" element={<Shipments />} />
              <Route path="/spedizioni/nuova" element={<ShipmentForm />} />
              <Route path="/spedizioni/:key" element={<ShipmentForm />} />
              <Route path="/conviene" element={<DealPage />} />
              <Route path="/bilancia" element={<TradePage />} />
              <Route path="/raccoglitori" element={<BindersPage />} />
              <Route path="/illustratori" element={<ArtistPage />} />
              <Route path="/importa" element={<ImportPage />} />
              <Route path="/riconosci" element={<RecognizePage />} />
              <Route path="/riconoscimento" element={<RecognizeSettingsPage />} />
              <Route path="*" element={<Home />} />
            </Routes>
          </Suspense>
          </ErrorBoundary>
        </div>
      </main>
      <Suspense fallback={null}>{adding && <AddSheet onClose={() => setAdding(false)} />}</Suspense>
      <ToastHost />
      <Suspense fallback={null}>
        <AskHost />
      </Suspense>
      <LocationsDatalist />
    </div>
  )
}

/** Scorciatoia "Inserimento rapido": apre l'ultimo set a cui hai aggiunto carte */
function QuickStart() {
  const navigate = useNavigate()
  useEffect(() => {
    db.owned
      .toArray()
      .then((all) => all.filter((o) => o.total > 0).sort((a, b) => b.updatedAt - a.updatedAt)[0])
      .then((o) => navigate(o ? `/set/${encodeURIComponent(o.setKey)}?rapido=1` : '/carte', { replace: true }))
  }, [navigate])
  return <div className="page-pad" />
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
