// Chiedi alla collezione (idea 60). Le domande semplici le capisce il telefono (lib/askCore.ts);
// quelle libere, solo se dai il permesso, vanno a Gemini con la domanda e un riassunto delle carte coinvolte.
import { ArrowUp, Loader2, MessageCircleQuestion, Sparkles } from 'lucide-react'
import { Fragment, useEffect, useRef, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { CardSheet } from '../components/CardSheet'
import { idx } from '../components/common'
import { PageHead } from '../components/SectionNav'
import { askGemini, BOT_URL, buildAdvice, buildSnap, geminiAllowed, setGeminiAllowed } from '../lib/ask'
import { aiContext, answer, type AskAnswer, type AskSnap } from '../lib/askCore'
import { euro } from '../lib/value'

const EXAMPLES = ['quanto vale la mia collezione?', 'cosa mi consigli di comprare con 50 €?', 'cosa mi consigli di fare con le mie carte?', 'le 10 più care', 'quali sono salite?', 'quante carte ho?', 'quanto ho speso quest’anno?']

/** **grassetto** → <b> */
function Rich({ text }: { text: string }) {
  return (
    <>
      {text.split('**').map((t, i) => (
        <Fragment key={i}>{i % 2 ? <b>{t}</b> : t}</Fragment>
      ))}
    </>
  )
}

interface Turn {
  q: string
  a?: AskAnswer
  ai?: string
  aiState?: 'ask' | 'busy' | 'error'
  err?: string
}

export function AskPage() {
  const [params] = useSearchParams()
  const [text, setText] = useState(params.get('q') ?? '')
  const [snap, setSnap] = useState<AskSnap>()
  const [turns, setTurns] = useState<Turn[]>([])
  const [open, setOpen] = useState<string>()
  const inputRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    buildSnap().then((s) => {
      setSnap(s)
      // i consigli arrivano da internet: si aggiungono appena pronti
      buildAdvice()
        .then((advice) => setSnap({ ...s, advice }))
        .catch(() => undefined)
    })
  }, [])

  const runAi = async (i: number, q: string, s: AskSnap) => {
    setTurns((ts) => ts.map((t, j) => (j === i ? { ...t, aiState: 'busy' } : t)))
    try {
      const ai = await askGemini(q, aiContext(q, s))
      setTurns((ts) => ts.map((t, j) => (j === i ? { ...t, ai, aiState: undefined } : t)))
    } catch (e) {
      setTurns((ts) => ts.map((t, j) => (j === i ? { ...t, aiState: 'error', err: (e as Error).message } : t)))
    }
  }

  const ask = (q: string) => {
    q = q.trim()
    if (!q || !snap) return
    const a = answer(q, snap)
    const i = turns.length
    const free = a.kind === 'unknown' && !a.text
    setTurns((ts) => [...ts, { q, a, aiState: free ? (geminiAllowed() ? undefined : 'ask') : undefined }])
    setText('')
    if (free && geminiAllowed()) void runAi(i, q, snap)
  }
  // domanda arrivata dall'indirizzo (?q=…): risposta subito
  const first = useRef(params.get('q'))
  useEffect(() => {
    if (snap && first.current) {
      ask(first.current)
      first.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snap])

  const submit = (e: FormEvent) => {
    e.preventDefault()
    ask(text)
  }

  return (
    <div className="page-pad narrow-page ask-page">
      <PageHead section="valore" title="Chiedi" meta="alla tua collezione" />
      <form className="ask-form" onSubmit={submit}>
        <label className="sr-only" htmlFor="ask-q">
          La tua domanda
        </label>
        <input id="ask-q" ref={inputRef} value={text} onChange={(e) => setText(e.target.value)} placeholder="es. quali carte di Gengar ho?" enterKeyHint="send" autoComplete="off" />
        <button type="submit" aria-label="Chiedi" disabled={!text.trim() || !snap}>
          {snap ? <ArrowUp /> : <Loader2 className="spin" />}
        </button>
      </form>
      {turns.length === 0 && (
        <div className="ask-examples">
          {EXAMPLES.map((q) => (
            <button key={q} className="chip" onClick={() => ask(q)} disabled={!snap}>
              {q}
            </button>
          ))}
        </div>
      )}

      <div className="ask-turns">
        {[...turns].reverse().map((t, ri) => {
          const i = turns.length - 1 - ri
          return (
            <article key={i} className="ask-turn" style={idx(0)}>
              <p className="ask-q">{t.q}</p>
              {t.a?.text && (
                <p className="ask-a">
                  <Rich text={t.a.text} />
                </p>
              )}
              {!!t.a?.items.length && (
                <div className="lp ask-items">
                  {t.a.items.map((it, k) =>
                    it.k ? (
                      <button key={k} className="lp-row" onClick={() => setOpen(it.k)}>
                        <span className="lp-t">
                          <b>{it.name}</b>
                          <small>{it.sub}</small>
                        </span>
                        {it.v != null && <b className="num gold-text">{euro(it.v)}</b>}
                      </button>
                    ) : (
                      <div key={k} className="lp-row">
                        <span className="lp-t">
                          <b>{it.name}</b>
                          <small>{it.sub}</small>
                        </span>
                        {it.v != null && <b className="num gold-text">≈ {euro(it.v)}</b>}
                      </div>
                    ),
                  )}
                </div>
              )}
              {t.aiState === 'ask' && (
                <div className="ask-ai-consent">
                  <p>
                    <MessageCircleQuestion aria-hidden="true" /> Questa domanda non la capisco da solo. Posso chiederla a <b>Gemini di Google</b>: gli mando solo la domanda e un riassunto delle carte coinvolte (nomi, set, copie, prezzi). Con il piano gratuito Google può usare questi dati per migliorare i suoi prodotti.
                  </p>
                  {BOT_URL ? (
                    <div className="row gap">
                      <button
                        className="btn small"
                        onClick={() => {
                          setGeminiAllowed(true)
                          if (snap) void runAi(i, t.q, snap)
                        }}
                      >
                        <Sparkles aria-hidden="true" /> Sì, chiedi a Gemini
                      </button>
                      <button className="btn ghost small" onClick={() => setTurns((ts) => ts.map((x, j) => (j === i ? { ...x, aiState: undefined, a: { kind: 'unknown', text: 'Va bene, niente Gemini. Prova con una domanda più semplice, per esempio sul valore o su una carta.', items: [] } } : x)))}>
                        No
                      </button>
                    </div>
                  ) : (
                    <p className="muted small">Le domande libere non sono ancora attive.</p>
                  )}
                </div>
              )}
              {t.aiState === 'busy' && (
                <p className="muted small">
                  <Loader2 className="spin" /> Chiedo a Gemini…
                </p>
              )}
              {t.aiState === 'error' && <p className="muted small">{t.err}</p>}
              {t.ai && (
                <p className="ask-a ask-ai">
                  <span className="mono-label">Gemini</span> <Rich text={t.ai} />
                </p>
              )}
            </article>
          )
        })}
      </div>

      {geminiAllowed() && (
        <p className="muted small ask-foot">
          Le domande libere vanno a Gemini.{' '}
          <button className="link-btn" onClick={() => (setGeminiAllowed(false), setTurns((ts) => [...ts]))}>
            Non chiedere più a Gemini
          </button>
        </p>
      )}
      {open && <CardSheet cardKey={open} onClose={() => setOpen(undefined)} />}
    </div>
  )
}
