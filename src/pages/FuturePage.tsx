// Futuro della collezione (idea 63): quanto potrebbe valere tra 3, 6 o 12 mesi e quali pezzi spostano di più il totale.
import { Telescope } from 'lucide-react'
import { useMemo, useState } from 'react'
import { CardSheet } from '../components/CardSheet'
import { FutureChart } from '../components/FutureChart'
import { useFutureItems } from '../lib/useReprint'
import { idx } from '../components/common'
import { PageHead } from '../components/SectionNav'
import { UniqueSheet } from '../components/UniqueSheet'
import { forecast } from '../lib/futureCore'
import { euro } from '../lib/value'

const SPANS = [3, 6, 12] as const

export function FuturePage() {
  const [months, setMonths] = useState<(typeof SPANS)[number]>(6)
  const [open, setOpen] = useState<string>()
  const items = useFutureItems()
  const f = useMemo(() => (items ? forecast(items, months) : undefined), [items, months])

  return (
    <div className="page-pad narrow-page fut-page">
      <PageHead section="valore" title="Futuro della collezione" meta="quanto potrebbe valere tra qualche mese" />
      <div className="row gap filters" role="radiogroup" aria-label="Fra quanto">
        {SPANS.map((m) => (
          <button key={m} role="radio" aria-checked={months === m} className={`chip ${months === m ? 'active' : ''}`} onClick={() => setMonths(m)}>
            {m} mesi
          </button>
        ))}
      </div>

      {!f ? (
        <div className="fut-card skeleton" aria-label="Calcolo in corso" />
      ) : f.total === 0 ? (
        <div className="empty-state">
          <Telescope className="empty-icon" />
          <h2>Ancora niente da prevedere</h2>
          <p>Quando nella collezione ci sono pezzi con un prezzo, qui vedi quanto potrebbero valere tra qualche mese.</p>
        </div>
      ) : (
        <>
          <section className="fut-card" aria-label="Previsione">
            <div className="fut-three">
              <div>
                <small>se va male</small>
                <b className="num fut-lo">{euro(f.end.lo90)}</b>
              </div>
              <div>
                <small>più probabile</small>
                <b className="num fut-mid-n">{euro(f.end.mid)}</b>
              </div>
              <div>
                <small>se va bene</small>
                <b className="num fut-hi">{euro(f.end.hi90)}</b>
              </div>
            </div>
            <FutureChart f={f} items={items!} months={months} />
            <p className="fut-note">Fascia chiara: 9 volte su 10 il valore finisce qui. Fascia scura: 1 volta su 2. Oggi vale {euro(f.total)}.</p>
          </section>

          <div className="pg-sec-h">
            <h2>Chi pesa di più</h2>
            <span className="muted small">
              {f.weights.length} {f.weights.length === 1 ? 'pezzo' : 'pezzi'} = {f.topShare}% del valore
            </span>
          </div>
          <div className="lp">
            {f.weights.map((w, i) => (
              <button key={w.key} className="lp-row" style={idx(i)} onClick={() => setOpen(w.key)}>
                <span className="lp-t">
                  <b>{w.name}</b>
                  <small>
                    {euro(w.value)} · {w.label}
                  </small>
                </span>
                <b className="num gold-text">{w.swing ? `±${w.swing}%` : 'fisso'}</b>
              </button>
            ))}
          </div>
          <p className="muted small fut-foot">
            È una stima, non una promessa: guarda quanto si sono mossi i prezzi passati dei tuoi pezzi ({f.known}% del valore ha uno storico; per gli altri uso un movimento tipico). Blu-ray e pezzi unici restano al valore di oggi.
          </p>
        </>
      )}
      {open && (open.startsWith('unique:') ? <UniqueSheet uniqueKey={open} onClose={() => setOpen(undefined)} /> : open.startsWith('movie:') ? null : <CardSheet start="prezzo" cardKey={open} onClose={() => setOpen(undefined)} />)}
    </div>
  )
}
