import { PriceText } from './LangPrices'
import { Check, ClipboardCopy, Heart, ImageDown, Loader2, RefreshCw, TrendingDown, X } from 'lucide-react'
import { shareAsImages } from '../lib/shareImage'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { showToast } from '../lib/toast'
import { refreshWishPrices, removeWish, useWishlist } from '../lib/wishlist'
import { euro } from '../lib/value'
import { CardImage } from './CardImage'
import { CmWantsButton } from './CmWants'
import { CardSheet } from './CardSheet'
import { idx } from './common'
import { EbayDeals } from './EbayDeals'
import { MiniForecast, OracleChip, OracleIcon, verdictWords } from './Oracle'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type SetRec } from '../db'
import { cardOracle, useOracle } from '../lib/oracleData'

/** Scheda "Desideri" della pagina Liste */
export function WishlistView() {
  const list = useWishlist()
  const [open, setOpen] = useState<string>()
  const [busy, setBusy] = useState<string>()
  const [copied, setCopied] = useState(false)

  const below = list?.filter((w) => w.below).length ?? 0
  // oracolo: previsione per ogni desiderio Pokémon
  const oracleModel = useOracle()
  const setKeys = [...new Set((list ?? []).map((w) => w.wish.setKey))].sort().join(',')
  const sets = useLiveQuery(async () => new Map(((await db.sets.bulkGet(setKeys ? setKeys.split(',') : [])).filter(Boolean) as SetRec[]).map((s) => [s.key, s])), [setKeys])
  const oracles = new Map((list ?? []).map((w) => [w.wish.key, cardOracle(oracleModel, w.card, sets?.get(w.wish.setKey))]))
  const tally = { compra: 0, aspetta: 0, stabile: 0 }
  oracles.forEach((o) => o && tally[o.f.verdict]++)
  const anyOracle = tally.compra + tally.aspetta + tally.stabile > 0
  const total = list?.reduce((a, w) => a + (w.wish.targetPrice ?? w.price ?? 0), 0) ?? 0

  const refresh = async () => {
    setBusy('Aggiorno i prezzi…')
    await refreshWishPrices((d, t) => setBusy(`Aggiorno i prezzi… ${d}/${t}`))
    setBusy(undefined)
    showToast('Prezzi dei desideri aggiornati')
  }

  const [sharing, setSharing] = useState(false)
  const shareImg = async () => {
    if (!list?.length) return
    setSharing(true)
    try {
      await shareAsImages(
        'Cerco queste carte',
        'Lista dei desideri',
        list.map((w) => ({
          card: w.card ?? { key: w.wish.key, name: w.wish.name, num: w.wish.num, img: w.wish.img, imgAlt: w.wish.imgAlt },
          line1: `${w.wish.num} ${w.wish.name}`,
          line2: [w.wish.setName, w.wish.targetPrice != null ? `max ${euro(w.wish.targetPrice)}` : ''].filter(Boolean).join(' · '),
        })),
      )
    } catch {
      showToast('Non riesco a creare l’immagine', { tone: 'error' })
    }
    setSharing(false)
  }

  const copy = async () => {
    if (!list?.length) return
    const text =
      'CERCO\n\n' +
      list
        .map(
          (w) =>
            `${w.wish.name} ${w.wish.num}${w.wish.setName ? ` – ${w.wish.setName}` : ''}` +
            (w.wish.targetPrice != null ? ` (max ${euro(w.wish.targetPrice)})` : ''),
        )
        .join('\n')
    await navigator.clipboard.writeText(text)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  if (!list) return null

  if (list.length === 0) {
    return (
      <div className="empty-state big-empty">
        <Heart className="empty-icon" />
        <h2>Nessun desiderio, per ora</h2>
        <p>
          Apri una carta che cerchi e tocca <b>“La desideri?”</b>: scegli il prezzo massimo a cui la compreresti e qui
          vedrai quando il mercato scende sotto il tuo obiettivo.
        </p>
        <Link to="/cerca" className="btn">
          Cerca una carta
        </Link>
      </div>
    )
  }

  return (
    <>
      <div className="list-summary">
        <div>
          <div className="eyebrow">Carte desiderate</div>
          <div className="num">{list.length}</div>
          <div className="muted small" style={{ marginTop: 4 }}>
            <span className="sp">
              Budget totale <span className="num">{euro(total)}</span>
              {below > 0 && ' · '}
            </span>
            {below > 0 && <span className="up">{below} sotto il tuo prezzo</span>}
          </div>
        </div>
        <div className="row gap wish-tools">
          <button className="btn ghost small icon" onClick={refresh} disabled={!!busy} aria-label="Aggiorna prezzi" title="Aggiorna prezzi">
            <RefreshCw className={busy ? 'spin' : ''} />
          </button>
          <button className="btn ghost small" onClick={shareImg} disabled={sharing}>
            {sharing ? <Loader2 className="spin" /> : <ImageDown />}
            Immagine
          </button>
          <button className="btn small" onClick={copy}>
            {copied ? <Check /> : <ClipboardCopy />}
            {copied ? 'Copiata' : 'Copia lista'}
          </button>
          <CmWantsButton
            where="i tuoi desideri"
            label="Cardmarket"
            get={async () => {
              const cs = await db.cards.bulkGet(list.map((w) => w.wish.cardKey))
              return list.map((w, i) => ({ game: cs[i]?.game ?? 'pokemon', apiId: cs[i]?.apiId, name: w.wish.name, n: 1 }))
            }}
          />
        </div>
      </div>
      {busy && <p className="muted small">{busy}</p>}

      <div className="sp">
        <EbayDeals />
      </div>

      {anyOracle && (
        <Link to="/oracolo" className="oracle-summary">
          <span className="os-head">
            <span className="mono-label">
              <OracleIcon />
              L’ORACOLO SUI TUOI DESIDERI
            </span>
            <span aria-hidden="true">→</span>
          </span>
          <span className="os-counts">
            <span>
              <b className="num">{tally.compra}</b>da comprare ora
            </span>
            <span className="wait">
              <b className="num">{tally.aspetta}</b>conviene aspettare
            </span>
            <span className="flat">
              <b className="num">{tally.stabile}</b>
              senza consiglio
            </span>
          </span>
        </Link>
      )}

      <div className="wish-list">
        {list.map((w, i) => (
          <div key={w.wish.key} className={`wish-row ${w.below ? 'below' : ''}`} style={idx(i)}>
            <button className="wish-main" onClick={() => w.card && setOpen(w.card.key)}>
              <CardImage card={w.card ?? { key: w.wish.key, name: w.wish.name, num: w.wish.num, img: w.wish.img, imgAlt: w.wish.imgAlt }} className="thumb" />
              <span className="wish-info">
                <span className="wish-name">{w.wish.name}</span>
                <span className="muted small">
                  {w.wish.setName} · {w.wish.num}
                  {w.owned > 0 ? ` · ne hai ${w.owned}` : ''}
                </span>
              </span>
              <span className="wish-prices sp">
                <span className="num wish-now">{w.card ? <PriceText card={w.card} /> : euro(w.price)}</span>
                {w.wish.targetPrice != null ? (
                  <span className={`wish-target small ${w.below ? 'up' : 'muted'}`}>
                    {w.below ? <TrendingDown /> : null}
                    obiettivo {euro(w.wish.targetPrice)}
                  </span>
                ) : (
                  <span className="muted small">nessun obiettivo</span>
                )}
              </span>
            </button>
            <button className="wish-remove" onClick={() => removeWish(w.wish.key)} aria-label={`Togli ${w.wish.name} dai desideri`}>
              <X />
            </button>
            {(() => {
              const o = oracles.get(w.wish.key)
              if (!o) return null
              return (
                <div className="wish-oracle">
                  <MiniForecast o={o} target={w.wish.targetPrice} />
                  <span className="wo-text small">{verdictWords(o).short}</span>
                  <OracleChip o={o} />
                </div>
              )
            })()}
          </div>
        ))}
      </div>

      {open && <CardSheet cardKey={open} onClose={() => setOpen(undefined)} />}
    </>
  )
}
