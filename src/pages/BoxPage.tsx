// Una scatola (o un posto qualsiasi): le carte che contiene e un modo veloce per metterne dentro altre.
// È il campo "Dove si trova" delle carte: l'etichetta NFC sulla scatola apre questa pagina.
import { useLiveQuery } from 'dexie-react-hooks'
import { Camera, ChevronLeft, Nfc, Search } from 'lucide-react'
import { useMemo, useState, type CSSProperties } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { CardImage } from '../components/CardImage'
import { CardSheet } from '../components/CardSheet'
import { db, type CardRec, type SetRec } from '../db'
import { setCardLocation } from '../lib/catalog'
import { matches, searchLocal } from '../lib/search'
import { showToast } from '../lib/toast'

export const sameBox = (a: string | undefined, b: string) => !!a && a.trim().toLowerCase() === b.trim().toLowerCase()

export function BoxPage() {
  const { name: raw = '' } = useParams()
  const name = decodeURIComponent(raw)
  const navigate = useNavigate()
  const [mode, setMode] = useState<'see' | 'put'>('see')
  const [q, setQ] = useState('')
  const [open, setOpen] = useState<string>()
  const data = useLiveQuery(async () => {
    const owned = (await db.owned.toArray()).filter((o) => o.total > 0 && (sameBox(o.location, name) || o.lots?.some((l) => sameBox(l.location, name))))
    const cards = (await db.cards.bulkGet(owned.map((o) => o.cardKey))).filter(Boolean) as CardRec[]
    const sets = new Map(((await db.sets.bulkGet([...new Set(cards.map((c) => c.setKey))])).filter(Boolean) as SetRec[]).map((s) => [s.key, s]))
    const byKey = new Map(owned.map((o) => [o.cardKey, o]))
    return { cards, sets, byKey }
  }, [name])

  const groups = useMemo(() => {
    if (!data) return []
    const shown = data.cards.filter((c) => !q.trim() || matches(c.name, q) || matches(c.num, q))
    const g = new Map<string, CardRec[]>()
    for (const c of shown) g.set(c.setKey, [...(g.get(c.setKey) ?? []), c])
    return [...g].map(([k, cs]) => ({ set: data.sets.get(k), cards: cs.sort((a, b) => a.idx - b.idx) })).sort((a, b) => b.cards.length - a.cards.length)
  }, [data, q])

  const copies = data?.cards.reduce((a, c) => a + (data.byKey.get(c.key)?.total ?? 0), 0) ?? 0
  const spare = data?.cards.reduce((a, c) => a + Math.max(0, (data.byKey.get(c.key)?.total ?? 0) - 1), 0) ?? 0

  return (
    <div className="page-pad narrow-page box-page">
      <header className="pg-head">
        <button className="pg-back" onClick={() => navigate(-1)} aria-label="Indietro">
          <ChevronLeft />
        </button>
        <div>
          <h1>{name}</h1>
          <p className="pg-meta">dove si trovano le carte</p>
        </div>
      </header>

      <section className="bx-sum" aria-label="Riepilogo della scatola">
        <div>
          <span>dentro ci sono</span>
          <b className="num">{copies.toLocaleString('it-IT')} carte</b>
          <small>{data ? `${data.cards.length} diverse da ${data.sets.size} set` : ' '}</small>
        </div>
        {spare > 0 && (
          <span className="bx-side">
            di cui <b className="num">{spare}</b>
            <br />
            doppie
          </span>
        )}
      </section>

      <div className="tseg two bx-seg" role="radiogroup" aria-label="Cosa fare" style={{ '--i': mode === 'put' ? 1 : 0 } as CSSProperties}>
        <span className="tseg-ind" aria-hidden="true" />
        <button role="radio" aria-checked={mode === 'see'} onClick={() => setMode('see')}>
          Cosa c’è dentro
        </button>
        <button role="radio" aria-checked={mode === 'put'} onClick={() => setMode('put')}>
          Metti carte qui
        </button>
      </div>

      {mode === 'see' ? (
        <>
          {!!data?.cards.length && (
            <label className="md-search bx-find">
              <Search aria-hidden="true" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="C’è dentro…? cerca una carta" aria-label="Cerca nella scatola" />
            </label>
          )}
          {data && !data.cards.length && (
            <p className="empty-lp">
              Qui non c’è ancora niente. Tocca <b>Metti carte qui</b>, oppure scrivi «{name}» in «Dove si trova» nella scheda di una carta.
            </p>
          )}
          {groups.map((g, gi) => (
            <section key={g.set?.key ?? gi} className="pg-sec" aria-label={g.set?.name} style={{ '--d': gi } as CSSProperties}>
              <div className="pg-sec-h">
                <h2>{g.set?.name ?? 'Altro'}</h2>
                <span className="num">{g.cards.length}</span>
              </div>
              <div className="bx-grid">
                {g.cards.map((c) => (
                  <button key={c.key} className="bx-card" onClick={() => setOpen(c.key)} aria-label={`${c.name} ${c.num}`}>
                    <CardImage card={c} />
                    {(data?.byKey.get(c.key)?.total ?? 0) > 1 && <span className="bx-n num">×{data?.byKey.get(c.key)?.total}</span>}
                  </button>
                ))}
              </div>
            </section>
          ))}
        </>
      ) : (
        <PutHere name={name} />
      )}

      <div className="md-foot">
        <button className="btn ghost small" onClick={() => navigate(`/nfc?scrivi=${encodeURIComponent(`box:${name}`)}`)}>
          <Nfc /> Etichetta NFC
        </button>
      </div>

      {open && <CardSheet cardKey={open} onClose={() => setOpen(undefined)} />}
    </div>
  )
}

/** Cerca tra le tue carte e mettile in questa scatola */
function PutHere({ name }: { name: string }) {
  const [q, setQ] = useState('')
  const [done, setDone] = useState<{ card: CardRec; from?: string }[]>([])
  const hits = useLiveQuery(async () => {
    if (q.trim().length < 2) return []
    const r = await searchLocal(q)
    const owned = await db.owned.bulkGet(r.mine.map((c) => c.key))
    return r.mine.slice(0, 20).map((c, i) => ({ card: c, set: r.setNames.get(c.setKey), loc: owned[i]?.location }))
  }, [q])
  const put = async (card: CardRec, from?: string) => {
    await setCardLocation(card, name)
    setDone((d) => [{ card, from: from && !sameBox(from, name) ? from : undefined }, ...d.filter((x) => x.card.key !== card.key)])
    showToast(from && !sameBox(from, name) ? `${card.name}: spostata da «${from}»` : `${card.name} in «${name}»`)
  }
  return (
    <div className="bx-put">
      <p className="md-note">
        Cerca le carte che metti nella scatola: per ognuna l’app segna <b>«Dove si trova: {name}»</b>.
      </p>
      <div className="bx-tools">
        <label className="md-search">
          <Search aria-hidden="true" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cerca tra le tue carte" aria-label="Cerca una carta da mettere qui" autoFocus />
        </label>
        <Link className="btn" to={`/riconosci?scatola=${encodeURIComponent(name)}`} aria-label="Fotografa le carte da mettere qui">
          <Camera /> Foto
        </Link>
      </div>
      {!!hits?.length && (
        <div className="lp md-hits">
          {hits.map((h) => (
            <div key={h.card.key} className="lp-row md-hit">
              {h.card.img ? <img src={h.card.img} alt="" loading="lazy" className="dk-thumb" /> : <span className="dk-thumb" />}
              <span className="lp-t">
                <b>{h.card.name}</b>
                <small>
                  {h.set} · {h.card.num}
                  {h.loc ? ` · ${sameBox(h.loc, name) ? 'già qui' : `in «${h.loc}»`}` : ''}
                </small>
              </span>
              <button className="chip active" onClick={() => put(h.card, h.loc)} disabled={sameBox(h.loc, name)}>
                {sameBox(h.loc, name) ? 'Qui' : 'Metti qui'}
              </button>
            </div>
          ))}
        </div>
      )}
      {q.trim().length >= 2 && hits && !hits.length && <p className="muted small">Nessuna tua carta con questo nome.</p>}
      {!!done.length && (
        <section className="pg-sec" aria-label="Messe ora">
          <div className="pg-sec-h">
            <h2>Messe ora</h2>
            <span className="num">{done.length}</span>
          </div>
          <div className="lp">
            {done.map(({ card, from }) => (
              <div key={card.key} className="lp-row">
                {card.img ? <img src={card.img} alt="" loading="lazy" className="dk-thumb" /> : <span className="dk-thumb" />}
                <span className="lp-t">
                  <b>{card.name}</b>
                  <small>{from ? `era in «${from}»` : card.num}</small>
                </span>
                <span className="dk-own ok">messa qui</span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
