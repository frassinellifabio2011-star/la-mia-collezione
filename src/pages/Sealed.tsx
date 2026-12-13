// Prodotti sigillati: l'elenco (/sigillati) e l'aggiunta dal listino Cardmarket (/sigillati/nuovo).
// Si salvano nella tabella dei pezzi unici (tipo "sigillato"), ma hanno una pagina tutta loro.
import { useLiveQuery } from 'dexie-react-hooks'
import { Heart, Loader2, Minus, Package, Plus, ScanBarcode, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { ReprintBanner } from '../components/SealedHistory'
import { useReprint } from '../lib/useReprint'
import { shopPrice, wishState, type SealedWish } from '../lib/sealedCore'
import { listExtras } from '../lib/extras'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { BarcodeScanner } from '../components/BarcodeScanner'
import { idx, SearchInput, useCountUp } from '../components/common'
import { PageHead } from '../components/SectionNav'
import { Sheet } from '../components/Sheet'
import { SealedImg, UniqueSheet } from '../components/UniqueSheet'
import { db } from '../db'
import { today } from '../lib/invest'
import { catLabel, getSealedWish, kindOf, loadSealed, removeSealedWish, saveSealedWish, sealedImg, learnEan, refreshSealedValues, SEALED_KINDS, sealedById, sealedByEan, searchSealed, sealedPrice, type SealedHit, type SealedKind } from '../lib/sealed'
import { showToast } from '../lib/toast'
import { saveUnique, uniqueValue } from '../lib/uniques'
import { euro } from '../lib/value'

const num = (s: string) => Number(s.replace(',', '.'))

/** Il riquadro colorato al posto della foto: il colore dice il tipo di prodotto */
export function SealedTile({ cat, small, tcg }: { cat?: string; small?: boolean; tcg?: number }) {
  const src = sealedImg(tcg)
  return (
    <span className={`sealed-tile k-${cat ? kindOf(cat) : 'altro'}${small ? ' small' : ''}${src ? ' has-img' : ''}`} aria-hidden="true">
      {src ? <SealedImg src={src} alt="" /> : <Package />}
    </span>
  )
}

/** Desideri sigillati, sempre aggiornati (record "x:sealwish:") */
function useSealedWishes() {
  return useLiveQuery(async () => (await listExtras<SealedWish>('x:sealwish:')).map((x) => x.v).sort((a, b) => b.at - a.at))
}

export function SealedPage() {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') === 'desideri' ? 'desideri' : 'miei'
  const wishes = useSealedWishes()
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

      <div className="row gap filters" role="radiogroup" aria-label="Cosa vedere">
        <button role="radio" aria-checked={tab === 'miei'} className={`chip ${tab === 'miei' ? 'active' : ''}`} onClick={() => setParams({}, { replace: true })}>
          I miei {pieces || ''}
        </button>
        <button role="radio" aria-checked={tab === 'desideri'} className={`chip ${tab === 'desideri' ? 'active' : ''}`} onClick={() => setParams({ tab: 'desideri' }, { replace: true })}>
          Desideri {wishes?.length || ''}
        </button>
      </div>

      {tab === 'desideri' && <SealedWishes wishes={wishes} />}

      {tab === 'miei' && list.length > 0 && (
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

      {tab === 'miei' && all?.length === 0 && (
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

      {tab === 'miei' && list.length > 0 && (
        <div className="lp sealed-list">
          {list.map((u, i) => (
            <button key={u.key} className="lp-row" style={idx(Math.min(i, 12))} onClick={() => setOpen(u.key)}>
              <SealedTile cat={u.cmCat} tcg={u.tcgId} />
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
  const asWish = params.get('desiderio') === '1'
  const [q, setQ] = useState(params.get('q') ?? '')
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
      <PageHead section="collezione" title={asWish ? 'Aggiungi un desiderio' : 'Aggiungi sigillato'} meta={asInvest ? 'Investimenti' : 'Sigillati'} />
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
              <SealedTile cat={h.row[2]} tcg={h.row[8]} />
              <span className="lp-t">
                <b>{h.row[1]}</b>
                <small>{[h.setName, catLabel(h.row[2])].filter(Boolean).join(' · ')}</small>
              </span>
              <b className="num gold-text">{h.price != null ? euro(h.price) : '—'}</b>
            </button>
          ))}
        </div>
      )}

      {pick && asWish && <AddWishSheet hit={pick} onClose={() => setPick(undefined)} onDone={() => navigate('/sigillati?tab=desideri', { replace: true })} />}
      {pick && !asWish && <AddSealedSheet hit={pick} ean={ean} invest={asInvest} onClose={() => setPick(undefined)} onDone={() => navigate(asInvest ? '/investimenti' : '/sigillati', { replace: true })} />}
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
      await db.uniques.update(key, { cmId: hit.row[0], cmCat: hit.row[2], cmExp: hit.row[3], tcgId: hit.row[8], tcgSet: hit.row[9], ean, priceAt: Date.now(), inv: inv ? { at: today() } : undefined })
    })
    if (ean) await learnEan(ean, hit.row[0])
    if (await getSealedWish(hit.row[0])) await removeSealedWish(hit.row[0])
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

const STATE_TEXT = (st: ReturnType<typeof wishState>) =>
  st.kind === 'under' ? (st.by > 0 ? `sotto di ${euro(st.by)}` : 'al tuo prezzo') : st.kind === 'shop' ? 'sotto il prezzo di negozio' : st.kind === 'missing' ? `mancano ${euro(st.by)}` : ''

function SealedWishes({ wishes }: { wishes?: SealedWish[] }) {
  const [rows, setRows] = useState<Map<number, number | undefined>>()
  const [open, setOpen] = useState<SealedWish>()
  useEffect(() => {
    loadSealed().then((all) => setRows(new Map((all ?? []).map((r) => [r[0], sealedPrice(r)]))))
  }, [])
  if (!wishes) return null
  const items = wishes.map((w) => ({ w, price: rows?.get(w.id), st: wishState(rows?.get(w.id), w) }))
  const good = items.filter((x) => x.st.kind === 'under' || x.st.kind === 'shop').length
  return (
    <>
      {good > 0 && (
        <div className="sealed-wish-note">
          <b>{good === 1 ? '1 sotto il tuo prezzo oggi.' : `${good} sotto il tuo prezzo oggi.`}</b>
          <span>Se hai attivato gli avvisi, ti arriva una notifica sul telefono la mattina.</span>
        </div>
      )}
      {wishes.length === 0 && (
        <div className="empty-state">
          <Heart className="empty-icon" />
          <h2>Nessun desiderio sigillato</h2>
          <p>Scegli un prodotto e il prezzo a cui lo compreresti: quando ci scende, te lo dico.</p>
        </div>
      )}
      {items.length > 0 && (
        <div className="lp sealed-list">
          {items.map(({ w, price, st }, i) => (
            <button key={w.id} className="lp-row" style={idx(Math.min(i, 12))} onClick={() => setOpen(w)}>
              <SealedTile cat={w.cat} tcg={w.tcg} />
              <span className="lp-t">
                <b>{w.name}</b>
                <small>{[catLabel(w.cat), w.target != null ? `obiettivo ${euro(w.target)}` : w.shop != null ? `negozio ${euro(w.shop)}` : ''].filter(Boolean).join(' · ')}</small>
              </span>
              <span className="sealed-wish-price">
                <b className="num gold-text">{price != null ? euro(price) : '—'}</b>
                <small className={st.kind === 'under' || st.kind === 'shop' ? 'up' : 'muted'}>{STATE_TEXT(st)}</small>
              </span>
            </button>
          ))}
        </div>
      )}
      <Link to="/sigillati/nuovo?desiderio=1" className="btn ghost sealed-wish-add">
        <Plus />
        Aggiungi un desiderio
      </Link>
      {open && <EditWishSheet w={open} price={rows?.get(open.id)} onClose={() => setOpen(undefined)} />}
    </>
  )
}

/** Campi comuni: obiettivo e prezzo di negozio */
function WishFields({ name, price, target, setTarget, useShop, setUseShop, shop, setShop, exp, setName }: { name: string; price?: number; target: string; setTarget: (v: string) => void; useShop: boolean; setUseShop: (v: boolean) => void; shop: string; setShop: (v: string) => void; exp?: number; setName?: string }) {
  const reprint = useReprint(exp)
  return (
    <>
      <label className="inv-kv">
        <span>Avvisami sotto (€)</span>
        <input type="number" inputMode="decimal" step="0.01" min="0" placeholder={price != null ? String(Math.floor(price * 0.9)) : '0'} value={target} onChange={(e) => setTarget(e.target.value)} />
      </label>
      <div className="inv-toggle">
        <span>Avvisami anche sotto il prezzo di negozio</span>
        <button className="sw" role="switch" aria-checked={useShop} aria-label="Avvisami anche sotto il prezzo di negozio" onClick={() => setUseShop(!useShop)} />
      </div>
      {useShop && (
        <label className="inv-kv">
          <span>Prezzo di negozio (€)</span>
          <input type="number" inputMode="decimal" step="0.01" min="0" value={shop} onChange={(e) => setShop(e.target.value)} />
        </label>
      )}
      <p className="muted small">
        {shopPrice(name) != null ? `Prezzo di negozio indicativo: ${euro(shopPrice(name))}. Puoi cambiarlo se nel tuo negozio costa diverso.` : 'Per questo prodotto non conosco un prezzo di negozio: scrivilo tu se vuoi l\'avviso.'}
      </p>
      {reprint && <ReprintBanner r={reprint} set={setName} />}
    </>
  )
}

function AddWishSheet({ hit, onClose, onDone }: { hit: SealedHit; onClose: () => void; onDone: () => void }) {
  const name = hit.row[1]
  const [target, setTarget] = useState('')
  const [useShop, setUseShop] = useState(shopPrice(name) != null)
  const [shop, setShop] = useState(String(shopPrice(name) ?? ''))
  useEffect(() => {
    getSealedWish(hit.row[0]).then((w) => {
      if (!w) return
      if (w.target != null) setTarget(String(w.target))
      setUseShop(w.shop != null)
      if (w.shop != null) setShop(String(w.shop))
    })
  }, [hit.row])
  const add = async () => {
    const t = target.trim() ? num(target) : undefined
    const sp = useShop && shop.trim() ? num(shop) : undefined
    await saveSealedWish({ id: hit.row[0], name, cat: hit.row[2], exp: hit.row[3], setName: hit.setName, tcg: hit.row[8], target: t != null && t > 0 ? t : undefined, shop: sp != null && sp > 0 ? sp : undefined, at: Date.now() })
    showToast(`${name} nei desideri`)
    onDone()
  }
  return (
    <Sheet label={name} onClose={onClose}>
      {() => (
        <div className="sealed-add">
          <div className="sealed-add-head">
            <SealedTile cat={hit.row[2]} tcg={hit.row[8]} />
            <div>
              <h2>{name}</h2>
              <p className="muted small">{hit.price != null ? `oggi ${euro(hit.price)} su Cardmarket` : 'senza prezzo oggi'}</p>
            </div>
          </div>
          <WishFields name={name} price={hit.price} target={target} setTarget={setTarget} useShop={useShop} setUseShop={setUseShop} shop={shop} setShop={setShop} exp={hit.row[3]} setName={hit.setName} />
          <button className="btn" onClick={add}>
            <Heart /> Aggiungi ai desideri
          </button>
        </div>
      )}
    </Sheet>
  )
}

function EditWishSheet({ w, price, onClose }: { w: SealedWish; price?: number; onClose: () => void }) {
  const [target, setTarget] = useState(w.target != null ? String(w.target) : '')
  const [useShop, setUseShop] = useState(w.shop != null)
  const [shop, setShop] = useState(String(w.shop ?? shopPrice(w.name) ?? ''))
  const navigate = useNavigate()
  const save = async (close: () => void) => {
    const t = target.trim() ? num(target) : undefined
    const sp = useShop && shop.trim() ? num(shop) : undefined
    await saveSealedWish({ ...w, target: t != null && t > 0 ? t : undefined, shop: sp != null && sp > 0 ? sp : undefined })
    showToast('Desiderio aggiornato')
    close()
  }
  return (
    <Sheet label={w.name} onClose={onClose}>
      {(close) => (
        <div className="sealed-add">
          <div className="sealed-add-head">
            <SealedTile cat={w.cat} tcg={w.tcg} />
            <div>
              <h2>{w.name}</h2>
              <p className="muted small">{price != null ? `oggi ${euro(price)} su Cardmarket` : 'senza prezzo oggi'}</p>
            </div>
          </div>
          <WishFields name={w.name} price={price} target={target} setTarget={setTarget} useShop={useShop} setUseShop={setUseShop} shop={shop} setShop={setShop} exp={w.exp} setName={w.setName} />
          <button className="btn" onClick={() => save(close)}>
            Salva
          </button>
          <div className="row gap">
            <button className="btn ghost small" onClick={() => navigate(`/sigillati/nuovo?q=${encodeURIComponent(w.name)}`)}>
              <Plus /> L’ho comprato
            </button>
            <button
              className="btn danger small"
              onClick={async () => {
                await removeSealedWish(w.id)
                showToast('Tolto dai desideri')
                close()
              }}
            >
              <Trash2 /> Togli
            </button>
          </div>
        </div>
      )}
    </Sheet>
  )
}
