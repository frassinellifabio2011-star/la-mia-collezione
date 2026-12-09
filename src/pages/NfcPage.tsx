// Etichette NFC: scrivi su un adesivo l'indirizzo di una pagina (scatola, mazzo, set, lista, carta, raccoglitore…),
// leggi cosa c'è su un'etichetta e vedi quante volte usi ognuna.
import { useLiveQuery } from 'dexie-react-hooks'
import { BookOpen, Box, Brush, ChevronLeft, ChevronRight, Copy, CreditCard, Grid3x3, Layers, ListChecks, Plus, Search, Zap } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { askText } from '../components/Ask'
import { Sheet } from '../components/Sheet'
import { db, type CardRec, type SetRec } from '../db'
import { listMyDecks } from '../lib/myDecks'
import { countUse, forgetTag, LISTS, loadTags, loadUses, nfcError, nfcSupported, pathFor, readTag, rememberTag, SHORTCUTS, tagUrl, writeTag, type NfcKind, type NfcTag, type NfcTarget, type ReadResult } from '../lib/nfc'
import { searchLocal } from '../lib/search'
import { showToast } from '../lib/toast'

const ICON: Record<NfcKind, typeof Box> = { binder: BookOpen, unique: Brush, deck: Layers, box: Box, set: Grid3x3, list: ListChecks, card: CreditCard, shortcut: Zap }
const KIND_LABEL: Record<NfcKind, string> = { binder: 'raccoglitore', unique: 'pezzo unico', deck: 'mazzo', box: 'scatola', set: 'set', list: 'lista', card: 'carta', shortcut: 'scorciatoia' }
const CHIPS: { k: NfcKind; label: string }[] = [
  { k: 'box', label: 'Scatole' },
  { k: 'deck', label: 'Mazzi' },
  { k: 'set', label: 'Set' },
  { k: 'list', label: 'Liste' },
  { k: 'card', label: 'Una carta' },
  { k: 'binder', label: 'Raccoglitori' },
  { k: 'unique', label: 'Pezzi unici' },
  { k: 'shortcut', label: 'Scorciatoie' },
]
const cardTarget = (c: CardRec): NfcTarget => ({ id: `card:${c.key}`, kind: 'card', label: `${c.name} ${c.num}`, path: `/set/${encodeURIComponent(c.setKey)}?carta=${encodeURIComponent(c.key)}` })
const boxTarget = (name: string): NfcTarget => ({ id: `box:${name}`, kind: 'box', label: name, path: pathFor(`box:${name}`) })
const day = (t: number) => new Date(t).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' })

export function NfcPage() {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const [lock, setLock] = useState(false)
  const [writing, setWriting] = useState<NfcTarget>()
  const [state, setState] = useState<'wait' | 'ok' | 'error'>('wait')
  const [msg, setMsg] = useState('')
  const [kind, setKind] = useState<NfcKind>('box')
  const [reading, setReading] = useState(false)
  const [cq, setCq] = useState('')
  const abort = useRef<AbortController | undefined>(undefined)
  const supported = nfcSupported()

  const data = useLiveQuery(async () => {
    const binders = (await db.binders.toArray()).sort((a, b) => a.name.localeCompare(b.name))
    const uniques = (await db.uniques.orderBy('createdAt').reverse().toArray()).filter((u) => u.kind !== 'sigillato')
    const owned = (await db.owned.toArray()).filter((o) => o.total > 0)
    // scatole: i posti scritti in "Dove si trova", con quante carte contengono
    const boxes = new Map<string, number>()
    for (const o of owned) if (o.location?.trim()) boxes.set(o.location.trim(), (boxes.get(o.location.trim()) ?? 0) + o.total)
    const perSet = new Map<string, number>()
    for (const o of owned) perSet.set(o.setKey, (perSet.get(o.setKey) ?? 0) + 1)
    const sets = ((await db.sets.bulkGet([...perSet.keys()])).filter(Boolean) as SetRec[]).sort((a, b) => (b.releaseDate ?? '').localeCompare(a.releaseDate ?? ''))
    const decks = await listMyDecks()
    const targets: (NfcTarget & { sub?: string })[] = [
      ...[...boxes].sort((a, b) => b[1] - a[1]).map(([n, c]) => ({ ...boxTarget(n), sub: `${c.toLocaleString('it-IT')} carte` })),
      ...decks.map((d) => ({ id: `deck:${d.id}`, kind: 'deck' as const, label: d.name, path: pathFor(`deck:${d.id}`), sub: `${d.cards.reduce((a, c) => a + c.c, 0)} carte${d.built ? ' · montato' : ''}` })),
      ...sets.map((x) => ({ id: `set:${x.key}`, kind: 'set' as const, label: x.name, path: pathFor(`set:${x.key}`), sub: `${perSet.get(x.key)} su ${x.official ?? x.total}` })),
      ...LISTS,
      ...binders.map((b) => ({ id: b.key, kind: 'binder' as const, label: b.name, path: pathFor(b.key) })),
      ...uniques.map((u) => ({ id: u.key, kind: 'unique' as const, label: u.title, path: pathFor(u.key) })),
      ...SHORTCUTS,
    ]
    return { targets, tags: await loadTags(), uses: await loadUses() }
  })
  const cardHits = useLiveQuery(async () => (cq.trim().length < 2 ? [] : (await searchLocal(cq)).mine.slice(0, 15)), [cq])

  const start = async (t: NfcTarget) => {
    abort.current?.abort()
    setReading(false)
    setWriting(t)
    setState('wait')
    setMsg('')
    window.scrollTo({ top: 0, behavior: 'smooth' })
    if (!supported) return
    const ac = new AbortController()
    abort.current = ac
    try {
      await writeTag(tagUrl(t), { lock, signal: ac.signal })
      await rememberTag({ id: t.id, kind: t.kind, label: t.label, path: t.path }, lock)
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
    void (async () => {
      let t: NfcTarget | undefined = data.targets.find((x) => x.id === id)
      if (!t && id.startsWith('box:')) t = boxTarget(id.slice(4))
      if (!t && id.startsWith('card:')) {
        const c = await db.cards.get(id.slice(5))
        if (c) t = cardTarget(c)
      }
      if (t) void start(t)
    })()
    setParams({}, { replace: true })
  }, [data, params]) // eslint-disable-line react-hooks/exhaustive-deps
  const copy = async (t: NfcTarget) => {
    await navigator.clipboard.writeText(tagUrl(t))
    showToast('Indirizzo copiato: incollalo in NFC Tools PRO (Scrivi → Aggiungi record → URL)')
  }
  const newBox = async () => {
    const n = await askText({ title: 'Nuova scatola', text: 'Il nome che scrivi in «Dove si trova» sulle carte.', placeholder: 'es. Scatola blu', ok: 'Scrivi l’etichetta' })
    if (n?.trim()) void start(boxTarget(n.trim()))
  }

  const rows = kind === 'card' ? [] : (data?.targets.filter((t) => t.kind === kind) ?? [])
  return (
    <div className="page-pad narrow-page nfc-page">
      <header className="pg-head">
        <button className="pg-back" onClick={() => navigate(-1)} aria-label="Indietro">
          <ChevronLeft />
        </button>
        <div>
          <h1>Etichette NFC</h1>
          <p className="pg-meta">appoggi il telefono, si apre</p>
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

      <button className="nfc-read" onClick={() => setReading(true)}>
        <span className="nfc-read-ico" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M6 8.3a6 6 0 0 1 0 7.4M9.5 6a10 10 0 0 1 0 12M13 3.5a14 14 0 0 1 0 17" />
          </svg>
        </span>
        <span className="lp-t">
          <b>Leggi un’etichetta</b>
          <small>Dice cosa c’è scritto sopra, anche se l’ha scritta un’altra app</small>
        </span>
        <ChevronRight aria-hidden="true" />
      </button>

      <section className="pg-sec" aria-label="Scrivi un’etichetta">
        <div className="pg-sec-h">
          <h2>Scrivi un’etichetta per…</h2>
        </div>
        <div className="nfc-chips" role="group" aria-label="Che cosa">
          {CHIPS.map((c) => (
            <button key={c.k} className={`chip ${kind === c.k ? 'active' : ''}`} aria-pressed={kind === c.k} onClick={() => setKind(c.k)}>
              {c.label}
            </button>
          ))}
        </div>
        {kind === 'card' && (
          <label className="md-search nfc-find">
            <Search aria-hidden="true" />
            <input value={cq} onChange={(e) => setCq(e.target.value)} placeholder="Cerca una tua carta (es. dietro una gradata)" aria-label="Cerca una carta" />
          </label>
        )}
        <div className="lp">
          {(kind === 'card' ? (cardHits ?? []).map((c) => ({ ...cardTarget(c), sub: c.setKey.replace(/^\w+:/, '').toUpperCase() })) : rows).map((t) => {
            const Icon = ICON[t.kind]
            return (
              <div key={t.id} className="lp-row nfc-row2">
                <span className="nfc-ico">
                  <Icon />
                </span>
                <span className="lp-t">
                  <b>{t.label}</b>
                  {'sub' in t && t.sub && <small>{t.sub}</small>}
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
          {kind === 'box' && (
            <button className="lp-row nfc-row2 nfc-new" onClick={newBox}>
              <span className="nfc-ico">
                <Plus />
              </span>
              <span className="lp-t">
                <b>Nuova scatola</b>
                <small>le dai un nome e ci metti le carte</small>
              </span>
            </button>
          )}
          {kind !== 'box' && kind !== 'card' && !rows.length && <p className="muted small nfc-none">Niente da etichettare qui, per ora.</p>}
          {kind === 'card' && cq.trim().length < 2 && <p className="muted small nfc-none">Scrivi il nome: trovo le carte che hai.</p>}
        </div>
      </section>

      {!!data?.tags.length && (
        <section className="pg-sec" aria-label="Le tue etichette">
          <div className="pg-sec-h">
            <h2>Le tue etichette</h2>
            <span className="num">{data.tags.length}</span>
          </div>
          <div className="lp">
            {data.tags.map((t) => {
              const Icon = ICON[t.kind] ?? Zap
              const u = data.uses.get(t.id)
              return (
                <div key={t.id} className="lp-row nfc-row2">
                  <span className="nfc-ico">
                    <Icon />
                  </span>
                  <span className="lp-t">
                    <b>{t.label}</b>
                    <small>
                      {KIND_LABEL[t.kind] ?? 'etichetta'} · scritta il {day(t.at)}
                      {t.locked ? ' · bloccata' : ''}
                    </small>
                    <small className={u ? 'nfc-used' : 'nfc-unused'}>{u ? `usata ${u.n === 1 ? 'una volta' : `${u.n} volte`} · l’ultima il ${day(u.last)}` : 'mai usata da quando la conto'}</small>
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
          </div>
          <p className="pg-foot">Ogni volta che appoggi il telefono l’app lo segna. Le etichette scritte prima di oggi si contano solo dopo averle riscritte.</p>
        </section>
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

      {reading && (
        <ReaderSheet
          tags={data?.tags ?? []}
          targets={data?.targets ?? []}
          onClose={() => setReading(false)}
          onWrite={(t) => (t ? start(t) : setReading(false))}
        />
      )}
    </div>
  )
}

/** Legge un'etichetta e dice cosa apre */
function ReaderSheet({ tags, targets, onClose, onWrite }: { tags: NfcTag[]; targets: NfcTarget[]; onClose: () => void; onWrite: (t?: NfcTarget) => void }) {
  const navigate = useNavigate()
  const supported = nfcSupported()
  const [res, setRes] = useState<ReadResult>()
  const [err, setErr] = useState('')
  const [round, setRound] = useState(0)
  useEffect(() => {
    if (!supported) return
    const ac = new AbortController()
    setRes(undefined)
    setErr('')
    readTag(ac.signal).then(
      (r) => {
        setRes(r)
        navigator.vibrate?.(30)
      },
      (e) => {
        if ((e as { name?: string })?.name !== 'AbortError') setErr((e as Error).message || nfcError(e))
      },
    )
    return () => ac.abort()
  }, [round, supported])
  const known = res?.kind === 'mine' ? (tags.find((t) => t.id === res.id) ?? tags.find((t) => t.path === res.path) ?? targets.find((t) => t.id === res.id || t.path === res.path)) : undefined
  const tag = known && 'at' in known ? (known as NfcTag) : undefined
  const state = !supported ? 'off' : err ? 'error' : !res ? 'wait' : res.kind
  return (
    <Sheet label="Leggi un’etichetta" onClose={onClose}>
      {(close) => (
        <div className="nfc-reader">
          <h2 className="md-sheet-h">Leggi un’etichetta</h2>
          <div className={`nfc-rd s-${state}`} aria-hidden="true">
            {state === 'wait' && (
              <>
                <i />
                <i />
              </>
            )}
            <span>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                <path d={state === 'mine' ? 'M20 6L9 17l-5-5' : state === 'other' || state === 'error' ? 'M12 17h.01M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3' : 'M6 8.3a6 6 0 0 1 0 7.4M9.5 6a10 10 0 0 1 0 12'} />
              </svg>
            </span>
          </div>
          <div className="nfc-rd-text" aria-live="polite">
            <b>
              {state === 'off'
                ? 'Lettura non disponibile qui'
                : state === 'error'
                  ? 'Non riuscita'
                  : state === 'wait'
                    ? 'Avvicina l’etichetta'
                    : state === 'mine'
                      ? 'Etichetta della tua collezione'
                      : state === 'other'
                        ? 'Scritta da un’altra app'
                        : 'Etichetta vuota'}
            </b>
            <span>
              {state === 'off'
                ? 'Per leggere le etichette serve Chrome su Android. Su iPhone basta avvicinare il telefono: si apre la pagina da sola.'
                : state === 'error'
                  ? err
                  : state === 'wait'
                    ? 'Tieni il retro del telefono sull’adesivo. Leggo senza cambiare niente.'
                    : state === 'mine'
                      ? 'L’hai scritta con questa app.'
                      : state === 'other'
                        ? 'Non è della collezione. Puoi riscriverla per una tua pagina, se non è bloccata.'
                        : 'Non c’è scritto niente: scegli cosa deve aprire.'}
            </span>
          </div>
          {res?.kind === 'mine' && (
            <div className="lp nfc-rd-info">
              <div className="lp-row">
                <span className="lp-t">
                  <small>Apre</small>
                </span>
                <b>{known?.label ?? res.path}</b>
              </div>
              {tag && (
                <div className="lp-row">
                  <span className="lp-t">
                    <small>Scritta</small>
                  </span>
                  <span>il {day(tag.at)}</span>
                </div>
              )}
              {tag && (
                <div className="lp-row">
                  <span className="lp-t">
                    <small>Bloccata</small>
                  </span>
                  <span>{tag.locked ? 'sì, non si può cambiare' : 'no, si può riscrivere'}</span>
                </div>
              )}
            </div>
          )}
          {res?.kind === 'other' && <pre className="nfc-rd-raw">{res.text}</pre>}
          <div className="md-actions inline">
            {state === 'mine' && res?.kind === 'mine' && (
              <>
                <button className="btn ghost" onClick={() => (known && !tag?.locked ? onWrite(known) : setRound((r) => r + 1))}>
                  {known && !tag?.locked ? 'Riscrivi' : 'Leggine un’altra'}
                </button>
                <button
                  className="btn"
                  onClick={() => {
                    if (res.id) void countUse(res.id)
                    close()
                    navigate(res.path)
                  }}
                >
                  Apri
                </button>
              </>
            )}
            {state === 'other' && res?.kind === 'other' && (
              <>
                <button
                  className="btn ghost"
                  onClick={async () => {
                    await navigator.clipboard.writeText(res.text)
                    showToast('Testo copiato')
                  }}
                >
                  Copia il testo
                </button>
                <button
                  className="btn"
                  onClick={() => {
                    showToast('Scegli qui sotto cosa scriverci')
                    onWrite()
                  }}
                >
                  Riscrivila
                </button>
              </>
            )}
            {state === 'empty' && (
              <button
                className="btn"
                onClick={() => {
                  showToast('Scegli qui sotto cosa scriverci')
                  onWrite()
                }}
              >
                Scrivila ora
              </button>
            )}
            {(state === 'error' || state === 'empty' || state === 'other') && (
              <button className="btn ghost" onClick={() => setRound((r) => r + 1)}>
                Leggine un’altra
              </button>
            )}
          </div>
        </div>
      )}
    </Sheet>
  )
}
