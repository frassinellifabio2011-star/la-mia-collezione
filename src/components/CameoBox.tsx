// Nella scheda di una carta: «Oddish compare in altre 14 carte» e, se nel disegno si vedono
// altri Pokémon, i loro nomi. Porta alla pagina «Dove compare».
import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronRight, ScanSearch } from 'lucide-react'
import { Link } from 'react-router-dom'
import { db, type CardRec } from '../db'
import { cameoInArt, cameoSubjects, linked, unlinked, useCameo } from '../lib/cameo'

export function CameoBox({ card, onLeave }: { card: CardRec; onLeave?: () => void }) {
  const d = useCameo()
  const subjects = cameoSubjects(d, card.name)
  const inArt = cameoInArt(d, card.apiId).filter((p) => !subjects.includes(p))
  const ids = subjects.flatMap((p) => linked(p).map((r) => `pokemon:${r[0]}`))
  const owned = useLiveQuery(async () => new Set((await db.owned.bulkGet(ids)).filter((o) => o && o.total > 0).map((o) => o!.cardKey)), [ids.join()])
  if (!subjects.length && !inArt.length) return null
  return (
    <div className="cameo-box">
      {subjects.map((p) => {
        const keys = [...new Set(linked(p).map((r) => r[0]))].filter((id) => id !== card.apiId)
        const n = keys.length + unlinked(p).length
        const have = keys.filter((id) => owned?.has(`pokemon:${id}`)).length
        if (!n) return null
        return (
          <Link key={p.dex} to={`/compare/${p.dex}`} className="lp-row cm-link" onClick={onLeave}>
            <ScanSearch />
            <span className="lp-t">
              <b>
                {p.name} compare in {n === 1 ? 'un’altra carta' : `altre ${n} carte`}
              </b>
              <small>nel disegno, non nel nome{have ? ` · ne hai ${have}` : ''}</small>
            </span>
            <ChevronRight className="chev" />
          </Link>
        )
      })}
      {inArt.length > 0 && (
        <div className="cameo-art">
          <b>Nel disegno si vede {subjects.length ? 'anche' : ''}</b>
          <div className="cm-chips">
            {inArt.map((p) => (
              <Link key={p.dex} to={`/compare/${p.dex}`} onClick={onLeave}>
                {p.name}
              </Link>
            ))}
          </div>
          <small>Tocca un nome per vedere tutte le carte dove compare.</small>
        </div>
      )}
    </div>
  )
}
