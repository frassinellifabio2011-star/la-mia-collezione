import { useLiveQuery } from 'dexie-react-hooks'
import { AlertTriangle, Archive, Cloud, CloudOff, Loader2, Search } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { db, getMeta, type CardRec } from '../db'
import { useCollectionSummary } from '../lib/summary'
import { useSyncStatus } from '../sync/sync'
import { euro, timeAgo } from '../lib/value'
import { CardImage } from './CardImage'
import { CardSheet } from './CardSheet'
import { idx, SetIcon, setUrl, useCountUp } from './common'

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
        <span>Cerca carte</span>
        <kbd>Ctrl K</kbd>
      </Link>
    </>
  )
}

/** Parte bassa della barra laterale (solo PC): set in corso, valore, backup */
export function SidebarBottom() {
  const sum = useCollectionSummary()
  const lastBackup = useLiveQuery(() => getMeta<number>('lastBackup'))
  const sync = useSyncStatus()
  const value = useCountUp(sum?.value ?? 0, 900)
  const [open, setOpen] = useState<string>()
  // le ultime carte che hai aggiunto (le più recenti per prime)
  const lastCards = useLiveQuery(async () => {
    const owned = (await db.owned.toArray()).filter((o) => o.total > 0).sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 8)
    return (await db.cards.bulkGet(owned.map((o) => o.cardKey))).filter(Boolean) as CardRec[]
  })

  const recent = (sum?.sets ?? [])
    .filter((s) => s.unique > 0)
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, 5)

  const hasData = (sum?.copies ?? 0) > 0 || (sum?.uniques.length ?? 0) > 0
  const days = lastBackup ? (Date.now() - lastBackup) / 86400000 : Infinity
  const backupWarn = hasData && days > BACKUP_WARN_DAYS

  return (
    <>
      {recent.length > 0 && (
        <div className="side-section">
          <div className="side-title">In corso</div>
          {recent.map((s) => {
            const pct = s.set.total ? Math.min(100, Math.round((s.unique / s.set.total) * 100)) : 0
            return (
              <Link key={s.set.key} to={setUrl(s.set.key)} className="side-set">
                <SetIcon set={s.set} />
                <span className="side-set-main">
                  <span className="side-set-name">{s.set.name}</span>
                  <span className="side-set-bar">
                    <span style={{ width: `${pct}%` }} className={pct >= 100 ? 'done' : ''} />
                  </span>
                </span>
                <span className="side-set-pct num">{pct}%</span>
              </Link>
            )
          })}
        </div>
      )}

      {lastCards && lastCards.length > 0 && (
        <div className="side-section">
          <div className="side-title">Ultime aggiunte</div>
          <div className="side-cards">
            {lastCards.map((c, i) => (
              <button key={c.key} className="side-card" style={idx(i)} onClick={() => setOpen(c.key)} title={`${c.num} ${c.name}`}>
                <CardImage card={c} />
              </button>
            ))}
          </div>
        </div>
      )}

      {open && <CardSheet cardKey={open} onClose={() => setOpen(undefined)} />}

      <div className="side-footer">
        <Link to="/statistiche" className="side-value" title="Statistiche">
          <span className="side-title">Valore collezione</span>
          <span className="side-value-num num">{euro(value)}</span>
          <span className="side-value-sub">
            {(sum?.copies ?? 0).toLocaleString('it-IT')} carte
            {sum?.uniques.length ? ` · ${sum.uniques.length} ${sum.uniques.length === 1 ? 'pezzo unico' : 'pezzi unici'}` : ''}
          </span>
        </Link>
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
