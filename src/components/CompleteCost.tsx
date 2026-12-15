import { PriceText } from './LangPrices'
import { ChevronRight, ShoppingCart } from 'lucide-react'
import { useState } from 'react'
import type { CardRec, OwnedRec } from '../db'
import { euro, priceFor } from '../lib/value'
import { useSolo } from '../lib/solo'
import { CardImage } from './CardImage'
import { Sheet } from './Sheet'

/** Quanto costa finire il set: carte mancanti × prezzo di tendenza Cardmarket */
export function CompleteCost({ cards, owned, onOpen }: { cards: CardRec[]; owned: Map<string, OwnedRec>; onOpen: (key: string) => void }) {
  const [show, setShow] = useState(false)
  const solo = useSolo()
  const missing = cards.filter((c) => !(owned.get(c.key)?.total ?? 0))
  if (!missing.length || !cards.length) return null
  const priced = missing.map((c) => ({ c, p: priceFor(c) })).sort((a, b) => (b.p ?? -1) - (a.p ?? -1))
  const withPrice = priced.filter((x) => x.p != null)
  const cost = withPrice.reduce((s, x) => s + x.p!, 0)
  const noPrice = priced.length - withPrice.length
  const top = withPrice.slice(0, 5)
  const topShare = cost ? top.reduce((s, x) => s + x.p!, 0) / cost : 0
  return (
    <>
      <button className="complete-cost" onClick={() => setShow(true)}>
        <ShoppingCart />
        <span>
          <b>
            {solo
              ? `Ti ${missing.length === 1 ? 'manca 1 carta' : `mancano ${missing.length} carte`}`
              : `Per completarlo: ${withPrice.length ? `~${euro(cost)}` : 'prezzi non disponibili'}`}
          </b>
          <small>
            {solo ? (
              'tocca per vederle'
            ) : (
              <>
                {missing.length} {missing.length === 1 ? 'carta mancante' : 'carte mancanti'}
                {noPrice ? ` · ${noPrice} senza prezzo` : ''}
              </>
            )}
          </small>
        </span>
        <ChevronRight />
      </button>
      {show && (
        <Sheet label={solo ? 'Le carte che mancano' : 'Per completare il set'} onClose={() => setShow(false)}>
          {(close) => (
          <div className="complete-sheet">
            <div className="complete-sum">
              <div className="sp">
                <small>Costo stimato</small>
                <b className="gold num">{withPrice.length ? euro(cost) : '—'}</b>
              </div>
              <div>
                <small>Mancano</small>
                <b className="num">{missing.length}</b>
              </div>
            </div>
            {!solo && top.length > 1 && withPrice.length > top.length && topShare > 0.3 && (
              <p className="muted small">
                Le {top.length} più care valgono il {Math.round(topShare * 100)}% del totale: senza queste bastano ~{euro(cost - top.reduce((s, x) => s + x.p!, 0))}.
              </p>
            )}
            {!solo && noPrice > 0 && <p className="muted small">{noPrice} carte non hanno un prezzo su Cardmarket (o non è ancora stato scaricato): non sono nel totale.</p>}
            <ol className="complete-list">
              {priced.map(({ c, p }) => (
                <li key={c.key}>
                  <button
                    onClick={() => {
                      close()
                      setTimeout(() => onOpen(c.key), 280)
                    }}
                  >
                    <CardImage card={c} className="thumb" />
                    <span>
                      <b>{c.name}</b>
                      <small>
                        {c.num}
                        {c.rarity ? ` · ${c.rarity}` : ''}
                      </small>
                    </span>
                    <em className="num sp">{p != null ? <PriceText card={c} /> : '—'}</em>
                  </button>
                </li>
              ))}
            </ol>
            <p className="muted small sp">Prezzi per una copia normale: l’inglese è la tendenza Cardmarket, l’italiano una stima. Il totale è nella tua lingua principale; aggiornali con "Aggiorna prezzi" nel set.</p>
          </div>
          )}
        </Sheet>
      )}
    </>
  )
}
