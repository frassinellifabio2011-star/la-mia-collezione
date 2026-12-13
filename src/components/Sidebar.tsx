import { useLiveQuery } from 'dexie-react-hooks'
import { AlertTriangle, Archive, BookOpen, CircleUser, Cloud, CloudOff, Layers, Loader2, Plus, Search, ShoppingBag, Store, Tags } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import { getMeta } from '../db'
import { useCollectionSummary } from '../lib/summary'
import { useSyncStatus } from '../sync/sync'
import { timeAgo } from '../lib/value'

const BACKUP_WARN_DAYS = 7

/** Parte alta della barra laterale (solo PC): nome e ricerca */
export function SidebarTop() {
  return (
    <>
      <Link to="/" className="side-brand">
        <span className="side-brand-name">La Mia Collezione</span>
      </Link>
      <Link to="/cerca" className="side-search">
        <Search />
        <span>Cerca tutto</span>
        <kbd>Ctrl K</kbd>
      </Link>
    </>
  )
}

/** Strumenti della barra laterale (solo PC) */
const TOOLS: { to: string; label: string; Icon: typeof Search }[] = [
  { to: '/temi', label: 'Collezioni a tema', Icon: Layers },
  { to: '/raccoglitori', label: 'Raccoglitori', Icon: BookOpen },
  { to: '/vendi', label: 'Vendi le doppie', Icon: Tags },
  { to: '/fiera', label: 'Modalità fiera', Icon: Store },
  { to: '/fiera/lista', label: 'Lista per la fiera', Icon: ShoppingBag },
  { to: '/profilo', label: 'Profilo e impostazioni', Icon: CircleUser },
]

/** Parte bassa della barra laterale (solo PC): strumenti, Aggiungi, sincronizzazione o backup */
export function SidebarBottom({ onAdd }: { onAdd: () => void }) {
  const sum = useCollectionSummary()
  const lastBackup = useLiveQuery(() => getMeta<number>('lastBackup'))
  const sync = useSyncStatus()
  const { pathname } = useLocation()
  const hasData = (sum?.copies ?? 0) > 0 || (sum?.uniques.length ?? 0) > 0
  const days = lastBackup ? (Date.now() - lastBackup) / 86400000 : Infinity
  const backupWarn = hasData && days > BACKUP_WARN_DAYS

  return (
    <>
      <div className="side-section">
        <div className="side-title">Strumenti</div>
        {TOOLS.map(({ to, label, Icon }) => (
          <Link key={to} to={to} className={`side-tool ${pathname.startsWith(to) ? 'on' : ''}`}>
            <Icon />
            <span>{label}</span>
          </Link>
        ))}
      </div>

      <div className="side-footer">
        <button className="side-add" onClick={onAdd}>
          <Plus /> Aggiungi carte
        </button>
        {sync.state !== 'off' ? (
          <Link to="/profilo" className={`side-backup ${sync.state === 'needs-auth' || sync.state === 'error' ? 'warn' : ''}`}>
            {sync.state === 'syncing' ? <Loader2 className="spin" /> : sync.state === 'idle' ? <Cloud /> : <CloudOff />}
            <span>
              {sync.state === 'syncing'
                ? 'Sincronizzo…'
                : sync.state === 'idle'
                  ? `Sincronizzato ${timeAgo(sync.lastSync)}`
                  : sync.state === 'needs-auth'
                    ? 'Ricollega Google Drive'
                    : 'Errore di sincronizzazione'}
            </span>
          </Link>
        ) : (
          <Link to="/profilo" className={`side-backup ${backupWarn ? 'warn' : ''}`}>
            {backupWarn ? <AlertTriangle /> : <Archive />}
            <span>{lastBackup ? `Backup ${timeAgo(lastBackup)}` : hasData ? 'Nessun backup: fallo ora' : 'Backup'}</span>
          </Link>
        )}
      </div>
    </>
  )
}
