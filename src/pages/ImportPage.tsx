import { ask } from '../components/Ask'
import { Check, ChevronLeft, FileSpreadsheet, Images, Loader2, Undo2, Upload } from 'lucide-react'
import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { Game } from '../db'
import { refreshAllPrices } from '../lib/catalog'
import {
  applyImport,
  FIELD_LABEL,
  guessMapping,
  matchRows,
  readTable,
  toRows,
  undoImport,
  type Field,
  type Matched,
  type Unmatched,
} from '../lib/importer'
import { showToast } from '../lib/toast'
import { GAME_LABEL } from '../lib/value'

type Step = 'file' | 'columns' | 'review' | 'done'
const FIELDS = Object.keys(FIELD_LABEL) as Field[]

export function ImportPage() {
  const navigate = useNavigate()
  const fileRef = useRef<HTMLInputElement>(null)
  const [step, setStep] = useState<Step>('file')
  const [fileName, setFileName] = useState('')
  const [table, setTable] = useState<string[][]>([])
  const [hasHeader, setHasHeader] = useState(true)
  const [mapping, setMapping] = useState<Field[]>([])
  const [game, setGame] = useState<Game>('pokemon')
  const [busy, setBusy] = useState<string>()
  const [result, setResult] = useState<{ matched: Matched[]; unmatched: Unmatched[] }>()
  const [saved, setSaved] = useState<Awaited<ReturnType<typeof applyImport>>>()

  const onFile = async (f?: File) => {
    if (!f) return
    setBusy('Leggo il file…')
    try {
      const t = await readTable(f)
      if (t.length < 1) throw new Error('Il file è vuoto')
      setTable(t)
      setFileName(f.name)
      setMapping(guessMapping(t[0]))
      setStep('columns')
    } catch (e) {
      showToast((e as Error).message, { tone: 'error' })
    }
    setBusy(undefined)
  }

  const analyze = async () => {
    setBusy('Analizzo…')
    try {
      const rows = toRows(table, mapping, game, hasHeader)
      setResult(await matchRows(rows, setBusy))
      setStep('review')
    } catch (e) {
      showToast((e as Error).message, { tone: 'error' })
    }
    setBusy(undefined)
  }

  const doImport = async () => {
    if (!result) return
    setBusy('Aggiungo le carte…')
    setSaved(await applyImport(result.matched))
    setBusy(undefined)
    setStep('done')
  }

  const cols = table[0]?.length ?? 0
  const preview = table.slice(hasHeader ? 1 : 0, (hasHeader ? 1 : 0) + 4)
  const copies = result?.matched.reduce((a, m) => a + m.row.qty, 0) ?? 0
  const canAnalyze = mapping.includes('set') && (mapping.includes('number') || mapping.includes('name'))

  return (
    <div className="page-pad narrow-page import-page">
      <header className="set-head" style={{ marginBottom: 18 }}>
        <button className="btn ghost icon" onClick={() => navigate(-1)} aria-label="Indietro">
          <ChevronLeft />
        </button>
        <div>
          <div className="eyebrow">Carte</div>
          <h1>Importa da file</h1>
        </div>
      </header>

      <ol className="steps">
        {(['file', 'columns', 'review', 'done'] as Step[]).map((s, i) => (
          <li key={s} className={step === s ? 'current' : ['file', 'columns', 'review', 'done'].indexOf(step) > i ? 'done' : ''}>
            {['File', 'Colonne', 'Controllo', 'Fatto'][i]}
          </li>
        ))}
      </ol>

      {step === 'file' && (
        <section className="card-box">
          <h2>
            <FileSpreadsheet />
            Scegli il file
          </h2>
          <p className="muted">
            Funziona con file <b>CSV</b> o <b>Excel (.xlsx)</b>: l'esportazione di Cardmarket o di UnaCollezione, oppure un tuo
            foglio. Servono almeno il <b>set</b> e il <b>numero</b> (o il nome) di ogni carta; quantità, lingua, condizioni, foil
            e prezzo pagato sono facoltativi.
          </p>
          <button className="btn" onClick={() => fileRef.current?.click()} disabled={!!busy}>
            {busy ? <Loader2 className="spin" /> : <Upload />}
            Scegli file
          </button>
          <input ref={fileRef} type="file" accept=".csv,.tsv,.txt,.xlsx,text/csv" hidden onChange={(e) => onFile(e.target.files?.[0])} />
        </section>
      )}
      {step === 'file' && (
        <section className="card-box">
          <h2>
            <Images />
            Dagli screenshot di Kyub
          </h2>
          <p className="muted">
            Hai le liste di un set su Kyub (possedute, scambiabili, mancanti)? Salva le immagini di "Condividi" e caricale: leggo
            numeri e copie e uso le immagini come foto delle tue carte.
          </p>
          <button className="btn ghost" onClick={() => navigate('/importa/kyub')}>
            <Images />
            Importa da Kyub
          </button>
        </section>
      )}

      {step === 'columns' && (
        <>
          <section className="card-box">
            <h2>Cosa c'è in ogni colonna</h2>
            <p className="muted small">
              {fileName} · {table.length - (hasHeader ? 1 : 0)} righe. Ho provato a indovinare: controlla e correggi se serve.
            </p>
            <label className="row gap small" style={{ marginBottom: 12 }}>
              <input type="checkbox" checked={hasHeader} onChange={(e) => setHasHeader(e.target.checked)} style={{ width: 'auto' }} />
              La prima riga contiene i nomi delle colonne
            </label>
            <div className="map-grid">
              {Array.from({ length: cols }, (_, i) => (
                <div key={i} className="map-col">
                  <div className="map-head">{hasHeader ? table[0][i] || `Colonna ${i + 1}` : `Colonna ${i + 1}`}</div>
                  <select value={mapping[i] ?? 'ignore'} onChange={(e) => setMapping((m) => m.map((x, j) => (j === i ? (e.target.value as Field) : x)))}>
                    {FIELDS.map((f) => (
                      <option key={f} value={f}>
                        {FIELD_LABEL[f]}
                      </option>
                    ))}
                  </select>
                  <div className="map-sample muted small">
                    {preview.map((r, k) => (
                      <div key={k}>{r[i] || '·'}</div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </section>
          {!mapping.includes('game') && (
            <section className="card-box">
              <h2>Di che gioco sono le carte?</h2>
              <div className="row gap">
                {(['pokemon', 'magic'] as Game[]).map((g) => (
                  <button key={g} className={`chip ${game === g ? 'active' : ''}`} onClick={() => setGame(g)}>
                    {GAME_LABEL[g]}
                  </button>
                ))}
              </div>
            </section>
          )}
          {!canAnalyze && <p className="warn-box">Indica almeno la colonna del set e quella del numero (o del nome).</p>}
          <div className="row gap">
            <button className="btn" onClick={analyze} disabled={!canAnalyze || !!busy}>
              {busy ? <Loader2 className="spin" /> : <Check />}
              {busy ?? 'Analizza'}
            </button>
            <button className="btn ghost" onClick={() => setStep('file')}>
              Cambia file
            </button>
          </div>
        </>
      )}

      {step === 'review' && result && (
        <>
          <div className="tiles two">
            <div className="stat-tile">
              <div className="stat-label">Riconosciute</div>
              <div className="stat-num num up">{result.matched.length}</div>
              <div className="muted small">{copies.toLocaleString('it-IT')} copie</div>
            </div>
            <div className="stat-tile">
              <div className="stat-label">Da controllare</div>
              <div className={`stat-num num ${result.unmatched.length ? 'down' : ''}`}>{result.unmatched.length}</div>
              <div className="muted small">non verranno importate</div>
            </div>
          </div>
          {result.unmatched.length > 0 && (
            <section className="card-box">
              <h2>Righe non riconosciute</h2>
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Riga</th>
                      <th>Carta</th>
                      <th>Motivo</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.unmatched.slice(0, 200).map((u) => (
                      <tr key={u.row.line}>
                        <td className="num">{u.row.line}</td>
                        <td>
                          {[u.row.number, u.row.name].filter(Boolean).join(' ')}
                          {u.row.setText ? <span className="muted"> · {u.row.setText}</span> : ''}
                        </td>
                        <td className="muted">{u.reason}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="muted small">Puoi correggerle nel file e importarlo di nuovo: le carte già importate non si duplicano se togli quelle righe.</p>
            </section>
          )}
          <div className="row gap">
            <button className="btn" onClick={doImport} disabled={!result.matched.length || !!busy}>
              {busy ? <Loader2 className="spin" /> : <Check />}
              Importa {copies.toLocaleString('it-IT')} copie
            </button>
            <button className="btn ghost" onClick={() => setStep('columns')}>
              Indietro
            </button>
          </div>
        </>
      )}

      {step === 'done' && saved && (
        <section className="card-box">
          <h2>
            <Check />
            Importazione completata
          </h2>
          <p className="muted">
            {copies.toLocaleString('it-IT')} copie aggiunte alla collezione. I prezzi delle carte Pokémon si scaricano quando le
            apri, oppure tutti insieme qui sotto (con tante carte ci vuole qualche minuto).
          </p>
          <div className="row gap wrap">
            <button className="btn" onClick={() => navigate('/')}>
              Vai alla collezione
            </button>
            <button
              className="btn ghost"
              disabled={!!busy}
              onClick={async () => {
                setBusy('Aggiorno i prezzi…')
                await refreshAllPrices((d, t) => setBusy(`Aggiorno i prezzi… ${d}/${t}`))
                setBusy(undefined)
                showToast('Prezzi aggiornati')
              }}
            >
              {busy ? <Loader2 className="spin" /> : null}
              {busy ?? 'Aggiorna i prezzi'}
            </button>
            <button
              className="btn danger"
              onClick={async () => {
                if (!(await ask({ title: 'Annullare l’importazione?', text: 'Le quantità tornano com’erano prima.', ok: 'Annulla importazione', cancel: 'Tienila', danger: true }))) return
                await undoImport(saved)
                showToast('Importazione annullata')
                setStep('file')
              }}
            >
              <Undo2 />
              Annulla importazione
            </button>
          </div>
        </section>
      )}
    </div>
  )
}
