import { Cloud, CloudOff, Link2, Loader2, RefreshCw, Unlink } from 'lucide-react'
import { useState } from 'react'
import { connect, disconnect, getClientId, setClientId, wasConnected } from '../sync/drive'
import { startAutoSync, syncNow, useSyncStatus } from '../sync/sync'
import { showToast } from '../lib/toast'
import { timeAgo } from '../lib/value'

/** Sezione "Sincronizzazione" nella pagina Altro */
export function SyncSection() {
  const st = useSyncStatus()
  const [clientId, setId] = useState(getClientId())
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const connected = wasConnected()

  const doConnect = async () => {
    setBusy(true)
    try {
      await connect(true)
      await startAutoSync()
      await syncNow()
      showToast('Google Drive collegato')
    } catch (e) {
      showToast((e as Error).message, { tone: 'error' })
    }
    setBusy(false)
  }

  const saveId = () => {
    const v = draft.trim()
    if (!/\.apps\.googleusercontent\.com$/.test(v)) {
      showToast('Non sembra un ID cliente Google: finisce con .apps.googleusercontent.com', { tone: 'error' })
      return
    }
    setClientId(v)
    setId(v)
    setDraft('')
  }

  return (
    <section className="card-box">
      <h2>
        <Cloud />
        Sincronizzazione telefono ↔ PC
      </h2>

      {!clientId ? (
        <>
          <p className="muted">
            Con Google Drive la collezione resta uguale su telefono e PC, foto comprese. I dati vanno in una cartella
            nascosta del tuo Drive che solo questa app può leggere. Serve un “ID cliente Google” gratuito: si crea una
            volta sola, la guida è nel README del progetto.
          </p>
          <label className="field">
            <span>ID cliente Google</span>
            <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="1234…apps.googleusercontent.com" />
          </label>
          <button className="btn" onClick={saveId} disabled={!draft.trim()}>
            Salva ID
          </button>
        </>
      ) : !connected ? (
        <>
          <p className="muted">
            Collega il tuo account Google: la collezione si sincronizzerà da sola tra i dispositivi. Fallo su ognuno
            (telefono e PC) con lo stesso account.
          </p>
          <button className="btn" data-reconnect onClick={doConnect} disabled={busy}>
            {busy ? <Loader2 className="spin" /> : <Link2 />}
            Collega Google Drive
          </button>
        </>
      ) : (
        <>
          <div className={`sync-status s-${st.state}`}>
            {st.state === 'syncing' ? <Loader2 className="spin" /> : st.state === 'idle' ? <Cloud /> : <CloudOff />}
            <span>
              {st.state === 'syncing'
                ? st.progress ?? 'Sincronizzo…'
                : st.state === 'needs-auth'
                  ? 'L’accesso a Google è scaduto: ricollegati con un tocco'
                  : st.state === 'error'
                    ? `Errore: ${st.message}`
                    : `Sincronizzato ${timeAgo(st.lastSync)}`}
            </span>
          </div>
          <div className="row gap wrap" style={{ marginTop: 12 }}>
            {st.state === 'needs-auth' ? (
              <button className="btn" data-reconnect onClick={doConnect} disabled={busy}>
                <Link2 />
                Ricollegati
              </button>
            ) : (
              <button className="btn" onClick={() => syncNow()} disabled={st.state === 'syncing'}>
                <RefreshCw className={st.state === 'syncing' ? 'spin' : ''} />
                Sincronizza ora
              </button>
            )}
            <button
              className="btn ghost"
              onClick={() => {
                if (!confirm('Scollegare Google Drive? I dati restano sia qui sia su Drive.')) return
                disconnect()
                showToast('Google Drive scollegato')
                location.reload()
              }}
            >
              <Unlink />
              Scollega
            </button>
          </div>
          <p className="muted small" style={{ marginTop: 10 }}>
            Si sincronizza da solo quando apri o chiudi l'app e dopo ogni modifica. Per sicurezza Google chiede di
            ricollegarsi ogni tanto: basta un tocco.
          </p>
        </>
      )}
    </section>
  )
}
