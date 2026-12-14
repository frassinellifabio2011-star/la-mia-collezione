// Valore (nuova scheda della barra in basso): quanto vale la collezione, cosa succederà, investimenti,
// piano del mese, Oracolo, occasioni e statistiche, tutto in un posto.
import { useLiveQuery } from 'dexie-react-hooks'
import { BarChart3, CalendarCheck, ChevronRight, MessageCircleQuestion, Radar, ShoppingBag, TrendingUp, Receipt, Radio, Target, GraduationCap, ChartNoAxesColumn } from 'lucide-react'
import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { FutureChart } from '../components/FutureChart'
import { TopActions } from '../components/SectionNav'
import { forecast } from '../lib/futureCore'
import { getInvPrefs, loadHoldings, loadSales, summarize, type InvPrefs } from '../lib/invest'
import { getExtra } from '../lib/extras'
import { thisMonth, type PlanSnap } from '../lib/plan'
import { useFutureItems } from '../lib/useReprint'
import { useSolo } from '../lib/solo'
import { euro } from '../lib/value'

const MONTHS = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre']

export function ValuePage() {
  const items = useFutureItems()
  const f = useMemo(() => (items ? forecast(items, 6) : undefined), [items])
  const solo = useSolo()
  const [prefs, setPrefs] = useState<InvPrefs>()
  useEffect(() => {
    getInvPrefs().then(setPrefs)
  }, [])
  const inv = useLiveQuery(async () => {
    const [hs, sales] = await Promise.all([loadHoldings(), loadSales()])
    const plan = await getExtra<PlanSnap>(`x:plan:${thisMonth()}`)
    return { s: summarize(hs, sales), n: hs.length, plan }
  })
  const left = prefs?.budget != null && inv ? Math.max(0, prefs.budget - inv.s.spentMonth) : undefined
  const planTodo = inv?.plan ? inv.plan.sell.length + inv.plan.buy.length : undefined
  const month = MONTHS[new Date().getMonth()]

  return (
    <div className="page-pad narrow-page value-page">
      <header className="pg-head">
        <div>
          <h1>Valore</h1>
          <p className="pg-meta">quanto vale, cosa conviene, cosa succederà</p>
        </div>
        <TopActions />
      </header>

      {!solo && (
        <Link to="/futuro" className="val-future" style={{ '--d': 0 } as CSSProperties}>
          <div className="val-future-top">
            <span>Tutta la collezione</span>
            <span>tra 6 mesi</span>
          </div>
          {f && f.total > 0 ? (
            <>
              <div className="val-future-nums">
                <b className="num">{euro(f.total)}</b>
                <span className="num">
                  {euro(f.end.lo90)} – {euro(f.end.hi90)}
                </span>
              </div>
              <FutureChart f={f} items={items!} months={6} height={96} />
            </>
          ) : (
            <div className="val-future-nums">
              <b className="num">{f ? euro(0) : '…'}</b>
            </div>
          )}
          <span className="val-future-go">
            Futuro della collezione <ChevronRight aria-hidden="true" />
          </span>
        </Link>
      )}

      <div className="val-tiles">
        <Link to="/investimenti" className="val-tile" style={{ '--d': 1 } as CSSProperties}>
          <small>Investimenti</small>
          <b className="num">{inv ? euro(inv.s.value) : '…'}</b>
          {inv && inv.s.paid > 0 && inv.s.pct != null ? (
            <span className={`num ${inv.s.gain >= 0 ? 'up' : 'down'}`}>
              {inv.s.pct >= 0 ? '+' : ''}
              {Math.round(inv.s.pct * 100)}%
            </span>
          ) : (
            <span className="muted">{inv?.n ? `${inv.n} pezzi` : 'nessuno, per ora'}</span>
          )}
        </Link>
        <Link to="/piano" className="val-tile" style={{ '--d': 2 } as CSSProperties}>
          <small>Piano di {month}</small>
          <b className="num">{planTodo != null ? `${planTodo} ${planTodo === 1 ? 'cosa' : 'cose'}` : 'da preparare'}</b>
          <span className="muted">vendere, comprare, tenere</span>
        </Link>
      </div>

      <div className="lp" style={{ '--d': 3 } as CSSProperties}>
        <Link to="/chiedi" className="lp-row">
          <MessageCircleQuestion />
          <span className="lp-t">
            <b>Chiedi alla collezione</b>
            <small>quanto vale, cosa manca, le più care</small>
          </span>
          <ChevronRight className="chev" />
        </Link>
        <Link to="/oracolo" className="lp-row">
          <Radar />
          <span className="lp-t">
            <b>Oracolo</b>
            <small>compra adesso o aspetta? carte e sigillati</small>
          </span>
          <ChevronRight className="chev" />
        </Link>
        <Link to="/investimenti/occasioni" className="lp-row">
          <ShoppingBag />
          <span className="lp-t">
            <b>Occasioni del mese</b>
            <small>cosa comprare con il budget</small>
          </span>
          {left != null && <span className="pill good">{euro(left)}</span>}
          <ChevronRight className="chev" />
        </Link>
        <Link to="/piano" className="lp-row">
          <CalendarCheck />
          <span className="lp-t">
            <b>Piano del mese</b>
            <small>cosa vendere, comprare e tenere</small>
          </span>
          <ChevronRight className="chev" />
        </Link>
        <Link to="/perche-valore" className="lp-row">
          <ChartNoAxesColumn />
          <span className="lp-t">
            <b>Perché è cambiato il valore</b>
            <small>carte nuove, mercato e le carte che si sono mosse</small>
          </span>
          <ChevronRight className="chev" />
        </Link>
        <Link to="/allenatore" className="lp-row">
          <GraduationCap />
          <span className="lp-t">
            <b>Il tuo allenatore</b>
            <small>le abitudini che ti costano, e cosa fare</small>
          </span>
          <ChevronRight className="chev" />
        </Link>
        <Link to="/obiettivi" className="lp-row">
          <Target />
          <span className="lp-t">
            <b>Obiettivi</b>
            <small>un traguardo e un piano mese per mese</small>
          </span>
          <ChevronRight className="chev" />
        </Link>
        <Link to="/investimenti" className="lp-row">
          <TrendingUp />
          <span className="lp-t">
            <b>Investimenti</b>
            <small>quanto valgono e quanto guadagni</small>
          </span>
          <ChevronRight className="chev" />
        </Link>
        <Link to="/hype" className="lp-row">
          <Radio />
          <span className="lp-t">
            <b>Radar dell’hype</b>
            <small>i Pokémon di cui si parla di più adesso</small>
          </span>
          <ChevronRight className="chev" />
        </Link>
        <Link to="/acquisti" className="lp-row">
          <Receipt />
          <span className="lp-t">
            <b>I tuoi acquisti</b>
            <small>paghi sopra o sotto il mercato? e dove</small>
          </span>
          <ChevronRight className="chev" />
        </Link>
        <Link to="/statistiche" className="lp-row">
          <BarChart3 />
          <span className="lp-t">
            <b>Statistiche</b>
            <small>andamento, carte in salita e in discesa</small>
          </span>
          <ChevronRight className="chev" />
        </Link>
      </div>
    </div>
  )
}
