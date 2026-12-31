// Consigli (Valore › Consigli): vendi, aspetta e compra in un elenco solo, ognuno con il motivo e quanto è sicuro. I dati: lib/advice.ts
import { CalendarCheck, ChevronRight, Loader2, Package, Radar, Radio, ShoppingBag, Target, TrendingUp, type LucideIcon } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { CardImage } from '../components/CardImage'
import { CardSheet } from '../components/CardSheet'
import { PageHead } from '../components/SectionNav'
import { UniqueSheet } from '../components/UniqueSheet'
import { db, type CardRec } from '../db'
import { countWords, freshAdvice, freshOf, lastAdvice, sawAdvice, seenAdvice, type Advice, type AdviceSnap, type Group, type Level } from '../lib/advice'
import { ensureCard } from '../lib/deals'
import { useDataChecks } from '../lib/stato'
import { showToast } from '../lib/toast'
import { euro } from '../lib/value'

const GROUPS: { id: Group; title: string; none: string }[] = [
  { id: 'vendi', title: 'Vendi', none: 'Oggi niente da vendere in fretta.' },
  { id: 'aspetta', title: 'Aspetta', none: 'Nessuna carta per cui serva aspettare.' },
  { id: 'compra', title: 'Compra', none: 'Oggi niente che valga la pena comprare.' },
]
const LEVEL: Record<Level, { label: string; tone: string }> = {
  forte: { label: 'Forte', tone: 'good' },
  discreto: { label: 'Discreto', tone: '' },
  debole: { label: 'Debole', tone: 'calm' },
}
const FROM: { to: string; label: string; sub: string; Icon: LucideIcon }[] = [
  { to: '/oracolo', label: 'Oracolo', sub: 'previsioni e quante volte ci prende', Icon: Radar },
  { to: '/oracolo/compra', label: 'Da comprare ora', sub: 'tutte le carte che vede in salita', Icon: TrendingUp },
  { to: '/investimenti/occasioni', label: 'Occasioni del mese', sub: 'carte e sigillati dentro il tuo budget', Icon: ShoppingBag },
  { to: '/piano', label: 'Piano del mese', sub: 'cosa vendere, comprare e tenere', Icon: CalendarCheck },
  { to: '/obiettivi', label: 'Obiettivi', sub: 'un traguardo e un piano mese per mese', Icon: Target },
  { to: '/hype', label: 'Radar dell’hype', sub: 'i Pokémon di cui si parla di più', Icon: Radio },
]
const SHOW = 5

export function AdvicePage() {
  const navigate = useNavigate()
  const [snap, setSnap] = useState<AdviceSnap>()
  const [busy, setBusy] = useState(true)
  const [failed, setFailed] = useState(false)
  const [fresh, setFresh] = useState<Set<string>>(new Set())
  const [all, setAll] = useState<Group[]>([])
  const [open, setOpen] = useState<string>()
  const [openSealed, setOpenSealed] = useState<string>()
  const [loading, setLoading] = useState<string>()
  const late = (useDataChecks() ?? []).filter((c) => c.late)

  useEffect(() => {
    let on = true
    void (async () => {
      const seen = await seenAdvice()
      const show = (s: AdviceSnap) => {
        if (!on) return
        setSnap(s)
        setFresh(new Set(freshOf(s.list, seen).map((a) => a.id)))
      }
      const old = await lastAdvice()
      if (old) show(old)
      const s = await freshAdvice()
      show(s)
      if (on) await sawAdvice(s.list)
    })()
      .catch(() => on && setFailed(true))
      .finally(() => on && setBusy(false))
    return () => {
      on = false
    }
  }, [])

  const keys = snap?.list.filter((a) => a.type === 'card').map((a) => a.key) ?? []
  const cards = useLiveQuery(async () => new Map((await db.cards.bulkGet(keys)).filter((c): c is CardRec => !!c).map((c) => [c.key, c])), [keys.join()])

  const tap = async (a: Advice) => {
    if (a.type === 'sealed') {
      if (a.from === 'mine') setOpenSealed(a.key)
      else navigate(a.from === 'wish' ? '/sigillati?tab=desideri' : '/investimenti/occasioni')
      return
    }
    setLoading(a.id)
    const c = await ensureCard(a.key, a.key.replace(/^pokemon:/, '')).catch(() => undefined)
    setLoading(undefined)
    if (c) setOpen(a.key)
    else showToast('Non riesco ad aprire questa carta: controlla la connessione', { tone: 'error' })
  }

  const row = (a: Advice) => (
    <button key={a.id} className="lp-row adv-row" onClick={() => void tap(a)} disabled={loading === a.id}>
      {a.type === 'card' ? <CardImage card={cards?.get(a.key) ?? { key: a.key, name: a.name, num: '' }} className="bn-thumb" /> : <Package aria-hidden="true" />}
      <span className="lp-t">
        <b>
          {a.name}
          {fresh.has(a.id) && <span className="adv-new">nuovo</span>}
        </b>
        <small>{a.sub}</small>
        <span className="adv-why">{a.why[0].toUpperCase() + a.why.slice(1)}.</span>
        {a.note && <span className="adv-note">{a.note}</span>}
        <span className="adv-proof">
          <span className={`pill ${LEVEL[a.level].tone}`}>{LEVEL[a.level].label}</span>
          <span>{a.proof}</span>
        </span>
      </span>
      <b className="num adv-price">
        {a.approx ? '≈ ' : ''}
        {euro(a.price)}
      </b>
    </button>
  )

  return (
    <div className="page-pad narrow-page adv-page">
      <PageHead section="valore" title="Consigli" meta={snap?.list.length ? countWords(snap.list) : 'vendi, aspetta o compra, e perché'} />
      {busy && (
        <p className="adv-busy" role="status">
          <Loader2 className="spin" aria-hidden="true" />
          {snap ? 'Controllo i prezzi di oggi…' : 'Metto insieme i consigli: la prima volta può volerci un minuto…'}
        </p>
      )}
      {failed && <p className="adv-warn">{snap ? 'Non sono riuscito ad aggiornarli: questi sono gli ultimi salvati.' : 'Non sono riuscito a preparare i consigli. Controlla la connessione e riapri la pagina.'}</p>}
      {!busy && snap?.noOracle && <p className="adv-warn">L’Oracolo non è ancora su questo telefono: mancano le sue previsioni. Riapri la pagina quando hai la connessione.</p>}
      {late.length > 0 && <p className="adv-warn">Attento: {late.map((c) => c.label.toLowerCase()).join(', ')} fermi da {Math.max(...late.map((c) => c.days ?? 0))} giorni.</p>}

      {snap &&
        GROUPS.map((g) => {
          const list = snap.list.filter((a) => a.group === g.id)
          const shown = all.includes(g.id) || list.length <= SHOW + 1 ? list : list.slice(0, SHOW)
          return (
            <section key={g.id} className="pg-sec" aria-label={g.title}>
              <div className="pg-sec-h">
                <h2>{g.title}</h2>
                {list.length > 0 && <span className="num">{list.length}</span>}
              </div>
              {list.length > 0 ? <div className="lp">{shown.map(row)}</div> : <p className="muted adv-none">{g.none}</p>}
              {shown.length < list.length && (
                <button className="link-btn" onClick={() => setAll([...all, g.id])}>
                  Vedi gli altri {list.length - shown.length}
                </button>
              )}
            </section>
          )
        })}

      <section className="pg-sec" aria-label="Da dove vengono">
        <div className="pg-sec-h">
          <h2>Da dove vengono</h2>
        </div>
        <p className="muted small adv-how">
          Una previsione compare solo se, nelle prove sul passato, ha battuto il caso. Le doppie senza un motivo per avere fretta non sono qui: le trovi in <Link to="/vendi">Vendi</Link>. L’hype da solo non basta per un consiglio.
        </p>
        <div className="lp">
          {FROM.map(({ to, label, sub, Icon }) => (
            <Link key={to} to={to} className="lp-row">
              <Icon />
              <span className="lp-t">
                <b>{label}</b>
                <small>{sub}</small>
              </span>
              <ChevronRight className="chev" />
            </Link>
          ))}
        </div>
      </section>

      {open && <CardSheet start="prezzo" cardKey={open} onClose={() => setOpen(undefined)} />}
      {openSealed && <UniqueSheet uniqueKey={openSealed} onClose={() => setOpenSealed(undefined)} />}
    </div>
  )
}
