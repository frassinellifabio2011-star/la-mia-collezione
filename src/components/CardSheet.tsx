import { useLiveQuery } from 'dexie-react-hooks'
import { Camera, ChevronLeft, ChevronRight, ExternalLink, Minus, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { db, type Variant } from '../db'
import { changeQty, deleteCustomCard, refreshCard, updateOwnedInfo } from '../lib/catalog'
import { resizeImage } from '../lib/image'
import { marketLinks } from '../lib/links'
import { euro, ownedValue, priceFor, timeAgo, VARIANT_LABEL, VARIANTS } from '../lib/value'
import { CardImage } from './CardImage'
import { Sheet } from './Sheet'
import { TiltCard } from './TiltCard'

/** Scheda di dettaglio di una carta (si apre dal basso) */
export function CardSheet({ cardKey, onClose, onNav }: { cardKey: string; onClose: () => void; onNav?: (dir: -1 | 1) => void }) {
  const card = useLiveQuery(() => db.cards.get(cardKey), [cardKey])
  const owned = useLiveQuery(() => db.owned.get(cardKey), [cardKey])
  const set = useLiveQuery(() => (card ? db.sets.get(card.setKey) : undefined), [card?.setKey])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string>()
  const [editing, setEditing] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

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
  const variants = VARIANTS[card.game]
  const value = ownedValue(card, owned)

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
    const blob = await resizeImage(f)
    await db.images.put({ key: card.key, blob })
    await db.cards.update(card.key, { hasPhoto: true })
  }

  return (
    <Sheet label={card.name} onClose={onClose}>
      {(close) => (
        <div className="sheet-body" key={card.key}>
          <div className="sheet-image">
            {onNav && (
              <button className="nav-arrow left" onClick={() => onNav(-1)} aria-label="Carta precedente">
                <ChevronLeft />
              </button>
            )}
            <TiltCard>
              <CardImage card={card} large />
            </TiltCard>
            {onNav && (
              <button className="nav-arrow right" onClick={() => onNav(1)} aria-label="Carta successiva">
                <ChevronRight />
              </button>
            )}
          </div>

          <div className="sheet-info stagger">
            {editing && card.game === 'custom' ? (
              <EditCustom
                num={card.num}
                name={card.name}
                onSave={async (num, name) => {
                  await db.cards.update(card.key, { num, name })
                  setEditing(false)
                }}
                onDelete={async () => {
                  if (confirm(`Eliminare "${card.name}" dal set?`)) {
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
              </div>
            )}

            <div className="variants">
              {variants.map((v: Variant) => {
                const q = owned?.qty[v] ?? 0
                const p = priceFor(card, v)
                return (
                  <div key={v} className={`variant-row ${q > 0 ? 'has' : ''}`}>
                    <div>
                      <div className="variant-name">{variants.length > 1 ? VARIANT_LABEL[v] : 'Copie'}</div>
                      <div className="muted small num">{p != null ? euro(p) : 'prezzo n/d'}</div>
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

            <div>
              <div className="price-box">
                <div>
                  <div className="eyebrow">Valore delle tue copie</div>
                  <div className="big num">{euro(value)}</div>
                </div>
                {card.game !== 'custom' && (
                  <button className="btn ghost small" onClick={forceRefresh} disabled={loading}>
                    <RefreshCw className={loading ? 'spin' : ''} />
                    Prezzo
                  </button>
                )}
              </div>
              {card.game !== 'custom' && (
                <p className="muted small" style={{ marginTop: 6 }}>
                  Tendenza Cardmarket · aggiornato {timeAgo(card.priceAt)}
                  {card.manualPrice != null ? ' · stai usando il prezzo manuale' : ''}
                </p>
              )}
              {error && <p className="error small">{error}</p>}
            </div>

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
                    db.cards.update(card.key, { manualPrice: v === '' ? undefined : Number(v) })
                  }}
                />
              </label>
              <div className="two-col">
                <label className="field">
                  <span>Pagata in totale (€)</span>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    min="0"
                    defaultValue={owned?.paid ?? ''}
                    key={`paid-${card.key}-${owned ? 1 : 0}`}
                    onBlur={(e) => {
                      const v = e.target.value.replace(',', '.')
                      updateOwnedInfo(card, { paid: v === '' ? undefined : Number(v) })
                    }}
                  />
                </label>
                <label className="field">
                  <span>Note</span>
                  <input
                    type="text"
                    placeholder="condizioni, lingua…"
                    defaultValue={owned?.notes ?? ''}
                    key={`notes-${card.key}-${owned ? 1 : 0}`}
                    onBlur={(e) => updateOwnedInfo(card, { notes: e.target.value || undefined })}
                  />
                </label>
              </div>
            </div>

            <div className="links">
              {marketLinks(card, set).map((l) => (
                <a key={l.label} href={l.url} target="_blank" rel="noreferrer" className="chip">
                  {l.label}
                  <ExternalLink />
                </a>
              ))}
            </div>

            {card.game === 'custom' && !editing && (
              <div className="row gap">
                <button className="btn ghost small" onClick={() => fileRef.current?.click()}>
                  <Camera />
                  {card.hasPhoto ? 'Cambia foto' : 'Aggiungi foto'}
                </button>
                <button className="btn ghost small" onClick={() => setEditing(true)}>
                  <Pencil />
                  Modifica
                </button>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  hidden
                  onChange={(e) => onPhoto(e.target.files?.[0])}
                />
              </div>
            )}
          </div>
        </div>
      )}
    </Sheet>
  )
}

function EditCustom({
  num,
  name,
  onSave,
  onDelete,
}: {
  num: string
  name: string
  onSave: (num: string, name: string) => void
  onDelete: () => void
}) {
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
