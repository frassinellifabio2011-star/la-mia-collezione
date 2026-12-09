// Un mazzo confrontato con la tua collezione: carte che hai, che ti mancano e quanto costano.
import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronLeft, Copy, Heart, Layers } from 'lucide-react'
import { useMemo, useState, type CSSProperties } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { fromTournament, saveMyDeck } from '../lib/myDecks'
import { db } from '../db'
import { PageSkeleton } from '../components/Skeleton'
import { exportMagic, exportPokemon, matchMagic, matchPokemon, ownedMagic, ownedPokemon, useDeckData, type Match, type MgData, type PkData, type Row } from '../lib/decks'
import { loadSetCards } from '../lib/catalog'
import { addWish } from '../lib/wishlist'
import { showToast } from '../lib/toast'
import { euro } from '../lib/value'

const GROUPS: { k: Row['kind']; title: string }[] = [
  { k: 'p', title: 'Pokémon' },
  { k: 't', title: 'Allenatori' },
  { k: 'e', title: 'Energie' },
  { k: 'm', title: 'Carte' },
]
const C = 2 * Math.PI * 36

/** La carta da mettere nei desideri: la versione della lista (scarica il set se serve) */
async function wishRow(r: Row, game: 'pokemon' | 'magic') {
  let key: string | undefined
  if (game === 'pokemon' && r.id) {
    const set = r.id.slice(0, r.id.lastIndexOf('-'))
    await loadSetCards(`pokemon:${set}`).catch(() => undefined)
    key = `pokemon:${r.id}`
  } else if (game === 'magic' && r.code) {
    const [setKey, sid] = r.code.split('|')
    await loadSetCards(setKey).catch(() => undefined)
    key = `magic:${sid}`
  }
  const card = key ? await db.cards.get(key) : undefined
  if (!card) return false
  if (!(await db.wishlist.get(card.key))) await addWish(card)
  return true
}

export function DeckPage() {
  const { game = 'pokemon', id = '' } = useParams()
  const g = game === 'magic' ? 'magic' : 'pokemon'
  const pk = useDeckData('p') as PkData | undefined
  const mg = useDeckData('m') as MgData | undefined
  const mine = useLiveQuery(() => (g === 'pokemon' ? ownedPokemon() : ownedMagic()), [g])
  const [onlyMissing, setOnlyMissing] = useState(false)
  const [busy, setBusy] = useState(false)
  const navigate = useNavigate()

  const info = useMemo(() => {
    if (!mine) return undefined
    if (g === 'pokemon') {
      const d = pk?.decks.find((x) => x.id === id)
      if (!d) return pk ? null : undefined
      const where = d.from.placing ? `${d.from.placing}° posto a ${d.from.tour}` : d.from.tour
      return { name: d.name, meta: `${where} · ${d.from.players} giocatori`, note: `giocato nel ${Math.round(d.share * 100)}% dei mazzi${d.trend === 'su' ? ', in salita' : d.trend === 'giu' ? ', in calo' : ''}`, m: matchPokemon(d, mine), text: exportPokemon(d) }
    }
    const d = mg?.decks.find((x) => x.file === id)
    if (!d || !mg) return mg ? null : undefined
    return { name: d.name, meta: d.commander ? `comandante ${d.commander}` : 'mazzo Commander', note: `mazzo ufficiale del ${d.date.slice(0, 4)}`, m: matchMagic(mg, d, mine), text: exportMagic(mg, d) }
  }, [g, id, pk, mg, mine])

  if (info === undefined) return <div className="page-pad narrow-page"><PageSkeleton kind="list" /></div>
  if (info === null)
    return (
      <div className="page-pad narrow-page">
        <p className="empty-lp">Questo mazzo non è più tra quelli di queste settimane.</p>
        <Link to="/mazzi" className="btn ghost">Tutti i mazzi</Link>
      </div>
    )

  const m: Match = info.m
  const missingRows = m.rows.filter((r) => r.missing > 0 && !r.basic)
  const addMissing = async () => {
    setBusy(true)
    let ok = 0
    for (const r of missingRows) if (await wishRow(r, g)) ok++
    setBusy(false)
    showToast(ok ? `${ok} ${ok === 1 ? 'carta aggiunta' : 'carte aggiunte'} ai desideri` : 'Non riesco ad aggiungerle adesso')
  }
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(info.text)
      showToast(g === 'pokemon' ? 'Lista copiata: incollala in Pokémon TCG Live' : 'Lista copiata')
    } catch {
      showToast('Non riesco a copiare')
    }
  }

  return (
    <div className="page-pad narrow-page deck-page">
      <header className="pg-head">
        <Link to={`/mazzi${g === 'magic' ? '?gioco=magic' : ''}`} className="pg-back" aria-label="Torna ai mazzi">
          <ChevronLeft />
        </Link>
        <div>
          <h1>{info.name}</h1>
          <p className="pg-meta">{info.meta}</p>
        </div>
      </header>

      <section className="dk-sum" aria-label="Quanto ce l'hai">
        <svg className="dk-ring" width="84" height="84" viewBox="0 0 84 84" aria-hidden="true">
          <circle cx="42" cy="42" r="36" className="bg" />
          <circle cx="42" cy="42" r="36" className="fg" strokeDasharray={C} style={{ strokeDashoffset: C * (1 - m.have / m.total) }} />
        </svg>
        <div>
          <span className="dk-sum-n num">
            {m.have}
            <small> / {m.total} carte</small>
          </span>
          <span>{m.missing ? <>ti mancano {m.missing} carte, circa <b className="num">{euro(m.cost)}</b></> : 'hai tutte le carte'}</span>
          <small>{info.note}</small>
        </div>
      </section>

      <div className="dk-actions">
        <button className="btn" onClick={addMissing} disabled={busy || !missingRows.length}>
          <Heart />
          {busy ? 'Aggiungo…' : 'Mancanti nei desideri'}
        </button>
        {g === 'pokemon' && (
          <button
            className="btn ghost"
            onClick={async () => {
              const t = pk?.decks.find((x) => x.id === id)
              if (!t) return
              const d = fromTournament(t)
              await saveMyDeck(d)
              showToast('Copiato tra i tuoi mazzi: ora puoi cambiarlo')
              navigate(`/mazzo/${d.id}`)
            }}
          >
            <Layers /> Fallo mio
          </button>
        )}
        <button className="btn ghost" onClick={copy} aria-label={g === 'pokemon' ? 'Copia la lista per Pokémon TCG Live' : 'Copia la lista'} title="Copia la lista">
          <Copy />
        </button>
      </div>

      <div className="dk-tabs" role="group" aria-label="Mostra">
        <button aria-pressed={!onlyMissing} onClick={() => setOnlyMissing(false)}>
          Tutte {m.total}
        </button>
        <button aria-pressed={onlyMissing} onClick={() => setOnlyMissing(true)} disabled={!m.missing}>
          Mi mancano {m.missing}
        </button>
      </div>

      {GROUPS.map((gr, gi) => {
        const rows = m.rows.filter((r) => r.kind === gr.k && (!onlyMissing || r.missing > 0))
        if (!rows.length) return null
        return (
          <section className="pg-sec" key={gr.k} aria-label={gr.title} style={{ '--d': gi } as CSSProperties}>
            <div className="pg-sec-h">
              <h2>{gr.title}</h2>
              <span className="num">{rows.reduce((a, r) => a + r.count, 0)}</span>
            </div>
            <div className="lp">
              {rows.map((r, i) => (
                <div className="lp-row dk-card" key={r.name + r.code + i}>
                  <span className="dk-cnt num">{r.count}×</span>
                  {r.img ? <img src={r.img} alt="" loading="lazy" className="dk-thumb" /> : <span className="dk-thumb" />}
                  <span className="lp-t">
                    <b>{r.name}</b>
                    {g === 'pokemon' && <small className="num">{r.code}</small>}
                  </span>
                  <span className={`dk-own ${r.missing === 0 ? 'ok' : r.have ? 'part' : 'no'}`}>
                    {r.basic
                      ? 'base'
                      : r.missing === 0
                        ? `hai ${r.have}`
                        : r.have
                          ? `hai ${r.have} · ${r.missing} a ${euro(r.eur)}`
                          : `manca · ${euro(r.eur * r.missing)}`}
                  </span>
                </div>
              ))}
            </div>
          </section>
        )
      })}
    </div>
  )
}
