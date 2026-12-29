// Valore (nuova scheda della barra in basso): quanto vale la collezione, cosa succederà, investimenti,
// piano del mese, Oracolo, occasioni e statistiche, tutto in un posto.
import { useLiveQuery } from 'dexie-react-hooks'
import { Eye, FlaskConical, BellRing, BarChart3, ChevronRight, MessageCircleQuestion, Radar, ShoppingBag, Receipt, Radio, Target, GraduationCap, ChartNoAxesColumn } from 'lucide-react'
import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { FutureChart } from '../components/FutureChart'
import { SmartMenu, type MenuGroup, type MenuItem } from '../components/SmartMenu'
import { TopActions } from '../components/SectionNav'
import { forecast } from '../lib/futureCore'
import { getInvPrefs, loadHoldings, loadSales, summarize, type InvPrefs } from '../lib/invest'
import { getExtra } from '../lib/extras'
import { thisMonth, type PlanSnap } from '../lib/plan'
import { useFutureItems } from '../lib/useReprint'
import { useSolo } from '../lib/solo'
import { euro } from '../lib/value'

const MONTHS = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre']

const GROUPS: MenuGroup[] = [
  { id: 'decidere', title: 'Decidere', Icon: ShoppingBag },
  { id: 'capire', title: 'Capire', Icon: BarChart3 },
]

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

  const menu: MenuItem[] = [
    { to: '/oracolo', label: 'Oracolo', sub: 'compra adesso o aspetta? carte e sigillati', Icon: Radar, group: 'decidere', start: true },
    { to: '/investimenti/occasioni', label: 'Occasioni del mese', sub: 'cosa comprare con il budget', Icon: ShoppingBag, group: 'decidere', pill: left != null ? euro(left) : undefined, tone: 'good' },
    { to: '/hype', label: 'Radar dell’hype', sub: 'i Pokémon di cui si parla di più adesso', Icon: Radio, group: 'decidere' },
    { to: '/regole', label: 'Le tue regole', sub: 'avvisi fatti da te', Icon: BellRing, group: 'decidere' },
    { to: '/strategie', label: 'Prova una strategia', sub: 'un modo di comprare, provato sui prezzi veri', Icon: FlaskConical, group: 'decidere' },
    { to: '/obiettivi', label: 'Obiettivi', sub: 'un traguardo e un piano mese per mese', Icon: Target, group: 'decidere', start: true },
    { to: '/perche-valore', label: 'Perché è cambiato il valore', sub: 'carte nuove, mercato e le carte che si sono mosse', Icon: ChartNoAxesColumn, group: 'capire', start: true },
    { to: '/prezzi', label: 'Controlla i prezzi', sub: 'le 10 carte in cui un errore pesa di più', Icon: Eye, group: 'capire' },
    { to: '/chiedi', label: 'Chiedi alla collezione', sub: 'quanto vale, cosa manca, le più care', Icon: MessageCircleQuestion, group: 'capire', start: true },
    { to: '/statistiche', label: 'Statistiche', sub: 'andamento, carte in salita e in discesa', Icon: BarChart3, group: 'capire' },
    { to: '/acquisti', label: 'I tuoi acquisti', sub: 'paghi sopra o sotto il mercato? e dove', Icon: Receipt, group: 'capire' },
    { to: '/allenatore', label: 'Il tuo allenatore', sub: 'le abitudini che ti costano, e cosa fare', Icon: GraduationCap, group: 'capire' },
  ]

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

      <SmartMenu page="valore" items={menu} groups={GROUPS} />
    </div>
  )
}
