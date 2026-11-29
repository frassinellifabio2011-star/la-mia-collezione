import { useLiveQuery } from 'dexie-react-hooks'
import { Brush, Camera, Clapperboard, FileSpreadsheet, Layers, Package, ScanBarcode, Store, Zap } from 'lucide-react'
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

  const actions = [
    lastSet && {
      icon: Zap,
      label: 'Inserimento rapido',
      sub: lastSet.name,
      to: `${setUrl(lastSet.key)}?rapido=1`,
      main: true,
    },
    { icon: Layers, label: 'Aggiungi carte', sub: 'Scegli il set', to: '/esplora/pokemon' },
    { icon: Camera, label: 'Riconosci da foto', sub: 'Fotografa la carta', to: '/riconosci' },
    { icon: ScanBarcode, label: 'Scansiona Blu-ray', sub: 'Codice a barre', to: '/bluray?scan=1' },
    { icon: Clapperboard, label: 'Nuovo Blu-ray', sub: 'Cerca il titolo', to: '/bluray/nuovo' },
    { icon: Brush, label: 'Pezzo unico', sub: 'Sketch, alterazione, sigillato', to: '/unici/nuovo' },
    { icon: Package, label: 'Spedizione', sub: 'In arrivo o in partenza', to: '/spedizioni/nuova' },
    { icon: FileSpreadsheet, label: 'Importa da file', sub: 'CSV o Excel', to: '/importa' },
    { icon: Store, label: 'Modalità fiera', sub: 'Controlla prezzi al volo', to: '/fiera' },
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
