// Le funzioni dell'app, per trovarle cercando (es. "spedizioni", "backup", "tema scuro")
import {
  ArrowLeftRight,
  BarChart3,
  Brush,
  Camera,
  Clapperboard,
  Cloud,
  FileDown,
  FileSpreadsheet,
  Heart,
  History,
  Layers,
  Library,
  ListChecks,
  Moon,
  Package,
  Nfc,
  Radar,
  Scale,
  Store,
  Tags,
  Zap,
  type LucideIcon,
} from 'lucide-react'
import { parseQuery, scoreText } from './fuzzy'

export interface Place {
  label: string
  to: string
  Icon: LucideIcon
  hint: string
  words: string // parole con cui la si cerca
}

export const PLACES: Place[] = [
  { label: 'Carte', to: '/carte', Icon: Layers, hint: 'I set che collezioni', words: 'set pokemon magic collezione album' },
  { label: 'Blu-ray', to: '/bluray', Icon: Clapperboard, hint: 'Film, 4K e DVD', words: 'film dvd 4k videoteca' },
  { label: 'Pezzi unici', to: '/unici', Icon: Brush, hint: 'Sketch, alterazioni, custom, artist proof', words: 'sketch alterazioni custom artist proof ap sigillati unici' },
  { label: 'Raccoglitori', to: '/raccoglitori', Icon: Library, hint: 'Sfoglia e sistema le tasche', words: 'binder album pagine tasche cel' },
  { label: 'Mancolista', to: '/liste', Icon: ListChecks, hint: 'Le carte che ti mancano', words: 'mancanti cerco manca' },
  { label: 'Doppie', to: '/liste?tab=doppie', Icon: ArrowLeftRight, hint: 'Copie da scambiare o vendere', words: 'doppioni scambiabili vendere' },
  { label: 'Desideri', to: '/liste?tab=desideri', Icon: Heart, hint: 'Carte che vuoi, con il tuo prezzo', words: 'wishlist prezzo obiettivo' },
  { label: 'Spedizioni', to: '/spedizioni', Icon: Package, hint: 'Pacchi in arrivo e in partenza', words: 'pacchi tracking corriere' },
  { label: 'Bilancia degli scambi', to: '/bilancia', Icon: Scale, hint: 'Lo scambio è equo?', words: 'scambio equo bilancia' },
  { label: 'Mi conviene?', to: '/conviene', Icon: Tags, hint: 'Valuta un prezzo prima di comprare', words: 'affare prezzo comprare vinted' },
  { label: 'Etichette NFC', to: '/nfc', Icon: Nfc, hint: 'Appoggi il telefono e si apre il raccoglitore', words: 'nfc etichetta adesivo tag nfc tools raccoglitore scatola' },
  { label: 'Collezioni a tema', to: '/temi', Icon: Layers, hint: 'Tutti i Charizard, un illustratore…', words: 'tema temi tutti charizard eevee illustratore pokemon preferito' },
  { label: 'Lista per la fiera', to: '/fiera/lista', Icon: Store, hint: 'Cosa cercare con il tuo budget', words: 'fiera lista spesa budget comprare cercare' },
  { label: 'Vendi le doppie', to: '/vendi', Icon: Tags, hint: 'Prezzo consigliato e guadagno netto', words: 'vendere vendita prezzo cardmarket vinted ebay annuncio doppie' },
  { label: 'Oracolo', to: '/oracolo', Icon: Radar, hint: 'Compra adesso o aspetta? Previsioni dei prezzi', words: 'oracolo previsione prezzi aspetta compra vendi curva set' },
  { label: 'Statistiche', to: '/statistiche', Icon: BarChart3, hint: 'Valore nel tempo e carte in salita', words: 'grafico valore andamento salita' },
  { label: 'Riconosci dalla foto', to: '/riconosci', Icon: Camera, hint: 'Fotografa una carta', words: 'foto fotocamera scansiona' },
  { label: 'Modalità fiera', to: '/fiera', Icon: Store, hint: 'Al banco: ce l’ho? quanto vale?', words: 'fiera negozio banco' },
  { label: 'Inserimento rapido', to: '/rapido', Icon: Zap, hint: 'Scrivi i numeri e premi Invio', words: 'veloce rapido aggiungi' },
  { label: 'Importa da file', to: '/importa', Icon: FileSpreadsheet, hint: 'CSV, Excel, Cardmarket, Kyub', words: 'importa csv excel cardmarket kyub' },
  { label: 'Esporta e report', to: '/esporta', Icon: FileDown, hint: 'Excel, CSV, PDF per assicurazione', words: 'esporta pdf report assicurazione stampa' },
  { label: 'Illustratori', to: '/illustratori', Icon: Brush, hint: 'Cerca per artista', words: 'artista illustratore disegnatore' },
  { label: 'Copie di sicurezza', to: '/profilo#copie', Icon: History, hint: 'Ripristina la collezione', words: 'backup ripristina copia sicurezza' },
  { label: 'Sincronizzazione', to: '/profilo', Icon: Cloud, hint: 'Telefono e PC con Google Drive', words: 'drive google sincronizza pc' },
  { label: 'Aspetto', to: '/profilo', Icon: Moon, hint: 'Chiaro, Spazio o automatico', words: 'tema scuro chiaro spazio notte colori' },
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
