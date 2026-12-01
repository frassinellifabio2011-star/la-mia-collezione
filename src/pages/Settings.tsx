import { useLiveQuery } from 'dexie-react-hooks'
import { Archive, BarChart3, ChevronRight, Download, FileDown, FileSpreadsheet, Info, MonitorSmartphone, RefreshCw, TrendingUp, Upload } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import { useEffect, useRef, useState } from 'react'
import { getMeta } from '../db'
import { downloadBlob, exportBackup, importBackup } from '../lib/backup'
import { refreshAllPrices } from '../lib/catalog'
import { SyncSection } from '../components/SyncSection'
import { SafetySection } from '../components/SafetySection'
import { AlertsSection } from '../components/AlertsSection'
import { PROJECT_ID } from '../lib/sharedEan'
import { isStandalone, promptInstall, useCanInstall } from '../lib/install'
import { timeAgo } from '../lib/value'
import { setTheme, useTheme, type ThemeChoice } from '../lib/theme'

const THEMES: { v: ThemeChoice; label: string }[] = [
  { v: 'auto', label: 'Automatico' },
  { v: 'light', label: 'Chiaro' },
  { v: 'dark', label: 'Spazio' },
]

export function Settings() {
  const lastBackup = useLiveQuery(() => getMeta<number>('lastBackup'))
  const [msg, setMsg] = useState<string>()
  const [busy, setBusy] = useState<'backup' | 'prices' | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const canInstall = useCanInstall()
  const installed = isStandalone()
  const theme = useTheme()
  const { hash } = useLocation()
  // dalla ricerca "backup": dritti alle copie di sicurezza
  useEffect(() => {
    if (hash === '#copie') setTimeout(() => document.getElementById('copie')?.scrollIntoView({ behavior: 'smooth' }), 300)
  }, [hash])
  const storage = useLiveQuery(async () => {
    const est = await navigator.storage?.estimate?.()
    const persisted = await navigator.storage?.persisted?.()
    return { mb: est?.usage ? est.usage / 1024 / 1024 : 0, persisted }
  })

  const doExport = async () => {
    setBusy('backup')
    const { blob, filename, count } = await exportBackup()
    const file = new File([blob], filename, { type: 'application/json' })
    // sul telefono apre il menu "Condividi" (Drive, email, WhatsApp…)
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: 'Backup La Mia Collezione' })
      } catch {
        /* annullato */
      }
    } else {
      downloadBlob(blob, filename)
    }
    setMsg(`Backup creato: ${count} copie salvate.`)
    setBusy(null)
  }

  const doImport = async (f?: File) => {
    if (!f) return
    const replace = confirm(
      'Vuoi SOSTITUIRE la collezione attuale con quella del backup?\n\nOK = sostituisci\nAnnulla = unisci le due collezioni',
    )
    setBusy('backup')
    try {
      const n = await importBackup(f, replace ? 'replace' : 'merge')
      setMsg(`Backup ripristinato: ${n} copie.`)
    } catch (e) {
      setMsg(`Errore: ${(e as Error).message}`)
    }
    setBusy(null)
    if (fileRef.current) fileRef.current.value = ''
  }

  const doPrices = async () => {
    setBusy('prices')
    try {
      await refreshAllPrices((d, t) => setMsg(`Aggiorno i prezzi… ${d}/${t}`))
      setMsg('Prezzi di tutta la collezione aggiornati.')
    } catch {
      setMsg('Errore durante l’aggiornamento dei prezzi.')
    }
    setBusy(null)
  }

  return (
    <div className="page-pad narrow-page">
      <div className="eyebrow">La tua app</div>
      <h1>Profilo</h1>

      <section className="theme-pick" aria-label="Aspetto">
        <span className="mono-label">Aspetto</span>
        <div className="theme-options" role="radiogroup" aria-label="Aspetto dell'app">
          {THEMES.map((t) => (
            <button
              key={t.v}
              role="radio"
              aria-checked={theme === t.v}
              className={`theme-option t-${t.v} ${theme === t.v ? 'active' : ''}`}
              onClick={() => setTheme(t.v)}
            >
              <span className="theme-swatch" aria-hidden="true" />
              {t.label}
            </button>
          ))}
        </div>
        <small className="muted">Automatico segue il telefono: chiaro di giorno, Spazio se il telefono è in modalità scura.</small>
      </section>

      <div className="tools">
        <Link to="/esporta" className="tool">
          <FileDown />
          <span>
            <b>Esporta la collezione</b>
            <small>Excel, report PDF, CSV</small>
          </span>
          <ChevronRight />
        </Link>
        <Link to="/importa" className="tool">
          <FileSpreadsheet />
          <span>
            <b>Importa da file</b>
            <small>CSV o Excel: Cardmarket, UnaCollezione, un tuo foglio</small>
          </span>
          <ChevronRight />
        </Link>
        <Link to="/statistiche" className="tool">
          <BarChart3 />
          <span>
            <b>Statistiche</b>
            <small>Valore nel tempo, top carte, set quasi completi</small>
          </span>
          <ChevronRight />
        </Link>
      </div>

      <h2 className="settings-title">Sincronizzazione e dati</h2>

      <SyncSection />
      <AlertsSection />
      <SafetySection />
      {PROJECT_ID && (
        <label className="check card-box share-eans">
          <input
            type="checkbox"
            defaultChecked={localStorage.getItem('shareEans') !== '0'}
            onChange={(e) => localStorage.setItem('shareEans', e.target.checked ? '1' : '0')}
          />
          <span>
            <b>Archivio condiviso dei codici Blu-ray</b>: quando salvi un film, codice e titolo vanno nell'archivio comune, e i
            codici aggiunti dagli altri si compilano da soli. Niente nomi, prezzi o dati personali.
          </span>
        </label>
      )}

      <section className="card-box">
        <h2>
          <MonitorSmartphone />
          Installa l'app
        </h2>
        {installed ? (
          <p className="muted">La Mia Collezione è già installata su questo dispositivo.</p>
        ) : canInstall ? (
          <>
            <p className="muted">Aggiungila alla schermata Home o al menu Start: si apre a schermo intero e funziona offline.</p>
            <button className="btn" onClick={() => promptInstall()}>
              <Download />
              Installa La Mia Collezione
            </button>
          </>
        ) : (
          <p className="muted">
            Su Android: menu ⋮ di Chrome → “Installa app”. Su PC: icona di installazione nella barra degli indirizzi di
            Chrome o Edge.
          </p>
        )}
      </section>

      <section className="card-box">
        <h2>
          <Archive />
          Backup
        </h2>
        <p className="muted">
          La collezione è salvata solo su questo dispositivo. Fai un backup ogni tanto e salvalo su Google Drive: serve
          anche per spostare la collezione dal telefono al PC.
        </p>
        <p className="small">
          Ultimo backup: <b>{timeAgo(lastBackup)}</b>
        </p>
        <div className="row gap wrap">
          <button className="btn" onClick={doExport} disabled={!!busy}>
            <Download />
            Crea backup
          </button>
          <button className="btn ghost" onClick={() => fileRef.current?.click()} disabled={!!busy}>
            <Upload />
            Ripristina
          </button>
          <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => doImport(e.target.files?.[0])} />
        </div>
      </section>

      <section className="card-box">
        <h2>
          <TrendingUp />
          Prezzi
        </h2>
        <p className="muted">
          I prezzi vengono da Cardmarket (tendenza in €) e si aggiornano da soli quando aggiungi o apri una carta. Qui li
          aggiorni tutti insieme: con migliaia di carte ci vuole qualche minuto.
        </p>
        <button className="btn ghost" onClick={doPrices} disabled={!!busy}>
          <RefreshCw className={busy === 'prices' ? 'spin' : ''} />
          Aggiorna tutti i prezzi
        </button>
      </section>

      {msg && (
        <p className="notice" key={msg}>
          {msg}
        </p>
      )}

      <section className="card-box">
        <h2>
          <Info />
          Informazioni
        </h2>
        <p className="small muted">
          Spazio usato: {storage ? `${storage.mb.toFixed(1)} MB` : '…'} ·{' '}
          {storage?.persisted ? 'archivio protetto dalla pulizia automatica' : 'archivio non ancora protetto'}
        </p>
        <p className="small muted">
          Dati Pokémon: TCGdex · Dati Magic: Scryfall · Prezzi: Cardmarket. La Mia Collezione non è affiliata a questi
          servizi.
        </p>
      </section>
    </div>
  )
}
