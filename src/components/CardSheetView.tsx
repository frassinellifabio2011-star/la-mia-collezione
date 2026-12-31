import { ask } from './Ask'
import { spotText, spotsFor, useBinderLayouts } from '../lib/binders'
import { useLiveQuery } from 'dexie-react-hooks'
import { BookOpen, Brush, Camera, ChevronLeft, ChevronRight, ExternalLink, Heart, Minus, Pencil, Plus, RefreshCw, Scale, Tag, Trash2, Gavel } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { useEffect, useRef, useState } from 'react'
import { addTombstones, db, type CardRec, type Variant } from '../db'
import { changePrint, changeQty, deleteCustomCard, refreshCard, updateCardByUser, updateOwnedInfo } from '../lib/catalog'
import { savePhoto } from '../lib/uniques'
import { addWish, removeWish, updateWish, useWish } from '../lib/wishlist'
import { haptic, showToast } from '../lib/toast'
import { marketLinks } from '../lib/links'
import { CONDS, euro, fullValue, mainOf, isFirstEdPrint, noPriceCount, ownedValue, fromUs, pairOf, priceFor, seenPrice, timeAgo, VARIANT_LABEL, variantsOf } from '../lib/value'
import { InvestBox } from './InvestBox'
import { BuyBox } from './BuyBox'
import { HypeBox } from './HypeBox'
import { GradedBox } from './GradedBox'
import { useSolo } from '../lib/solo'
import { CameoBox } from './CameoBox'
import { TwinsBox } from './TwinsBox'
import { CardImage } from './CardImage'
import { CopiesBox } from './CopiesBox'
import { copiesOf } from '../lib/copies'
import { LANG_LABEL, type CardLang } from '../lib/langPriceCore'
import { PriceTrend } from './PriceTrend'
import { OraclePanel } from './Oracle'
import { Sheet } from './Sheet'
import { TiltCard } from './TiltCard'
import { TrustBox, TrustDot } from './PriceTrust'
import { LangBox, LangMark, PriceText } from './LangPrices'
import { SeenBox, SeenButton } from './SeenPrice'
import { useSeenVersion } from '../lib/seen'

type Part = 'copie' | 'prezzo' | 'scopri'
const PARTS: { id: Part; label: string }[] = [
  { id: 'copie', label: 'Copie' },
  { id: 'prezzo', label: 'Prezzo' },
  { id: 'scopri', label: 'Scopri' },
]

/** Scheda di dettaglio di una carta (si apre dal basso), in tre parti. start = la parte da cui parte */
export function CardSheet({ cardKey, onClose, onNav, docked, start = 'copie' }: { cardKey: string; start?: Part; onClose: () => void; onNav?: (dir: -1 | 1) => void; docked?: boolean }) {
  const card = useLiveQuery(() => db.cards.get(cardKey), [cardKey])
  const owned = useLiveQuery(() => db.owned.get(cardKey), [cardKey])
  const solo = useSolo()
  useSeenVersion() // i prezzi visti cambiano tutti i numeri della scheda
  const set = useLiveQuery(() => (card ? db.sets.get(card.setKey) : undefined), [card?.setKey])
  const [part, setPart] = useState<Part>(start)
  const [zoom, setZoom] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string>()
  const [editing, setEditing] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const navigate = useNavigate()

  // aggiorna il prezzo quando apri la carta (al massimo una volta al giorno)
  useEffect(() => {
    refreshCard(cardKey).then(
      () => setError(undefined),
      () => setError('Prezzo non aggiornato: sei offline?'),
    )
  }, [cardKey])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).tagName === 'INPUT') return
      if (e.key === 'ArrowLeft') onNav?.(-1)
      if (e.key === 'ArrowRight') onNav?.(1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onNav])

  if (!card) return null
  const variants = variantsOf(card, owned)
  const value = ownedValue(card, owned)
  // in alto: il prezzo della tua copia migliore, con la sua lingua; se non ce l'hai, quello della lingua principale
  const best = owned && owned.total > 0 ? copiesOf(card, owned).sort((a, b) => (b.price ?? -1) - (a.price ?? -1))[0] : undefined
  const now = best ? best.price : priceFor(card)
  const pair = !!pairOf(card)
  const about = best
    ? [best.grade, best.fe ? '1ª edizione' : best.prLabel, pair && !best.grade ? `in ${LANG_LABEL[(best.l as CardLang) ?? mainOf(card)]?.toLowerCase() ?? best.l}` : '', best.c && CONDS.find((c) => c.id === best.c)?.label].filter(Boolean).join(', ')
    : pair
      ? `in ${LANG_LABEL[mainOf(card)].toLowerCase()}`
      : ''
  const full = fullValue(card, owned)
  const unpriced = noPriceCount(card, owned)

  // chi stava scrivendo in un campo: si salva prima di cambiare parte
  const choose = (p: Part) => {
    ;(document.activeElement as HTMLElement | null)?.blur?.()
    setPart(p)
  }

  const forceRefresh = async () => {
    setLoading(true)
    setError(undefined)
    try {
      await refreshCard(cardKey, true)
    } catch {
      setError('Impossibile aggiornare: controlla la connessione')
    }
    setLoading(false)
  }

  const onPhoto = async (f?: File) => {
    if (!f) return
    const key = await savePhoto(f)
    const old = card.photoKey ?? (card.hasPhoto ? card.key : undefined)
    await updateCardByUser(card.key, { photoKey: key, hasPhoto: false })
    if (old) {
      await db.images.delete(old)
      await addTombstones([old])
    }
  }

  return (
    <Sheet label={card.name} onClose={onClose} docked={docked}>
      {(close) => (
        <div className={`sheet-body card-view ${zoom ? 'zoom' : ''}`} key={card.key}>
          <div className="sheet-image">
            {onNav && (
              <button className="nav-arrow left" onClick={() => onNav(-1)} aria-label="Carta precedente">
                <ChevronLeft />
              </button>
            )}
            <button className="cv-img" onClick={() => setZoom(!zoom)} aria-label={zoom ? 'Rimpicciolisci la carta' : 'Ingrandisci la carta'}>
              <TiltCard>
                <CardImage card={card} large />
              </TiltCard>
            </button>
            {onNav && (
              <button className="nav-arrow right" onClick={() => onNav(1)} aria-label="Carta successiva">
                <ChevronRight />
              </button>
            )}
          </div>

          <div className="cv-head">
            {editing && card.game === 'custom' ? (
              <EditCustom
                num={card.num}
                name={card.name}
                onSave={async (num, name) => {
                  await updateCardByUser(card.key, { num, name })
                  setEditing(false)
                }}
                onDelete={async () => {
                  if (await ask({ title: `Eliminare "${card.name}" dal set?`, ok: 'Elimina', danger: true })) {
                    await deleteCustomCard(card)
                    close()
                  }
                }}
              />
            ) : (
              <div>
                <div className="eyebrow">
                  N. {card.num}
                  {card.rarity ? ` · ${card.rarity}` : ''}
                </div>
                <h2 className="meta">{card.name}</h2>
                <p className="muted small meta">{set?.name}</p>
                {(now != null || best) && (
                  <p className="cv-price num sp">
                    {now != null ? euro(now) : <small>Prezzo non disponibile</small>} {now != null && <TrustDot card={card} />}
                    {about && <small>{about}</small>}
                  </p>
                )}
              </div>
            )}

            {onNav && (
              <div className="cv-nav">
                <button onClick={() => onNav(-1)} aria-label="Carta precedente">
                  <ChevronLeft />
                </button>
                <button onClick={() => onNav(1)} aria-label="Carta successiva">
                  <ChevronRight />
                </button>
              </div>
            )}
          </div>

          <div className="sheet-info">
            <div className="segmented three" role="tablist" aria-label="Parti della scheda">
              <span className="seg-pill" style={{ transform: `translateX(${PARTS.findIndex((p) => p.id === part) * 100}%)` }} />
              {PARTS.map((p) => (
                <button key={p.id} role="tab" aria-selected={part === p.id} className={part === p.id ? 'active' : ''} onClick={() => choose(p.id)}>
                  {p.label}
                </button>
              ))}
            </div>
            <div className="cv-quick">
              <SeenButton card={card} set={set} owned={owned} />
              {(owned?.total ?? 0) > 0 ? (
                <button className="btn ghost" onClick={() => navigate(`/vendi/nuovo?carta=${encodeURIComponent(card.key)}`, { replace: true })}>
                  <Tag />
                  Metti in vendita
                </button>
              ) : (
                card.game !== 'custom' && (
                  <button className="btn ghost" onClick={() => navigate(`/conviene?card=${encodeURIComponent(card.key)}`, { replace: true })}>
                    <Scale />
                    Mi conviene?
                  </button>
                )
              )}
            </div>

            <div className="cv-part stagger" role="tabpanel" key={part}>
              {part === 'copie' && (
                <>
                  <div className="variants">
                    {variants.map((v: Variant) => {
                      const q = owned?.qty[v] ?? 0
                      const p = priceFor(card, v)
                      return (
                        <div key={v} className={`variant-row ${q > 0 ? 'has' : ''}`}>
                          <div>
                            <div className="variant-name">{variants.length > 1 || v !== 'normal' ? VARIANT_LABEL[v] : 'Copie'}</div>
                            <div className="muted small num sp">{p != null ? <PriceText card={card} variant={v} /> : 'prezzo n/d'}</div>
                          </div>
                          <div className="stepper">
                            <button onClick={() => changeQty(card, v, -1)} disabled={q === 0} aria-label="Togli una copia">
                              <Minus />
                            </button>
                            <span className="qty num">
                              <span key={q} className="bump">
                                {q}
                              </span>
                            </span>
                            <button className="add" onClick={() => changeQty(card, v, 1)} aria-label="Aggiungi una copia">
                              <Plus />
                            </button>
                          </div>
                        </div>
                      )
                    })}
                  </div>

                  {!!card.prints?.length && (
                    <div className="prints-box">
                      <div className="prints-head">
                        <span className="mono-label">Stampe speciali</span>
                        <span className="muted small">da TCGdex</span>
                      </div>
                      {card.prints.map((pr) => {
                        const q = owned?.prints?.[pr.id] ?? 0
                        return (
                          <div key={pr.id} className={`variant-row print-row ${q > 0 ? 'has' : ''}`}>
                            <div>
                              <div className="variant-name">
                                {pr.label} <span className={`print-tag ${q > 0 ? 'on' : ''}`}>{pr.tag}</span>
                              </div>
                              <div className="muted small num sp">
                                {card.manualPrice == null && isFirstEdPrint(card, pr) ? 'prezzo non disponibile' : pr.price != null ? <PriceText card={card} raw={pr.price} /> : 'prezzo non disponibile'}
                              </div>
                            </div>
                            <div className="stepper">
                              <button onClick={() => changePrint(card, pr.id, -1)} disabled={q === 0} aria-label={`Togli una copia ${pr.label}`}>
                                <Minus />
                              </button>
                              <span className="qty num">
                                <span key={q} className="bump">
                                  {q}
                                </span>
                              </span>
                              <button className="add" onClick={() => changePrint(card, pr.id, 1)} aria-label={`Aggiungi una copia ${pr.label}`}>
                                <Plus />
                              </button>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )}

                  <LangMark card={card} owned={owned} />
                  {(owned?.total ?? 0) > 0 && <CopiesBox card={card} owned={owned} />}

                  <BinderSpot cardKey={card.key} />
                  {(owned?.total ?? 0) > 0 && (
                    <div className="sp">
                      <div className="price-box">
                        <div>
                          <div className="eyebrow">Valore delle tue copie</div>
                          <div className="big num">
                            {euro(value)}
                            {full - value >= 0.01 && <s className="full-value">{euro(full)}</s>}
                          </div>
                          {full - value >= 0.01 && <div className="muted small">contano le condizioni delle copie</div>}
                          {unpriced > 0 && <div className="muted small">{unpriced === 1 ? 'una prima edizione senza prezzo: non conta' : `${unpriced} prime edizioni senza prezzo: non contano`}</div>}
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="two-col">
                    <label className="field">
                      <span>Pagata in totale (€)</span>
                      <input
                        type="number"
                        inputMode="decimal"
                        step="0.01"
                        min="0"
                        defaultValue={owned?.paid != null ? Math.round(owned.paid * 100) / 100 : ''}
                        key={`paid-${card.key}-${owned ? 1 : 0}`}
                        onBlur={(e) => {
                          const v = e.target.value.replace(',', '.')
                          updateOwnedInfo(card, { paid: v === '' ? undefined : Number(v) })
                        }}
                      />
                    </label>
                    <label className="field">
                      <span>Note</span>
                      <input type="text" placeholder="condizioni, lingua…" defaultValue={owned?.notes ?? ''} key={`notes-${card.key}-${owned ? 1 : 0}`} onBlur={(e) => updateOwnedInfo(card, { notes: e.target.value || undefined })} />
                    </label>
                  </div>
                  {card.game !== 'custom' && <BuyBox card={card} />}

                  {owned && owned.total > 0 && card.game !== 'custom' && <InvestBox card={card} owned={owned} listing={`${card.name} ${card.num}${set ? ` – ${set.name}` : ''}`} />}

                  {card.game !== 'custom' && <WishBox card={card} owned={owned?.total ?? 0} />}

                  {card.game === 'custom' && !editing && (
                    <div className="row gap">
                      <button className="btn ghost small" onClick={() => fileRef.current?.click()}>
                        <Camera />
                        {card.photoKey || card.hasPhoto ? 'Cambia foto' : 'Aggiungi foto'}
                      </button>
                      <button className="btn ghost small" onClick={() => setEditing(true)}>
                        <Pencil />
                        Modifica
                      </button>
                      <input ref={fileRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => onPhoto(e.target.files?.[0])} />
                    </div>
                  )}
                </>
              )}
              {part === 'prezzo' && (
                <>
                  <LangBox card={card} set={set} />
                  <SeenBox card={card} set={set} />
                  <div className="sp">
                    {card.game !== 'custom' && (
                      <p className="muted small" style={{ marginTop: 6 }}>
                        {seenPrice(card)
                          ? 'Prezzo visto da te su Cardmarket'
                          : card.apiId.startsWith('jp-')
                            ? 'Prezzo del mercato americano (TCGplayer) convertito in €'
                            : card.priceSrc === 'tcgplayer' && !fromUs(card)
                              ? "Prezzo TCGplayer (USA) convertito in €: su Cardmarket la carta risulta collegata a un'altra versione"
                              : card.priceNote === 'salto' && !fromUs(card)
                                ? 'Vendite Cardmarket delle ultime settimane (la tendenza ne è lontana)'
                                : pairOf(card)
                                  ? fromUs(card)
                                    ? 'Stima dal mercato americano (copie Near Mint)'
                                    : 'Listino Cardmarket'
                                  : 'Tendenza Cardmarket'}
                        {seenPrice(card) ? '' : `  · aggiornato ${timeAgo(card.priceAt)}`}
                        {card.manualPrice != null ? ' · stai usando il prezzo manuale' : ''}
                      </p>
                    )}
                    {card.game !== 'custom' && <TrustBox card={card} />}
                    {card.game !== 'custom' && (
                      <button className="btn ghost small cv-refresh" onClick={forceRefresh} disabled={loading}>
                        <RefreshCw className={loading ? 'spin' : ''} />
                        Aggiorna il prezzo
                      </button>
                    )}
                    {error && <p className="error small">{error}</p>}
                  </div>

                  {card.game !== 'custom' && !solo && <PriceTrend card={card} />}
                  {card.game === 'pokemon' && !solo && <OraclePanel card={card} />}
                  {card.game === 'pokemon' && !solo && <GradedBox card={card} owned={owned} />}

                  {card.game === 'pokemon' && <HypeBox card={card} />}

                  <div>
                    <label className="field">
                      <span>Prezzo manuale per copia (€)</span>
                      <input
                        type="number"
                        inputMode="decimal"
                        step="0.01"
                        min="0"
                        placeholder={card.game === 'custom' ? 'es. 2,50' : 'vuoto = usa Cardmarket'}
                        defaultValue={card.manualPrice ?? ''}
                        key={`mp-${card.key}`}
                        onBlur={(e) => {
                          const v = e.target.value.replace(',', '.')
                          updateCardByUser(card.key, { manualPrice: v === '' ? undefined : Number(v) })
                        }}
                      />
                    </label>
                  </div>

                  <div className="links">
                    {marketLinks(card, set).map((l) => (
                      <a key={l.label} href={l.url} target="_blank" rel="noreferrer" className="chip">
                        {l.label}
                        <ExternalLink />
                      </a>
                    ))}
                    <button className="chip accent-chip" onClick={() => navigate(`/conviene?card=${encodeURIComponent(card.key)}`, { replace: true })}>
                      <Scale />
                      Mi conviene?
                    </button>
                    <button className="chip" onClick={() => navigate(`/asta?card=${encodeURIComponent(card.key)}`, { replace: true })}>
                      <Gavel />
                      Quanto offrire
                    </button>
                  </div>
                </>
              )}
              {part === 'scopri' && (
                <>
                  <p className="muted cv-none">Per questa carta non ho ancora altri collegamenti.</p>
                  {card.artist && (
                    <Link className="artist-link" to={`/illustratori?nome=${encodeURIComponent(card.artist)}`} onClick={() => close()}>
                      <Brush /> {card.artist} · altre carte
                    </Link>
                  )}
                  {card.game === 'pokemon' && <CameoBox card={card} onLeave={docked ? undefined : onClose} />}
                  {card.game === 'pokemon' && <TwinsBox card={card} onLeave={docked ? undefined : onClose} />}
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </Sheet>
  )
}

function EditCustom({ num, name, onSave, onDelete }: { num: string; name: string; onSave: (num: string, name: string) => void; onDelete: () => void }) {
  const [n, setN] = useState(num)
  const [nm, setNm] = useState(name)
  return (
    <div className="edit-custom">
      <div className="two-col">
        <label className="field narrow">
          <span>Numero</span>
          <input value={n} onChange={(e) => setN(e.target.value)} />
        </label>
        <label className="field">
          <span>Nome</span>
          <input value={nm} onChange={(e) => setNm(e.target.value)} />
        </label>
      </div>
      <div className="row gap">
        <button className="btn small" onClick={() => onSave(n.trim(), nm.trim() || name)}>
          Salva
        </button>
        <button className="btn danger small" onClick={onDelete}>
          <Trash2 />
          Elimina carta
        </button>
      </div>
    </div>
  )
}

/** Cuore "Desidero" con il prezzo a cui la compreresti */
function WishBox({ card, owned }: { card: CardRec; owned: number }) {
  const wish = useWish(card.key)
  const price = priceFor(card)
  if (!wish) {
    return (
      <button
        className="wish-toggle"
        onClick={async () => {
          await addWish(card)
          haptic()
          showToast('Aggiunta ai desideri', { undo: () => removeWish(card.key) })
        }}
      >
        <Heart />
        <span>
          <b>{owned > 0 ? 'Ne vuoi un’altra?' : 'La desideri?'}</b>
          <small>Aggiungila alla lista dei desideri con il tuo prezzo</small>
        </span>
      </button>
    )
  }
  const below = price != null && wish.targetPrice != null && price <= wish.targetPrice
  return (
    <div className={`wish-box ${below ? 'below' : ''}`}>
      <div className="wish-head">
        <span className="wish-title">
          <Heart className="filled" />
          Nei desideri
        </span>
        <button className="link-btn" onClick={() => removeWish(card.key)}>
          Togli
        </button>
      </div>
      <label className="field">
        <span>La compro se costa al massimo (€)</span>
        <input
          type="number"
          inputMode="decimal"
          step="0.01"
          min="0"
          placeholder={price != null ? `oggi ${euro(price)}` : 'es. 5,00'}
          defaultValue={wish.targetPrice ?? ''}
          key={`wish-${card.key}`}
          onBlur={(e) => {
            const v = e.target.value.replace(',', '.')
            updateWish(card.key, { targetPrice: v === '' ? undefined : Number(v) })
          }}
        />
      </label>
      {below && <p className="wish-good">Il prezzo attuale è sotto il tuo obiettivo: è il momento giusto!</p>}
    </div>
  )
}

/** In che raccoglitore, pagina e tasca va questa carta */
export function BinderSpot({ cardKey }: { cardKey: string }) {
  const data = useBinderLayouts()
  const spots = spotsFor(data?.layouts, cardKey)
  if (!spots.length) return null
  return (
    <p className="binder-spot">
      <BookOpen />
      <span>{spots.map(spotText).join(' — ')}</span>
    </p>
  )
}
