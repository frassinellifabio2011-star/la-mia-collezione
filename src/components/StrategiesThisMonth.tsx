// Nel Piano del mese: i set che questo mese entrano nelle tue strategie
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { listStrategies, strategyData, type StratData } from '../lib/strategy'
import { stratTitle, turns } from '../lib/strategyCore'
import { euro } from '../lib/value'

export function StrategiesThisMonth() {
  const list = useLiveQuery(async () => (await listStrategies()).filter((s) => s.plan), [])
  const [d, setD] = useState<StratData>()
  const any = !!list?.length
  useEffect(() => {
    if (any) void strategyData().then(setD)
  }, [any])
  if (!list?.length || !d) return null
  const today = new Date().toLocaleDateString('sv-SE')
  return (
    <>
      {list.map((s) => {
        const t = turns(s, d.hists, d.rel, today, d.rate).filter((x) => x.now || x.date.slice(0, 7) === today.slice(0, 7))
        return (
          <section key={s.id} className="buy-box goal-inplan">
            <small className="muted">Strategia · {stratTitle(s)}</small>
            <b>{t.length ? t.map((x) => `${d.names[x.set] ?? x.set}: ${x.cards.length} ${x.cards.length === 1 ? 'carta' : 'carte'}, ${euro(x.cards.reduce((a, c) => a + c.usd * d.rate, 0))}`).join(' · ') : 'Questo mese niente da comprare'}</b>
            {t.some((x) => !x.now) && <p>{t.filter((x) => !x.now).map((x) => `${d.names[x.set] ?? x.set} dal ${new Date(x.date).toLocaleDateString('it-IT', { day: 'numeric', month: 'long' })}`).join(', ')}.</p>}
            <Link to={`/strategie/${s.id}?vista=oggi`} className="chip">
              Vedi le carte
            </Link>
          </section>
        )
      })}
    </>
  )
}
