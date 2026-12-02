import { useLiveQuery } from 'dexie-react-hooks'
import { ArrowLeftRight, Radar, Brush, Camera, Clapperboard, FileSpreadsheet, Heart, Layers, Library, ListChecks, Package, Scale, Tags, BarChart3 } from 'lucide-react'
import { db } from '../db'
import { Hub } from '../components/Hub'
import { isDone } from '../lib/shipments'
import { useWishlist } from '../lib/wishlist'

// i numeri si mostrano solo se c'è qualcosa: uno zero grande non dice niente
const n = (v?: number) => (v ? v.toLocaleString('it-IT') : undefined)

/** Collezione: Carte, Blu-ray, Pezzi unici, Raccoglitori */
export function CollectionHub() {
  const c = useLiveQuery(async () => {
    const owned = await db.owned.toArray()
    return {
      copies: owned.reduce((a, o) => a + o.total, 0),
      sets: new Set(owned.filter((o) => o.total > 0).map((o) => o.setKey)).size,
      movies: await db.movies.count(),
      uniques: await db.uniques.count(),
      binders: await db.binders.count(),
    }
  })
  return (
    <Hub
      title="Collezione"
      tiles={[
        { to: '/carte', label: 'Carte', Icon: Layers, count: n(c?.copies), sub: c?.sets ? `${n(c.sets)} ${c.sets === 1 ? 'set' : 'set'}` : 'inizia da un set' },
        { to: '/bluray', label: 'Blu-ray', Icon: Clapperboard, count: n(c?.movies), sub: 'film, 4K e DVD' },
        { to: '/unici', label: 'Pezzi unici', Icon: Brush, count: n(c?.uniques), sub: 'sketch, custom, artist proof' },
        { to: '/raccoglitori', label: 'Raccoglitori', Icon: Library, count: n(c?.binders), sub: 'sfoglia le tasche' },
      ]}
      extra={[
        { to: '/statistiche', label: 'Statistiche e carte in salita', Icon: BarChart3 },
        { to: '/temi', label: 'Collezioni a tema: tutti i Charizard…', Icon: Layers },
        { to: '/oracolo', label: 'Oracolo: compra adesso o aspetta?', Icon: Radar },
        { to: '/riconosci', label: 'Riconosci una carta dalla foto', Icon: Camera },
        { to: '/importa', label: 'Importa da file (CSV, Excel, Kyub)', Icon: FileSpreadsheet },
      ]}
    />
  )
}

/** Scambi: le tre liste e i tre strumenti, tutti allo stesso livello */
export function TradeHub() {
  const wishes = useWishlist()
  const c = useLiveQuery(async () => {
    const owned = await db.owned.toArray()
    const ships = await db.shipments.toArray()
    return {
      spare: owned.reduce((a, o) => a + Math.max(0, o.total - 1), 0),
      incoming: ships.filter((s) => s.direction === 'in' && !isDone(s)).length,
      toShip: ships.filter((s) => s.direction === 'out' && s.status === 0).length,
    }
  })
  const below = wishes?.filter((w) => w.below).length ?? 0
  return (
    <Hub
      title="Scambi"
      tiles={[
        { to: '/liste', label: 'Mancolista', Icon: ListChecks, sub: 'le carte che ti mancano' },
        { to: '/liste?tab=doppie', label: 'Doppie', Icon: ArrowLeftRight, count: n(c?.spare), sub: 'da scambiare o vendere' },
        { to: '/liste?tab=desideri', label: 'Desideri', Icon: Heart, count: n(wishes?.length), sub: below ? `${below} sotto il tuo prezzo` : 'con il tuo prezzo', alert: below > 0 },
        {
          to: '/spedizioni',
          label: 'Spedizioni',
          Icon: Package,
          count: n((c?.incoming ?? 0) + (c?.toShip ?? 0)),
          sub: c?.toShip ? `${c.toShip} da spedire` : c?.incoming ? `${c.incoming} in arrivo` : 'nessun pacco aperto',
          alert: !!c?.toShip,
        },
        { to: '/bilancia', label: 'Bilancia', Icon: Scale, sub: 'lo scambio è equo?' },
        { to: '/conviene', label: 'Mi conviene?', Icon: Tags, sub: 'valuta un prezzo' },
      ]}
      extra={[{ to: '/vendi', label: 'Vendi le doppie: prezzo consigliato', Icon: Tags }]}
    />
  )
}
