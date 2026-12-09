import { Camera, ChevronLeft, ChevronRight, ImagePlus, Loader2, Plus, ScanSearch, Search } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { dinoChoice, dinoInfo, dinoSupported, downloadDino, learnedCards, refreshIndexIfOld, rememberDino, setDinoOn, simPercent } from '../lib/dino'
import { db, type Game } from '../db'
import { CardImage } from '../components/CardImage'
import { CardSheet } from '../components/CardSheet'
import { idx } from '../components/common'
import { quickAdd, setCardLocation } from '../lib/catalog'
import { findCandidates, identifyPhoto, lookPool, recognizeCustomCard, SIM_SURE, type Candidate } from '../lib/recognize'
import { rankByLook, rememberLook } from '../lib/visual'
import { showToast } from '../lib/toast'
import { euro, priceFor } from '../lib/value'

type GameChoice = 'pokemon' | 'magic' | 'both' | 'custom'

/** Riconosci una carta dalla foto (o scrivendo numero e sigla) */
// distanze del confronto a vista, misurate sul banco di prova (tests/bench-visual.mjs):
// carta giusta di solito sotto 0,85; una carta deve essere più vicina di 0,15 per battere quella letta
const UNSURE = 0.85
const CLEARLY = 0.15

export function RecognizePage() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const box = params.get('scatola') ?? undefined // arrivo da una scatola: le carte trovate finiscono lì
  const camRef = useRef<HTMLInputElement>(null)
  const galRef = useRef<HTMLInputElement>(null)
  const [photo, setPhoto] = useState<string>()
  const [reading, setReading] = useState<string>()
  const [num, setNum] = useState('')
  const [total, setTotal] = useState('')
  const [code, setCode] = useState('')
  const [game, setGame] = useState<GameChoice>('pokemon')
  const [busy, setBusy] = useState<string>()
  const [cands, setCands] = useState<Candidate[]>()
  const [open, setOpen] = useState<string>()
  const [file, setFile] = useState<File>()
  const [byLook, setByLook] = useState<string>() // carta scelta confrontando le immagini
  const [sure, setSure] = useState(false)
  const [dinoTick, setDinoTick] = useState(0)
  const dino = useLiveQuery(async () => (dinoSupported() ? { ...(await dinoInfo()), choice: dinoChoice(), learned: (await learnedCards()).length } : undefined), [dinoTick])
  useEffect(() => {
    void refreshIndexIfOld()
  }, [])

  useEffect(
    () => () => {
      if (photo) URL.revokeObjectURL(photo)
    },
    [photo],
  )

  const games = (): Game[] => (game === 'both' ? ['pokemon', 'magic'] : [game])

  /**
   * Confronto a vista: tra i candidati trovati dal numero (anche uno solo, per verificarlo),
   * o tra le carte dei set che collezioni. Se la carta letta non somiglia alla foto
   * e tra le tue ce n'è una chiaramente più simile, vince il disegno (il numero era letto male).
   */
  const lookSearch = async (f: File, among?: Candidate[]) => {
    setBusy('Confronto il disegno con le carte…')
    try {
      if (among?.length) {
        const ranked = await rankByLook(f, among.map((c) => ({ ...c.card, _c: c })))
        const order = ranked.map((r) => r.card._c)
        let list = [...order, ...among.filter((c) => !order.includes(c))]
        let pick = ranked[0]?.card.key
        const bestD = ranked[0]?.d ?? Infinity
        if (bestD > UNSURE) {
          const { cards, sets } = await lookPool(games())
          const pool = cards.length ? await rankByLook(f, cards, (d, t) => setBusy(`Controllo il disegno tra le tue carte… ${d}/${t}`)) : []
          const top = pool[0]
          if (top && top.d < bestD - CLEARLY && sets.get(top.card.setKey) && !among.some((c) => c.card.key === top.card.key)) {
            list = [{ card: top.card, set: sets.get(top.card.setKey)!, score: 0 }, ...list]
            pick = top.card.key
            showToast('Il numero letto non sembra giusto: ho scelto la carta dal disegno')
          }
        }
        setCands(list)
        if (pick) setByLook(pick)
      } else {
        const { cards, sets } = await lookPool(games())
        if (!cards.length) {
          setCands([])
          return
        }
        const ranked = await rankByLook(f, cards, (d, t) => setBusy(`Confronto il disegno con le tue carte… ${d}/${t}`))
        const top = ranked.slice(0, 6)
        setCands(top.filter((r) => sets.get(r.card.setKey)).map((r) => ({ card: r.card, set: sets.get(r.card.setKey)!, score: 0 })))
        if (top[0]) setByLook(top[0].card.key)
      }
    } catch {
      showToast('Confronto non riuscito: controlla la connessione', { tone: 'error' })
    }
    setBusy(undefined)
  }

  const search = async (n = num, t = total, c = code) => {
    if (!n.trim()) return showToast('Scrivi almeno il numero della carta', { tone: 'error' })
    setBusy('Cerco la carta…')
    setCands(undefined)
    try {
      setCands(await findCandidates({ num: n.trim(), total: t.trim() || undefined, codes: c.trim() ? c.trim().split(/[\s,]+/) : [] }, games()))
    } catch {
      showToast('Ricerca non riuscita: sei offline?', { tone: 'error' })
    }
    setBusy(undefined)
  }

  const onPhoto = async (f?: File) => {
    if (!f) return
    setPhoto(URL.createObjectURL(f))
    setFile(f)
    setCands(undefined)
    setReading(undefined)
    setByLook(undefined)
    setSure(false)
    setBusy('Leggo la carta… (la prima volta scarico il lettore)')
    try {
      if (game === 'custom') {
        // le tue serie: numero o nome letti sulla carta, poi il confronto a vista
        const { cards, sets } = await lookPool(['custom'])
        const hit = await recognizeCustomCard(f, cards)
        const ranked = await rankByLook(f, cards, (d, t) => setBusy(`Confronto il disegno con le tue carte… ${d}/${t}`))
        const keys = [...new Set([...(hit ? [hit.key] : []), ...ranked.slice(0, 6).map((r) => r.card.key)])].slice(0, 6)
        const byKey = new Map(cards.map((c) => [c.key, c]))
        setCands(keys.map((k) => byKey.get(k)!).filter((c) => sets.get(c.setKey)).map((c) => ({ card: c, set: sets.get(c.setKey)!, score: 0 })))
        if (ranked[0]) setByLook(ranked[0].card.key)
        setBusy(undefined)
        return
      }
      // solo numeri e set che esistono, poi nome e disegno per decidere
      const r = await identifyPhoto(f, games(), setBusy)
      setReading(r.read || 'nessun numero valido, cerco dal disegno')
      const first = r.cands[0]
      if (first) {
        const [n, t] = first.card.num.includes('/') ? first.card.num.split('/') : [first.card.num, first.set.official ? String(first.set.official) : '']
        setNum(n)
        setTotal(t ?? '')
        setCode(first.set.code ?? '')
      }
      setCands(r.cands)
      setSure(r.sure)
      const closest = [...r.cands].filter((c) => c.d != null).sort((a, b) => a.d! - b.d!)[0]
      if (closest) setByLook(closest.card.key)
      setBusy(undefined)
    } catch {
      setBusy(undefined)
      showToast('Lettura non riuscita: sei offline? La prima volta serve internet', { tone: 'error' })
    }
  }

  return (
    <div className="page-pad narrow-page">
      <header className="set-head" style={{ marginBottom: 18 }}>
        <button className="btn ghost icon" onClick={() => navigate(-1)} aria-label="Indietro">
          <ChevronLeft />
        </button>
        <div>
          <div className="eyebrow">Carte</div>
          <h1>Riconosci dalla foto</h1>
        </div>
      </header>
      {box && (
        <p className="bx-banner">
          Le carte che riconosci finiscono in <b>«{box}»</b>.
        </p>
      )}

      {dino && !dino.ready && dino.choice !== 'off' && (
        <DinoDownload
          onDone={() => setDinoTick((t) => t + 1)}
          onNo={() => {
            setDinoOn(false)
            setDinoTick((t) => t + 1)
          }}
        />
      )}

      <section className="card-box recog-box">
        <p className="muted" style={{ marginTop: 0 }}>
          Fotografa la carta dritta, con buona luce e che riempia la foto: leggo il <b>numero</b> e la <b>sigla del set</b>, e
          confronto il <b>disegno</b> con le carte. Per le Tomodachi scegli prima «Le mie serie». La foto resta sul telefono.
        </p>
        <div className="row gap wrap" style={{ marginBottom: 12 }}>
          {(
            [
              ['pokemon', 'Pokémon'],
              ['magic', 'Magic'],
              ['both', 'Entrambi'],
              ['custom', 'Le mie serie'],
            ] as [GameChoice, string][]
          ).map(([g, l]) => (
            <button key={g} className={`chip ${game === g ? 'active' : ''}`} onClick={() => setGame(g)}>
              {l}
            </button>
          ))}
        </div>
        <div className="row gap wrap">
          <button className="btn" onClick={() => camRef.current?.click()} disabled={!!busy}>
            <Camera />
            Fotografa la carta
          </button>
          <button className="btn ghost" onClick={() => galRef.current?.click()} disabled={!!busy}>
            <ImagePlus />
            Dalla galleria
          </button>
        </div>
        <input ref={camRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => onPhoto(e.target.files?.[0])} />
        <input ref={galRef} type="file" accept="image/*" hidden onChange={(e) => onPhoto(e.target.files?.[0])} />
        {photo && (
          <div className="recog-photo">
            <img src={photo} alt="Foto della carta" />
            {busy && (
              <span className="recog-scan">
                <span />
              </span>
            )}
          </div>
        )}
        {reading && <p className="muted small">Letto: “{reading}”</p>}
      </section>
      {dino && (
        <Link to="/riconoscimento" className="dn-line">
          <span className={`dn-dot ${dino.ready && dino.choice === 'on' ? 'on' : ''}`} aria-hidden="true" />
          {dino.ready && dino.choice === 'on' ? 'Riconoscimento nuovo attivo' : 'Riconoscimento di prima'}
          {dino.learned > 0 ? ` · ha imparato da ${dino.learned} ${dino.learned === 1 ? 'tua foto' : 'tue foto'}` : ''}
          <ChevronRight aria-hidden="true" />
        </Link>
      )}

      <section className="card-box">
        <h2 className="box-title">{photo ? 'Controlla cosa ho letto' : 'Oppure scrivi tu'}</h2>
        <form
          className="recog-form"
          onSubmit={(e) => {
            e.preventDefault()
            search()
          }}
        >
          <label className="field">
            <span>Numero</span>
            <input value={num} onChange={(e) => setNum(e.target.value.toUpperCase())} placeholder="025" autoCapitalize="characters" />
          </label>
          <span className="recog-slash">/</span>
          <label className="field">
            <span>Totale</span>
            <input value={total} onChange={(e) => setTotal(e.target.value.toUpperCase())} placeholder="198" inputMode="numeric" />
          </label>
          <label className="field">
            <span>Sigla set</span>
            <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="SVI" autoCapitalize="characters" />
          </label>
          <button className="btn" disabled={!!busy || !num.trim()}>
            {busy ? <Loader2 className="spin" /> : <Search />}
          </button>
        </form>
        {busy && <p className="muted small">{busy}</p>}
      </section>

      {cands && (
        <section className="section">
          <div className="section-head">
            <h2>{cands.length ? (cands.length === 1 || sure ? 'Trovata!' : 'È una di queste?') : 'Nessuna carta trovata'}</h2>
          </div>
          {cands.length === 0 && (
            <p className="muted">Controlla numero, totale e sigla (la sigla aiuta molto quando più set hanno lo stesso totale).</p>
          )}
          {file && !busy && game !== 'custom' && (
            <button className="btn ghost small" style={{ marginBottom: 12 }} onClick={() => lookSearch(file)}>
              <ScanSearch />
              Cerca a vista tra i set che collezioni
            </button>
          )}
          <div className="recog-grid">
            {cands.map((c, i) => (
              <div key={c.card.key} className="recog-cand" style={idx(i)}>
                <button className="recog-img" onClick={() => setOpen(c.card.key)}>
                  <CardImage card={c.card} />
                </button>
                <div className="recog-info">
                  {byLook === c.card.key && <span className="look-tag mono">Più somigliante</span>}
                  {c.byArt && <span className="dn-tag">trovata dal disegno</span>}
                  <b>{c.card.name}</b>
                  {c.sim != null && (
                    <span className={`dn-sim ${c.sim >= SIM_SURE && c.why?.includes('disegno') ? 'hi' : ''}`} aria-label={`Somiglianza del disegno ${simPercent(c.sim)} per cento`}>
                      <span className="dn-track">
                        <i style={{ width: `${simPercent(c.sim)}%` }} />
                      </span>
                      <b>{simPercent(c.sim)}%</b>
                    </span>
                  )}
                  {!!c.why?.length && <span className="muted small">Corrisponde: {c.why.join(' · ')}</span>}
                  <span className="muted small">
                    {c.set.name} · {c.card.num}
                    {priceFor(c.card) != null ? ` · ${euro(priceFor(c.card))}` : ''}
                  </span>
                  <button
                    className="btn small"
                    onClick={async () => {
                      if (box) {
                        // nella scatola: se non l'avevi la aggiungo, poi segno dove si trova
                        if (!((await db.owned.get(c.card.key))?.total ?? 0)) await quickAdd(c.card)
                        await setCardLocation(c.card, box)
                        showToast(`${c.card.name} in «${box}»`)
                      } else await quickAdd(c.card)
                      // la tua foto diventa un esempio in più di questa carta: la prossima volta la riconosce meglio
                      if (file && game !== 'custom') {
                        rememberLook(file, c.card.key).catch(() => undefined)
                        if (c.card.game === 'pokemon' && dino?.ready && dino.choice === 'on') rememberDino(file, c.card.key).catch(() => undefined)
                      }
                    }}
                  >
                    <Plus />
                    {box ? `Metti in «${box}»` : 'Aggiungi'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {open && <CardSheet cardKey={open} onClose={() => setOpen(undefined)} />}
    </div>
  )
}

/** Invito a scaricare il riconoscimento nuovo, con la barra di avanzamento */
export function DinoDownload({ onDone, onNo }: { onDone: () => void; onNo?: () => void }) {
  const [prog, setProg] = useState<[number, number]>()
  const [err, setErr] = useState('')
  const mb = (b: number) => Math.round(b / 1e6)
  return (
    <section className="dn-box" aria-label="Riconoscimento nuovo">
      <div className="dn-h">
        <b>Riconoscimento nuovo</b>
        <span className="dn-rec">consigliato</span>
      </div>
      <p>Guarda il disegno come lo guardi tu: trova la carta anche storta, nella bustina, olografica o con il numero illeggibile. Lavora sul telefono, la foto non esce.</p>
      {prog ? (
        <>
          <div className="dn-kv">
            <span>Scaricamento, una volta sola</span>
            <span>
              {mb(prog[0])} su {mb(prog[1])} MB
            </span>
          </div>
          <div className="dn-bar" role="progressbar" aria-valuemin={0} aria-valuemax={prog[1]} aria-valuenow={prog[0]}>
            <i style={{ width: `${(prog[0] / prog[1]) * 100}%` }} />
          </div>
          <p className="dn-s">Dopo funziona anche senza rete, in fiera.</p>
        </>
      ) : (
        <>
          {err && <p className="dn-err">{err}</p>}
          <div className="row gap wrap">
            <button
              className="btn gold"
              onClick={async () => {
                setErr('')
                setProg([0, 43e6])
                try {
                  await downloadDino((g, t) => setProg([g, t]))
                  setDinoOn(true)
                  showToast('Riconoscimento nuovo pronto')
                  onDone()
                } catch {
                  setProg(undefined)
                  setErr('Scaricamento non riuscito: controlla la rete e riprova.')
                }
              }}
            >
              Scarica (circa 43 MB)
            </button>
            {onNo && (
              <button className="btn ghost dn-no" onClick={onNo}>
                No, grazie
              </button>
            )}
          </div>
          <p className="dn-s">{onNo ? 'Meglio con il Wi-Fi. Se dici di no resta il riconoscimento di prima; lo trovi comunque in Riconoscimento.' : 'Meglio con il Wi-Fi.'}</p>
        </>
      )}
    </section>
  )
}
