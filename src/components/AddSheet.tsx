import { useLiveQuery } from 'dexie-react-hooks'
import { Box, Brush, Camera, Clapperboard, FileSpreadsheet, FolderPlus, Layers, Package, Zap } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { db } from '../db'
import { setUrl } from './common'
import { Sheet } from './Sheet'

/** Il "+" della barra: tutto quello che puoi aggiungere, in un posto solo */
export function AddSheet({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate()
  // ultimo set su cui hai lavorato: per l'inserimento rapido
  const lastSet = useLiveQuery(async () => {
    const o = (await db.owned.toArray()).filter((x) => x.total > 0).sort((a, b) => b.updatedAt - a.updatedAt)[0]
    return o ? db.sets.get(o.setKey) : undefined
  })

  const go = (close: () => void, to: string) => {
    close()
    // aspettiamo che la scheda si chiuda (e tolga la sua voce dalla cronologia)
    setTimeout(() => navigate(to), 230)
  }

  // solo cose da aggiungere (la fiera sta in Mercato)
  const actions = [
    { icon: Layers, label: 'Carte da un set', sub: 'Scegli il set', to: '/esplora/pokemon' },
    { icon: Camera, label: 'Dalla foto', sub: 'Fotografa la carta', to: '/riconosci' },
    lastSet
      ? { icon: Zap, label: 'Inserimento rapido', sub: lastSet.name, to: `${setUrl(lastSet.key)}?rapido=1` }
      : { icon: Zap, label: 'Inserimento rapido', sub: 'Scrivi i numeri', to: '/rapido' },
    { icon: FileSpreadsheet, label: 'Importa da file', sub: 'CSV, Excel, Kyub', to: '/importa' },
    { icon: FolderPlus, label: 'Crea un tuo set', sub: 'Carte fatte da te', to: '/nuovo-set' },
    { icon: Brush, label: 'Pezzo unico', sub: 'Sketch, alterazione', to: '/unici/nuovo' },
    { icon: Box, label: 'Sigillato', sub: 'Buste, box, display', to: '/sigillati/nuovo' },
    { icon: Clapperboard, label: 'Blu-ray', sub: 'Codice a barre o titolo', to: '/bluray/nuovo' },
    { icon: Package, label: 'Spedizione', sub: 'In arrivo o in partenza', to: '/spedizioni/nuova' },
  ].filter(Boolean) as { icon: typeof Zap; label: string; sub: string; to: string; main?: boolean }[]

  return (
    <Sheet label="Aggiungi" onClose={onClose}>
      {(close) => (
        <div className="add-sheet">
          <div className="eyebrow">Aggiungi</div>
          <h2>Cosa vuoi aggiungere?</h2>
          <div className="add-grid">
            {actions.map((a, i) => (
              <button key={a.label} className={`add-tile ${a.main ? 'main' : ''}`} style={{ ['--i' as string]: i }} onClick={() => go(close, a.to)}>
                <a.icon />
                <span>
                  <b>{a.label}</b>
                  <small>{a.sub}</small>
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </Sheet>
  )
}
