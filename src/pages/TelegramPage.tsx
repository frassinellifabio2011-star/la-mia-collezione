// Profilo › Telegram (idea 62): collega il bot con un codice, scegli cosa può fare, conferma le foto arrivate.
import { Check, Copy, ImageOff, Loader2, Send, Unlink } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { idx } from '../components/common'
import { PageHead } from '../components/SectionNav'
import { BOT_URL } from '../lib/ask'
import { changeQty } from '../lib/catalog'
import type { Candidate } from '../lib/recognize'
import { botInfo, dropPhotos, fetchPhoto, newCode, setOpt, setTgAi, tgState, unlink, uploadAsk, type TgOpt, type TgState } from '../lib/telegram'
import { showToast } from '../lib/toast'
import { fitVariant } from '../lib/value'

const OPTS: [keyof TgOpt, string, string][] = [
  ['foto', 'Foto → carte da confermare', 'mandi la foto di una carta, l’app la riconosce alla prossima apertura'],
  ['domande', 'Domande sulla collezione', 'valore, carte mancanti, quanto vale una carta'],
  ['avvisi', 'Avvisi anche su Telegram', 'gli stessi delle notifiche: desideri, obiettivi, piano del mese'],
  ['settimana', 'Riepilogo della domenica', 'quanto è cambiata la collezione in una settimana'],
]

function Switch({ on, label, onChange, disabled }: { on: boolean; label: string; onChange: (v: boolean) => void; disabled?: boolean }) {
  return <button className="sw" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)} />
}

interface Arrival {
  id: string
  at: number
  url?: string
  state: 'load' | 'ok' | 'none' | 'error'
  cands?: Candidate[]
  sure?: boolean
  err?: string
}

/** Le foto mandate al bot: il telefono le riconosce una alla volta */
export function TgArrivals({ inbox, onDone }: { inbox: TgState['inbox']; onDone: () => void }) {
  const [list, setList] = useState<Arrival[]>(() => inbox.map((x) => ({ ...x, state: 'load' })))
  const [busy, setBusy] = useState(false)
  const started = useRef(false)
  useEffect(() => {
    if (started.current) return
    started.current = true
    void (async () => {
      const { identifyPhoto } = await import('../lib/recognize')
      for (const a of inbox) {
        try {
          const blob = await fetchPhoto(a.id)
          const url = URL.createObjectURL(blob)
          setList((l) => l.map((x) => (x.id === a.id ? { ...x, url } : x)))
          const r = await identifyPhoto(blob, ['pokemon', 'magic'])
          setList((l) => l.map((x) => (x.id === a.id ? { ...x, state: r.cands.length ? 'ok' : 'none', cands: r.cands.slice(0, 3), sure: r.sure } : x)))
        } catch (e) {
          setList((l) => l.map((x) => (x.id === a.id ? { ...x, state: 'error', err: (e as Error).message } : x)))
        }
      }
    })()
  }, [inbox])

  const remove = async (ids: string[]) => {
    await dropPhotos(ids).catch(() => undefined)
    setList((l) => {
      const next = l.filter((x) => !ids.includes(x.id))
      if (!next.length) onDone()
      return next
    })
  }
  const add = async (a: Arrival, c: Candidate) => {
    await changeQty(c.card, fitVariant(c.card, 'normal'), 1)
    showToast(`${c.card.name} aggiunta`)
    await remove([a.id])
  }
  const addSure = async () => {
    setBusy(true)
    const sure = list.filter((a) => a.state === 'ok' && a.sure && a.cands?.[0])
    for (const a of sure) await changeQty(a.cands![0].card, fitVariant(a.cands![0].card, 'normal'), 1)
    showToast(`${sure.length} ${sure.length === 1 ? 'carta aggiunta' : 'carte aggiunte'}`)
    await remove(sure.map((a) => a.id))
    setBusy(false)
  }
  const nSure = list.filter((a) => a.state === 'ok' && a.sure).length

  return (
    <div className="tg-arrivals">
      {list.map((a, i) => (
        <article key={a.id} className="tg-arr" style={idx(i)}>
          <div className="tg-arr-img">{a.url ? <img src={a.url} alt="" /> : <Loader2 className="spin" />}</div>
          <div className="tg-arr-t">
            {a.state === 'load' && <small className="muted">riconosco la carta…</small>}
            {a.state === 'error' && <small className="muted">{a.err}</small>}
            {a.state === 'none' && <small className="muted">Non la riconosco: prova con una foto più dritta, una carta per foto.</small>}
            {a.state === 'ok' && a.cands && (
              <>
                <b>{a.cands[0].card.name}</b>
                <small>
                  {a.cands[0].set.name} · {a.cands[0].card.num}
                </small>
                <small className={a.sure ? 'tg-sure' : 'tg-unsure'}>{a.sure ? 'sicura' : 'da scegliere'}</small>
                {!a.sure && (
                  <div className="tg-choices">
                    {a.cands.map((c) => (
                      <button key={c.card.key} className="chip" onClick={() => void add(a, c)}>
                        {c.card.name} {c.card.num}
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
          <div className="tg-arr-act">
            {a.state === 'ok' && a.sure && a.cands && (
              <button className="btn small" onClick={() => void add(a, a.cands![0])}>
                Aggiungi
              </button>
            )}
            {a.state !== 'load' && (
              <button className="btn ghost small" onClick={() => void remove([a.id])}>
                Scarta
              </button>
            )}
          </div>
        </article>
      ))}
      {nSure > 1 && (
        <button className="btn" onClick={() => void addSure()} disabled={busy}>
          <Check aria-hidden="true" /> Aggiungi le sicure ({nSure})
        </button>
      )}
    </div>
  )
}

export function TelegramPage() {
  const [st, setSt] = useState<TgState>()
  const [err, setErr] = useState<string>()
  const [code, setCode] = useState<{ code: string; exp: number }>()
  const [bot, setBot] = useState<{ ok: boolean; username: string | null; ai: boolean }>()
  const [now, setNow] = useState(() => Date.now())
  const load = useCallback(async () => {
    try {
      const s = await tgState()
      setSt(s)
      if (s.linked) setCode(undefined)
      return s
    } catch {
      setErr('Non riesco a collegarmi a Firebase: controlla la connessione.')
    }
  }, [])
  useEffect(() => {
    void load()
    botInfo().then(setBot)
  }, [load])
  // mentre il codice è visibile, controlla ogni 3 secondi se il bot è stato collegato
  useEffect(() => {
    if (!code) return
    const t = setInterval(() => {
      setNow(Date.now())
      void load().then((s) => {
        if (s?.linked) {
          showToast('Bot collegato')
          void uploadAsk()
        }
      })
    }, 3000)
    return () => clearInterval(t)
  }, [code, load])

  if (!BOT_URL)
    return (
      <div className="page-pad narrow-page">
        <PageHead section="profilo" title="Telegram" meta="il tuo bot personale" />
        <p className="muted">Il bot non è ancora attivo: manca il servizio su Vercel.</p>
      </div>
    )

  const make = async () => {
    try {
      setCode(await newCode())
      setNow(Date.now())
    } catch {
      showToast('Non riesco a creare il codice: controlla la connessione', { tone: 'error' })
    }
  }
  const change = async (k: keyof TgOpt, v: boolean) => {
    if (!st) return
    const opt = { ...st.opt, [k]: v }
    setSt({ ...st, opt })
    await setOpt(opt).catch(() => showToast('Non salvato: riprova', { tone: 'error' }))
  }
  const left = code ? Math.max(0, Math.ceil((code.exp - now) / 60000)) : 0

  return (
    <div className="page-pad narrow-page tg-page">
      <PageHead section="profilo" title="Telegram" meta="il tuo bot personale" />
      {err && <p className="muted">{err}</p>}
      {!st && !err && (
        <p className="muted small">
          <Loader2 className="spin" /> Controllo il collegamento…
        </p>
      )}

      {st && !st.linked && (
        <section className="tg-link" aria-label="Collega il bot">
          <small>1 · Apri il bot e premi Avvia</small>
          {bot?.username ? (
            <a className="tg-bot" href={`https://t.me/${bot.username}`} target="_blank" rel="noreferrer">
              t.me/<b>{bot.username}</b> <Send aria-hidden="true" />
            </a>
          ) : (
            <p className="tg-bot">{bot ? 'Il bot non risponde: manca il suo codice su Vercel.' : '…'}</p>
          )}
          <small>2 · Mandagli questo codice</small>
          {code && left > 0 ? (
            <>
              <button className="tg-code" onClick={() => void navigator.clipboard.writeText(code.code).then(() => showToast('Codice copiato'))} aria-label={`Codice ${code.code}, tocca per copiarlo`}>
                {code.code} <Copy aria-hidden="true" />
              </button>
              <small>
                vale ancora {left} {left === 1 ? 'minuto' : 'minuti'} · aspetto il bot <Loader2 className="spin" />
              </small>
            </>
          ) : (
            <button className="btn" onClick={() => void make()}>
              Crea il codice
            </button>
          )}
        </section>
      )}

      {st?.linked && (
        <>
          {st.inbox.length > 0 && (
            <>
              <div className="pg-sec-h">
                <h2>Arrivate da Telegram</h2>
                <span className="muted small">{st.inbox.length}</span>
              </div>
              <TgArrivals inbox={st.inbox} onDone={() => void load()} />
            </>
          )}
          <div className="pg-sec-h">
            <h2>Cosa può fare</h2>
            <span className="muted small tg-on">
              <Check aria-hidden="true" /> collegato
            </span>
          </div>
          <div className="lp">
            {OPTS.map(([k, t, sub]) => (
              <div key={k} className="lp-row">
                <span className="lp-t">
                  <b>{t}</b>
                  <small>{sub}</small>
                </span>
                <Switch on={st.opt[k]} label={t} onChange={(v) => void change(k, v)} />
              </div>
            ))}
            <div className="lp-row">
              <span className="lp-t">
                <b>Domande libere con Gemini</b>
                <small>per le domande che il bot non capisce da solo: Google riceve la domanda e un riassunto delle carte coinvolte, e con il piano gratuito può usarli per migliorare i suoi prodotti</small>
              </span>
              <Switch
                on={st.ai}
                label="Domande libere con Gemini"
                disabled={!bot?.ai}
                onChange={(v) => {
                  setSt({ ...st, ai: v })
                  void setTgAi(v)
                }}
              />
            </div>
          </div>
          <p className="muted small">Al bot arrivano solo le cose accese qui. Il riassunto della collezione per le domande si aggiorna quando apri l’app.</p>
          <button
            className="btn ghost"
            onClick={async () => {
              await unlink()
              await load()
              showToast('Bot scollegato')
            }}
          >
            <Unlink aria-hidden="true" /> Scollega il bot
          </button>
        </>
      )}
      {st && !st.linked && <p className="muted small tg-foot">Al bot arrivano solo le cose che accendi qui dopo il collegamento. Puoi scollegarlo quando vuoi da questa pagina o scrivendo /stop al bot.</p>}
      {st?.linked && st.inbox.length === 0 && (
        <p className="muted small tg-foot">
          <ImageOff className="inline-ico" aria-hidden="true" /> Nessuna foto in attesa. Manda al bot la foto di una carta (una per foto).
        </p>
      )}
    </div>
  )
}
