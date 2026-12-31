// Pagina "Oracolo": come si muovono di solito i prezzi dei set, il mercato di oggi e cosa fare con le tue carte.
import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronLeft, ChevronRight, Info, TrendingUp } from 'lucide-react'
import { useMemo, useState, type CSSProperties } from 'react'
import { useNavigate } from 'react-router-dom'
import { db, type CardRec, type SetRec } from '../db'
import { CardSheet } from '../components/CardSheet'
import { CardImage } from '../components/CardImage'
import { idx } from '../components/common'
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '../components/Accordion'
import { sellWords } from '../components/Oracle'
import { OracleAlerts, OracleScore } from '../components/Oracle2'
import { getModel2 } from '../lib/oracle2Data'
import { CLASS_LABEL, classSamples, typicalCurve, type RarityClass } from '../lib/oracle'
import { cardOracle, useOracle, type CardOracle } from '../lib/oracleData'
import { euro, ownedValue } from '../lib/value'

const CLASSES: { id: RarityClass; label: string }[] = [
  { id: 'sir', label: 'Illustrazione speciale' },
  { id: 'ir', label: 'Illustrazione' },
  { id: 'iper', label: 'Iper e segrete' },
  { id: 'ultra', label: 'Ultrarare' },
  { id: 'doppia', label: 'Rare doppie' },
]

export function OraclePage() {
  const navigate = useNavigate()
  const m = useOracle()
  const [cls, setCls] = useState<RarityClass>('sir')
  const [open, setOpen] = useState<string>()

  // le tue carte Pokémon con una previsione, dalle più preziose
  const mine = useLiveQuery(async () => {
    const owned = (await db.owned.where('game').equals('pokemon').toArray()).filter((o) => o.total > 0)
    const cards = await db.cards.bulkGet(owned.map((o) => o.cardKey))
    const sets = new Map(((await db.sets.bulkGet([...new Set(owned.map((o) => o.setKey))])).filter(Boolean) as SetRec[]).map((s) => [s.key, s]))
    return owned
      .map((o, i) => ({ o, card: cards[i] as CardRec | undefined }))
      .filter((x) => x.card)
      .map((x) => ({ ...x, set: sets.get(x.card!.setKey), value: ownedValue(x.card, x.o) }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 300)
  })

  const rows = useMemo(() => {
    if (!m || !mine) return []
    return mine
      .map((x) => ({ ...x, oracle: cardOracle(m, x.card, x.set) }))
      .filter((x): x is typeof x & { oracle: CardOracle } => !!x.oracle)
  }, [m, mine])

  const available = m ? CLASSES.filter((c) => classSamples(m, c.id) > 0) : []
  const curve = m ? typicalCurve(m, cls) : []
  const marketMonth = m ? Math.expm1(m.market * 30) : 0

  // le tue carte di questa famiglia sulla curva (al massimo 4, le più preziose)
  const marks = rows.filter((r) => r.oracle.cls === cls && r.oracle.age <= 730).slice(0, 4)
  const actions = rows.filter((r) => r.oracle.f.sell !== 'stabile').slice(0, 8)
  const calm = rows.filter((r) => r.oracle.f.sell === 'stabile').slice(0, Math.max(0, 8 - actions.length))

  // grafico della curva tipica
  const W = 340
  const X0 = 6
  const X1 = W - 4
  const vals = curve.flatMap((c) => [c.lo, c.hi, 100])
  const lo = Math.min(...vals, 90) - 3
  const hi = Math.max(...vals, 110) + 3
  const x = (a: number) => X0 + (a / 730) * (X1 - X0)
  const y = (v: number) => 160 - ((v - lo) / (hi - lo)) * 150
  const at = (a: number) => curve[Math.min(curve.length - 1, Math.round(a / 10))]?.v ?? 100
  const line = curve.map((c, i) => `${i ? 'L' : 'M'}${x(c.age).toFixed(1)} ${y(c.v).toFixed(1)}`).join(' ')
  const band = curve.length ? `M${curve.map((c) => `${x(c.age).toFixed(1)} ${y(c.hi).toFixed(1)}`).join(' L')} L${[...curve].reverse().map((c) => `${x(c.age).toFixed(1)} ${y(c.lo).toFixed(1)}`).join(' L')} Z` : ''
  // tratti in discesa (in cui di solito conviene aspettare)
  // (tratti vicini uniti; tenuti solo quelli con un calo di almeno il 3%)
  const raw: [number, number][] = []
  for (let i = 1; i < curve.length; i++) {
    if (curve[i].v < curve[i - 1].v - 0.05) {
      const last = raw[raw.length - 1]
      if (last && curve[i - 1].age - last[1] <= 30) last[1] = curve[i].age
      else raw.push([curve[i - 1].age, curve[i].age])
    }
  }
  const falling = raw.filter(([a, b]) => at(b) <= at(a) * 0.97)

  return (
    <div className="page-pad narrow-page oracle-page">
      <header className="pg-head">
        <button className="pg-back" onClick={() => navigate(-1)} aria-label="Indietro">
          <ChevronLeft />
        </button>
        <div>
          <h1>Oracolo</h1>
          <p className="pg-meta">compra adesso o aspetta?</p>
        </div>
      </header>

      {!m && <p className="muted">Scarico il modello dell’oracolo…</p>}

      {getModel2()?.buy && (
        <div className="lp bn-link pg-sec">
          <button className="lp-row" onClick={() => navigate('/oracolo/compra')}>
            <TrendingUp />
            <span className="lp-t">
              <b>Da comprare ora</b>
              <small>le carte che probabilmente salgono nei prossimi 3 mesi</small>
            </span>
            <ChevronRight className="chev" />
          </button>
        </div>
      )}
      <OracleScore />
      <OracleAlerts />
      {m && (
        <>
          <section className="pg-sec" aria-label="Le tue carte" style={{ '--d': 0 } as CSSProperties}>
            <div className="pg-sec-h">
              <h2>Le tue carte</h2>
              <span>
                fiducia {m.days >= 60 ? 'alta' : m.days >= 21 ? 'media' : 'bassa'}, {m.days} {m.days === 1 ? 'giorno' : 'giorni'} di dati
              </span>
            </div>
            {rows.length === 0 && <p className="muted small">Le previsioni compaiono per le carte Pokémon da Spada e Scudo in poi, con rarità e prezzo.</p>}
            {rows.length > 0 && (
              <div className="lp">
                {[...actions, ...calm].map((r, i) => (
                  <button key={r.card!.key} className="lp-row" style={idx(i)} onClick={() => setOpen(r.card!.key)}>
                    <CardImage card={r.card!} className="st-thumb" />
                    <span className="lp-t">
                      <b>{r.card!.name}</b>
                      <small className="num">
                        {r.set?.name} · {euro(r.oracle.price)}
                        {r.o.total > 1 ? ` · ne hai ${r.o.total}` : ''}
                      </small>
                    </span>
                    <span className={`oracle-chip s-${r.oracle.f.sell}`}>{sellWords(r.oracle)}</span>
                  </button>
                ))}
              </div>
            )}
          </section>

          <section className="oracle-curve-box oc-night pg-sec" aria-label="Curva tipica" style={{ '--d': 1 } as CSSProperties}>
            <div className="oc-night-h">
              <div>
                <h2>Come si muove di solito</h2>
                <small>prezzo rispetto al mercato, dall'uscita a 2 anni</small>
              </div>
              <span className="oc-market num" title="Mercato di oggi">
                {marketMonth > 0 ? '+' : marketMonth < 0 ? '−' : ''}
                {Math.abs(Math.round(marketMonth * 100))}% al mese
              </span>
            </div>
            <div className="oracle-classes" role="radiogroup" aria-label="Rarità">
              {available.map((c) => (
                <button key={c.id} role="radio" aria-checked={cls === c.id} className={`chip ${cls === c.id ? 'active' : ''}`} onClick={() => setCls(c.id)}>
                  {c.label}
                </button>
              ))}
            </div>
            <figure className="oracle-chart" role="img" aria-label={`Curva tipica delle ${CLASS_LABEL[cls].toLowerCase()} nei primi 2 anni del set`}>
              <svg viewBox={`0 0 ${W} 196`} aria-hidden="true" key={cls}>
                {falling.map(([a, b]) => (
                  <rect key={a} x={x(a)} y={10} width={Math.max(2, x(b) - x(a))} height={150} className="oc-wait" />
                ))}
                <line x1={X0} x2={X1} y1={y(100)} y2={y(100)} className="oc-base" />
                <text x={X1} y={y(100) - 6} className="oc-label" textAnchor="end">
                  prezzo all’uscita
                </text>
                <path d={band} className="oc-band-ink" />
                <path d={line} className="oc-curve" />
                {marks.map((r, i) => (
                  <g key={r.card!.key}>
                    <circle cx={x(r.oracle.age)} cy={y(at(r.oracle.age))} r={6} className={`oc-mark ${i === 0 ? 'first' : ''}`} />
                    <text x={Math.min(x(r.oracle.age) + 9, X1 - 70)} y={y(at(r.oracle.age)) + (i % 2 ? 16 : -10)} className="oc-label oc-strong">
                      {r.card!.name.split(/[\s-]/)[0]}
                    </text>
                  </g>
                ))}
                <text x={x(90)} y={184} className="oc-label" textAnchor="middle">
                  3 mesi
                </text>
                <text x={x(365)} y={184} className="oc-label" textAnchor="middle">
                  1 anno
                </text>
                <text x={X1} y={184} className="oc-label" textAnchor="end">
                  2 anni
                </text>
              </svg>
            </figure>
            <p className="oracle-note">
              {falling.length ? (
                <>
                  Nelle fasce più chiare di solito <b>conviene aspettare</b>.{' '}
                </>
              ) : (
                <>Per ora nessun tratto in discesa chiaro. </>
              )}
              {marks.length ? 'I pallini sono le tue carte.' : 'Le tue carte di questa rarità compariranno come pallini.'}
            </p>
          </section>

          <section className="pg-sec" aria-label="Come funziona" style={{ '--d': 2 } as CSSProperties}>
            <div className="lp oc-how">
              <Accordion type="single" collapsible>
                <AccordionItem value="come">
                  <AccordionTrigger className="lp-row">
                    <Info />
                    <span className="lp-t">
                      <b>Come funziona</b>
                      <small>da dove vengono le previsioni e quanto fidarsi</small>
                    </span>
                  </AccordionTrigger>
                  <AccordionContent>
                <p>
                  <b>Mercato di oggi:</b>{' '}
                  {Math.abs(marketMonth) < 0.02
                    ? 'fermo, nessun movimento generale dei prezzi.'
                    : marketMonth < 0
                      ? 'in calo. Nelle previsioni questo calo pesa per qualche settimana, poi si esaurisce.'
                      : 'in salita. Nelle previsioni questa spinta pesa per qualche settimana, poi si esaurisce.'}
                </p>
          <div className="oracle-stats">
            {[
              [m.sets ? String(m.sets) : '—', 'set seguiti'],
              [m.cards.toLocaleString('it-IT'), 'misure oggi'],
              [String(m.days), m.days === 1 ? 'giorno di dati' : 'giorni di dati'],
              [m.days >= 60 ? 'Alta' : m.days >= 21 ? 'Media' : 'Bassa', 'fiducia'],
            ].map(([v, l]) => (
              <div key={l}>
                <b className="num">{v}</b>
                <span>{l}</span>
              </div>
            ))}
          </div>

          <section className="oracle-check" aria-label="Quanto ci prende">
            <span className="mono-label">Quanto ci prende</span>
            {m.accuracy && m.accuracy.n >= 200 ? (
              <>
                <p>
                  Ha indovinato la direzione <b>{Math.round(m.accuracy.hit * 10)} volte su 10</b>
                  {m.accuracy.skill > 0
                    ? `, e sbaglia il ${Math.round(m.accuracy.skill * 100)} % in meno di chi dice “il prezzo resta uguale”.`
                    : ', ma per ora non fa meglio di chi dice “il prezzo resta uguale”: si fida meno delle sue curve finché non migliora.'}
                </p>
                <span className="muted small">{m.accuracy.n.toLocaleString('it-IT')} previsioni a 4 settimane confrontate con i prezzi veri</span>
              </>
            ) : (
              <p>
                Ogni giorno l’oracolo salva le sue previsioni a 4 settimane e poi le confronta con i prezzi veri. La prima verifica arriva il{' '}
                <b>{new Date(new Date(m.updated).getTime() + (28 - Math.max(0, m.days - 1)) * 86400000).toLocaleDateString('it-IT', { day: 'numeric', month: 'long' })}</b>: da lì
                si fiderà di più o di meno delle sue curve a seconda di quanto ci prende.
              </p>
            )}
          </section>

          <section className="oracle-check" aria-label="Modello che impara">
            <span className="mono-label">Modello che impara</span>
            <p>
              {m.learned && m.learned.weight > 0
                ? `Acceso: pesa per il ${Math.round(m.learned.weight * 100)} % sulle previsioni a 4 settimane. Nella verifica su previsioni mai viste ha fatto meglio delle regole (bravura ${Math.round(m.learned.skill * 100)} % contro ${Math.round(m.learned.rulesSkill * 100)} %).`
                : m.learned
                  ? `Allenato su ${m.learned.n.toLocaleString('it-IT')} esempi, ma per ora non batte le regole nella verifica: resta spento finché non migliora.`
                  : 'Ogni notte imparerà da tutte le caratteristiche insieme (rarità, età, prezzo, set, personaggio, scarto dalla media, offerte, prezzi USA, periodo dell’anno). Si accende da solo quando ha abbastanza storia e solo se batte le regole.'}
            </p>
            {m.reversion && m.reversion.n >= 500 && (
              <span className="muted small">Ritorno alla media misurato: in un mese rientra circa il {Math.round(m.reversion.k * 100)} % dello scarto.</span>
            )}
          </section>

          <section className="oracle-check" aria-label="Quanto ci prende">
            <h3>Quanto ci prende</h3>
            {m.accuracy && m.accuracy.n >= 200 ? (
              <>
                <p>
                  Ha indovinato la direzione <b>{Math.round(m.accuracy.hit * 10)} volte su 10</b>
                  {m.accuracy.skill > 0
                    ? `, e sbaglia il ${Math.round(m.accuracy.skill * 100)} % in meno di chi dice “il prezzo resta uguale”.`
                    : ', ma per ora non fa meglio di chi dice “il prezzo resta uguale”: si fida meno delle sue curve finché non migliora.'}
                </p>
                <span className="muted small">{m.accuracy.n.toLocaleString('it-IT')} previsioni a 4 settimane confrontate con i prezzi veri</span>
              </>
            ) : (
              <p>
                Ogni giorno l’oracolo salva le sue previsioni a 4 settimane e poi le confronta con i prezzi veri. La prima verifica arriva il{' '}
                <b>{new Date(new Date(m.updated).getTime() + (28 - Math.max(0, m.days - 1)) * 86400000).toLocaleDateString('it-IT', { day: 'numeric', month: 'long' })}</b>: da lì
                si fiderà di più o di meno delle sue curve a seconda di quanto ci prende.
              </p>
            )}
          </section>

          <section className="oracle-check" aria-label="Modello che impara">
            <h3>Il modello che impara</h3>
            <p>
              {m.learned && m.learned.weight > 0
                ? `Acceso: pesa per il ${Math.round(m.learned.weight * 100)} % sulle previsioni a 4 settimane. Nella verifica su previsioni mai viste ha fatto meglio delle regole (bravura ${Math.round(m.learned.skill * 100)} % contro ${Math.round(m.learned.rulesSkill * 100)} %).`
                : m.learned
                  ? `Allenato su ${m.learned.n.toLocaleString('it-IT')} esempi, ma per ora non batte le regole nella verifica: resta spento finché non migliora.`
                  : 'Ogni notte imparerà da tutte le caratteristiche insieme (rarità, età, prezzo, set, personaggio, scarto dalla media, offerte, prezzi USA, periodo dell’anno). Si accende da solo quando ha abbastanza storia e solo se batte le regole.'}
            </p>
            {m.reversion && m.reversion.n >= 500 && (
              <span className="muted small">Ritorno alla media misurato: in un mese rientra circa il {Math.round(m.reversion.k * 100)} % dello scarto.</span>
            )}
          </section>

          <p className="oracle-foot">
            Ogni mattina l’oracolo legge i prezzi Cardmarket di tutte le carte di valore da Spada e Scudo in poi e confronta set di età diverse. È una stima, non una certezza: la fiducia cresce con i giorni raccolti. Aggiornato il {new Date(m.updated).toLocaleDateString('it-IT')}.
          </p>
                  </AccordionContent>
                </AccordionItem>
              </Accordion>
            </div>
          </section>
        </>
      )}
      {open && <CardSheet start="prezzo" cardKey={open} onClose={() => setOpen(undefined)} />}
    </div>
  )
}
