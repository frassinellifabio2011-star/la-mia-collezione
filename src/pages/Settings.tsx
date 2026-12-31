import { MainLangSection } from '../components/LangPrices'
import { askChoice } from '../components/Ask'
import { CondOffSection } from '../components/CondOffSection'
import { ResaleSection } from '../components/BuyParts'
import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronRight, Disc3, Download, EyeOff, FileDown, FileSpreadsheet, MonitorSmartphone, RefreshCw, ScanSearch, Upload, Send, LayoutGrid } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { getMeta } from '../db'
import { downloadBlob, exportBackup, importBackup } from '../lib/backup'
import { refreshAllPrices } from '../lib/catalog'
import { SyncSection } from '../components/SyncSection'
import { SafetySection } from '../components/SafetySection'
import { AlertsSection } from '../components/AlertsSection'
import { DataSection } from '../components/DataSection'
import { PROJECT_ID } from '../lib/sharedEan'
import { isStandalone, promptInstall, useCanInstall } from '../lib/install'
import { timeAgo } from '../lib/value'
import { LOCAL_KEEP } from '../lib/safety'
import { setTheme, useTheme, type ThemeChoice } from '../lib/theme'
import { setSolo, useSolo } from '../lib/solo'

const THEMES: { v: ThemeChoice; label: string; note: string }[] = [
  { v: 'auto', label: 'Auto', note: 'segue il telefono' },
  { v: 'light', label: 'Chiaro', note: 'sempre chiaro' },
  { v: 'dark', label: 'Spazio', note: 'sempre scuro' },
]

export function Settings() {
  const lastPrices = useLiveQuery(() => getMeta<number>('pricesAllAt'))
  const [msg, setMsg] = useState<string>()
  const [busy, setBusy] = useState<'backup' | 'prices' | null>(null)
  const [eans, setEans] = useState(() => localStorage.getItem('shareEans') !== '0')
  const fileRef = useRef<HTMLInputElement>(null)
  const canInstall = useCanInstall()
  const installed = isStandalone()
  const theme = useTheme()
  const solo = useSolo()
  const themeIdx = Math.max(0, THEMES.findIndex((t) => t.v === theme))
  const { hash } = useLocation()
  // dalla ricerca "backup": dritti alle copie di sicurezza
  useEffect(() => {
    if (hash === '#copie' || hash === '#dati') setTimeout(() => document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: 'smooth' }), 300)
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
    const how = await askChoice({
      title: 'Come uso questo backup?',
      text: 'Sostituisci: la collezione diventa quella del file. Unisci: aggiungo al file quello che hai già qui.',
      ok: 'Sostituisci',
      alt: 'Unisci',
    })
    if (!how) {
      if (fileRef.current) fileRef.current.value = ''
      return
    }
    const replace = how === 'ok'
    setBusy('backup')
    try {
      const { count, partial } = await importBackup(f, replace ? 'replace' : 'merge')
      setMsg(`Backup ripristinato: ${count} copie.${partial ? ' È un file di prima del 30 dicembre 2026: rivendite, prezzi visti e obiettivi non c’erano, quelli che hai qui sono rimasti.' : ''}`)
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
      <header className="pg-head">
        <div>
          <h1>Profilo</h1>
          <p className="pg-meta">aspetto, dati e copie di sicurezza</p>
        </div>
      </header>

      <section className="pg-sec" aria-label="Aspetto" style={{ '--d': 0 } as CSSProperties}>
        <div className="pg-sec-h">
          <h2>Aspetto</h2>
          <span>{THEMES[themeIdx].note}</span>
        </div>
        <div className="tseg" role="radiogroup" aria-label="Aspetto dell'app" style={{ '--i': themeIdx } as CSSProperties}>
          <span className="tseg-ind" aria-hidden="true" />
          {THEMES.map((t) => (
            <button key={t.v} role="radio" aria-checked={theme === t.v} onClick={() => setTheme(t.v)}>
              <span className={`tseg-dot t-${t.v}`} aria-hidden="true" />
              {t.label}
            </button>
          ))}
        </div>
        <div className="lp solo-box">
          <div className="lp-row">
            <EyeOff />
            <span className="lp-t">
              <b id="solo-l">Solo collezione</b>
              <small>nasconde i prezzi in euro: vedi solo carte, set e quanto ti manca</small>
            </span>
            <button className="sw" role="switch" aria-checked={solo} aria-labelledby="solo-l" onClick={() => setSolo(!solo)} />
          </div>
          {solo && (
            <p className="solo-note">
              <b>Spariscono i prezzi da</b> Home, Collezione, set, carte, raccoglitori e desideri.
              <br />
              <b>Restano dove servono:</b> Oracolo, Vendi, Fiera, Scambi e Conviene.
            </p>
          )}
        </div>
      </section>

      <section className="pg-sec" aria-label="I tuoi dati" style={{ '--d': 1 } as CSSProperties}>
        <div className="pg-sec-h">
          <h2>I tuoi dati</h2>
          <span>una copia al giorno, ne tengo {LOCAL_KEEP}</span>
        </div>
        <SafetySection>
          <div className="row gap wrap">
            <button className="btn ghost small" onClick={doExport} disabled={!!busy}>
              <Download />
              Salva su file
            </button>
            <button className="btn ghost small" onClick={() => fileRef.current?.click()} disabled={!!busy}>
              <Upload />
              Ripristina da file
            </button>
            <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => doImport(e.target.files?.[0])} />
          </div>
        </SafetySection>
        <SyncSection />
      </section>

      <section className="pg-sec" aria-label="Avvisi e prezzi" style={{ '--d': 2 } as CSSProperties}>
        <div className="pg-sec-h">
          <h2>Avvisi e prezzi</h2>
        </div>
        <AlertsSection />
        <div className="lp">
          {PROJECT_ID && (
            <div className="lp-row">
              <Disc3 />
              <span className="lp-t">
                <b>Archivio codici Blu-ray</b>
                <small>condividi solo codice e titolo dei film, niente nomi, prezzi o dati tuoi</small>
              </span>
              <button
                className="sw"
                role="switch"
                aria-checked={eans}
                aria-label="Archivio condiviso dei codici Blu-ray"
                onClick={() => {
                  localStorage.setItem('shareEans', eans ? '0' : '1')
                  setEans(!eans)
                }}
              />
            </div>
          )}
          <button className="lp-row" onClick={doPrices} disabled={!!busy}>
            <RefreshCw className={busy === 'prices' ? 'spin' : ''} />
            <span className="lp-t">
              <b>Aggiorna tutti i prezzi</b>
              <small>
                {lastPrices ? `ultimo aggiornamento ${timeAgo(lastPrices)}` : 'si aggiornano anche da soli quando apri una carta'}
              </small>
            </span>
            <ChevronRight className="chev" />
          </button>
        </div>
        <DataSection />
        <h3 className="cond-off-h">Lingua principale</h3>
        <MainLangSection />
        <h3 className="cond-off-h">Valore per condizioni</h3>
        <CondOffSection />
        <h3 className="cond-off-h">Quando compri per rivendere</h3>
        <ResaleSection />
      </section>

      {msg && (
        <p className="notice" key={msg}>
          {msg}
        </p>
      )}

      <section className="pg-sec" aria-label="File e app" style={{ '--d': 3 } as CSSProperties}>
        <div className="pg-sec-h">
          <h2>File e app</h2>
        </div>
        <div className="lp">
          <Link to="/esporta" className="lp-row">
            <FileDown />
            <span className="lp-t">
              <b>Esporta</b>
              <small>Excel, report PDF, CSV</small>
            </span>
            <ChevronRight className="chev" />
          </Link>
          <Link to="/importa" className="lp-row">
            <FileSpreadsheet />
            <span className="lp-t">
              <b>Importa</b>
              <small>Cardmarket, UnaCollezione, Kyub, un tuo foglio</small>
            </span>
            <ChevronRight className="chev" />
          </Link>
          <Link to="/telegram" className="lp-row">
            <Send />
            <span className="lp-t">
              <b>Telegram</b>
              <small>il tuo bot: foto, domande e avvisi in chat</small>
            </span>
            <ChevronRight className="chev" />
          </Link>
          <Link to="/widget" className="lp-row">
            <LayoutGrid />
            <span className="lp-t">
              <b>Widget</b>
              <small>valore, avvisi e pulsanti sulla Home di Android</small>
            </span>
            <ChevronRight className="chev" />
          </Link>
          <Link to="/riconoscimento" className="lp-row">
            <ScanSearch />
            <span className="lp-t">
              <b>Riconoscimento</b>
              <small>riconoscimento nuovo e foto imparate</small>
            </span>
            <ChevronRight className="chev" />
          </Link>
          {installed || !canInstall ? (
            <div className="lp-row">
              <MonitorSmartphone />
              <span className="lp-t">
                <b>Installa l'app</b>
                <small>
                  {installed
                    ? 'già installata su questo dispositivo'
                    : 'Android: menu ⋮ di Chrome, poi “Installa app”. PC: icona nella barra degli indirizzi'}
                </small>
              </span>
            </div>
          ) : (
            <button className="lp-row" onClick={() => promptInstall()}>
              <MonitorSmartphone />
              <span className="lp-t">
                <b>Installa l'app</b>
                <small>a schermo intero e funziona anche senza rete</small>
              </span>
              <ChevronRight className="chev" />
            </button>
          )}
        </div>
      </section>

      <p className="pg-foot">
        Spazio usato {storage ? `${storage.mb.toFixed(1).replace('.', ',')} MB` : '…'},{' '}
        {storage?.persisted ? 'archivio protetto dalla pulizia automatica' : 'archivio non ancora protetto'}. Dati Pokémon da TCGdex, Magic da
        Scryfall, prezzi da Cardmarket. La Mia Collezione non è affiliata a questi servizi.
      </p>
    </div>
  )
}
