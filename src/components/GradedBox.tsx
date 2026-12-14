// Nella scheda di una carta Pokémon: quanto vale gradata, per casa (PSA, CGC, BGS, SGC) e voto, e se conviene gradarla.
import { useLiveQuery } from 'dexie-react-hooks'
import { Award } from 'lucide-react'
import { useEffect, useState } from 'react'
import { db, type CardRec, type OwnedRec } from '../db'
import { usdRate } from '../lib/catalog'
import { askGraded, gradedOf, isAsked } from '../lib/graded'
import { gradeAdvice, mine, table } from '../lib/gradedCore'
import { showToast } from '../lib/toast'
import { euro, fitVariant, priceFor } from '../lib/value'

export function GradedBox({ card, owned }: { card: CardRec; owned?: OwnedRec }) {
  const rec = useLiveQuery(() => gradedOf(card.key), [card.key])
  const asked = useLiveQuery(() => isAsked(card.key), [card.key])
  const meta = useLiveQuery(() => db.meta.get('grp'), [])
  const [rate, setRate] = useState(0.92)
  useEffect(() => {
    usdRate().then(setRate)
  }, [])
  const t = table(rec, rate)
  const lot = owned?.lots?.find((l) => l.grade)
  const my = mine(t, lot?.grade?.by, lot?.grade?.score)
  const raw = priceFor(card, fitVariant(card, 'normal'))
  const adv = gradeAdvice(t, raw)
  if (meta === undefined && rec === undefined && asked === undefined) return null

  if (!t)
    return (
      <section className="gr-box gr-empty" aria-label="Prezzi delle gradate">
        <Award aria-hidden="true" />
        {rec?.miss ? (
          <p className="muted small">Non ho trovato vendite di questa carta gradata.</p>
        ) : asked || lot ? (
          <p className="muted small">Prezzi delle gradate in arrivo: si aggiornano di notte (fino a 45 carte a notte).</p>
        ) : (
          <button
            className="link-btn"
            onClick={async () => {
              await askGraded(card.key)
              showToast('Domani trovi qui i prezzi delle gradate')
            }}
          >
            Quanto vale gradata?
          </button>
        )}
      </section>
    )

  return (
    <section className="gr-box" aria-label="Prezzi delle gradate">
      {my && (
        <div className="gr-mine">
          <span>
            La tua copia · {my.company} {my.grade}
          </span>
          <b className="num">≈ {euro(my.eur)}</b>
          <small>
            mediana di {my.n} {my.n === 1 ? 'vendita' : 'vendite'}
            {raw ? ` · non gradata ${euro(raw)}` : ''}
          </small>
        </div>
      )}
      <div className="gr-h">
        <b>Quanto vale per voto</b>
        <small>mercato americano, in €</small>
      </div>
      <table className="gr-table">
        <thead>
          <tr>
            <th scope="col">
              <span className="sr-only">Casa</span>
            </th>
            {t.grades.map((g) => (
              <th key={g} scope="col">
                {g}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {t.companies.map((c) => (
            <tr key={c}>
              <th scope="row">{c}</th>
              {t.grades.map((g) => {
                const v = t.cell(c, g)
                const on = my?.company === c && my.grade === g
                return (
                  <td key={g} className={on ? 'on' : ''} title={v ? `${v.n} vendite` : undefined}>
                    {v ? Math.round(v.eur).toLocaleString('it-IT') : '–'}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
      {adv && !lot && (
        <p className="gr-adv">
          <b>Conviene farla gradare?</b> Con un {adv.company} 9{' '}
          {adv.gain9 > 0 ? (
            <>
              guadagneresti circa <b className="up">+{euro(adv.gain9)}</b>
            </>
          ) : (
            <>non ci guadagneresti</>
          )}
          , tolti ~40 € di gradazione e spedizione.
          {adv.gain8 != null && (adv.gain8 > 0 ? ` Anche con un 8: +${euro(adv.gain8)}.` : ' Con un 8 ci perderesti.')}
        </p>
      )}
      <p className="muted small">Vendite su eBay e Fanatics Collect da Pokémon Price Tracker, aggiornate ogni notte ({rec?.at}).</p>
    </section>
  )
}
