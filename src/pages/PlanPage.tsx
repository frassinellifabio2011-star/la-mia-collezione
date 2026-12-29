// Piano del mese (idea 58): da vendere, da comprare con il budget, da tenere. I dati: lib/plan.ts
import { GoalsThisMonth } from './GoalsPage'
import { ResellBox } from '../components/ResellBox'
import { StrategiesThisMonth } from '../components/StrategiesThisMonth'
import { Check, Loader2, RefreshCw, ShoppingBag, Tags } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { askText } from '../components/Ask'
import { CardImage } from '../components/CardImage'
import { CardSheet } from '../components/CardSheet'
import { idx } from '../components/common'
import { PageHead } from '../components/SectionNav'
import { UniqueSheet } from '../components/UniqueSheet'
import { db } from '../db'
import { conf, ensureCard } from '../lib/deals'
import { buyCardInvest, netSale, sellOne, type Holding } from '../lib/invest'
import { month } from '../lib/oracle2Card'
import { getPlan, makePlan, planView, type PlanBuy, type PlanView } from '../lib/plan'
import { buyCost, planMoney } from '../lib/planCore'
import { showToast } from '../lib/toast'
import { euro } from '../lib/value'
import { SealedTile } from './Sealed'

const MONTHS = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre']
const num = (s: string) => Number(s.replace(',', '.'))

function Thumb({ h }: { h: Holding }) {
  return h.card ? <CardImage card={h.card} className="inv-thumb" /> : <SealedTile cat={h.unique?.cmCat} tcg={h.unique?.tcgId} />
}

export function PlanPage() {
  const navigate = useNavigate()
  const [v, setV] = useState<PlanView>()
  const [busy, setBusy] = useState<string>()
  const [open, setOpen] = useState<string>()
  const load = useCallback(async (fresh = false) => setV(await planView(fresh ? await makePlan() : await getPlan())), [])
  useEffect(() => {
    void load()
    // vendite e acquisti fatti altrove (o su un altro telefono) spuntano il piano
    const t = setInterval(() => void load(), 15000)
    return () => clearInterval(t)
  }, [load])

  const now = new Date()
  const title = `Piano di ${MONTHS[now.getMonth()]}`
  if (!v)
    return (
      <div className="page-pad narrow-page">
        <PageHead section="valore" title={title} />
        <p className="muted small">
          <Loader2 className="spin" /> Preparo il piano con i consigli dell’Oracolo…
        </p>
      </div>
    )

  const { income, spend, total } = planMoney(
    v.sell.map((x) => ({ net: x.h ? netSale(x.h.each) * x.h.n : 0, done: x.done })),
    v.buy.map((x) => ({ eur: x.b.eur, done: x.done })),
    v.spentMonth,
  )
  const when = month(91)

  const sold = async (h: Holding) => {
    const s = await askText({ title: 'Quanto hai incassato?', text: `Per ${h.n > 1 ? 'un pezzo' : 'questo pezzo'}, già tolte commissioni e spese.`, initial: String(netSale(h.each)).replace('.', ','), ok: 'Segna venduta' })
    if (s == null) return
    const got = num(s)
    if (!(got >= 0)) return
    await sellOne(h, got)
    showToast('Vendita segnata')
    void load()
  }
  const bought = async (b: PlanBuy) => {
    if (b.type === 'sealed') return navigate(`/sigillati/nuovo?investimento=1&q=${encodeURIComponent(b.name)}`)
    const s = await askText({ title: 'Quanto l’hai pagata in tutto?', text: 'Con protezione acquisti e spedizione.', initial: String(buyCost(b.eur)).replace('.', ','), ok: 'Aggiungi' })
    if (s == null) return
    const price = num(s)
    if (!(price >= 0)) return
    setBusy(b.key)
    const c = await ensureCard(b.key, b.apiId!)
    setBusy(undefined)
    if (!c) return showToast('Non riesco a scaricare la carta: riprova con la connessione', { tone: 'error' })
    await buyCardInvest(c, price)
    showToast(`${c.name} aggiunta ai tuoi investimenti`)
    void load()
  }
  const openBuy = async (b: PlanBuy) => {
    if (b.type === 'sealed') return navigate('/investimenti/occasioni')
    setBusy(b.key)
    await ensureCard(b.key, b.apiId!)
    setBusy(undefined)
    if (await db.cards.get(b.key)) setOpen(b.key)
  }

  return (
    <div className="page-pad narrow-page plan-page">
      <PageHead section="valore" title={title} meta={`${v.todo} ${v.todo === 1 ? 'cosa da fare' : 'cose da fare'} · ${v.done} ${v.done === 1 ? 'fatta' : 'fatte'}`} />

      <ResellBox />

      <div className="pg-sec-h">
        <h2>Per investire</h2>
        <span className="muted small">Oracolo</span>
      </div>
      <section className="inv-hero plan-hero" aria-label="Se segui il piano">
        <div className="inv-hero-top">
          <span>Se segui il piano</span>
        </div>
        <div className="plan-three">
          <div>
            <small>da incassare</small>
            <b className="num up">+{euro(income)}</b>
          </div>
          <div>
            <small>da spendere</small>
            <b className="num">{euro(spend)}</b>
          </div>
          <div>
            <small>budget</small>
            <b className="num">{v.budget != null ? `${euro(total).replace(/\s?€/, '')} / ${euro(v.budget)}` : 'nessuno'}</b>
          </div>
        </div>
      </section>

      <GoalsThisMonth />
      <StrategiesThisMonth />

      <div className="pg-sec-h">
        <h2>Da vendere</h2>
        <span className="muted small num">{v.sell.length}</span>
      </div>
      {v.sell.length === 0 && <p className="muted small">Nessun investimento ha raggiunto il tuo obiettivo di vendita.</p>}
      <div className="plan-list">
        {v.sell.map(({ h, key, done }, i) => (
          <article key={key} className={`plan-row ${done ? 'done' : ''}`} style={idx(i)}>
            {h ? <Thumb h={h} /> : <span className="plan-check"><Check /></span>}
            <div className="plan-t">
              <b>{h?.name ?? 'Venduto'}</b>
              <small>{h ? `Sopra il tuo obiettivo (${euro(h.target!)}): oggi ${euro(h.each)}.` : 'Fatto.'}</small>
            </div>
            {h && !done ? (
              <button className="btn small" onClick={() => void sold(h)}>
                <Tags aria-hidden="true" /> Segna venduta
              </button>
            ) : (
              <span className="plan-ok">
                <Check aria-hidden="true" /> fatto
              </span>
            )}
          </article>
        ))}
      </div>

      <div className="pg-sec-h">
        <h2>Da comprare</h2>
        <span className="muted small num">
          {v.buy.length}
          {spend ? ` · ${euro(spend)}` : ''}
        </span>
      </div>
      {v.buy.length === 0 && <p className="muted small">{v.budget != null && v.spentMonth >= v.budget ? 'Hai già usato il budget di questo mese.' : 'Questo mese l’Oracolo non vede occasioni abbastanza sicure, che recuperino anche la spedizione.'}</p>}
      <div className="plan-list">
        {v.buy.map(({ b, done }, i) => {
          const [cl] = conf(b.p)
          return (
            <article key={b.key} className={`plan-row ${done ? 'done' : ''}`} style={idx(i)}>
              <button className="plan-open" onClick={() => void openBuy(b)} disabled={busy === b.key} aria-label={`Apri ${b.name}`}>
                {b.type === 'card' ? <CardImage card={{ key: b.key, name: b.name, num: '', img: b.img }} className="inv-thumb" /> : <SealedTile cat={b.cat} tcg={b.tcg} />}
              </button>
              <div className="plan-t">
                <b>{b.name}</b>
                <small>
                  {euro(b.eur)}, circa {euro(buyCost(b.eur))} con la spedizione · fiducia {cl}: entro {when} circa {euro(b.target)}.
                </small>
              </div>
              {done ? (
                <span className="plan-ok">
                  <Check aria-hidden="true" /> fatto
                </span>
              ) : (
                <button className="btn small" onClick={() => void bought(b)} disabled={busy === b.key}>
                  {busy === b.key ? <Loader2 className="spin" /> : <ShoppingBag aria-hidden="true" />} {b.type === 'card' ? 'L’ho comprata' : 'L’ho comprato'}
                </button>
              )}
            </article>
          )
        })}
      </div>

      <div className="pg-sec-h">
        <h2>Da tenere</h2>
        <span className="muted small num">{v.keep.length}</span>
      </div>
      <div className="lp">
        {v.keep.map(({ h, label }, i) => (
          <button key={h.key} className="lp-row" style={idx(i)} onClick={() => setOpen(h.key)}>
            <Thumb h={h} />
            <span className="lp-t">
              <b>{h.name}</b>
              <small>{label}</small>
            </span>
            <b className="num gold-text">{euro(h.value)}</b>
          </button>
        ))}
      </div>

      <p className="muted small inv-foot">
        Il piano si prepara la prima volta che lo apri nel mese e resta uguale fino al mese dopo; vendite e acquisti si spuntano da soli. Il 1° del mese, se hai attivato gli avvisi, ti arriva una notifica.
      </p>
      <button className="btn ghost small" onClick={() => void load(true)}>
        <RefreshCw aria-hidden="true" /> Rifai il piano con i prezzi di oggi
      </button>

      {open && (open.startsWith('unique:') ? <UniqueSheet uniqueKey={open} onClose={() => setOpen(undefined)} /> : <CardSheet cardKey={open} onClose={() => setOpen(undefined)} />)}
    </div>
  )
}
