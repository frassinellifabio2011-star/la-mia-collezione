// Etichette NFC: scrivi su un adesivo l'indirizzo di un raccoglitore, di un pezzo unico o di una scorciatoia.
import { useLiveQuery } from 'dexie-react-hooks'
import { BookOpen, Brush, ChevronLeft, Copy, Layers, Zap } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { db } from '../db'
import { listMyDecks } from '../lib/myDecks'
import { appUrl, forgetTag, loadTags, nfcError, nfcSupported, pathFor, rememberTag, SHORTCUTS, writeTag, type NfcTarget } from '../lib/nfc'
import { showToast } from '../lib/toast'

const ICON = { binder: BookOpen, unique: Brush, deck: Layers, shortcut: Zap }

export function NfcPage() {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const [lock, setLock] = useState(false)
  const [writing, setWriting] = useState<NfcTarget>()
  const [state, setState] = useState<'wait' | 'ok' | 'error'>('wait')
  const [msg, setMsg] = useState('')
  const abort = useRef<AbortController | undefined>(undefined)
  const supported = nfcSupported()

  const data = useLiveQuery(async () => {
    const binders = (await db.binders.toArray()).sort((a, b) => a.name.localeCompare(b.name))
    const uniques = (await db.uniques.orderBy('createdAt').reverse().toArray()).filter((u) => u.kind !== 'sigillato')
    const targets: NfcTarget[] = [
      ...binders.map((b) => ({ id: b.key, kind: 'binder' as const, label: b.name, path: pathFor(b.key) })),
      ...uniques.map((u) => ({ id: u.key, kind: 'unique' as const, label: u.title, path: pathFor(u.key) })),
      ...(await listMyDecks()).map((d) => ({ id: `deck:${d.id}`, kind: 'deck' as const, label: d.name, path: pathFor(`deck:${d.id}`) })),
      ...SHORTCUTS,
    ]
    return { targets, tags: await loadTags() }
  })

  const start = async (t: NfcTarget) => {
    abort.current?.abort()
    setWriting(t)
    setState('wait')
    setMsg('')
    if (!supported) return
    const ac = new AbortController()
    abort.current = ac
    try {
      await writeTag(appUrl(t.path), { lock, signal: ac.signal })
      await rememberTag(t, lock)
      setState('ok')
      navigator.vibrate?.([30, 40, 30])
    } catch (e) {
      if ((e as { name?: string })?.name === 'AbortError') return
      setState('error')
      setMsg(nfcError(e))
    }
  }
  const stop = () => {
    abort.current?.abort()
    setWriting(undefined)
  }
  useEffect(() => () => abort.current?.abort(), [])

  // arrivo da una scheda ("Etichetta NFC"): si parte subito con quella
  useEffect(() => {
    const id = params.get('scrivi')
    if (!id || !data) return
    const t = data.targets.find((x) => x.id === id)
    if (t) void start(t)
    setParams({}, { replace: true })
  }, [data, params]) // eslint-disable-line react-hooks/exhaustive-deps

  const copy = async (t: NfcTarget) => {
    await navigator.clipboard.writeText(appUrl(t.path))
    showToast('Indirizzo copiato: incollalo in NFC Tools PRO (Scrivi → Aggiungi record → URL)')
  }

  const groups: [string, NfcTarget[]][] = [
    ['Raccoglitori e scatole', data?.targets.filter((t) => t.kind === 'binder') ?? []],
    ['Pezzi unici', data?.targets.filter((t) => t.kind === 'unique') ?? []],
    ['Mazzi', data?.targets.filter((t) => t.kind === 'deck') ?? []],
    ['Scorciatoie', data?.targets.filter((t) => t.kind === 'shortcut') ?? []],
  ]

  return (
    <div className="page-pad narrow-page nfc-page">
      <header className="set-head" style={{ marginBottom: 14 }}>
        <button className="btn ghost icon" onClick={() => navigate(-1)} aria-label="Indietro">
          <ChevronLeft />
        </button>
        <div>
          <h1>Etichette NFC</h1>
          <div className="eyebrow">Appoggi il telefono, si apre</div>
        </div>
      </header>

      {writing && (
        <section className={`nfc-writer s-${state}`} aria-live="polite" aria-label="Scrittura dell’etichetta">
          <svg viewBox="0 0 390 220" aria-hidden="true">
            {state === 'wait' && supported && [0, 1, 2].map((i) => <circle key={i} className="nfc-wave" style={{ animationDelay: `${i * 0.8}s` }} cx="195" cy="112" r="58" />)}
            <g className={state === 'wait' ? 'nfc-phone near' : 'nfc-phone'}>
              <rect x="160" y="34" width="70" height="128" rx="12" />
              <rect x="167" y="46" width="56" height="96" rx="4" className="screen" />
            </g>
            <circle cx="195" cy="190" r="20" className="nfc-tag" />
            {state === 'ok' ? <path d="M185 190l7 7 13-14" className="nfc-mark" /> : <path d="M187 190a8 8 0 0 1 16 0M183 190a12 12 0 0 1 24 0" className="nfc-mark" />}
          </svg>
          <div className="nfc-text">
            <b>{!supported ? 'Scrittura diretta non disponibile' : state === 'ok' ? 'Etichetta pronta' : state === 'error' ? 'Non riuscita' : 'Avvicina l’etichetta'}</b>
            <span>
              {!supported
                ? `Qui non posso scrivere le etichette (serve Chrome su Android). Copia l’indirizzo di “${writing.label}” e scrivilo con NFC Tools PRO.`
                : state === 'ok'
                  ? `Appoggia il telefono sull’etichetta: si aprirà “${writing.label}”.${lock ? ' L’etichetta è bloccata.' : ''}`
                  : state === 'error'
                    ? msg
                    : `Sto scrivendo “${writing.label}”: tieni l’adesivo fermo contro il retro del telefono.`}
            </span>
            {supported && state === 'wait' && (
              <label className="nfc-lock">
                <input type="checkbox" checked={lock} onChange={(e) => setLock(e.target.checked)} /> Blocca dopo la scrittura (non si potrà più cambiare)
              </label>
            )}
            <div className="nfc-actions">
              {(!supported || state !== 'wait') && (
                <button className="nfc-btn" onClick={() => copy(writing)}>
                  <Copy /> Copia l’indirizzo
                </button>
              )}
              {supported && state === 'error' && (
                <button className="nfc-btn" onClick={() => start(writing)}>
                  Riprova
                </button>
              )}
              <button className="nfc-btn ghost" onClick={stop}>
                {state === 'ok' ? 'Fatto' : 'Annulla'}
              </button>
            </div>
          </div>
        </section>
      )}

      {!!data?.tags.length && (
        <section className="nfc-box" aria-label="Le tue etichette">
          <span className="mono-label">Le tue etichette</span>
          {data.tags.map((t) => {
            const Icon = ICON[t.kind]
            return (
              <div key={t.id} className="nfc-row">
                <span className="nfc-ico">
                  <Icon />
                </span>
                <span className="nfc-info">
                  <b>{t.label}</b>
                  <span className="muted small">
                    {t.kind === 'binder' ? 'raccoglitore' : t.kind === 'unique' ? 'pezzo unico' : t.kind === 'deck' ? 'mazzo' : 'scorciatoia'} · scritta il {new Date(t.at).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' })}
                    {t.locked ? ' · bloccata' : ''}
                  </span>
                </span>
                {!t.locked && (
                  <button className="chip" onClick={() => start(t)}>
                    Riscrivi
                  </button>
                )}
                <button className="chip" onClick={() => forgetTag(t.id)} aria-label={`Togli ${t.label} dall’elenco`}>
                  ×
                </button>
              </div>
            )
          })}
        </section>
      )}

      {groups.map(([title, list]) =>
        list.length ? (
          <section key={title} className="nfc-box" aria-label={title}>
            <span className="mono-label">{title.toUpperCase()}</span>
            {list.map((t) => {
              const Icon = ICON[t.kind]
              return (
                <div key={t.id} className="nfc-row">
                  <span className="nfc-ico">
                    <Icon />
                  </span>
                  <span className="nfc-info">
                    <b>{t.label}</b>
                  </span>
                  <button className="chip" onClick={() => copy(t)} aria-label={`Copia l’indirizzo di ${t.label}`}>
                    <Copy />
                  </button>
                  <button className="chip active" onClick={() => start(t)}>
                    Scrivi
                  </button>
                </div>
              )
            })}
          </section>
        ) : null,
      )}

      <section className="nfc-box" aria-label="Con NFC Tools PRO">
        <span className="mono-label">Con nfc tools pro</span>
        <ol className="nfc-tips">
          <li>Per scrivere da iPhone o PC: copia l’indirizzo qui sopra e in NFC Tools PRO scegli Scrivi → Aggiungi un record → URL.</li>
          <li>Leggi o cancella un’etichetta già usata prima di riscriverla; “Blocca” la rende di sola lettura per sempre.</li>
          <li>Con le Attività puoi fare di più: appoggi il telefono e si apre la Modalità fiera con lo schermo al massimo.</li>
          <li>Etichette adatte: NTAG213 o NTAG215 adesive; quelle da 13 mm stanno dietro un toploader.</li>
        </ol>
      </section>
    </div>
  )
}
