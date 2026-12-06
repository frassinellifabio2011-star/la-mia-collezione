// Finestre di conferma e di domanda dell'app (Radix), al posto di confirm() e prompt() del browser:
// hanno lo stile dell'app, si chiudono con Esc, tengono il fuoco dentro e si leggono con la lettura vocale.
import { AlertDialog, Dialog } from 'radix-ui'
import { useEffect, useRef, useState } from 'react'

interface AskOpts {
  title: string
  text?: string
  ok?: string
  cancel?: string
  danger?: boolean
}
interface ChoiceOpts extends AskOpts {
  alt: string // seconda scelta, accanto a quella principale
}
interface TextOpts {
  title: string
  text?: string
  placeholder?: string
  initial?: string
  ok?: string
}

type Req =
  | { kind: 'ask'; o: AskOpts; done: (v: boolean) => void }
  | { kind: 'choice'; o: ChoiceOpts; done: (v: 'ok' | 'alt' | null) => void }
  | { kind: 'text'; o: TextOpts; done: (v: string | null) => void }

let push: ((r: Req) => void) | undefined
const queue: Req[] = []
const send = (r: Req) => (push ? push(r) : queue.push(r))

/** "Sei sicuro?": true se confermi */
export const ask = (o: AskOpts) => new Promise<boolean>((done) => send({ kind: 'ask', o, done }))
/** Due scelte (es. Sostituisci / Unisci): null se chiudi */
export const askChoice = (o: ChoiceOpts) => new Promise<'ok' | 'alt' | null>((done) => send({ kind: 'choice', o, done }))
/** Una domanda con un campo da scrivere: null se annulli */
export const askText = (o: TextOpts) => new Promise<string | null>((done) => send({ kind: 'text', o, done }))

export function AskHost() {
  const [req, setReq] = useState<Req>()
  const [val, setVal] = useState('')
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    push = (r) => {
      setVal(r.kind === 'text' ? r.o.initial ?? '' : '')
      setReq(r)
    }
    const r = queue.shift()
    if (r) push(r)
    return () => {
      push = undefined
    }
  }, [])
  const close = (v: unknown) => {
    if (!req) return
    ;(req.done as (x: unknown) => void)(v)
    setReq(undefined)
    const next = queue.shift()
    if (next) setTimeout(() => push?.(next), 180)
  }
  // cambiando pagina (anche con il tasto Indietro) la domanda si chiude come "Annulla"
  useEffect(() => {
    if (!req) return
    const cancel = () => close(req.kind === 'ask' ? false : null)
    window.addEventListener('hashchange', cancel)
    return () => window.removeEventListener('hashchange', cancel)
  })

  if (req?.kind === 'text')
    return (
      <Dialog.Root open onOpenChange={(o) => !o && close(null)}>
        <Dialog.Portal>
          <Dialog.Overlay className="ask-overlay" />
          <Dialog.Content
            className="ask"
            onOpenAutoFocus={(e) => {
              e.preventDefault()
              input.current?.select()
              input.current?.focus()
            }}
          >
            <form
              onSubmit={(e) => {
                e.preventDefault()
                close(val)
              }}
            >
              <Dialog.Title className="ask-title">{req.o.title}</Dialog.Title>
              {req.o.text ? <Dialog.Description className="ask-text">{req.o.text}</Dialog.Description> : <Dialog.Description className="sr-only">{req.o.title}</Dialog.Description>}
              <input ref={input} className="ask-input" value={val} onChange={(e) => setVal(e.target.value)} placeholder={req.o.placeholder} />
              <div className="ask-actions">
                <button type="button" className="btn ghost" onClick={() => close(null)}>
                  Annulla
                </button>
                <button type="submit" className="btn">
                  {req.o.ok ?? 'Fatto'}
                </button>
              </div>
            </form>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    )

  const o = req?.o as AskOpts | ChoiceOpts | undefined
  return (
    <AlertDialog.Root open={!!req} onOpenChange={(open) => !open && close(req?.kind === 'choice' ? null : false)}>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="ask-overlay" />
        <AlertDialog.Content className="ask" onEscapeKeyDown={() => close(req?.kind === 'choice' ? null : false)}>
          {o && (
            <>
              <AlertDialog.Title className="ask-title">{o.title}</AlertDialog.Title>
              {o.text ? (
                <AlertDialog.Description className="ask-text">{o.text}</AlertDialog.Description>
              ) : (
                <AlertDialog.Description className="sr-only">{o.title}</AlertDialog.Description>
              )}
              <div className="ask-actions">
                {req?.kind === 'choice' ? (
                  <>
                    <button className="btn ghost" onClick={() => close('alt')}>
                      {(o as ChoiceOpts).alt}
                    </button>
                    <button className={`btn ${o.danger ? 'danger' : ''}`} onClick={() => close('ok')}>
                      {o.ok ?? 'OK'}
                    </button>
                  </>
                ) : (
                  <>
                    <AlertDialog.Cancel className="btn ghost" onClick={() => close(false)}>
                      {o.cancel ?? 'Annulla'}
                    </AlertDialog.Cancel>
                    <AlertDialog.Action className={`btn ${o.danger ? 'danger' : ''}`} onClick={() => close(true)}>
                      {o.ok ?? 'Conferma'}
                    </AlertDialog.Action>
                  </>
                )}
              </div>
            </>
          )}
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  )
}
