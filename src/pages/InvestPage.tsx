// Investimenti: quanto valgono oggi le carte, i sigillati e le gradate che hai comprato per rivenderle,
// il budget del mese, gli obiettivi raggiunti e le vendite fatte.
import { useLiveQuery } from 'dexie-react-hooks'
import { Package, Pencil, TrendingUp } from 'lucide-react'
import { useEffect, useState, type CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { askText } from '../components/Ask'
import { CardImage } from '../components/CardImage'
import { CardSheet } from '../components/CardSheet'
import { InvestChart } from '../components/InvestChart'
import { idx, useCountUp } from '../components/common'
import { PageHead } from '../components/SectionNav'
import { UniqueSheet } from '../components/UniqueSheet'
import { db } from '../db'
import { getInvPrefs, heldFor, INV_KIND_LABEL, loadHoldings, loadSales, reached, setInvPrefs, summarize, type Holding, type InvKind, type InvPrefs } from '../lib/invest'
import { DEFAULT_FEES, type Fees, type Platform } from '../lib/sell'
import { catLabel, refreshSealedValues } from '../lib/sealed'
import { SealedTile } from './Sealed'
import { euro } from '../lib/value'

const cmFees = (): Fees => ({ ...DEFAULT_FEES.cardmarket, ...(JSON.parse(localStorage.getItem('sell-fees') ?? '{}') as Partial<Record<Platform, Fees>>).cardmarket })
const sign = (x: number) => `${x >= 0 ? '+' : '−'}${euro(Math.abs(x))}`
const MONTHS = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre']

export function InvestPage() {
  const [tab, setTab] = useState<'all' | InvKind>('all')
  const [open, setOpen] = useState<Holding>()
  const [prefs, setPrefs] = useState<InvPrefs>()
  const [showSales, setShowSales] = useState(false)
  useEffect(() => {
    getInvPrefs().then(setPrefs)
    refreshSealedValues().catch(() => {})
  }, [])
  // si ridisegna quando cambiano carte, copie, sigillati o vendite
  const data = useLiveQuery(async () => {
    const [hs, sales] = await Promise.all([loadHoldings(), loadSales()])
    const sets = new Map((await db.sets.bulkGet([...new Set(hs.filter((h) => h.card).map((h) => h.card!.setKey))])).filter(Boolean).map((s) => [s!.key, s!.name]))
    return { hs, sales, sets }
  })
  const hs = data?.hs ?? []
  const s = summarize(hs, data?.sales ?? [], cmFees())
  const animValue = useCountUp(s.value)
  const hits = reached(hs)
  const shown = tab === 'all' ? hs : hs.filter((h) => h.kind === tab)
  const budget = prefs?.budget
  const left = budget != null ? Math.max(0, budget - s.spentMonth) : undefined
  const now = new Date()
  const next = new Date(now.getFullYear(), now.getMonth() + 1, 1)

  const editBudget = async () => {
    const v = await askText({ title: 'Budget mensile per investire', text: 'Quanto vuoi spendere al massimo ogni mese in carte e sigillati da investimento. Vuoto = nessun limite.', initial: budget != null ? String(budget).replace('.', ',') : '', placeholder: 'es. 60', ok: 'Salva' })
    if (v == null) return
    const n = Number(v.replace(',', '.'))
    const p = { ...prefs, budget: v.trim() && n > 0 ? n : undefined }
    setPrefs(p)
    await setInvPrefs(p)
  }

  return (
    <div className="page-pad narrow-page invest-page">
      <PageHead section="scambi" title="Investimenti" meta="carte, sigillati e gradate da rivendere" />

      <section className="inv-hero" aria-label="Riepilogo">
        <div className="inv-hero-top">
          <span>
            Valore oggi · {s.count} {s.count === 1 ? 'pezzo' : 'pezzi'}
          </span>
          {s.paid > 0 && <span>pagati {euro(s.paid)}</span>}
        </div>
        <div className="inv-hero-big">
          <span className="num">{euro(animValue)}</span>
          {s.paid > 0 && (
            <b className={`num ${s.gain >= 0 ? 'up' : 'down'}`}>
              {sign(s.gain)}
              {s.pct != null ? ` · ${s.pct >= 0 ? '+' : ''}${Math.round(s.pct * 100)}%` : ''}
            </b>
          )}
        </div>
        {s.paid > 0 && (
          <p>
            Se vendessi tutto oggi su Cardmarket, tolte commissioni e imballo: <b className="num">{sign(s.net)}</b>
          </p>
        )}
        {s.sold !== 0 && (
          <p>
            Già incassato con le vendite: <b className="num">{sign(s.sold)}</b>
          </p>
        )}
        <div className="inv-hero-line" />
        <button className="inv-budget" onClick={editBudget}>
          <span>Budget di {MONTHS[now.getMonth()]}</span>
          <span>
            {budget != null ? (
              <>
                <b className="num">{euro(s.spentMonth)}</b> spesi su {euro(budget)}
              </>
            ) : (
              'nessun limite'
            )}
            <Pencil aria-hidden="true" />
          </span>
        </button>
        {budget != null && (
          <>
            <div className="inv-bar" role="img" aria-label={`Speso il ${Math.round((s.spentMonth / budget) * 100)}% del budget`}>
              <i style={{ width: `${Math.min(100, (s.spentMonth / budget) * 100)}%` }} className={s.spentMonth > budget ? 'over' : ''} />
            </div>
            <small>{s.spentMonth > budget ? `Hai superato il budget di ${euro(s.spentMonth - budget)}.` : `Ti restano ${euro(left!)} fino al 1° ${MONTHS[next.getMonth()]}.`}</small>
          </>
        )}
      </section>

      {hits.map((h) => (
        <button key={h.key} className="inv-alert" onClick={() => setOpen(h)}>
          <TrendingUp aria-hidden="true" />
          <span>
            <b>{h.name}</b> ha superato il tuo obiettivo ({euro(h.target!)}). Venderla ora?
          </span>
          <span className="inv-alert-go">Vedi</span>
        </button>
      ))}

      {hs.length > 0 && <InvestChart hs={hs} />}

      <div className="row gap wrap filters" role="radiogroup" aria-label="Tipo di investimento">
        {(['all', 'singola', 'sigillato', 'gradata'] as const).map((k) => {
          const n = k === 'all' ? hs.length : hs.filter((h) => h.kind === k).length
          return (
            <button key={k} role="radio" aria-checked={tab === k} className={`chip ${tab === k ? 'active' : ''}`} onClick={() => setTab(k)}>
              {k === 'all' ? 'Tutti' : INV_KIND_LABEL[k]} <span className="num">{n}</span>
            </button>
          )
        })}
      </div>

      {data && hs.length === 0 && (
        <div className="empty-state">
          <TrendingUp className="empty-icon" />
          <h2>Ancora nessun investimento</h2>
          <p>
            Apri una carta che hai e accendi <b>«È un investimento»</b>, oppure aggiungi un prodotto sigillato. Qui vedrai quanto valgono e quanto guadagneresti vendendoli.
          </p>
        </div>
      )}

      {shown.length > 0 && (
        <div className="lp inv-list">
          {shown.map((h, i) => {
            const gain = h.paid != null ? h.value - h.paid : undefined
            const sub = h.card ? data?.sets.get(h.card.setKey) : h.unique?.franchise ?? (h.unique?.cmCat ? catLabel(h.unique.cmCat) : 'Sigillato')
            return (
              <button key={h.key} className="lp-row inv-row" style={idx(Math.min(i, 12)) as CSSProperties} onClick={() => setOpen(h)}>
                {h.card ? <CardImage card={h.card} className="inv-thumb" /> : <SealedTile cat={h.unique?.cmCat} tcg={h.unique?.tcgId} />}
                <span className="lp-t">
                  <b>
                    {h.name}
                    {h.n > 1 ? ` ×${h.n}` : ''}
                  </b>
                  <small>{[sub, h.kind === 'gradata' ? 'gradata' : '', heldFor(h.at)].filter(Boolean).join(' · ')}</small>
                </span>
                <span className="inv-val">
                  <b className="num gold-text">{euro(h.value)}</b>
                  {gain != null && (
                    <small className={`num ${gain >= 0 ? 'up' : 'down'}`}>
                      {sign(gain)}
                      {h.paid ? ` · ${gain >= 0 ? '+' : ''}${Math.round((gain / h.paid) * 100)}%` : ''}
                    </small>
                  )}
                </span>
              </button>
            )
          })}
        </div>
      )}

      <div className="inv-cta">
        <Link to="/investimenti/occasioni" className="btn">
          <TrendingUp /> Cosa comprare questo mese
        </Link>
        <Link to="/sigillati/nuovo?investimento=1" className="btn ghost">
          <Package /> Aggiungi un sigillato
        </Link>
      </div>

      {(data?.sales.length ?? 0) > 0 && (
        <section className="inv-sales">
          <button className="link-btn" onClick={() => setShowSales((x) => !x)} aria-expanded={showSales}>
            Vendite fatte ({data!.sales.length})
          </button>
          {showSales && (
            <div className="lp">
              {data!.sales.map((x) => (
                <div key={x.id} className="lp-row">
                  <span className="lp-t">
                    <b>{x.name}</b>
                    <small>
                      venduta il {new Date(x.at + 'T12:00:00').toLocaleDateString('it-IT')} a {euro(x.got)}
                      {x.paid ? `, pagata ${euro(x.paid)}` : ''}
                    </small>
                  </span>
                  <b className={`num ${x.got - x.paid >= 0 ? 'up' : 'down'}`}>{sign(x.got - x.paid)}</b>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      <p className="muted small inv-foot">
        Per aggiungere una carta apri la sua scheda e accendi «È un investimento». I prezzi delle carte sono quelli di Cardmarket e contano le condizioni delle copie; le gradate usano il valore che hai scritto tu.
      </p>

      {open?.card && <CardSheet cardKey={open.key} onClose={() => setOpen(undefined)} />}
      {open?.unique && <UniqueSheet uniqueKey={open.key} onClose={() => setOpen(undefined)} />}
    </div>
  )
}
