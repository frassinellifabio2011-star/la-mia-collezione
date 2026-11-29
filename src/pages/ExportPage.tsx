import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronLeft, FileDown, FileSpreadsheet, FileText, Loader2, RefreshCw } from 'lucide-react'
import { db } from '../db'
import { refreshAllPrices } from '../lib/catalog'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { collectExport, exportCsv, exportXlsx } from '../lib/exporter'
import { showToast } from '../lib/toast'

/** Profilo → Esporta la collezione */
export function ExportPage() {
  const navigate = useNavigate()
  const [busy, setBusy] = useState<string>()
  const [prices, setPrices] = useState<string>()
  // carte possedute ancora senza prezzo (i prezzi Pokémon si scaricano quando apri la carta)
  const noPrice = useLiveQuery(async () => {
    const owned = (await db.owned.toArray()).filter((o) => o.total > 0 && o.game !== 'custom')
    const cards = await db.cards.bulkGet(owned.map((o) => o.cardKey))
    return cards.filter((c) => c && c.manualPrice == null && !Object.values(c.prices ?? {}).some((v) => v != null)).length
  })

  const run = async (kind: 'xlsx' | 'csv') => {
    setBusy(kind)
    try {
      const d = await collectExport()
      const r = kind === 'xlsx' ? await exportXlsx(d) : await exportCsv(d)
      if (r === 'downloaded') showToast('File scaricato')
    } catch (e) {
      console.error(e)
      showToast('Esportazione non riuscita', { tone: 'error' })
    }
    setBusy(undefined)
  }

  return (
    <div className="page-pad narrow-page">
      <header className="set-head" style={{ marginBottom: 18 }}>
        <button className="btn ghost icon" onClick={() => navigate(-1)} aria-label="Indietro">
          <ChevronLeft />
        </button>
        <div>
          <div className="eyebrow">Profilo</div>
          <h1>Esporta la collezione</h1>
        </div>
      </header>

      {!!noPrice && (
        <section className="card-box export-option warn-card">
          <h2>
            <RefreshCw />
            Prima aggiorna i prezzi
          </h2>
          <p className="muted">
            {noPrice.toLocaleString('it-IT')} carte non hanno ancora un prezzo: nell'esportazione il loro valore resterebbe vuoto. Aggiornali
            ora (con tante carte ci vuole qualche minuto).
          </p>
          <button
            className="btn ghost"
            disabled={!!prices}
            onClick={async () => {
              setPrices('Aggiorno…')
              await refreshAllPrices((d, t) => setPrices(`Aggiorno… ${d}/${t}`))
              setPrices(undefined)
              showToast('Prezzi aggiornati')
            }}
          >
            {prices ? <Loader2 className="spin" /> : <RefreshCw />}
            {prices ?? 'Aggiorna i prezzi'}
          </button>
        </section>
      )}

      <section className="card-box export-option">
        <h2>
          <FileSpreadsheet />
          Excel
        </h2>
        <p className="muted">
          Un file con un foglio per ogni parte: riepilogo, carte (con lingua, condizioni, gradazione, posizione e valore), Blu-ray, pezzi
          unici e sigillati, desideri.
        </p>
        <button className="btn" onClick={() => run('xlsx')} disabled={!!busy}>
          {busy === 'xlsx' ? <Loader2 className="spin" /> : <FileDown />}
          Scarica Excel
        </button>
      </section>

      <section className="card-box export-option">
        <h2>
          <FileText />
          Report PDF
        </h2>
        <p className="muted">
          Un documento impaginato con data, valore totale, le carte più preziose con le immagini, pezzi unici, Blu-ray ed elenco completo:
          utile per l'assicurazione o per avere una copia leggibile.
        </p>
        <Link to="/report" className="btn">
          <FileText />
          Apri il report
        </Link>
      </section>

      <section className="card-box export-option">
        <h2>
          <FileSpreadsheet />
          CSV
        </h2>
        <p className="muted">
          Elenco semplice delle carte, apribile con qualsiasi programma. Si può anche reimportare nell'app (Profilo → Importa da file).
        </p>
        <button className="btn ghost" onClick={() => run('csv')} disabled={!!busy}>
          {busy === 'csv' ? <Loader2 className="spin" /> : <FileDown />}
          Scarica CSV
        </button>
      </section>
    </div>
  )
}
