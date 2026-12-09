// Mazzi che puoi costruire con le tue carte: Pokémon dai tornei di queste settimane, Magic dai mazzi Commander ufficiali.
import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useMemo, type CSSProperties } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { PageSkeleton } from '../components/Skeleton'
import { MyDecks } from './MyDecks'
import { matchMagic, matchPokemon, ownedMagic, ownedPokemon, scry, useDeckData, type MgData, type PkData, type PkDeck } from '../lib/decks'
import { euro } from '../lib/value'

export interface DeckItem {
  key: string
  name: string
  sub: string
  have: number
  total: number
  missing: number
  cost: number
  imgs: string[]
}

/** Le immagini da mostrare a ventaglio: i Pokémon più forti della lista */
export function pkImgs(d: PkDeck) {
  const ps = d.cards.filter((c) => c.k === 'p' && c.img)
  const star = [...ps].sort((a, b) => Number(/ ex$|^Mega /.test(b.n)) - Number(/ ex$|^Mega /.test(a.n)) || b.eur - a.eur)
  return star.slice(0, 3).map((c) => `${c.img}/low.webp`)
}
const pct = (x: number) => `${Math.round(x * 100)}%`

export function pokemonItems(data: PkData, mine: Map<string, number>): DeckItem[] {
  return data.decks
    .map((d) => {
      const m = matchPokemon(d, mine)
      const trend = d.trend === 'su' ? ', in salita' : d.trend === 'giu' ? ', in calo' : ''
      return { key: `pokemon/${d.id}`, name: d.name, sub: `nel ${pct(d.share)} dei mazzi${trend}`, have: m.have, total: m.total, missing: m.missing, cost: m.cost, imgs: pkImgs(d), share: d.share }
    })
    .sort((a, b) => b.have / b.total - a.have / a.total || b.share - a.share)
}

export function magicItems(data: MgData, mine: Map<string, number>): DeckItem[] {
  return data.decks
    .map((d) => {
      const m = matchMagic(data, d, mine)
      // le carte più care del mazzo dopo il comandante, per il ventaglio
      const top = [...d.cards].sort((a, b) => data.cards[b[0]][2] - data.cards[a[0]][2]).slice(0, 2)
      const imgs = [scry(d.img, 'normal'), ...top.map(([i]) => scry(data.cards[i][3], 'normal'))].filter((x): x is string => !!x)
      const year = d.date.slice(0, 4)
      return { key: `magic/${d.file}`, name: d.name, sub: d.commander ? `comandante ${d.commander} · ${year}` : year, have: m.have, total: m.total, missing: m.missing, cost: m.cost, imgs, date: d.date }
    })
    .sort((a, b) => b.have / b.total - a.have / a.total || b.date.localeCompare(a.date))
}

export function DecksPage() {
  const [params, setParams] = useSearchParams()
  const view = params.get('gioco') === 'magic' ? 2 : params.get('vista') === 'tornei' ? 1 : 0
  const game = view === 2 ? 'magic' : 'pokemon'
  const pk = useDeckData('p') as PkData | undefined
  const mg = useDeckData('m') as MgData | undefined
  const minePk = useLiveQuery(() => ownedPokemon(), [])
  const mineMg = useLiveQuery(() => (game === 'magic' ? ownedMagic() : undefined), [game])

  const items = useMemo(() => {
    if (game === 'pokemon') return pk && minePk ? pokemonItems(pk, minePk) : undefined
    return mg && mineMg ? magicItems(mg, mineMg) : undefined
  }, [game, pk, mg, minePk, mineMg])

  const hero = items?.[0]
  const rest = items?.slice(1, game === 'pokemon' ? 24 : 40) ?? []
  const pick = (v: number) => {
    const go = () => setParams(v === 2 ? { gioco: 'magic' } : v === 1 ? { vista: 'tornei' } : {}, { replace: true })
    const vt = (document as Document & { startViewTransition?: (cb: () => void) => void }).startViewTransition
    if (vt) vt.call(document, go)
    else go()
  }

  return (
    <div className="page-pad narrow-page decks-page">
      <header className="pg-head">
        <Link to="/collezione" className="pg-back" aria-label="Torna a Collezione">
          <ChevronLeft />
        </Link>
        <div>
          <h1>Mazzi</h1>
          <p className="pg-meta">quelli che hai e quelli che puoi costruire</p>
        </div>
      </header>

      <div className="tseg dk-seg" role="radiogroup" aria-label="Quali mazzi" style={{ '--i': view, '--n': 3 } as CSSProperties}>
        <span className="tseg-ind" aria-hidden="true" />
        {['I miei', 'Dai tornei', 'Magic'].map((l, i) => (
          <button key={l} role="radio" aria-checked={view === i} onClick={() => pick(i)}>
            {l}
          </button>
        ))}
      </div>

      {view === 0 ? (
        <MyDecks pk={pk} mine={minePk} onTournaments={() => pick(1)} />
      ) : !items ? (
        <PageSkeleton kind="list" />
      ) : !items.length ? (
        <p className="empty-lp">Non riesco a scaricare i mazzi adesso. Riprova quando sei in rete.</p>
      ) : (
        <>
          {hero && (
            <Link to={`/mazzi/${hero.key}`} className="dk-hero" style={{ '--d': 1 } as CSSProperties}>
              <div className="dk-hero-top">
                <div>
                  <span className="dk-kicker">
                    {!hero.have
                      ? game === 'pokemon'
                        ? 'Il più giocato nei tornei di queste settimane'
                        : 'Il più recente: aggiungi le tue carte Magic per vedere quanto ti manca'
                      : game === 'pokemon'
                        ? 'Il più vicino, dai tornei di queste settimane'
                        : 'Il più vicino, tra i mazzi Commander ufficiali'}
                  </span>
                  <h2>{hero.name}</h2>
                  <span className="dk-kicker">{hero.sub}</span>
                </div>
                <div className="dk-pct">
                  <b className="num">{pct(hero.have / hero.total)}</b>
                  <span>ce l’hai già</span>
                </div>
              </div>
              <div className="dk-fan" aria-hidden="true">
                {hero.imgs.map((src, i) => (
                  <img key={src} src={src} alt="" loading="lazy" style={{ '--k': i } as CSSProperties} />
                ))}
              </div>
              <div className="dk-hero-foot">
                <span>
                  {hero.missing ? (
                    <>
                      Ti mancano <b className="num">{hero.missing} carte</b>, circa <b className="num">{euro(hero.cost)}</b>
                    </>
                  ) : (
                    'Hai tutte le carte'
                  )}
                </span>
                <span className="dk-go">
                  Vedi il mazzo
                  <ChevronRight />
                </span>
              </div>
            </Link>
          )}

          <section className="pg-sec" aria-label="Altri mazzi" style={{ '--d': 2 } as CSSProperties}>
            <div className="pg-sec-h">
              <h2>{game === 'pokemon' ? 'Dai tornei' : 'Commander ufficiali'}</h2>
              <span>ordinati per carte che hai</span>
            </div>
            <div className="lp">
              {rest.map((d) => (
                <Link key={d.key} to={`/mazzi/${d.key}`} className="lp-row dk-row">
                  <span className="dk-mini" aria-hidden="true">
                    {d.imgs.slice(0, 2).map((src) => (
                      <img key={src} src={src} alt="" loading="lazy" />
                    ))}
                  </span>
                  <span className="lp-t">
                    <b>{d.name}</b>
                    <small>{d.sub}</small>
                    <span className="dk-bar" aria-hidden="true">
                      <i style={{ width: pct(d.have / d.total) }} />
                    </span>
                    <small className="num">
                      {d.have} carte su {d.total}
                    </small>
                  </span>
                  <span className="num dk-cost">{d.missing ? euro(d.cost) : 'completo'}</span>
                </Link>
              ))}
            </div>
          </section>
          <p className="pg-foot">
            {game === 'pokemon'
              ? `Liste vere dei tornei Standard su Limitless (${pk?.tournaments ?? 0} tornei, ${pk?.lists ?? 0} mazzi nelle ultime due settimane), aggiornate ogni mattina. Le ristampe contano: un Ultra Ball di qualsiasi set va bene. Le energie base non contano nella percentuale.`
              : 'Mazzi Commander ufficiali da MTGJSON, prezzi Cardmarket da Scryfall. Ogni carta vale in qualsiasi versione. Le terre base non contano nella percentuale.'}
          </p>
        </>
      )}
    </div>
  )
}
