// Le funzioni dell'app, per trovarle cercando (es. "spedizioni", "backup", "tema scuro")
import { Eye, FlaskConical, BellRing,
  RefreshCw,
  MessageCircleQuestion,
  Send,
  ArrowLeftRight,
  BarChart3,
  Brush,
  Camera,
  Clapperboard,
  Cloud,
  FileDown,
  FileSpreadsheet,
  FolderPlus,
  Heart,
  History,
  Layers,
  Library,
  ListChecks,
  Moon,
  Package,
  Nfc,
  Lightbulb, Radar,
  Scale,
  Store,
  Tags,
  Zap,
  type LucideIcon,
  Swords,
  ScanSearch,
  Gavel,
  TrendingUp,
  CalendarCheck,
  Telescope,
  Gem, Receipt, Radio, Target, GraduationCap, Grid3x3, ChartNoAxesColumn, LayoutGrid } from 'lucide-react'
import { parseQuery, scoreText } from './fuzzy'

export type PlaceGroup = 'add' | 'coll' | 'buy' | 'sell' | 'value' | 'data'

export interface Place {
  group: PlaceGroup
  label: string
  to: string
  Icon: LucideIcon
  hint: string
  words: string // parole con cui la si cerca
}

export const PLACES: Place[] = [
  { group: 'coll', label: 'Carte', to: '/carte', Icon: Layers, hint: 'I set che collezioni', words: 'set pokemon magic collezione album' },
  { group: 'coll', label: 'Blu-ray', to: '/bluray', Icon: Clapperboard, hint: 'Film, 4K e DVD', words: 'film dvd 4k videoteca' },
  { group: 'coll', label: 'Pezzi unici', to: '/unici', Icon: Brush, hint: 'Sketch, alterazioni, custom, artist proof', words: 'sketch alterazioni custom artist proof ap sigillati unici' },
  { group: 'coll', label: 'Raccoglitori', to: '/raccoglitori', Icon: Library, hint: 'Sfoglia e sistema le tasche', words: 'binder album pagine tasche cel' },
  { group: 'buy', label: 'Mancolista', to: '/liste', Icon: ListChecks, hint: 'Le carte che ti mancano', words: 'mancanti cerco manca' },
  { group: 'sell', label: 'Doppie', to: '/liste?tab=doppie', Icon: ArrowLeftRight, hint: 'Copie da scambiare o vendere', words: 'doppioni scambiabili vendere' },
  { group: 'buy', label: 'Desideri', to: '/liste?tab=desideri', Icon: Heart, hint: 'Carte che vuoi, con il tuo prezzo', words: 'wishlist prezzo obiettivo' },
  { group: 'sell', label: 'Spedizioni', to: '/spedizioni', Icon: Package, hint: 'Pacchi in arrivo e in partenza', words: 'pacchi tracking corriere' },
  { group: 'sell', label: 'Bilancia degli scambi', to: '/bilancia', Icon: Scale, hint: 'Lo scambio è equo?', words: 'scambio equo bilancia' },
  { group: 'buy', label: 'Quanto offrire all’asta', to: '/asta', Icon: Gavel, hint: 'Il massimo da puntare per una carta', words: 'asta offerta puntare massimo ebay whatnot quanto offro' },
  { group: 'buy', label: 'Mi conviene?', to: '/conviene', Icon: Tags, hint: 'Valuta un prezzo prima di comprare', words: 'affare prezzo comprare vinted quanto offro rivendere massimo' },
  { group: 'coll', label: 'Etichette NFC', to: '/nfc', Icon: Nfc, hint: 'Appoggi il telefono e si apre il raccoglitore', words: 'nfc etichetta adesivo tag nfc tools raccoglitore scatola' },
  { group: 'coll', label: 'Collezioni a tema', to: '/temi', Icon: Layers, hint: 'Tutti i Charizard, un illustratore…', words: 'tema temi tutti charizard eevee illustratore pokemon preferito' },
  { group: 'buy', label: 'Lista per la fiera', to: '/fiera/lista', Icon: Store, hint: 'Cosa cercare con il tuo budget', words: 'fiera lista spesa budget comprare cercare' },
  { group: 'sell', label: 'Vendi le carte', to: '/vendi', Icon: Tags, hint: 'Annuncio, minimo, offerte e doppie', words: 'doppie offerta offrono lotto minimo gruppo vendere vendita prezzo cardmarket vinted ebay annuncio doppie' },
  { group: 'coll', label: 'Mazzi', to: '/mazzi', Icon: Swords, hint: 'Mazzi Pokémon e Magic che puoi fare con le tue carte', words: 'mazzo mazzi deck torneo limitless commander gioca costruire lista' },
  { group: 'value', label: 'Consigli', to: '/consigli', Icon: Lightbulb, hint: 'Cosa vendere, aspettare o comprare, e perché', words: 'consigli consiglio vendere comprare aspettare cosa conviene fare oracolo piano occasioni' },
  { group: 'value', label: 'Oracolo', to: '/oracolo', Icon: Radar, hint: 'Compra adesso o aspetta? Previsioni dei prezzi', words: 'oracolo previsione prezzi aspetta compra vendi curva set' },
  { group: 'value', label: 'Perché è cambiato il valore', to: '/perche-valore', Icon: ChartNoAxesColumn, hint: 'Carte nuove, mercato e le carte che si sono mosse', words: 'perché valore cambiato salito sceso variazione settimana mese' },
  { group: 'value', label: 'Controlla i prezzi', to: '/prezzi', Icon: Eye, hint: 'Le 10 carte in cui un errore pesa di più', words: 'prezzi controlla visto cardmarket sbagliato stima vero annuncio imparato' },
  { group: 'value', label: 'Il tuo allenatore', to: '/allenatore', Icon: GraduationCap, hint: 'Le abitudini che ti costano, e cosa fare', words: 'allenatore consigli errori abitudini paghi troppo vendi presto' },
  { group: 'value', label: 'Le tue regole', to: '/regole', Icon: BellRing, hint: 'Avvisi fatti da te: scegli tu quando', words: 'regole regola avviso avvisami notifica scende sale prezzo telegram' },
  { group: 'value', label: 'Prova una strategia', to: '/strategie', Icon: FlaskConical, hint: 'Un modo di comprare, provato sui prezzi veri', words: 'strategia prova passato backtest comprare uscita set quando vendere illustration rare conviene aspettare' },
  { group: 'value', label: 'Obiettivi', to: '/obiettivi', Icon: Target, hint: 'Un traguardo e un piano mese per mese', words: 'obiettivo traguardo completare set piano budget mesi risparmio' },
  { group: 'value', label: 'Radar dell’hype', to: '/hype', Icon: Radio, hint: 'I Pokémon di cui si parla di più adesso', words: 'hype radar moda notizie wikipedia salita tendenza' },
  { group: 'value', label: 'I tuoi acquisti', to: '/acquisti', Icon: Receipt, hint: 'Paghi sopra o sotto il mercato, e dove', words: 'pagella acquisti comprato pagato fiera spesa affari' },
  { group: 'value', label: 'Statistiche', to: '/statistiche', Icon: BarChart3, hint: 'Valore nel tempo e carte in salita', words: 'grafico valore andamento salita' },
  { group: 'value', label: 'Investimenti', to: '/investimenti', Icon: TrendingUp, hint: 'Quanto valgono e quanto guadagni', words: 'investire investimento guadagno rivendere budget obiettivo' },
  { group: 'data', label: 'Widget', to: '/widget', Icon: LayoutGrid, hint: 'Valore, avvisi e pulsanti sulla Home di Android', words: 'widget home schermata android icona pulsanti valore' },
  { group: 'data', label: 'Telegram', to: '/telegram', Icon: Send, hint: 'Il tuo bot: foto, domande e avvisi in chat', words: 'telegram bot chat foto domande avvisi messaggi' },
  { group: 'value', label: 'Chiedi alla collezione', to: '/chiedi', Icon: MessageCircleQuestion, hint: 'Fai una domanda: quanto vale, cosa manca, le più care', words: 'chiedi domanda domande quanto vale manca mancano più care quante' },
  { group: 'value', label: 'Futuro della collezione', to: '/futuro', Icon: Telescope, hint: 'Quanto potrebbe valere tra 3, 6 o 12 mesi', words: 'futuro previsione valore mesi crescita' },
  { group: 'value', label: 'Piano del mese', to: '/piano', Icon: CalendarCheck, hint: 'Cosa vendere, comprare e tenere questo mese', words: 'piano mese consiglio vendere comprare budget' },
  { group: 'value', label: 'Occasioni', to: '/investimenti/occasioni', Icon: TrendingUp, hint: 'Carte e sigillati da comprare con il budget', words: 'occasioni affari comprare budget sigillati' },
  { group: 'coll', label: 'Sigillati', to: '/sigillati', Icon: Gem, hint: 'Buste, box, display, con il prezzo e i desideri', words: 'sigillati buste box display etb tin bundle' },
  { group: 'add', label: 'Riconosci dalla foto', to: '/riconosci', Icon: Camera, hint: 'Fotografa una carta', words: 'foto fotocamera scansiona' },
  { group: 'buy', label: 'Valuta un blocco', to: '/blocco', Icon: Grid3x3, hint: 'Fotografa un raccoglitore: quanto vale e quanto offrire', words: 'blocco raccoglitore lotto scatola collezione intera offerta pagina' },
  { group: 'buy', label: 'Modalità fiera', to: '/fiera', Icon: Store, hint: 'Al banco: ce l’ho? quanto vale?', words: 'fiera negozio banco' },
  { group: 'add', label: 'Inserimento rapido', to: '/rapido', Icon: Zap, hint: 'Scrivi i numeri e premi Invio', words: 'veloce rapido aggiungi' },
  { group: 'add', label: 'Crea un tuo set', to: '/nuovo-set', Icon: FolderPlus, hint: 'Carte fatte da te o serie non catalogate', words: 'nuovo set personale custom crea serie mio' },
  { group: 'add', label: 'Importa da file', to: '/importa', Icon: FileSpreadsheet, hint: 'CSV, Excel, Cardmarket, Kyub', words: 'importa csv excel cardmarket kyub' },
  { group: 'data', label: 'Esporta e report', to: '/esporta', Icon: FileDown, hint: 'Excel, CSV, PDF per assicurazione', words: 'esporta pdf report assicurazione stampa' },
  { group: 'coll', label: 'Illustratori', to: '/illustratori', Icon: Brush, hint: 'Cerca per artista', words: 'artista illustratore disegnatore' },
  { group: 'data', label: 'Riconoscimento', to: '/riconoscimento', Icon: ScanSearch, hint: 'Riconoscimento nuovo e foto imparate', words: 'riconoscimento foto modello imparate impronte disegno scarica' },
  { group: 'data', label: 'Copie di sicurezza', to: '/profilo#copie', Icon: History, hint: 'Ripristina la collezione', words: 'backup ripristina copia sicurezza' },
  { group: 'data', label: 'Dati automatici', to: '/profilo#dati', Icon: RefreshCw, hint: 'Di quando sono prezzi, Oracolo e affari', words: 'dati aggiornati fermi vecchi prezzi notte automatici aggiornamento' },
  { group: 'data', label: 'Sincronizzazione', to: '/profilo', Icon: Cloud, hint: 'Telefono e PC con Google Drive', words: 'drive google sincronizza pc' },
  { group: 'data', label: 'Aspetto', to: '/profilo', Icon: Moon, hint: 'Chiaro, Spazio o automatico', words: 'tema scuro chiaro spazio notte colori' },
]

export const PLACE_GROUPS: { id: PlaceGroup; label: string }[] = [
  { id: 'add', label: 'Aggiungere carte' },
  { id: 'coll', label: 'La collezione' },
  { id: 'buy', label: 'Comprare' },
  { id: 'sell', label: 'Vendere e scambiare' },
  { id: 'value', label: 'Valore e investimenti' },
  { id: 'data', label: 'Dati e app' },
]

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')

export function findPlaces(q: string, max = 6): Place[] {
  if (norm(q.trim()).length < 2) return []
  // anche con un errore di battitura ("spedizini", "statistice")
  const pq = parseQuery(q)
  return PLACES.map((p) => ({ p, s: Math.max(scoreText(pq, p.label) * 1.2, scoreText(pq, `${p.label} ${p.words} ${p.hint}`)) }))
    .filter((r) => r.s > 0)
    .sort((a, b) => b.s - a.s)
    .map((r) => r.p)
    .slice(0, max)
}

/** In quale scheda sta ogni gruppo (lo diciamo nei risultati della ricerca) */
export const TAB_OF: Record<PlaceGroup, string> = { add: 'tasto +', coll: 'Collezione', buy: 'Mercato', sell: 'Mercato', value: 'Valore', data: 'Profilo, in alto a destra' }

/** «Cosa vuoi fare?»: le situazioni più comuni, ognuna porta dritta alla pagina giusta */
export const INTENTS: { label: string; to: string; Icon: LucideIcon }[] = [
  { label: 'Sono in fiera', to: '/fiera', Icon: Store },
  { label: 'Vendo delle carte', to: '/vendi', Icon: Tags },
  { label: 'Preparo un torneo', to: '/mazzi', Icon: Swords },
  { label: 'Ho aperto delle buste', to: '/rapido', Icon: Zap },
  { label: 'Cosa mi conviene fare?', to: '/consigli', Icon: Lightbulb },
  { label: 'Sistemo i raccoglitori', to: '/raccoglitori', Icon: Library },
  { label: 'Salvo i dati', to: '/profilo#copie', Icon: History },
]

const RECENT_KEY = 'funzioni-recenti'
const pathOf = (to: string) => to.split(/[?#]/)[0]

/** Segna che hai aperto una funzione (per «Usate di recente» nella ricerca) */
export function rememberPlace(pathname: string) {
  if (pathname === '/' || pathname === '/profilo' || pathname === '/carte') return
  const p = PLACES.find((x) => pathOf(x.to) === pathname)
  if (!p) return
  try {
    const list: string[] = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]')
    localStorage.setItem(RECENT_KEY, JSON.stringify([p.label, ...list.filter((l) => l !== p.label)].slice(0, 4)))
  } catch {
    // spazio pieno o modalità privata: pazienza
  }
}

export function recentPlaces(max = 3): Place[] {
  try {
    const list: string[] = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]')
    return list.map((l) => PLACES.find((p) => p.label === l)).filter(Boolean).slice(0, max) as Place[]
  } catch {
    return []
  }
}
