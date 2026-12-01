import { useLiveQuery } from 'dexie-react-hooks'
import { Cloud, History, Loader2, RotateCcw, Smartphone } from 'lucide-react'
import { useEffect, useState } from 'react'
import { DRIVE_KEEP, LOCAL_KEEP, copiesDb, restoreSnapshot, summarize } from '../lib/safety'
import { showToast } from '../lib/toast'
import { listDriveCopies, readDriveCopy, syncNow, useSyncStatus } from '../sync/sync'
import type { Snapshot } from '../sync/merge'

const when = (t: number) =>
  new Date(t).toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric', month: 'short' }) +
  ' · ' +
  new Date(t).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })

/** Profilo: le copie automatiche e il ripristino */
export function SafetySection() {
  const local = useLiveQuery(() => copiesDb.copies.orderBy('at').reverse().toArray())
  const sync = useSyncStatus()
  const [drive, setDrive] = useState<{ id: string; name: string }[]>()
  const [busy, setBusy] = useState<string>()

  useEffect(() => {
    if (sync.state !== 'idle') return
    listDriveCopies()
      .then(setDrive)
      .catch(() => setDrive(undefined))
  }, [sync.state, sync.lastSync])

  const restore = async (label: string, get: () => Promise<Snapshot>, id: string) => {
    setBusy(id)
    try {
      const snap = await get()
      if (snap?.app !== 'la-mia-collezione') throw new Error('Copia non valida')
      const ok = confirm(
        `Riportare la collezione com'era ${label}?\n\n${summarize(snap)}\n\nQuello che hai aggiunto dopo sparirà, ma prima salvo una copia di com'è adesso: puoi sempre tornare indietro.`,
      )
      if (!ok) return setBusy(undefined)
      await restoreSnapshot(snap)
      showToast('Collezione ripristinata')
      if (sync.state !== 'off') syncNow()
    } catch (e) {
      showToast(`Ripristino non riuscito: ${(e as Error).message}`, { tone: 'error' })
    }
    setBusy(undefined)
  }

  return (
    <section className="card-box safety" id="copie">
      <h2>
        <History />
        Copie di sicurezza
      </h2>
      <p className="muted small">
        Le fa l'app da sola: una al giorno sul telefono (le ultime {LOCAL_KEEP}) e, se Google Drive è collegato, una a settimana su Drive (le ultime{' '}
        {DRIVE_KEEP}). Se sbagli qualcosa, torni indietro con un tocco.
      </p>

      <div className="mono-label safety-label">
        <Smartphone /> Su questo dispositivo
      </div>
      {local && local.length === 0 && <p className="muted small">La prima copia arriva tra pochi secondi dall'apertura dell'app.</p>}
      <ul className="safety-list">
        {local?.map((c) => (
          <li key={c.id}>
            <span>
              <b>{c.id.startsWith('prima-del-ripristino') ? 'Prima del ripristino' : when(c.at)}</b>
              <small className="muted">{c.summary}</small>
            </span>
            <button
              className="btn ghost small"
              disabled={!!busy}
              onClick={() => restore(`il ${when(c.at)}`, async () => JSON.parse(c.data) as Snapshot, c.id)}
            >
              {busy === c.id ? <Loader2 className="spin" /> : <RotateCcw />}
              Ripristina
            </button>
          </li>
        ))}
      </ul>

      {sync.state !== 'off' && (
        <>
          <div className="mono-label safety-label">
            <Cloud /> Su Google Drive
          </div>
          {sync.state === 'needs-auth' ? (
            <p className="muted small">Ricollega Google Drive per vedere le copie.</p>
          ) : drive && drive.length === 0 ? (
            <p className="muted small">La prima copia settimanale si salva alla prossima sincronizzazione.</p>
          ) : (
            <ul className="safety-list">
              {drive?.map((f) => {
                const d = f.name.slice(6, 16)
                const label = new Date(d).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' })
                return (
                  <li key={f.id}>
                    <span>
                      <b>{label}</b>
                      <small className="muted">copia della settimana</small>
                    </span>
                    <button className="btn ghost small" disabled={!!busy} onClick={() => restore(`il ${label}`, () => readDriveCopy(f.id), f.id)}>
                      {busy === f.id ? <Loader2 className="spin" /> : <RotateCcw />}
                      Ripristina
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </>
      )}
    </section>
  )
}
