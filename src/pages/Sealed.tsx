// Prodotti sigillati: l'elenco (/sigillati) e l'aggiunta dal listino Cardmarket (/sigillati/nuovo).
// Si salvano nella tabella dei pezzi unici (tipo "sigillato"), ma hanno una pagina tutta loro.
import { useLiveQuery } from 'dexie-react-hooks'
import { Loader2, Minus, Package, Plus, ScanBarcode } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { BarcodeScanner } from '../components/BarcodeScanner'
import { idx, SearchInput, useCountUp } from '../components/common'
import { PageHead } from '../components/SectionNav'
import { Sheet } from '../components/Sheet'
import { UniqueSheet } from '../components/UniqueSheet'
import { db } from '../db'
import { today } from '../lib/invest'
import { catLabel, kindOf, learnEan, refreshSealedValues, SEALED_KINDS, sealedById, sealedByEan, searchSealed, sealedPrice, type SealedHit, type SealedKind } from '../lib/sealed'
import { showToast } from '../lib/toast'
import { saveUnique, uniqueValue } from '../lib/uniques'
import { euro } from '../lib/value'

const num = (s: string) => Number(s.replace(',', '.'))

/** Il riquadro colorato al posto della foto: il colore dice il tipo di prodotto */
export function SealedTile({ cat, small }: { cat?: string; small?: boolean }) {
  return (
    <span className={`sealed-tile k-${cat ? kindOf(cat) : 'altro'}${small ? ' small' : ''}`} aria-hidden="true">
      <Package />
    </span>
  )
}

export function SealedPage() {
  const navigate = useNavigate()
  const all = useLiveQuery(() => db.uniques.where('kind').equals('sigillato').toArray())
  const [open, setOpen] = useState<string>()
  const [scan, setScan] = useState(false)
  useEffect(() => {
    refreshSealedValues().catch(() => {})
  }, [])
  const list = useMemo(() => (all ?? []).sort((a, b) => uniqueValue(b) - uniqueValue(a)), [all])
  const total = list.reduce((a, u) => a + uniqueValue(u), 0)
  const pieces = list.reduce((a, u) => a + (u.qty ?? 1), 0)
  const animTotal = useCountUp(total)

  const onDetect = useCallback(
    async (code: string) => {
      setScan(false)
      const mine = await db.uniques.filter((u) => u.kind === 'sigillato' && u.ean === code).first()
      if (mine) {
        showToast(`Ce l'hai già: ${mine.title}`)
        setOpen(mine.key)
      } else navigate(`/sigillati/nuovo?ean=${code}`)
    },
    [navigate],
  )

  return (
    <div className="page-pad narrow-page">
      <PageHead section="collezione" title="Sigillati" meta="buste, box, display e tin">
        <button className="btn ghost icon" onClick={() => setScan(true)} aria-label="Leggi il codice a barre" title="Leggi il codice a barre">
          <ScanBarcode />
        </button>
        <Link to="/sigillati/nuovo" className="btn small">
          <Plus />
          Aggiungi
        </Link>
      </PageHead>

      {list.length > 0 && (
        <div className="stats uniques-stats">
          <div className="stat">
            <div className="stat-num num">{pieces}</div>
            <div className="stat-label">{pieces === 1 ? 'pezzo' : 'pezzi'}</div>
          </div>
          <div className="stat">
            <div className="stat-num num">{list.filter((u) => u.inv).length}</div>
            <div className="stat-label">investimenti</div>
          </div>
          <div className="stat">
            <div className="stat-num num gold-text">{euro(animTotal)}</div>
            <div className="stat-label">valore</div>
          </div>
        </div>
      )}

      {all?.length === 0 && (
        <div className="empty-state big-empty">
          <Package className="empty-icon" />
          <h2>Nessun sigillato, per ora</h2>
          <p>Cerca il prodotto per nome o per set: il prezzo arriva dal listino di Cardmarket e si aggiorna da solo ogni notte.</p>
          <Link to="/sigillati/nuovo" className="btn">
            <Plus />
            Aggiungi un sigillato
          </Link>
        </div>
      )}

      {list.length > 0 && (
        <div className="lp sealed-list">
          {list.map((u, i) => (
            <button key={u.key} className="lp-row" style={idx(Math.min(i, 12))} onClick={() => setOpen(u.key)}>
              <SealedTile cat={u.cmCat} />
              <span className="lp-t">
                <b>{u.title}</b>
                <small>
                  {[u.franchise, (u.qty ?? 1) > 1 ? `×${u.qty}` : '', u.inv ? 'investimento' : ''].filter(Boolean).join(' · ')}
                </small>
              </span>
              <b className="num gold-text">{euro(uniqueValue(u))}</b>
            </button>
          ))}
        </div>
      )}

      {scan && <BarcodeScanner onDetect={onDetect} onClose={() => setScan(false)} />}
      {open && <UniqueSheet uniqueKey={open} onClose={() => setOpen(undefined)} />}
    </div>
  )
}

export function SealedNewPage() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [ean, setEan] = useState(params.get('ean') ?? undefined)
  const asInvest = params.get('investimento') === '1'
  const [q, setQ] = useState('')
  const [kind, setKind] = useState<SealedKind>('all')
  const [found, setHits] = useState<SealedHit[]>()
  const hits = q.trim().length < 2 ? undefined : found
  const [busy, setBusy] = useState(false)
  const [offline, setOffline] = useState(false)
  const [pick, setPick] = useState<SealedHit>()
  const [scan, setScan] = useState(false)

  // codice a barre già imparato: il prodotto si apre da solo
  useEffect(() => {
    if (!ean) return
    sealedByEan(ean).then(async (id) => {
      const r = id ? await sealedById(id) : undefined
      if (r) setPick({ row: r, price: sealedPrice(r) })
    })
  }, [ean])

  useEffect(() => {
    if (q.trim().length < 2) return
    let live = true
    const t = setTimeout(async () => {
      setBusy(true)
      const r = await searchSealed(q, kind)
      if (!live) return
      setOffline(!r)
      setHits(r ?? [])
      setBusy(false)
    }, 250)
    return () => {
      live = false
      clearTimeout(t)
    }
  }, [q, kind])

  return (
    <div className="page-pad narrow-page sealed-new">
      <PageHead section="collezione" title="Aggiungi sigillato" meta={asInvest ? 'Investimenti' : 'Sigillati'} />
      {ean && !pick && <p className="sealed-ean">Codice {ean}: cerca il prodotto e sceglilo. La prossima volta lo riconosco da solo.</p>}
      <div className="sealed-search">
        <SearchInput value={q} onChange={setQ} placeholder="Set o prodotto, es. Evoluzioni Prismatiche" autoFocus />
        <button className="btn ghost icon" onClick={() => setScan(true)} aria-label="Leggi il codice a barre" title="Leggi il codice a barre">
          <ScanBarcode />
        </button>
      </div>
      <div className="row gap wrap filters" role="radiogroup" aria-label="Tipo di prodotto">
        {SEALED_KINDS.map(([k, label]) => (
          <button key={k} role="radio" aria-checked={kind === k} className={`chip ${kind === k ? 'active' : ''}`} onClick={() => setKind(k)}>
            {label}
          </button>
        ))}
      </div>

      {busy && (
        <p className="muted small">
          <Loader2 className="spin" /> Cerco nel listino…
        </p>
      )}
      {offline && <p className="muted small">Il listino non è raggiungibile: controlla la connessione.</p>}
      {!busy && hits && hits.length === 0 && !offline && <p className="muted small">Nessun prodotto trovato. Prova con il nome inglese del set (es. Prismatic Evolutions) o con il tipo (Elite Trainer Box).</p>}
      {!q && <p className="muted small">Scrivi il nome del set in italiano o in inglese: trovi buste, box, display, tin e blister con il prezzo di Cardmarket.</p>}

      {hits && hits.length > 0 && (
        <div className="lp sealed-list">
          {hits.map((h, i) => (
            <button key={h.row[0]} className="lp-row" style={idx(Math.min(i, 12))} onClick={() => setPick(h)}>
              <SealedTile cat={h.row[2]} />
              <span className="lp-t">
                <b>{h.row[1]}</b>
                <small>{[h.setName, catLabel(h.row[2])].filter(Boolean).join(' · ')}</small>
              </span>
              <b className="num gold-text">{h.price != null ? euro(h.price) : '—'}</b>
            </button>
          ))}
        </div>
      )}

      {pick && <AddSealedSheet hit={pick} ean={ean} invest={asInvest} onClose={() => setPick(undefined)} onDone={() => navigate(asInvest ? '/investimenti' : '/sigillati', { replace: true })} />}
      {scan && (
        <BarcodeScanner
          onDetect={(c) => {
            setScan(false)
            setEan(c)
          }}
          onClose={() => setScan(false)}
        />
      )}
    </div>
  )
}

function AddSealedSheet({ hit, ean, invest, onClose, onDone }: { hit: SealedHit; ean?: string; invest: boolean; onClose: () => void; onDone: () => void }) {
  const [n, setN] = useState(1)
  const [paid, setPaid] = useState('')
  const [inv, setInv] = useState(invest)
  const [busy, setBusy] = useState(false)
  const add = async () => {
    setBusy(true)
    const tot = paid.trim() ? num(paid) : undefined
    await saveUnique({
      kind: 'sigillato',
      title: hit.row[1],
      franchise: hit.setName,
      qty: n,
      paid: tot != null && tot >= 0 ? Math.round((tot / n) * 100) / 100 : undefined,
      value: hit.price,
      acquiredAt: today(),
      photos: [],
    }).then(async (key) => {
      await db.uniques.update(key, { cmId: hit.row[0], cmCat: hit.row[2], ean, priceAt: Date.now(), inv: inv ? { at: today() } : undefined })
    })
    if (ean) await learnEan(ean, hit.row[0])
    showToast(`${hit.row[1]} aggiunto`)
    onDone()
  }
  return (
    <Sheet label={hit.row[1]} onClose={onClose}>
      {() => (
        <div className="sealed-add">
          <div className="sealed-add-head">
            <SealedTile cat={hit.row[2]} />
            <div>
              <h2>{hit.row[1]}</h2>
              <p className="muted small">{[hit.setName, catLabel(hit.row[2])].filter(Boolean).join(' · ')}</p>
            </div>
            <b className="num gold-text">{hit.price != null ? euro(hit.price) : '—'}</b>
          </div>
          <div className="inv-kv">
            <span>Quanti</span>
            <span className="stepper">
              <button className="btn ghost icon" onClick={() => setN((x) => Math.max(1, x - 1))} aria-label="Uno in meno">
                <Minus />
              </button>
              <b className="num">{n}</b>
              <button className="btn ghost icon" onClick={() => setN((x) => x + 1)} aria-label="Uno in più">
                <Plus />
              </button>
            </span>
          </div>
          <label className="inv-kv">
            <span>Pagati in tutto (€)</span>
            <input type="number" inputMode="decimal" step="0.01" min="0" placeholder={hit.price != null ? String(Math.round(hit.price * n)) : '0'} value={paid} onChange={(e) => setPaid(e.target.value)} />
          </label>
          <div className="inv-toggle">
            <span>È un investimento</span>
            <button className="sw" role="switch" aria-checked={inv} aria-label="È un investimento" onClick={() => setInv((x) => !x)} />
          </div>
          <p className="muted small">Il prezzo si aggiorna ogni notte dal listino Cardmarket.{ean ? ' Il codice a barre resta collegato a questo prodotto.' : ' Se inquadri il codice a barre, la prossima volta basta quello.'}</p>
          <button className="btn" onClick={add} disabled={busy}>
            {busy ? <Loader2 className="spin" /> : <Plus />} Aggiungi alla collezione
          </button>
        </div>
      )}
    </Sheet>
  )
}
