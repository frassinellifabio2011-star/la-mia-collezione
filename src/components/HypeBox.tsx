// Scheda carta: «Se ne parla molto» quando il Pokémon della carta è nel radar dell'hype
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import type { CardRec } from '../db'
import { hypeFor, loadHype, timesLabel, type HypeRow } from '../lib/hype'

export function HypeBox({ card }: { card: CardRec }) {
  const [row, setRow] = useState<HypeRow>()
  useEffect(() => {
    let on = true
    loadHype().then((h) => on && setRow(hypeFor(h, card.name)))
    return () => {
      on = false
    }
  }, [card.name])
  if (!row) return null
  const parts = [row.r >= 1.3 ? `le visite alla pagina di ${row.n} sono ${timesLabel(row.r)} rispetto al solito` : '', row.news ? `${row.news} ${row.news === 1 ? 'notizia' : 'notizie'} in 7 giorni` : ''].filter(Boolean)
  return (
    <section className="hy-box" aria-label="Radar dell’hype">
      <span className="hy-dot" aria-hidden="true" />
      <div>
        <b>Se ne parla molto</b>
        <p>
          {parts.join(', ').replace(/^./, (c) => c.toUpperCase())}.{row.t[0] && <> Ultima: «{row.t[0].title}».</>}
        </p>
        <Link to="/hype" className="hy-link">
          Radar dell’hype
        </Link>
      </div>
    </section>
  )
}
