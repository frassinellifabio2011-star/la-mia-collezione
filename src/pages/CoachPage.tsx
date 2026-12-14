// Il tuo allenatore (Valore › Il tuo allenatore): le abitudini che ti costano o ti fanno guadagnare
import { useEffect, useState } from 'react'
import { PageHead } from '../components/SectionNav'
import { loadCoach } from '../lib/coach'
import { MIN_BUYS, MIN_SALES, type Coach } from '../lib/coachCore'
import { euro } from '../lib/value'

const month = () => new Date().toLocaleDateString('it-IT', { month: 'long' })

export function CoachPage() {
  const [c, setC] = useState<Coach>()
  useEffect(() => {
    loadCoach().then(setC)
  }, [])
  const meta = c ? `da ${c.buys} ${c.buys === 1 ? 'acquisto' : 'acquisti'} e ${c.sales} ${c.sales === 1 ? 'vendita' : 'vendite'}` : ''
  return (
    <div className="page-pad narrow-page coach-page">
      <PageHead section="valore" title="Il tuo allenatore" meta={meta} />
      {!c ? (
        <p className="muted">Guardo i tuoi acquisti e le tue vendite…</p>
      ) : !c.ready ? (
        <section className="buy-box coach-start">
          <b>Mi servono ancora un po’ di acquisti</b>
          <p>
            Ne hai segnati {c.buys}
            {c.sales ? ` e ${c.sales} ${c.sales === 1 ? 'vendita' : 'vendite'}` : ''}. Dopo {MIN_BUYS} acquisti, o {MIN_SALES} vendite, ti dico le tue prime abitudini. Più ne segni, più i consigli sono giusti.
          </p>
          <span className="acq-bar coach-bar" aria-hidden="true">
            <span style={{ width: `${Math.max(4, c.progress * 100)}%` }} />
          </span>
          <p className="muted small">Gli acquisti si segnano dalla scheda di una carta («Segna un acquisto») o dalla Fiera; le vendite da Investimenti.</p>
        </section>
      ) : (
        <>
          {c.advice && (
            <section className="acq-hero">
              <small>Il consiglio di {month()}</small>
              <p className="coach-advice">{c.advice}</p>
            </section>
          )}
          {!c.habits.length ? (
            <p className="muted">Per ora non vedo abitudini che ti costano: i tuoi acquisti e le tue vendite sono in linea con il mercato.</p>
          ) : (
            <section className="pg-sec">
              <div className="pg-sec-h">
                <h2>Le tue abitudini</h2>
                <span>dalla più costosa</span>
              </div>
              {c.habits.map((h) => (
                <article key={h.id + (h.w ?? '')} className="buy-box coach-habit">
                  <div className="coach-h">
                    <b>{h.title}</b>
                    <span className={h.good ? 'good' : 'bad'}>{h.good ? (h.money > 0 ? `ti fa guadagnare ${euro(h.money)}` : 'ti fa guadagnare') : `ti costa ${euro(h.money)}`}</span>
                  </div>
                  <p>{h.text}</p>
                  <p className="coach-fix">
                    <b>Cosa fare:</b> {h.fix}
                  </p>
                </article>
              ))}
            </section>
          )}
          <p className="muted small">Uso solo i tuoi dati: la pagella degli acquisti, le vendite e lo storico dei prezzi. Un’abitudine compare solo quando ci sono almeno 3 casi.</p>
        </>
      )}
    </div>
  )
}
