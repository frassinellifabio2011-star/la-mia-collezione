// Perché è cambiato il valore della collezione (Valore › Statistiche › Perché?)
import { useEffect, useState } from 'react'
import { PageHead } from '../components/SectionNav'
import { recordQty, loadWhy, type WhyData } from '../lib/valueWhy'
import { euro } from '../lib/value'

const PERIODS = [
  { d: 7, label: 'Settimana', hero: 'Questa settimana' },
  { d: 30, label: 'Mese', hero: 'Questo mese' },
  { d: 365, label: 'Anno', hero: 'Quest’anno' },
]
const signed = (n: number) => `${n >= 0 ? '+' : '−'}${euro(Math.abs(n))}`
const day = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'short' })

export function ValueWhyPage() {
  const [days, setDays] = useState(7)
  const [data, setData] = useState<WhyData | null>()
  useEffect(() => {
    let on = true
    recordQty()
      .catch(() => undefined)
      .then(() => loadWhy(days))
      .then((d) => on && setData(d ?? null))
    return () => {
      on = false
    }
  }, [days])
  const p = PERIODS.find((x) => x.d === days)!
  const w = data?.why
  const parts = w ? [w.added, w.removed, w.market, w.other] : []
  const scale = parts.reduce((a, x) => a + Math.abs(x), 0) || 1
  const seg = (x: number, cls: string, label: string) => (Math.abs(x) >= 0.01 ? <span className={`vw-seg ${cls}`} style={{ flex: Math.abs(x) / scale }} title={label} /> : null)

  return (
    <div className="page-pad narrow-page vw-page">
      <PageHead section="valore" title="Valore della collezione" meta="perché è cambiato" />
      <div className="segmented three vw-periods" role="radiogroup" aria-label="Periodo">
        <span className="seg-pill" style={{ transform: `translateX(${PERIODS.findIndex((x) => x.d === days) * 100}%)` }} />
        {PERIODS.map((x) => (
          <button key={x.d} role="radio" aria-checked={days === x.d} className={days === x.d ? 'active' : ''} onClick={() => setDays(x.d)}>
            {x.label}
          </button>
        ))}
      </div>
      {data === undefined ? (
        <p className="muted">Faccio i conti…</p>
      ) : !w ? (
        <p className="muted">Il valore si registra giorno per giorno, a ogni apertura dell’app. Torna tra qualche giorno per vedere cosa è cambiato e perché.</p>
      ) : (
        <>
          <section className="acq-hero vw-hero">
            <small>
              {p.hero} · dal {day(data!.from)}
            </small>
            <b className="vw-total">{signed(w.total)}</b>
            <div className="vw-bar" aria-hidden="true">
              {seg(w.added, 'add', 'carte aggiunte')}
              {seg(w.market, w.market >= 0 ? 'up' : 'down', 'mercato')}
              {seg(w.removed, 'out', 'carte uscite')}
              {seg(w.other, 'oth', 'altro')}
            </div>
            <div className="vw-legend">
              {Math.abs(w.added) >= 0.01 && (
                <span>
                  <i className="add" /> <b>{signed(w.added)}</b> carte che hai aggiunto
                </span>
              )}
              <span>
                <i className={w.market >= 0 ? 'up' : 'down'} /> <b>{signed(w.market)}</b> il mercato
              </span>
              {Math.abs(w.removed) >= 0.01 && (
                <span>
                  <i className="out" /> <b>{signed(w.removed)}</b> carte vendute o tolte
                </span>
              )}
              {Math.abs(w.other) >= 1 && (
                <span>
                  <i className="oth" /> <b>{signed(w.other)}</b> altro (sigillati, pezzi unici, prezzi a mano)
                </span>
              )}
            </div>
          </section>

          {w.movers.length > 0 && (
            <>
              {w.topShare != null && w.topShare >= 0.5 && (
                <section className="buy-box vw-say">
                  <b>Il mercato:</b> {Math.min(3, w.movers.length) === 1 ? 'una carta spiega' : `${Math.min(3, w.movers.length)} carte spiegano`} il {Math.round(w.topShare * 100)}% {w.market >= 0 ? 'della salita' : 'della discesa'}.
                  {w.restCount > 0 && ` Le altre ${w.restCount} si sono mosse in tutto di ${signed(w.restMoved)}.`}
                </section>
              )}
              <section className="pg-sec">
                <div className="pg-sec-h">
                  <h2>Si sono mosse di più</h2>
                </div>
                <div className="buy-box vw-list">
                  {w.movers.slice(0, 6).map((m) => (
                    <div key={m.k} className="vw-row">
                      <span className="lp-t">
                        <b>{m.name}</b>
                        <small>
                          {m.pThen != null && m.pNow != null ? `${euro(m.pThen)} → ${euro(m.pNow)}` : ''}
                          {m.qty > 1 ? ` · ne hai ${m.qty}` : ''}
                        </small>
                      </span>
                      <b className={`vw-amt ${m.amount >= 0 ? 'up' : 'down'}`}>{signed(m.amount)}</b>
                    </div>
                  ))}
                </div>
              </section>
            </>
          )}

          <section className="pg-sec">
            <div className="pg-sec-h">
              <h2>Carte nuove e uscite</h2>
            </div>
            <div className="buy-box vw-list">
              {w.events.slice(0, 10).map((e) => (
                <div key={e.k} className="vw-row">
                  <span className="lp-t">
                    <b>{e.name}</b>
                    <small>
                      {e.delta > 0 ? (e.delta > 1 ? `${e.delta} copie aggiunte` : 'aggiunta') : e.delta < -1 ? `${-e.delta} copie uscite` : 'venduta o tolta'} · {day(e.d)}
                    </small>
                  </span>
                  <b className={`vw-amt ${e.delta > 0 ? 'add' : 'down'}`}>{e.delta > 0 ? '+' : '−'}{euro(e.value)}</b>
                </div>
              ))}
              {!w.events.length && <p className="muted small">Nessuna carta aggiunta o tolta in questo periodo.</p>}
              {w.events.length > 10 && <p className="muted small">+ altre {w.events.length - 10}</p>}
            </div>
            {data!.partial && <p className="muted small">Le carte aggiunte prima di oggi le ricavo da acquisti e vendite segnati: da adesso l’app registra ogni cambio di copie.</p>}
          </section>
        </>
      )}
    </div>
  )
}
