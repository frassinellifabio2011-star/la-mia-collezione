// Pagina "Oracolo": come si muovono di solito i prezzi dei set, il mercato di oggi e cosa fare con le tue carte.
import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronLeft } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { db, type CardRec, type SetRec } from '../db'
import { CardSheet } from '../components/CardSheet'
import { sellWords } from '../components/Oracle'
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
      <header className="set-head" style={{ marginBottom: 16 }}>
        <button className="btn ghost icon" onClick={() => navigate(-1)} aria-label="Indietro">
          <ChevronLeft />
        </button>
        <div>
          <h1>Oracolo</h1>
          <div className="eyebrow">Come si muovono i prezzi dei set</div>
        </div>
      </header>

      {!m && <p className="muted">Scarico il modello dell’oracolo…</p>}

      {m && (
        <>
          <section className="oracle-market" aria-label="Mercato">
            <svg width="76" height="76" viewBox="0 0 120 120" aria-hidden="true">
              <circle cx="60" cy="60" r="54" />
              <circle cx="60" cy="60" r="34" />
              <circle cx="60" cy="60" r="14" />
              <g className="om-sweep">
                <path d="M60 60 L60 6 A54 54 0 0 1 106 32 Z" />
                <line x1="60" y1="60" x2="60" y2="6" />
              </g>
            </svg>
            <div>
              <span className="mono-label">MERCATO OGGI</span>
              <span className="om-big num">
                {marketMonth > 0 ? '+' : marketMonth < 0 ? '−' : ''}
                {Math.abs(Math.round(marketMonth * 100))} % <small>al mese</small>
              </span>
              <span className="om-text">
                {Math.abs(marketMonth) < 0.02
                  ? 'Fermo: nessun movimento generale dei prezzi.'
                  : marketMonth < 0
                    ? 'In calo. Nelle previsioni questo calo pesa per qualche settimana, poi si esaurisce.'
                    : 'In salita. Nelle previsioni questa spinta pesa per qualche settimana, poi si esaurisce.'}
              </span>
            </div>
          </section>

          <section className="oracle-curve-box" aria-label="Curva tipica">
            <div>
              <span className="mono-label">CURVA TIPICA PER RARITÀ</span>
              <p>Prezzo rispetto al mercato, dall’uscita del set a 2 anni</p>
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
                  In azzurro i tratti in cui di solito <b>conviene aspettare</b>.{' '}
                </>
              ) : (
                <>Per ora nessun tratto in discesa chiaro. </>
              )}
              {marks.length ? 'I pallini sono le tue carte.' : 'Le tue carte di questa rarità compariranno come pallini.'}
            </p>
          </section>

          <section className="oracle-stats" aria-label="Dati raccolti">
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
          </section>

          <section className="oracle-check" aria-label="Quanto ci prende">
            <span className="mono-label">QUANTO CI PRENDE</span>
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
            <span className="mono-label">MODELLO CHE IMPARA</span>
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

          <section aria-label="Le tue carte">
            <div className="eyebrow" style={{ margin: '18px 0 8px' }}>
              Le tue carte
            </div>
            {rows.length === 0 && <p className="muted small">Le previsioni compaiono per le carte Pokémon da Spada e Scudo in poi, con rarità e prezzo.</p>}
            {rows.length > 0 && (
              <div className="oracle-mine">
                {[...actions, ...calm].map((r) => (
                  <button key={r.card!.key} className="oracle-mine-row" onClick={() => setOpen(r.card!.key)}>
                    <span className="omr-info">
                      <b>{r.card!.name}</b>
                      <span className="muted small">
                        {r.set?.name} · ne hai {r.o.total} · {euro(r.oracle.price)}
                      </span>
                    </span>
                    <span className={`oracle-chip s-${r.oracle.f.sell}`}>{sellWords(r.oracle)}</span>
                  </button>
                ))}
              </div>
            )}
          </section>

          <p className="oracle-foot mono-label">
            Ogni mattina l’oracolo legge i prezzi Cardmarket di tutte le carte di valore da Spada e Scudo in poi e confronta set di età diverse. È una stima, non una certezza: la fiducia cresce con i giorni raccolti. Aggiornato il {new Date(m.updated).toLocaleDateString('it-IT')}.
          </p>
        </>
      )}
      {open && <CardSheet cardKey={open} onClose={() => setOpen(undefined)} />}
    </div>
  )
}
