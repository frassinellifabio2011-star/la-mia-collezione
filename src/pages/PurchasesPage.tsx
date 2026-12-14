// Pagella dei tuoi acquisti: quanto paghi rispetto al mercato, e dove (Valore › I tuoi acquisti)
import { useLiveQuery } from 'dexie-react-hooks'
import { ShoppingBag } from 'lucide-react'
import { useMemo, useState } from 'react'
import { db, type CardRec } from '../db'
import { PageHead } from '../components/SectionNav'
import { CardSheet } from '../components/CardSheet'
import { listPurchases } from '../lib/purchases'
import { pctLabel, report, WHERE_LABEL, type Purchase } from '../lib/purchasesCore'
import { euro } from '../lib/value'

const shortDate = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString('it-IT', { day: 'numeric', month: 'long' })

export function PurchasesPage() {
  const list = useLiveQuery(() => listPurchases(), [])
  const r = useMemo(() => (list ? report(list) : undefined), [list])
  const keys = useMemo(() => [...new Set([...(r?.best ?? []), ...(r?.worst ?? [])].map((x) => x.k))], [r])
  const cards = useLiveQuery(async () => new Map((await db.cards.bulkGet(keys)).filter((c): c is CardRec => !!c).map((c) => [c.key, c])), [keys.join()])
  const [open, setOpen] = useState<string>()
  const max = Math.max(0.05, ...(r?.byWhere ?? []).map((x) => Math.abs(x.pct)))

  const row = (x: Purchase & { pct: number }) => {
    const c = cards?.get(x.k)
    return (
      <button key={x.id} className="lp-row acq-row" onClick={() => setOpen(x.k)}>
        {c?.img ? <img src={c.img} alt="" className="acq-img" loading="lazy" /> : <span className="acq-img" />}
        <span className="lp-t">
          <b>
            {c?.name ?? 'Carta'} {c?.num ?? ''}
          </b>
          <small>
            pagata {euro(x.p)}
            {x.n > 1 ? ` (${x.n} copie)` : ''} · mercato {euro(x.m! * x.n)} · {WHERE_LABEL[x.w].toLowerCase()}, {shortDate(x.d)}
          </small>
        </span>
        <b className={`acq-pct ${x.pct > 0 ? 'over' : 'under'}`}>{pctLabel(x.pct)}</b>
      </button>
    )
  }

  return (
    <div className="page-pad acq-page">
      <PageHead section="valore" title="I tuoi acquisti" meta={r ? `pagella · ${r.n} ${r.n === 1 ? 'acquisto' : 'acquisti'} dal ${shortDate(r.since!)}` : 'pagella'} />
      {!list ? null : !r ? (
        <div className="empty-state">
          <ShoppingBag />
          <p>
            <b>Ancora nessun acquisto segnato.</b>
          </p>
          <p className="muted">Quando compri una carta, apri la sua scheda e premi «Segna un acquisto», oppure segnala dalla pagina Fiera. L’app salva il prezzo di mercato di quel giorno e qui ti dice se paghi sopra o sotto, e dove ti conviene comprare.</p>
        </div>
      ) : (
        <>
          <section className="acq-hero">
            <small>In media paghi</small>
            <div className="acq-big">
              <b className="num">{pctLabel(r.pct)}</b>
              <span>{Math.abs(r.pct) < 0.02 ? 'come il prezzo di mercato' : r.pct > 0 ? 'sopra il prezzo di mercato' : 'sotto il prezzo di mercato'}</span>
            </div>
            <p>
              Su {r.n} {r.n === 1 ? 'acquisto' : 'acquisti'} hai speso <b className="num">{euro(r.paid)}</b>: al prezzo di mercato di quei giorni sarebbero stati <b className="num">{euro(r.market)}</b>.
            </p>
          </section>

          <section className="pg-sec">
            <div className="pg-sec-h">
              <h2>Dove compri</h2>
              <span>sopra o sotto il mercato</span>
            </div>
            <div className="lp">
              {r.byWhere.map((g) => (
                <div key={g.w} className="lp-row acq-where">
                  <span className="lp-t">
                    <b>{WHERE_LABEL[g.w]}</b>
                    <small>
                      {g.n} {g.n === 1 ? 'acquisto' : 'acquisti'}
                    </small>
                  </span>
                  <span className="acq-bar" aria-hidden="true">
                    <span className={g.pct > 0 ? 'over' : 'under'} style={{ width: `${Math.max(4, (Math.abs(g.pct) / max) * 100)}%` }} />
                  </span>
                  <b className={`acq-pct ${g.pct > 0.02 ? 'over' : g.pct < -0.02 ? 'under' : ''}`}>{pctLabel(g.pct)}</b>
                </div>
              ))}
            </div>
          </section>

          {r.best.length > 0 && (
            <section className="pg-sec">
              <div className="pg-sec-h">
                <h2>Gli affari migliori</h2>
              </div>
              <div className="lp">{r.best.map(row)}</div>
            </section>
          )}
          {r.worst.length > 0 && (
            <section className="pg-sec">
              <div className="pg-sec-h">
                <h2>Pagate troppo</h2>
              </div>
              <div className="lp">{r.worst.map(row)}</div>
            </section>
          )}
          <p className="muted small">Il prezzo di mercato è quello del giorno dell’acquisto (tendenza Cardmarket, o mercato americano per le giapponesi). Gli acquisti segnati senza un prezzo di mercato non entrano nella pagella.</p>
        </>
      )}
      {open && <CardSheet cardKey={open} onClose={() => setOpen(undefined)} />}
    </div>
  )
}
