// "I miei" nella pagina Mazzi: i mazzi che hai, più i modi per farne uno nuovo.
import { useLiveQuery } from 'dexie-react-hooks'
import { Check, ChevronRight, ClipboardPaste, Plus, Trophy } from 'lucide-react'
import { useState, type CSSProperties } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Sheet } from '../components/Sheet'
import { matchPokemon, type PkData, type PkDeck } from '../lib/decks'
import { cardsFromList, deckCount, deckRules, listMyDecks, newId, parseList, saveMyDeck, type MyDeck } from '../lib/myDecks'
import { showToast } from '../lib/toast'
import { euro } from '../lib/value'
import { pkImgs } from './DecksPage'

const asPk = (d: MyDeck): PkDeck => ({ id: d.id, name: d.name, share: 0, trend: 'stabile', from: { tour: '', placing: null, players: 0, date: '' }, cards: d.cards })

function status(d: MyDeck) {
  const n = deckCount(d)
  if (n !== 60) return { text: n < 60 ? `Mancano ${60 - n} carte per arrivare a 60` : `${n - 60} carte di troppo`, ok: false }
  const bad = deckRules(d).find((r) => !r.ok)
  if (bad) return { text: bad.text, ok: false }
  if (d.built) return { text: 'Montato: le carte sono nel mazzo', ok: true }
  return { text: `60 carte · valido in ${d.format === 'standard' ? 'Standard' : 'Expanded'}`, ok: true }
}

export function MyDecks({ pk, mine, onTournaments }: { pk?: PkData; mine?: Map<string, number>; onTournaments: () => void }) {
  const navigate = useNavigate()
  const decks = useLiveQuery(() => listMyDecks(), [])
  const [pasting, setPasting] = useState(false)
  if (!decks || !mine) return null
  const create = async () => {
    const d: MyDeck = { id: newId(), name: 'Nuovo mazzo', format: 'standard', cards: [], at: Date.now() }
    await saveMyDeck(d)
    navigate(`/mazzo/${d.id}`)
  }
  const [hero, ...rest] = decks
  const hm = hero && matchPokemon(asPk(hero), mine)
  const hs = hero && status(hero)
  const imgs = hero ? pkImgs(asPk(hero)) : []
  return (
    <>
      {hero && hm && hs ? (
        <Link to={`/mazzo/${hero.id}`} className="dk-hero" style={{ '--d': 1 } as CSSProperties}>
          <div className="dk-hero-top">
            <div>
              <span className="dk-kicker">Pokémon · {hero.format === 'standard' ? 'Standard' : 'Expanded'}</span>
              <h2>{hero.name}</h2>
              <span className={`md-state ${hs.ok ? 'ok' : 'no'}`}>
                {hs.ok && <Check aria-hidden="true" />}
                {hs.text}
              </span>
            </div>
            <div className="dk-pct">
              <b className="num">{hm.have}</b>
              <span>su {hm.total} le hai</span>
            </div>
          </div>
          {!!imgs.length && (
            <div className="dk-fan" aria-hidden="true">
              {imgs.map((src, i) => (
                <img key={src} src={src} alt="" loading="lazy" style={{ '--k': i } as CSSProperties} />
              ))}
            </div>
          )}
          <div className="dk-hero-foot">
            <span>
              {hm.missing ? (
                <>
                  Ti mancano <b className="num">{hm.missing} carte</b>
                  {hm.cost > 0 && (
                    <span className="sp">
                      , circa <b className="num">{euro(hm.cost)}</b>
                    </span>
                  )}
                </>
              ) : (
                'Hai tutte le carte'
              )}
            </span>
            <span className="dk-go">
              Apri
              <ChevronRight />
            </span>
          </div>
        </Link>
      ) : (
        <p className="md-empty">Qui metti i mazzi che hai davvero: vedi quali carte ti mancano, controlli che siano validi e li esporti per Pokémon TCG Live o per il torneo.</p>
      )}

      {!!rest.length && (
        <section className="pg-sec" aria-label="Gli altri mazzi" style={{ '--d': 2 } as CSSProperties}>
          <div className="pg-sec-h">
            <h2>Gli altri</h2>
            <span>{rest.length === 1 ? '1 mazzo' : `${rest.length} mazzi`}</span>
          </div>
          <div className="lp">
            {rest.map((d) => {
              const st = status(d)
              const im = pkImgs(asPk(d))
              return (
                <Link key={d.id} to={`/mazzo/${d.id}`} className="lp-row dk-row">
                  <span className="dk-mini" aria-hidden="true">
                    {im.slice(0, 2).map((src) => (
                      <img key={src} src={src} alt="" loading="lazy" />
                    ))}
                  </span>
                  <span className="lp-t">
                    <b>{d.name}</b>
                    <small>
                      Pokémon · {d.format === 'standard' ? 'Standard' : 'Expanded'} · {deckCount(d)} carte
                    </small>
                    <small className={`md-state ${st.ok ? 'ok' : 'no'}`}>{st.text}</small>
                  </span>
                  <ChevronRight className="md-chev" aria-hidden="true" />
                </Link>
              )
            })}
          </div>
        </section>
      )}

      <section className="pg-sec" aria-label="Nuovo mazzo" style={{ '--d': 3 } as CSSProperties}>
        <div className="pg-sec-h">
          <h2>Nuovo mazzo</h2>
        </div>
        <div className="md-starts">
          <button onClick={create}>
            <span className="md-ico">
              <Plus />
            </span>
            <b>Da zero</b>
            <small>scegli dalle tue carte</small>
          </button>
          <button onClick={onTournaments} disabled={!pk}>
            <span className="md-ico">
              <Trophy />
            </span>
            <b>Da un torneo</b>
            <small>apri un mazzo e tocca «Fallo mio»</small>
          </button>
          <button onClick={() => setPasting(true)}>
            <span className="md-ico">
              <ClipboardPaste />
            </span>
            <b>Incolla lista</b>
            <small>da TCG Live o Limitless</small>
          </button>
        </div>
      </section>
      {pasting && <PasteSheet onClose={() => setPasting(false)} />}
    </>
  )
}

function PasteSheet({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const lines = parseList(text)
  const go = async () => {
    setBusy(true)
    const { cards, missed } = await cardsFromList(lines)
    const d: MyDeck = { id: newId(), name: name.trim() || 'Mazzo importato', format: 'standard', cards, at: Date.now() }
    await saveMyDeck(d)
    setBusy(false)
    if (missed.length) showToast(`Non ho trovato nel catalogo: ${missed.slice(0, 3).join(', ')}${missed.length > 3 ? '…' : ''}`)
    onClose()
    navigate(`/mazzo/${d.id}`)
  }
  const paste = async () => {
    try {
      setText(await navigator.clipboard.readText())
    } catch {
      showToast('Incolla tenendo premuto nel riquadro')
    }
  }
  return (
    <Sheet label="Incolla una lista" onClose={onClose}>
      {() => (
        <div className="form md-paste">
          <label className="field">
            <span>Nome del mazzo</span>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="es. Dragapult" />
          </label>
          <label className="field">
            <span>Lista</span>
            <textarea value={text} onChange={(e) => setText(e.target.value)} rows={10} placeholder={'Pokémon: 20\n4 Dreepy TWM 128\n…\nTrainer: 31\n…'} />
          </label>
          {!text && (
            <button className="btn ghost" onClick={paste}>
              <ClipboardPaste /> Incolla dagli appunti
            </button>
          )}
          <button className="btn" onClick={go} disabled={busy || !lines.length}>
            {busy ? 'Cerco le carte…' : lines.length ? `Crea il mazzo (${lines.reduce((a, l) => a + l.c, 0)} carte)` : 'Crea il mazzo'}
          </button>
        </div>
      )}
    </Sheet>
  )
}
