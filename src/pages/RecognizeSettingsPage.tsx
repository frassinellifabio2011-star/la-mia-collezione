// Impostazioni del riconoscimento dalla foto: il riconoscimento nuovo (scaricato sul telefono)
// e le foto che l'app ha imparato dalle tue correzioni.
import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronLeft } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ask } from '../components/Ask'
import { CardImage } from '../components/CardImage'
import { db, type CardRec } from '../db'
import { dinoChoice, dinoInfo, dinoSupported, forgetLearned, learnedCards, learnOn, removeDino, setDinoOn, setLearnOn } from '../lib/dino'
import { showToast } from '../lib/toast'
import { DinoDownload } from './RecognizePage'

const mb = (b: number) => `${Math.round(b / 1e6)} MB`

export function RecognizeSettingsPage() {
  const navigate = useNavigate()
  const [tick, setTick] = useState(0)
  const [all, setAll] = useState(false)
  const info = useLiveQuery(() => dinoInfo(), [tick])
  const learned = useLiveQuery(async () => {
    const list = await learnedCards()
    const cards = (await db.cards.bulkGet(list.map((l) => l.key))).filter(Boolean) as CardRec[]
    return cards
  }, [tick])
  const on = dinoChoice() === 'on'
  const learn = learnOn()
  const refresh = () => setTick((t) => t + 1)

  return (
    <div className="page-pad narrow-page">
      <header className="pg-head">
        <button className="pg-back" onClick={() => navigate(-1)} aria-label="Indietro">
          <ChevronLeft />
        </button>
        <div>
          <h1>Riconoscimento</h1>
          <p className="pg-meta">dalla foto alla carta</p>
        </div>
      </header>

      {!dinoSupported() && <p className="muted">Questo browser non può usare il riconoscimento nuovo: resta quello di prima.</p>}

      {dinoSupported() && info && !info.ready && <DinoDownload onDone={refresh} />}

      <section className="lp rs-list" aria-label="Impostazioni">
        <div className="lp-row">
          <span className="lp-t">
            <b id="rs-on">Riconoscimento nuovo</b>
            <small>{info?.ready ? `${mb(info.bytes)} sul telefono · funziona senza rete` : 'non ancora scaricato'}</small>
          </span>
          <button
            className="sw"
            role="switch"
            aria-checked={on && !!info?.ready}
            aria-labelledby="rs-on"
            disabled={!info?.ready}
            onClick={() => {
              setDinoOn(!on)
              refresh()
            }}
          />
        </div>
        {info?.ready && (
          <div className="lp-row">
            <span className="lp-t">
              <b>Carte pronte da riconoscere</b>
              <small>
                {info.cards.toLocaleString('it-IT')} carte Pokémon{info.updated ? ` · impronte del ${new Date(info.updated).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' })}` : ''}
              </small>
            </span>
            <span className="tag ok">pronto</span>
          </div>
        )}
        <div className="lp-row">
          <span className="lp-t">
            <b id="rs-learn">Impara dalle mie correzioni</b>
            <small>tiene fino a 3 foto per carta</small>
          </span>
          <button
            className="sw"
            role="switch"
            aria-checked={learn}
            aria-labelledby="rs-learn"
            onClick={() => {
              setLearnOn(!learn)
              refresh()
            }}
          />
        </div>
      </section>

      <section className="pg-sec" aria-label="Foto imparate">
        <div className="pg-sec-h">
          <h2>Foto imparate</h2>
          <span className="num">{learned?.length ?? 0}</span>
        </div>
        {learned && learned.length > 0 ? (
          <>
            <p className="muted small rs-p">Le carte che avevi aggiunto dalla foto: la tua foto è diventata un esempio in più. Tocca una carta per toglierla.</p>
            <div className="rs-grid">
              {(all ? learned : learned.slice(0, 12)).map((c) => (
                <button
                  key={c.key}
                  className="rs-card"
                  aria-label={`Dimentica le foto di ${c.name}`}
                  onClick={async () => {
                    if (!(await ask({ title: `Dimentica ${c.name}?`, text: 'Le tue foto di questa carta non verranno più usate per riconoscerla.', ok: 'Dimentica' }))) return
                    await forgetLearned(c.key)
                    refresh()
                  }}
                >
                  <CardImage card={c} />
                </button>
              ))}
            </div>
            <div className="row gap wrap rs-actions">
              {!all && learned.length > 12 && (
                <button className="btn ghost" onClick={() => setAll(true)}>
                  Vedi tutte
                </button>
              )}
              <button
                className="btn ghost"
                onClick={async () => {
                  if (!(await ask({ title: 'Dimenticare tutte le foto?', text: 'Il riconoscimento torna come appena scaricato.', ok: 'Dimentica tutto', danger: true }))) return
                  await forgetLearned()
                  refresh()
                }}
              >
                Dimentica tutto
              </button>
            </div>
          </>
        ) : (
          <p className="muted small rs-p">Quando aggiungi una carta dalla foto, la tua foto diventa un esempio di quella carta: la volta dopo la trova al primo colpo, con la tua luce e le tue bustine.</p>
        )}
      </section>

      {info?.ready && (
        <section className="pg-sec">
          <button
            className="btn ghost"
            onClick={async () => {
              if (!(await ask({ title: 'Togliere il riconoscimento nuovo?', text: `Libera ${mb(info.bytes)}. Potrai riscaricarlo quando vuoi.`, ok: 'Togli', danger: true }))) return
              await removeDino()
              setDinoOn(false)
              showToast('Riconoscimento nuovo tolto dal telefono')
              refresh()
            }}
          >
            Togli dal telefono
          </button>
        </section>
      )}
    </div>
  )
}
