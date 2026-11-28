import { CornerDownLeft, X, Zap } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { CardRec, Variant } from '../db'
import { normNum, quickAdd } from '../lib/catalog'
import { showToast } from '../lib/toast'
import { VARIANT_LABEL } from '../lib/value'
import { CardImage } from './CardImage'

/**
 * Barra di inserimento rapido: scrivi il numero della carta e premi Invio.
 * Pensata per svuotare una pila di carte il più velocemente possibile.
 */
export function QuickBar({
  cards,
  variants,
  onAdded,
  onClose,
}: {
  cards: CardRec[]
  variants: Variant[]
  onAdded: (card: CardRec) => void
  onClose: () => void
}) {
  const [value, setValue] = useState('')
  const [variant, setVariant] = useState<Variant>('normal')
  const [shake, setShake] = useState(0)
  const [recent, setRecent] = useState<CardRec[]>([])
  const input = useRef<HTMLInputElement>(null)

  const byNum = useMemo(() => {
    const m = new Map<string, CardRec>()
    for (const c of cards) if (!m.has(normNum(c.num))) m.set(normNum(c.num), c)
    return m
  }, [cards])
  // tastiera numerica se tutti i numeri del set sono solo cifre
  const numericOnly = useMemo(() => cards.every((c) => /^\d+$/.test(c.num)), [cards])

  useEffect(() => input.current?.focus(), [])

  const submit = async () => {
    const v = value.trim()
    if (!v) return
    const card = byNum.get(normNum(v))
    if (!card) {
      setShake((s) => s + 1)
      showToast(`Nessuna carta con numero ${v}`, { tone: 'error' })
      return
    }
    await quickAdd(card, variant)
    onAdded(card)
    setRecent((r) => [card, ...r.filter((x) => x.key !== card.key)].slice(0, 8))
    setValue('')
    input.current?.focus()
  }

  return createPortal(
    <div className="quick-bar" role="region" aria-label="Inserimento rapido">
      {recent.length > 0 && (
        <div className="quick-recent">
          {recent.map((c) => (
            <div key={c.key} className="quick-recent-item" title={`${c.num} ${c.name}`}>
              <CardImage card={c} />
            </div>
          ))}
        </div>
      )}
      <div className="quick-main">
        <Zap className="quick-icon" />
        <form
          className={`quick-form ${shake ? 'shake' : ''}`}
          key={shake}
          onSubmit={(e) => {
            e.preventDefault()
            submit()
          }}
        >
          <input
            ref={input}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            inputMode={numericOnly ? 'numeric' : 'text'}
            enterKeyHint="done"
            autoComplete="off"
            placeholder="N° carta + Invio"
            aria-label="Numero della carta"
          />
          <button type="submit" className="quick-go" aria-label="Aggiungi">
            <CornerDownLeft />
          </button>
        </form>
        <button className="quick-close" onClick={onClose} aria-label="Chiudi inserimento rapido">
          <X />
        </button>
      </div>
      {variants.length > 1 && (
        <div className="quick-variants">
          {variants.map((v) => (
            <button key={v} className={`chip ${variant === v ? 'active' : ''}`} onClick={() => setVariant(v)}>
              {VARIANT_LABEL[v]}
            </button>
          ))}
        </div>
      )}
    </div>,
    document.body,
  )
}
