import { ChevronLeft, FileDown, Loader2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CardImage } from '../components/CardImage'
import { Photo } from '../components/Photo'
import { collectExport, type ExportData } from '../lib/exporter'
import { FORMAT_LABEL, movieValue } from '../lib/movies'
import { KIND_LABEL, uniqueValue } from '../lib/uniques'
import { euro, VARIANT_LABEL } from '../lib/value'

/**
 * Report stampabile della collezione: "Salva come PDF" usa la stampa del telefono/PC.
 * Pensato anche per l'assicurazione: data, valori, posizioni, foto dei pezzi più preziosi.
 */
export function ReportPage() {
  const navigate = useNavigate()
  const [d, setD] = useState<ExportData>()
  const [full, setFull] = useState(true)
  const [photos, setPhotos] = useState(true)

  useEffect(() => {
    collectExport().then(setD)
  }, [])

  const top = useMemo(() => (d ? [...d.lines].sort((a, b) => b.total - a.total).slice(0, 12) : []), [d])
  const bySet = useMemo(() => {
    const m = new Map<string, ExportData['lines']>()
    for (const l of d?.lines ?? []) {
      const k = `${l.game} · ${l.set.name}`
      if (!m.has(k)) m.set(k, [])
      m.get(k)!.push(l)
    }
    return [...m.entries()]
  }, [d])

  if (!d)
    return (
      <div className="page-pad route-loading">
        <Loader2 className="spin" />
      </div>
    )

  const copies = d.lines.reduce((a, l) => a + l.qty, 0)

  return (
    <div className="page-pad report">
      <div className="report-tools no-print">
        <button className="btn ghost icon" onClick={() => navigate(-1)} aria-label="Indietro">
          <ChevronLeft />
        </button>
        <label className="check">
          <input type="checkbox" checked={full} onChange={(e) => setFull(e.target.checked)} />
          Elenco completo delle carte
        </label>
        <label className="check">
          <input type="checkbox" checked={photos} onChange={(e) => setPhotos(e.target.checked)} />
          Immagini
        </label>
        <button className="btn" onClick={() => window.print()}>
          <FileDown />
          Salva come PDF
        </button>
      </div>
      <p className="muted small no-print">
        Nella finestra di stampa scegli <b>“Salva come PDF”</b> come stampante. Sul telefono: menu Condividi o Stampa → Salva come PDF.
      </p>

      <article className="report-doc">
        <header className="report-head">
          <div>
            <div className="report-kicker">Inventario della collezione</div>
            <h1>La Mia Collezione</h1>
            <div className="report-date">
              Aggiornato al {d.date.toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' })}
            </div>
          </div>
          <div className="report-total">
            <small>Valore stimato</small>
            <b>{euro(d.value.total)}</b>
          </div>
        </header>

        <table className="report-table summary">
          <thead>
            <tr>
              <th>Sezione</th>
              <th className="r">Pezzi</th>
              <th className="r">Valore</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Carte collezionabili</td>
              <td className="r">{copies.toLocaleString('it-IT')}</td>
              <td className="r">{euro(d.value.cards)}</td>
            </tr>
            <tr>
              <td>Blu-ray, 4K e DVD</td>
              <td className="r">{d.movies.length}</td>
              <td className="r">{euro(d.value.movies)}</td>
            </tr>
            <tr>
              <td>Pezzi unici e sigillati</td>
              <td className="r">{d.uniques.reduce((a, u) => a + (u.qty ?? 1), 0)}</td>
              <td className="r">{euro(d.value.uniques)}</td>
            </tr>
          </tbody>
          <tfoot>
            <tr>
              <td>Totale</td>
              <td />
              <td className="r">{euro(d.value.total)}</td>
            </tr>
          </tfoot>
        </table>
        <p className="report-note">
          Valori delle carte: tendenza Cardmarket alla data del report (o il valore inserito per le copie gradate). Blu-ray e pezzi unici:
          valore stimato inserito dal collezionista.
        </p>

        {top.length > 0 && (
          <section className="report-section">
            <h2>Le carte più preziose</h2>
            <div className="report-top">
              {top.map((l, i) => (
                <div key={i} className="report-top-item">
                  {photos && <CardImage card={l.card} />}
                  <b>{l.card.name}</b>
                  <span>
                    {l.set.name} · {l.card.num}
                    {l.grade ? ` · ${l.grade}` : ''}
                  </span>
                  <span>
                    {l.qty > 1 ? `${l.qty} × ${euro(l.unit)} = ` : ''}
                    <b>{euro(l.total)}</b>
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}

        {d.uniques.length > 0 && (
          <section className="report-section">
            <h2>Pezzi unici e sigillati</h2>
            <div className="report-uniques">
              {d.uniques.map((u) => (
                <div key={u.key} className="report-unique">
                  {photos && <Photo imageKey={u.photos[0]} />}
                  <div>
                    <b>{u.title}</b>
                    <span>
                      {KIND_LABEL[u.kind]}
                      {u.artist ? ` · ${u.artist}` : ''}
                      {u.edition ? ` · ${u.edition}` : ''}
                      {(u.qty ?? 1) > 1 ? ` · ${u.qty} pezzi` : ''}
                    </span>
                    {u.location && <span>Posizione: {u.location}</span>}
                    <b className="r">{euro(uniqueValue(u))}</b>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {d.movies.length > 0 && (
          <section className="report-section">
            <h2>Blu-ray</h2>
            <table className="report-table">
              <thead>
                <tr>
                  <th>Titolo</th>
                  <th>Formato</th>
                  <th>Edizione</th>
                  <th>Posizione</th>
                  <th className="r">Valore</th>
                </tr>
              </thead>
              <tbody>
                {d.movies.map((m) => (
                  <tr key={m.key}>
                    <td>
                      {m.title}
                      {m.year ? ` (${m.year})` : ''}
                    </td>
                    <td>{FORMAT_LABEL[m.format]}</td>
                    <td>{m.edition}</td>
                    <td>{m.location}</td>
                    <td className="r">{movieValue(m) ? euro(movieValue(m)) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}

        {full && bySet.length > 0 && (
          <section className="report-section">
            <h2>Elenco delle carte</h2>
            {bySet.map(([name, lines]) => (
              <div key={name} className="report-set">
                <h3>
                  {name}
                  <span>{euro(lines.reduce((a, l) => a + l.total, 0))}</span>
                </h3>
                <table className="report-table compact">
                  <thead>
                    <tr>
                      <th>N.</th>
                      <th>Carta</th>
                      <th>Variante</th>
                      <th className="r">Qtà</th>
                      <th>Dettagli</th>
                      <th>Posizione</th>
                      <th className="r">Valore</th>
                    </tr>
                  </thead>
                  <tbody>
                    {lines.map((l, i) => (
                      <tr key={i}>
                        <td>{l.card.num}</td>
                        <td>{l.card.name}</td>
                        <td>{VARIANT_LABEL[l.variant]}</td>
                        <td className="r">{l.qty}</td>
                        <td>{[l.lang, l.cond, l.firstEd ? '1ª ed.' : '', l.grade].filter(Boolean).join(' · ')}</td>
                        <td>{l.location}</td>
                        <td className="r">{l.unit != null ? euro(l.total) : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}
          </section>
        )}
        <footer className="report-foot">La Mia Collezione · report generato il {d.date.toLocaleString('it-IT')}</footer>
      </article>
    </div>
  )
}
