// Radar dell'hype (Valore › Radar dell'hype): i Pokémon di cui si parla di più adesso
import { pairText } from '../components/LangPrices'
import { useLiveQuery } from 'dexie-react-hooks'
import { Radio } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { db, type CardRec } from '../db'
import { CardSheet } from '../components/CardSheet'
import { PageHead } from '../components/SectionNav'
import { hypeFor, loadHype, timesLabel, type Hype, type HypeRow } from '../lib/hype'
import { priceFor } from '../lib/value'

function Spark({ v }: { v: number[] }) {
  const w = 96
  const h = 30
  const mx = Math.max(...v)
  const mn = Math.min(...v)
  const pts = v.map((x, i) => `${((i * w) / Math.max(1, v.length - 1)).toFixed(1)},${(h - 2 - ((x - mn) / (mx - mn || 1)) * (h - 4)).toFixed(1)}`).join(' ')
  return (
    <svg className="hy-spark" width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      <polyline points={pts} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  )
}

const why = (x: HypeRow) => [x.r >= 1.3 ? `visite ${timesLabel(x.r)}` : '', x.news ? `${x.news} ${x.news === 1 ? 'notizia' : 'notizie'}` : ''].filter(Boolean).join(' · ')

export function HypePage() {
  const [h, setH] = useState<Hype | null>()
  const [open, setOpen] = useState<string>()
  useEffect(() => {
    loadHype().then((d) => setH(d ?? null))
  }, [])
  // le tue carte dei Pokémon in salita
  const mine = useLiveQuery(async () => {
    if (!h?.hot.length) return []
    const owned = (await db.owned.toArray()).filter((o) => o.total > 0)
    const cards = (await db.cards.bulkGet(owned.map((o) => o.cardKey))).filter((c): c is CardRec => !!c && c.game === 'pokemon')
    return cards
      .map((c) => ({ c, row: hypeFor(h, c.name) }))
      .filter((x) => x.row)
      .sort((a, b) => (priceFor(b.c) ?? 0) - (priceFor(a.c) ?? 0))
      .slice(0, 12)
  }, [h])
  const countBy = useMemo(() => {
    const m = new Map<string, number>()
    for (const x of mine ?? []) m.set(x.row!.n, (m.get(x.row!.n) ?? 0) + 1)
    return m
  }, [mine])
  const top = h?.hot[0]
  const day = h ? new Date(h.at).toLocaleDateString('it-IT', { day: 'numeric', month: 'long' }) : ''

  return (
    <div className="page-pad hy-page">
      <PageHead section="valore" title="Radar dell’hype" meta={h ? `aggiornato il ${day} · ${h.specie} Pokémon controllati` : 'di chi si parla adesso'} />
      {h === undefined ? null : !h || !top ? (
        <div className="empty-state">
          <Radio />
          <p>
            <b>{h ? 'Oggi nessun Pokémon è in salita.' : 'Il radar non ha ancora dati.'}</b>
          </p>
          <p className="muted">Ogni notte l’app guarda le visite alle pagine Wikipedia dei Pokémon e le notizie sulle carte. Quando di un Pokémon si parla molto più del solito, compare qui.</p>
        </div>
      ) : (
        <>
          <section className="acq-hero">
            <small>Il più cercato di questi giorni</small>
            <div className="acq-big">
              <b>{top.n}</b>
              <span>{why(top)}</span>
            </div>
            {(top.t[0] || countBy.get(top.n)) && (
              <p>
                {top.t[0] && <>«{top.t[0].title}». </>}
                {countBy.get(top.n) ? (
                  <>
                    Hai <b>{countBy.get(top.n)} {countBy.get(top.n) === 1 ? 'carta' : 'carte'}</b> di {top.n}.
                  </>
                ) : null}
              </p>
            )}
          </section>

          <section className="pg-sec">
            <div className="pg-sec-h">
              <h2>In salita</h2>
              <span>visite e notizie, ultimi giorni</span>
            </div>
            <div className="lp">
              {h.hot.slice(0, 12).map((x) => (
                <div key={x.n} className="lp-row hy-row">
                  <span className="lp-t">
                    <b>{x.n}</b>
                    <small>
                      {[x.news ? `${x.news} ${x.news === 1 ? 'notizia' : 'notizie'}` : '', countBy.get(x.n) ? `${countBy.get(x.n)} tue carte` : ''].filter(Boolean).join(' · ') || 'visite in aumento'}
                    </small>
                  </span>
                  <Spark v={x.v} />
                  <b className="num hy-x">{timesLabel(x.r)}</b>
                </div>
              ))}
            </div>
          </section>

          {!!mine?.length && (
            <section className="pg-sec">
              <div className="pg-sec-h">
                <h2>Le tue carte da guardare</h2>
              </div>
              <div className="lp">
                {mine.map(({ c, row }) => (
                  <button key={c.key} className="lp-row acq-row" onClick={() => setOpen(c.key)}>
                    {c.img ? <img src={c.img} alt="" className="acq-img" loading="lazy" /> : <span className="acq-img" />}
                    <span className="lp-t">
                      <b>
                        {c.name} {c.num}
                      </b>
                      <small>
                        ce l’hai{pairText(c) ? ` · ${pairText(c)}` : ''} · {row!.n} {timesLabel(row!.r)}
                      </small>
                    </span>
                  </button>
                ))}
              </div>
            </section>
          )}
          <p className="muted small">L’hype arriva spesso prima del prezzo, ma non sempre. L’Oracolo salva questi segnali ogni notte e imparerà da solo se aiutano davvero a prevedere: se non servono, non li userà.</p>
        </>
      )}
      {open && <CardSheet start="prezzo" cardKey={open} onClose={() => setOpen(undefined)} />}
    </div>
  )
}
