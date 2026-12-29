// Valore › Controlla i prezzi: le 10 carte in cui un errore pesa di più, e cosa ha imparato l'app dai prezzi visti
import { Check as CheckIcon, ChevronRight } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { CardImage } from '../components/CardImage'
import { PageHead } from '../components/SectionNav'
import { SeenRow, SeenSheet, startOf } from '../components/SeenPrice'
import { db } from '../db'
import { loadChecks, type Check } from '../lib/priceChecks'
import { allSeen, learn, MIN_SEEN, seenId, useSeenVersion, type LearnRow } from '../lib/seen'
import { euro } from '../lib/value'

export function PriceCheckPage() {
  const v = useSeenVersion()
  // non è una lettura «dal vivo»: la prima volta salva la lista
  const [list, setList] = useState<Check[]>()
  useEffect(() => {
    let on = true
    loadChecks().then((x) => on && setList(x))
    return () => {
      on = false
    }
  }, [v])
  const [open, setOpen] = useState<Check>()
  const done = list?.filter((x) => x.done).length ?? 0
  const next = list?.find((x) => !x.done)
  return (
    <div className="page-pad narrow-page chk-page">
      <PageHead section="valore" title={list && list.length !== 10 && list.length > 0 ? `Controlla queste ${list.length}` : 'Controlla queste 10'} meta="i prezzi che contano di più" />
      {!list ? (
        <div className="fut-card skeleton" aria-label="Calcolo in corso" />
      ) : !list.length ? (
        <p className="muted">Niente da controllare: nessuna delle tue carte ha un prezzo abbastanza incerto da spostare il totale.</p>
      ) : (
        <>
          <p className="muted">Sono le tue carte in cui un errore pesa di più sul totale: valgono tanto e il prezzo è incerto.</p>
          <div className="buy-box chk-bar">
            <div>
              <b>
                {done} controllate su {list.length}
              </b>
              <span className="muted small">circa un minuto l’una</span>
            </div>
            <div className="chk-track" role="progressbar" aria-valuenow={done} aria-valuemin={0} aria-valuemax={list.length} aria-label="Carte controllate">
              <i style={{ width: `${(done / list.length) * 100}%` }} />
            </div>
          </div>
          <div className="chk-list">
            {list.map((x) => (
              <button key={x.card.key} className={`chk-row ${x.done ? 'done' : ''}`} onClick={() => setOpen(x)}>
                <CardImage card={x.card} className="thumb" />
                <span>
                  <b>{x.card.name}</b>
                  <small>{[x.setName, x.card.num].filter(Boolean).join(' · ')}</small>
                  <small>{x.done ? 'Controllata' : x.why}</small>
                </span>
                <b className="num">{euro(x.value)}</b>
                {x.done ? <CheckIcon aria-label="fatta" /> : <ChevronRight aria-hidden="true" />}
              </button>
            ))}
          </div>
          {next && (
            <button className="btn chk-go" onClick={() => setOpen(next)}>
              {done ? 'Continua' : 'Inizia'}
            </button>
          )}
        </>
      )}
      <Link to="/prezzi/imparato" className="btn ghost chk-go">
        Cosa ha imparato
      </Link>
      {open && <SeenSheet key={open.card.key} card={open.card} start={startOf(open.card, open.owned)} onClose={() => setOpen(undefined)} />}
    </div>
  )
}

const pct = (x: number) => `${Math.round(x * 100)}%`
const show = (r: LearnRow, x: number) => (r.kind === 'it' ? `−${pct(x)}` : pct(x))

export function PriceLearnPage() {
  useSeenVersion()
  const [more, setMore] = useState(false)
  const all = [...allSeen()].sort((a, b) => b.t - a.t || a.k.localeCompare(b.k))
  const { rows } = learn(all)
  const names = useLiveQuery(async () => {
    const keys = [...new Set(allSeen().map((s) => s.k))]
    const cards = (await db.cards.bulkGet(keys)).filter((c) => !!c)
    return new Map(cards.map((c) => [c!.key, `${c!.name} ${c!.num}`]))
  }, [all.length])
  const learned = rows.filter((r) => r.after != null)
  const waiting = rows.filter((r) => r.after == null)
  return (
    <div className="page-pad narrow-page chk-page">
      <PageHead section="valore" title="Cosa ha imparato" meta="le stime corrette dai prezzi veri" />
      <p className="muted">Dai prezzi visti l’app corregge le stime di tutte le carte simili. Insegnano le copie Near Mint ed Excellent.</p>
      {learned.map((r) => (
        <section key={r.id} className="buy-box lrn-row">
          <div>
            <b>{r.label}</b>
            <span className="muted small">{r.n} carte viste</span>
          </div>
          <div className="lrn-nums">
            <span>
              prima <s className="num">{show(r, r.before)}</s>
            </span>
            <span>
              ora <b className="num">{show(r, r.after!)}</b>
            </span>
          </div>
          <small className="muted">{r.kind === 'us' ? 'del prezzo americano' : 'rispetto all’inglese'}</small>
        </section>
      ))}
      {waiting.map((r) => (
        <div key={r.id} className="seen-tip">
          <b>{r.label}</b>
          <p>
            {r.n === 1 ? '1 carta vista' : `${r.n} carte viste`}: ne servono almeno {MIN_SEEN}. Per ora resta la stima di prima.
          </p>
        </div>
      ))}
      {!rows.length && <p className="muted">Ancora niente: scrivi il prezzo vero di almeno 3 carte simili e qui vedrai la correzione.</p>}
      <div className="row gap">
        {all.length > 0 && (
          <button className="btn ghost" aria-expanded={more} onClick={() => setMore(!more)}>
            {more ? 'Nascondi i prezzi visti' : `Prezzi visti (${all.length})`}
          </button>
        )}
        <Link to="/prezzi" className="btn">
          Controlla altre
        </Link>
      </div>
      {more && (
        <ul className="seen-list">
          {all.map((s) => (
            <SeenRow key={seenId(s)} s={s} name={names?.get(s.k) ?? s.k.slice(8)} />
          ))}
        </ul>
      )}
    </div>
  )
}
