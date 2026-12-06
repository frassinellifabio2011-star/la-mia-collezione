import { ask } from './Ask'
import { useLiveQuery } from 'dexie-react-hooks'
import { Check, Cloud, History, Loader2, RotateCcw } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { DRIVE_KEEP, copiesDb, restoreSnapshot, summarize } from '../lib/safety'
import { showToast } from '../lib/toast'
import { listDriveCopies, readDriveCopy, syncNow, useSyncStatus } from '../sync/sync'
import type { Snapshot } from '../sync/merge'
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from './Accordion'

const when = (t: number) =>
  new Date(t).toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric', month: 'short' }) +
  ', ' +
  new Date(t).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })

/** Profilo: le copie automatiche e il ripristino. In vista solo l'ultima; le altre (e il backup su file) si aprono sotto. */
export function SafetySection({ children }: { children?: ReactNode }) {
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
      const ok = await ask({
        title: `Riportare la collezione com'era ${label}?`,
        text: `${summarize(snap)}\n\nQuello che hai aggiunto dopo sparirà, ma prima salvo una copia di com'è adesso: puoi sempre tornare indietro.`,
        ok: 'Ripristina',
      })
      if (!ok) return setBusy(undefined)
      await restoreSnapshot(snap)
      showToast('Collezione ripristinata')
      if (sync.state !== 'off') syncNow()
    } catch (e) {
      showToast(`Ripristino non riuscito: ${(e as Error).message}`, { tone: 'error' })
    }
    setBusy(undefined)
  }

  const label = (id: string, at: number) => (id.startsWith('prima-del-ripristino') ? 'Prima del ripristino' : when(at))
  const latest = local?.[0]
  const older = local?.slice(1) ?? []
  const restoreBtn = (id: string, text: string, get: () => Promise<Snapshot>) => (
    <button className="btn ghost small" disabled={!!busy} onClick={() => restore(text, get, id)}>
      {busy === id ? <Loader2 className="spin" /> : <RotateCcw />}
      Ripristina
    </button>
  )

  return (
    <div className="lp safety" id="copie">
      <div className="lp-row">
        <span className={`stamp ${latest ? 'good' : ''}`}>{latest ? <Check /> : <History />}</span>
        <span className="lp-t">
          <b>{latest ? `Copia di ${label(latest.id, latest.at)}` : 'Prima copia tra pochi secondi'}</b>
          <small>{latest ? `sul telefono, ${latest.summary}` : "le fa l'app da sola, una al giorno"}</small>
        </span>
        {latest && restoreBtn(latest.id, `il ${when(latest.at)}`, async () => JSON.parse(latest.data) as Snapshot)}
      </div>
      <Accordion type="single" collapsible>
        <AccordionItem value="altre">
          <AccordionTrigger className="lp-row safety-more">
            Altre copie{sync.state !== 'off' ? ' e Google Drive' : ''}, backup su file
          </AccordionTrigger>
          <AccordionContent>
            <ul className="safety-list">
              {older.map((c) => (
                <li key={c.id}>
                  <span>
                    <b>{label(c.id, c.at)}</b>
                    <small className="muted">{c.summary}</small>
                  </span>
                  {restoreBtn(c.id, `il ${when(c.at)}`, async () => JSON.parse(c.data) as Snapshot)}
                </li>
              ))}
            </ul>
            {sync.state !== 'off' && (
              <>
                <div className="mono-label safety-label">
                  <Cloud /> Su Google Drive, una a settimana (le ultime {DRIVE_KEEP})
                </div>
                {sync.state === 'needs-auth' ? (
                  <p className="muted small">Ricollega Google Drive per vedere le copie.</p>
                ) : drive && drive.length === 0 ? (
                  <p className="muted small">La prima copia settimanale si salva alla prossima sincronizzazione.</p>
                ) : (
                  <ul className="safety-list">
                    {drive?.map((f) => {
                      const d = f.name.slice(6, 16)
                      const l = new Date(d).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' })
                      return (
                        <li key={f.id}>
                          <span>
                            <b>{l}</b>
                            <small className="muted">copia della settimana</small>
                          </span>
                          {restoreBtn(f.id, `il ${l}`, () => readDriveCopy(f.id))}
                        </li>
                      )
                    })}
                  </ul>
                )}
              </>
            )}
            {children && <div className="safety-file">{children}</div>}
          </AccordionContent>
        </AccordionItem>
      </Accordion>
    </div>
  )
}
