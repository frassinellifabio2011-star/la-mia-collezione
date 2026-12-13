// «Compra tutto su Cardmarket»: copia le carte nel formato di Cardmarket (Wants → Add decklist).
import { Check, Copy, ExternalLink, ShoppingCart } from 'lucide-react'
import { useEffect, useState } from 'react'
import { buildWants, CM_WANTS_URL, type WantIn, type WantLine } from '../lib/cmWants'
import { Sheet } from './Sheet'

/** Pulsante che apre il pannello; `get` prepara le carte solo quando lo tocchi */
export function CmWantsButton({ get, label = 'Compra su Cardmarket', className = 'btn ghost small', where }: { get: () => Promise<WantIn[]> | WantIn[]; label?: string; className?: string; where: string }) {
  const [items, setItems] = useState<WantIn[]>()
  return (
    <>
      <button className={className} onClick={async () => setItems(await get())}>
        <ShoppingCart aria-hidden="true" /> {label}
      </button>
      {items && <CmWantsSheet items={items} where={where} onClose={() => setItems(undefined)} />}
    </>
  )
}

export function CmWantsSheet({ items, where, onClose }: { items: WantIn[]; where: string; onClose: () => void }) {
  const [lines, setLines] = useState<WantLine[]>()
  const [prog, setProg] = useState<[number, number]>([0, items.length])
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    let live = true
    buildWants(items, (d, t) => live && setProg([d, t])).then((l) => live && setLines(l))
    return () => {
      live = false
    }
  }, [items])
  const text = lines?.map((l) => l.text).join('\n') ?? ''
  const unsure = lines?.filter((l) => !l.sure).length ?? 0
  const game = items.some((x) => x.game === 'magic') && !items.some((x) => x.game === 'pokemon') ? 'magic' : 'pokemon'
  const copy = async () => {
    await navigator.clipboard.writeText(text)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <Sheet label="Compra tutto su Cardmarket" onClose={onClose}>
      {() => (
        <div className="cmw">
          <h2>Compra tutto su Cardmarket</h2>
          {!lines && (
            <p className="muted small">
              Preparo la lista… {prog[0]} di {prog[1]}
            </p>
          )}
          {lines && lines.length === 0 && <p className="muted small">Nessuna carta da copiare.</p>}
          {lines && lines.length > 0 && (
            <>
              <pre className="cmw-text" aria-label="Testo da incollare">
                {text}
              </pre>
              <p className="muted small">
                {lines.length} {lines.length === 1 ? 'riga' : 'righe'} da {where}.{' '}
                {unsure > 0 && `${unsure} ${unsure === 1 ? 'ha' : 'hanno'} il nome italiano: se Cardmarket non la trova, aggiungila a mano. `}
                Cardmarket prende la carta in qualsiasi versione: per le carte rare, nella lista Wants scegli l’espansione giusta.
              </p>
              <ol className="cmw-steps">
                <li>
                  Su Cardmarket apri <b>Wants</b> e crea una lista nuova.
                </li>
                <li>
                  Tocca <b>Add decklist</b> e incolla il testo.
                </li>
                <li>
                  Avvia lo <b>Shopping Wizard</b>: trova i venditori che costano meno in tutto, spedizioni comprese.
                </li>
              </ol>
              <div className="cmw-actions">
                <a className="btn ghost" href={CM_WANTS_URL[game]} target="_blank" rel="noopener noreferrer">
                  <ExternalLink aria-hidden="true" /> Apri Cardmarket
                </a>
                <button className="btn" onClick={copy}>
                  {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />} {copied ? 'Copiato' : 'Copia il testo'}
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </Sheet>
  )
}
