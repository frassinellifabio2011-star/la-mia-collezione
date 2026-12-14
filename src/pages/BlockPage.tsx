// Valuta un blocco (Mercato › Valuta un blocco): fotografi le pagine di un raccoglitore (o carte sparse),
// l'app riconosce le carte, somma il valore e ti dice quanto offrire per tutto.
import { Camera, Check, ImagePlus, Loader2, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { PageHead } from '../components/SectionNav'
import { db, type CardRec, type Variant } from '../db'
import { blockValue, GOOD, gridCells, splitPaid } from '../lib/blockCore'
import { changeQty, refreshCard } from '../lib/catalog'
import { addPurchase } from '../lib/purchases'
import { WHERE_LABEL, WHERES, type Where } from '../lib/purchasesCore'
import type { Candidate } from '../lib/recognize'
import { haptic, showToast } from '../lib/toast'
import { euro, fitVariant, priceFor } from '../lib/value'

interface Item {
  id: string
  img: string // ritaglio della foto
  cands: Candidate[]
  pick: number
  variant: Variant
  sure: boolean
  ok?: boolean // confermata da te
  have: boolean
}
type Mode = 'pagina' | 'sparse'

const cardOf = (it: Item): CardRec => it.cands[it.pick].card
const priceOf = (it: Item) => priceFor(cardOf(it), fitVariant(cardOf(it), it.variant))
const unsure = (it: Item) => !it.sure && !it.ok && (priceOf(it) ?? 0) >= GOOD

async function loadImage(f: Blob): Promise<ImageBitmap> {
  return createImageBitmap(f, { imageOrientation: 'from-image' })
}
async function crop(img: ImageBitmap, c: { x: number; y: number; w: number; h: number }): Promise<Blob> {
  const cv = document.createElement('canvas')
  cv.width = Math.round(img.width * c.w)
  cv.height = Math.round(img.height * c.h)
  cv.getContext('2d')!.drawImage(img, img.width * c.x, img.height * c.y, cv.width, cv.height, 0, 0, cv.width, cv.height)
  return new Promise((ok, ko) => cv.toBlob((b) => (b ? ok(b) : ko(new Error('foto'))), 'image/jpeg', 0.92))
}

export function BlockPage() {
  const [items, setItems] = useState<Item[]>([])
  const [pages, setPages] = useState(0)
  const [busy, setBusy] = useState<string>()
  const [mode, setMode] = useState<Mode>('pagina')
  const [view, setView] = useState<'scatta' | 'risultato' | 'controlla'>('scatta')
  const [paid, setPaid] = useState('')
  const [where, setWhere] = useState<Where>('fiera')
  const [saving, setSaving] = useState(false)
  const camRef = useRef<HTMLInputElement>(null)
  const galRef = useRef<HTMLInputElement>(null)
  const urls = useRef<string[]>([])
  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), [])

  const addFiles = async (files: FileList | null) => {
    if (!files?.length) return
    const { identifyPhoto } = await import('../lib/recognize')
    let pageNo = pages
    for (const f of [...files]) {
      pageNo++
      setPages(pageNo)
      const parts: Blob[] = []
      try {
        if (mode === 'pagina') {
          const img = await loadImage(f)
          for (const c of gridCells()) parts.push(await crop(img, c))
          img.close()
        } else parts.push(f)
      } catch {
        showToast('Non riesco ad aprire la foto', { tone: 'error' })
        continue
      }
      for (let i = 0; i < parts.length; i++) {
        setBusy(parts.length > 1 ? `Foto ${pageNo}: carta ${i + 1} di ${parts.length}…` : 'Riconosco la carta…')
        try {
          const r = await identifyPhoto(parts[i], ['pokemon', 'magic'])
          if (!r.cands.length) continue // casella vuota o carta non letta
          const top = r.cands.slice(0, 4)
          const card = top[0].card
          if (priceFor(card) == null && card.game !== 'custom') await refreshCard(card.key).catch(() => undefined)
          const fresh = await db.cards.get(card.key)
          if (fresh) top[0] = { ...top[0], card: fresh }
          const owned = await db.owned.get(card.key)
          const url = URL.createObjectURL(parts[i])
          urls.current.push(url)
          setItems((xs) => [...xs, { id: Math.random().toString(36).slice(2), img: url, cands: top, pick: 0, variant: 'normal', sure: r.sure, have: (owned?.total ?? 0) > 0 }])
        } catch {
          showToast('Lettura non riuscita: serve internet la prima volta', { tone: 'error' })
          break
        }
      }
    }
    setBusy(undefined)
  }

  const update = (id: string, ch: Partial<Item>) => setItems((xs) => xs.map((x) => (x.id === id ? { ...x, ...ch } : x)))
  const remove = (id: string) => setItems((xs) => xs.filter((x) => x.id !== id))
  const choose = async (it: Item, i: number) => {
    const c = it.cands[i].card
    if (priceFor(c) == null && c.game !== 'custom') await refreshCard(c.key).catch(() => undefined)
    const fresh = await db.cards.get(c.key)
    const owned = await db.owned.get(c.key)
    setItems((xs) => xs.map((x) => (x.id === it.id ? { ...x, pick: i, ok: true, have: (owned?.total ?? 0) > 0, cands: x.cands.map((y, k) => (k === i && fresh ? { ...y, card: fresh } : y)) } : x)))
  }

  const v = blockValue(items.map((it) => ({ price: priceOf(it), have: it.have })))
  const toCheck = items.filter(unsure)
  const ranked = [...items].sort((a, b) => (priceOf(b) ?? 0) - (priceOf(a) ?? 0))
  const goodOnes = ranked.filter((it) => (priceOf(it) ?? 0) >= GOOD)

  const bought = async () => {
    const total = Number(paid.replace(',', '.')) || v.offer
    if (!(total > 0) || !items.length) return
    setSaving(true)
    const shares = splitPaid(total, items.map(priceOf))
    for (let i = 0; i < items.length; i++) {
      const card = cardOf(items[i])
      await changeQty(card, fitVariant(card, items[i].variant), 1)
      if (shares[i] > 0) await addPurchase(card, shares[i], where)
    }
    haptic(30)
    showToast(`${items.length} carte aggiunte alla collezione`)
    setItems([])
    setPages(0)
    setPaid('')
    setView('scatta')
    setSaving(false)
  }

  const inputs = (
    <>
      <input ref={camRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => (addFiles(e.target.files), (e.target.value = ''))} />
      <input ref={galRef} type="file" accept="image/*" multiple hidden onChange={(e) => (addFiles(e.target.files), (e.target.value = ''))} />
    </>
  )

  if (view === 'controlla')
    return (
      <div className="page-pad narrow-page blk-page">
        <PageHead section="scambi" title="Da controllare" meta={`${toCheck.length} ${toCheck.length === 1 ? 'carta non sicura' : 'carte non sicure'}`} />
        {!toCheck.length && <p className="muted">Tutto a posto: le carte di valore sono confermate.</p>}
        {toCheck.map((it) => (
          <article key={it.id} className="buy-box blk-check">
            <div className="blk-check-top">
              <img src={it.img} alt="La tua foto" className="blk-shot" />
              <div className="blk-check-t">
                <small className="muted">Sembra</small>
                <b>
                  {cardOf(it).name} {cardOf(it).num}
                </b>
                <small className="muted">{it.cands[it.pick].set.name} · {euro(priceOf(it))}</small>
                {cardOf(it).game === 'pokemon' && (
                  <div className="buy-where">
                    {(['normal', 'reverse'] as Variant[]).map((x) => (
                      <button key={x} className={`chip ${it.variant === x ? 'active' : ''}`} onClick={() => update(it.id, { variant: x })}>
                        {x === 'normal' ? 'Normale' : 'Reverse'}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
            {it.cands.length > 1 && (
              <div className="blk-alts">
                <small className="muted">Oppure è una di queste?</small>
                <div className="buy-where">
                  {it.cands.map((c, i) =>
                    i === it.pick ? null : (
                      <button key={c.card.key} className="chip" onClick={() => choose(it, i)}>
                        {c.card.name} {c.card.num} · {c.set.name}
                      </button>
                    ),
                  )}
                </div>
              </div>
            )}
            <div className="buy-where">
              <button className="chip active" onClick={() => update(it.id, { ok: true })}>
                <Check size={14} /> Giusta
              </button>
              <button className="chip" onClick={() => remove(it.id)}>
                <X size={14} /> Togli
              </button>
            </div>
          </article>
        ))}
        <p className="muted small">Le varianti contano: una reverse può valere il triplo. Per le carte comuni basta il riconoscimento.</p>
        <button className="btn" onClick={() => setView('risultato')}>
          Torna al risultato
        </button>
      </div>
    )

  if (view === 'risultato')
    return (
      <div className="page-pad narrow-page blk-page">
        <PageHead section="scambi" title="Il blocco" meta={`${v.n} carte · ${pages} ${pages === 1 ? 'foto' : 'foto'}`} />
        <section className="acq-hero blk-hero">
          <small>Offri</small>
          <div className="blk-offer">
            <b>{euro(v.offer)}</b>
            <span>al massimo {euro(v.max)}</span>
          </div>
          <p>
            Al prezzo di mercato il blocco vale <b>{euro(v.market)}</b>
            {v.good > 0 && v.share >= 0.5
              ? `, ma il ${Math.round(v.share * 100)}% del valore sta in ${v.good} ${v.good === 1 ? 'carta' : 'carte'}. Le altre ${v.n - v.good} valgono poco e si rivendono male.`
              : '. Sono quasi tutte carte comuni: si rivendono solo a lotti, piano.'}
            {v.noPrice > 0 && ` ${v.noPrice} senza prezzo non le conto.`}
          </p>
        </section>
        {toCheck.length > 0 && (
          <button className="buy-box blk-warn" onClick={() => setView('controlla')}>
            <b>
              {toCheck.length} {toCheck.length === 1 ? 'carta di valore da controllare' : 'carte di valore da controllare'}
            </b>
            <span className="muted small">Il riconoscimento non è sicuro: confermale prima di offrire.</span>
          </button>
        )}
        <section className="pg-sec">
          <div className="pg-sec-h">
            <h2>Le carte che valgono davvero</h2>
            <span>
              {v.good} su {v.n}
            </span>
          </div>
          <div className="buy-box blk-list">
            {goodOnes.slice(0, 12).map((it) => (
              <div key={it.id} className="blk-row">
                {cardOf(it).img ? <img src={cardOf(it).img} alt="" className="acq-img" loading="lazy" /> : <img src={it.img} alt="" className="acq-img" />}
                <span className="lp-t">
                  <b>
                    {cardOf(it).name} {cardOf(it).num}
                  </b>
                  {it.have && <small className="blk-have">ce l’hai già</small>}
                </span>
                <b className="blk-p">{euro(priceOf(it))}</b>
              </div>
            ))}
            {!goodOnes.length && <p className="muted small">Nessuna carta sopra i {GOOD} €.</p>}
            {goodOnes.length > 12 && <p className="muted small">+ altre {goodOnes.length - 12}</p>}
            {v.n - v.good > 0 && (
              <p className="muted small">
                le {v.n - v.good} comuni valgono insieme {euro(v.bulk)}
              </p>
            )}
          </div>
        </section>
        <div className="blk-stats buy-box">
          <div>
            <b>{v.have}</b>
            <small>le hai già</small>
          </div>
          <div>
            <b className="good">{v.missing}</b>
            <small>buone che ti mancano</small>
          </div>
          <div>
            <b className="bad">{toCheck.length}</b>
            <small>da controllare</small>
          </div>
        </div>
        <section className="buy-box blk-buy">
          <b>L’hai comprato?</b>
          <label className="field">
            <span>Quanto hai pagato in tutto (€)</span>
            <input type="number" inputMode="decimal" step="0.5" min="0" value={paid} placeholder={String(v.offer)} onChange={(e) => setPaid(e.target.value)} />
          </label>
          <div className="buy-where">
            {WHERES.map((w) => (
              <button key={w} className={`chip ${where === w ? 'active' : ''}`} onClick={() => setWhere(w)}>
                {WHERE_LABEL[w]}
              </button>
            ))}
          </div>
          <button className="btn" disabled={saving || !items.length} onClick={bought}>
            {saving ? 'Aggiungo…' : 'Comprato: aggiungi le carte'}
          </button>
          <small className="muted">Le carte entrano nella collezione e la spesa va nella pagella, divisa carta per carta in base al valore.</small>
        </section>
        <button className="btn ghost" onClick={() => setView('scatta')}>
          Aggiungi altre foto
        </button>
      </div>
    )

  return (
    <div className="page-pad narrow-page blk-page">
      <PageHead section="scambi" title="Valuta un blocco" meta="raccoglitore o scatola di carte" />
      {inputs}
      <div className="segmented auc-mode" role="radiogroup" aria-label="Come fotografi">
        <span className="seg-pill" style={{ transform: `translateX(${mode === 'sparse' ? 100 : 0}%)` }} />
        <button role="radio" aria-checked={mode === 'pagina'} className={mode === 'pagina' ? 'active' : ''} onClick={() => setMode('pagina')}>
          Pagina da 9
        </button>
        <button role="radio" aria-checked={mode === 'sparse'} className={mode === 'sparse' ? 'active' : ''} onClick={() => setMode('sparse')}>
          Una carta per foto
        </button>
      </div>
      <p className="muted small">
        {mode === 'pagina'
          ? 'Inquadra una pagina del raccoglitore dritta, che riempia la foto: la divido in 9 caselle e riconosco ogni carta. Le caselle vuote le salto.'
          : 'Fotografa le carte una alla volta: va bene per le carte sparse sul tavolo.'}
      </p>
      <div className="blk-counts buy-box">
        <div>
          <b>{pages}</b>
          <small>foto</small>
        </div>
        <div>
          <b>{items.length}</b>
          <small>carte</small>
        </div>
        <div>
          <b className="blk-gold">{euro(v.market)}</b>
          <small>finora</small>
        </div>
      </div>
      {busy && (
        <p className="blk-busy">
          <Loader2 className="spin" size={16} /> {busy}
        </p>
      )}
      <div className="row gap">
        <button className="btn" disabled={!!busy} onClick={() => camRef.current?.click()}>
          <Camera size={18} /> Scatta
        </button>
        <button className="btn ghost" disabled={!!busy} onClick={() => galRef.current?.click()}>
          <ImagePlus size={18} /> Dalla galleria
        </button>
      </div>
      {items.length > 0 && (
        <div className="blk-grid">
          {items.map((it) => (
            <figure key={it.id} className={`blk-cell ${unsure(it) ? 'unsure' : ''}`}>
              <img src={it.img} alt={cardOf(it).name} />
              <figcaption>{euro(priceOf(it))}</figcaption>
            </figure>
          ))}
        </div>
      )}
      <button className="btn blk-done" disabled={!items.length || !!busy} onClick={() => setView('risultato')}>
        Ho finito: vedi il risultato
      </button>
    </div>
  )
}
