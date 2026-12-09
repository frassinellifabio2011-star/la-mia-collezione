// Nella scheda di una carta: le altre versioni con lo stesso disegno (ristampe, promo, dorate…) e il loro prezzo.
import { useLiveQuery } from 'dexie-react-hooks'
import { useNavigate } from 'react-router-dom'
import { db, type CardRec } from '../db'
import { artVersions, useTwins } from '../lib/twins'
import { euro } from '../lib/value'
import { setUrl } from './common'

export function TwinsBox({ card, onLeave }: { card: CardRec; onLeave?: () => void }) {
  const d = useTwins()
  const navigate = useNavigate()
  const list = artVersions(d, card.apiId)
  const keys = list.map((v) => `pokemon:${v.id}`)
  const info = useLiveQuery(async () => {
    const [owned, sets] = await Promise.all([db.owned.bulkGet(keys), db.sets.bulkGet(list.map((v) => `pokemon:${v.setId}`))])
    return { owned: owned.map((o) => o?.total ?? 0), sets: sets.map((s) => s?.name) }
  }, [keys.join()])
  if (list.length < 2) return null
  const priced = list.filter((v) => v.eur != null)
  const cheapest = priced.length > 1 ? priced[0].id : undefined
  return (
    <section className="tw-box" aria-label="Stesso disegno in altri set">
      <div className="tw-h">
        <b>Stesso disegno in altri set</b>
        <span>{list.length} versioni</span>
      </div>
      <div className="tw-list">
        {list.map((v, i) => {
          const me = v.id === card.apiId
          const have = info?.owned[i] ?? 0
          const body = (
            <>
              {v.img ? <img src={`${v.img}/low.webp`} alt="" loading="lazy" /> : <span className="tw-ph" />}
              <span className="tw-t">
                <b>
                  {info?.sets[i] ?? v.code ?? v.setId}
                  {me && <small> · questa</small>}
                </b>
                <small>
                  {v.code ? `${v.code} ` : ''}
                  {v.num}
                  {have ? ` · ne hai ${have}` : ''}
                </small>
              </span>
              <span className={`tw-p num sp ${v.id === cheapest ? 'low' : ''}`}>
                {v.eur != null ? euro(v.eur) : '—'}
                {v.id === cheapest && <small>la più economica</small>}
              </span>
            </>
          )
          return me ? (
            <div key={v.id} className="tw-row me">
              {body}
            </div>
          ) : (
            <button
              key={v.id}
              className="tw-row"
              onClick={() => {
                onLeave?.()
                navigate(`${setUrl(`pokemon:${v.setId}`)}?carta=${encodeURIComponent(`pokemon:${v.id}`)}`)
              }}
            >
              {body}
            </button>
          )
        })}
      </div>
      <small className="tw-note">Prezzi di Cardmarket di stanotte, della copia più economica. Tocca una versione per aprirla.</small>
    </section>
  )
}
