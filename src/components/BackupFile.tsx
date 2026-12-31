// Backup su file: si scarica subito; condividerlo è un secondo tocco, a file già pronto. L'esito sta accanto ai pulsanti
import { Download, Loader2, Share2, Upload } from 'lucide-react'
import { useRef, useState } from 'react'
import { downloadBlob, exportBackup, importBackup, markBackup } from '../lib/backup'
import { askChoice } from './Ask'

type Ready = Awaited<ReturnType<typeof exportBackup>>
const why = (e: unknown) => (e as Error)?.message || (e as Error)?.name || 'errore sconosciuto'
const size = (b: Blob) => (b.size < 1e6 ? `${Math.max(1, Math.round(b.size / 1000))} kB` : `${(b.size / 1e6).toFixed(1).replace('.', ',')} MB`)
// i telefoni non condividono i .json: lo stesso file, come testo. «Ripristina da file» legge tutti e due
const asText = (r: Ready) => new File([r.blob], `${r.filename}.txt`, { type: 'text/plain' })

export function BackupFile() {
  const [busy, setBusy] = useState<'save' | 'load' | null>(null)
  const [msg, setMsg] = useState<{ t: string; bad?: boolean }>()
  const [ready, setReady] = useState<Ready>()
  const fileRef = useRef<HTMLInputElement>(null)

  const save = async () => {
    setBusy('save')
    setMsg({ t: 'Preparo il file…' })
    setReady(undefined)
    try {
      const r = await exportBackup()
      downloadBlob(r.blob, r.filename)
      await markBackup()
      setReady(r)
      const lost = r.lost ? ` Attento: ${r.lost === 1 ? '1 foto non si legge e non è nel file' : `${r.lost} foto non si leggono e non sono nel file`}. Tutto il resto c’è.` : ''
      setMsg({ t: `File pronto: ${r.count} copie, ${size(r.blob)}. Lo trovi tra i download, si chiama ${r.filename}.${lost}`, bad: r.lost > 0 })
    } catch (e) {
      setMsg({ t: `Backup non riuscito: ${why(e)}. Nessun file salvato.`, bad: true })
    }
    setBusy(null)
  }

  const share = async (r: Ready) => {
    try {
      await navigator.share({ files: [asText(r)], title: 'Backup La Mia Collezione' })
      setMsg({ t: 'File condiviso.' })
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setMsg({ t: 'Questo telefono non riesce a condividere il file. Lo trovi comunque tra i download.', bad: true })
    }
  }

  const load = async (f?: File) => {
    if (!f) return
    const how = await askChoice({
      title: 'Come uso questo backup?',
      text: 'Sostituisci: la collezione diventa quella del file. Unisci: aggiungo al file quello che hai già qui.',
      ok: 'Sostituisci',
      alt: 'Unisci',
    })
    if (how) {
      setBusy('load')
      setReady(undefined)
      try {
        const { count, partial } = await importBackup(f, how === 'ok' ? 'replace' : 'merge')
        setMsg({ t: `Backup ripristinato: ${count} copie.${partial ? ' È un file di prima del 30 dicembre 2026: rivendite, prezzi visti e obiettivi non c’erano, quelli che hai qui sono rimasti.' : ''}` })
      } catch (e) {
        setMsg({ t: `Ripristino non riuscito: ${why(e)}`, bad: true })
      }
      setBusy(null)
    }
    if (fileRef.current) fileRef.current.value = ''
  }

  return (
    <div className="bk">
      <div className="row gap wrap">
        <button className="btn ghost small" onClick={() => void save()} disabled={!!busy}>
          {busy === 'save' ? <Loader2 className="spin" /> : <Download />}
          Salva su file
        </button>
        <button className="btn ghost small" onClick={() => fileRef.current?.click()} disabled={!!busy}>
          {busy === 'load' ? <Loader2 className="spin" /> : <Upload />}
          Ripristina da file
        </button>
        <input ref={fileRef} type="file" accept="application/json,.json,text/plain,.txt" hidden onChange={(e) => void load(e.target.files?.[0])} />
      </div>
      <p className={`bk-msg ${msg?.bad ? 'bad' : ''}`} role="status">
        {msg?.t}
      </p>
      {ready && (
        <div className="row gap wrap">
          {navigator.canShare?.({ files: [asText(ready)] }) && (
            <button className="btn small" onClick={() => void share(ready)}>
              <Share2 />
              Condividi il file
            </button>
          )}
          <button className="btn ghost small" onClick={() => downloadBlob(ready.blob, ready.filename)}>
            Scarica di nuovo
          </button>
        </div>
      )}
    </div>
  )
}
