import { pairText, PriceText } from '../components/LangPrices'
import { useLiveQuery } from 'dexie-react-hooks'
import { Check, ClipboardCopy, ImageDown, Loader2 } from 'lucide-react'
import { MAX_SHARE, shareAsImages } from '../lib/shareImage'
import { showToast } from '../lib/toast'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { deckLocks } from '../lib/myDecks'
import { db, type CardRec, type OwnedRec, type SetRec } from '../db'
import { CardImage } from '../components/CardImage'
import { CardSheet } from '../components/CardSheet'
import { idx, setUrl } from '../components/common'
import { WishlistView } from '../components/WishlistView'
import { euro, priceFor } from '../lib/value'
import { PageHead } from '../components/SectionNav'
import { TrustDot } from '../components/PriceTrust'

interface Group {
  set: SetRec
  items: { card: CardRec; owned?: OwnedRec; extra: number }[]
}

type Tab = 'mancanti' | 'doppie' | 'desideri'

/** Liste: mancolista, doppie e desideri */
export function Lists() {
  const [params] = useSearchParams()
  const p = params.get('tab')
  const tab: Tab = p === 'doppie' || p === 'desideri' ? p : 'mancanti'
  return (
    <div className="page-pad">
      <PageHead
        section="scambi"
        title={tab === 'desideri' ? 'Desideri' : tab === 'doppie' ? 'Doppie' : 'Mancolista'}
        meta={tab === 'desideri' ? 'le carte che vuoi, al tuo prezzo' : tab === 'doppie' ? 'le copie in più, da scambiare o vendere' : 'le carte che mancano nei set che hai iniziato'}
      />
      {tab === 'desideri' ? <WishlistView /> : <SetLists tab={tab} key={tab} />}
    </div>
  )
}

/** Mancolista (carte che ti mancano nei set iniziati) e doppie (da scambiare o vendere) */
function SetLists({ tab }: { tab: 'mancanti' | 'doppie' }) {
  const [open, setOpen] = useState<string>()
  const [copied, setCopied] = useState(false)

  const groups = useLiveQuery(async () => {
    const locks = tab === 'doppie' ? await deckLocks() : new Map<string, number>()
    // nelle doppie le copie dei mazzi montati non contano
    const owned = (await db.owned.toArray()).map((o) => (locks.has(o.cardKey) ? { ...o, total: o.total - Math.max(0, locks.get(o.cardKey)! - 1) } : o))
    const ownedMap = new Map(owned.map((o) => [o.cardKey, o]))
    const setKeys = [...new Set(owned.filter((o) => o.total > 0).map((o) => o.setKey))]
    const sets = (await db.sets.bulkGet(setKeys)).filter(Boolean) as SetRec[]
    const out: Group[] = []
    for (const set of sets.sort((a, b) => a.name.localeCompare(b.name))) {
      const cards = await db.cards.where('setKey').equals(set.key).sortBy('idx')
      const items =
        tab === 'mancanti'
          ? cards.filter((c) => !(ownedMap.get(c.key)?.total ?? 0)).map((c) => ({ card: c, extra: 1 }))
          : cards
              .filter((c) => (ownedMap.get(c.key)?.total ?? 0) > 1)
              .map((c) => ({ card: c, owned: ownedMap.get(c.key), extra: ownedMap.get(c.key)!.total - 1 }))
      if (items.length) out.push({ set, items })
    }
    return out
  }, [tab])

  // nelle doppie contano solo quelle scambiabili (le altre le tieni tu)
  const offered = (g: Group) => (tab === 'doppie' ? g.items.filter((i) => !i.owned?.keep) : g.items)
  const kept = tab === 'doppie' ? (groups?.reduce((a, g) => a + g.items.filter((i) => i.owned?.keep).length, 0) ?? 0) : 0
  const totalCount = groups?.reduce((a, g) => a + offered(g).reduce((b, i) => b + i.extra, 0), 0) ?? 0
  const totalValue = groups?.reduce((a, g) => a + offered(g).reduce((b, i) => b + i.extra * (priceFor(i.card) ?? 0), 0), 0) ?? 0

  const [sharing, setSharing] = useState(false)
  const shareImg = async () => {
    if (!groups?.length) return
    setSharing(true)
    const items = groups.flatMap((g) =>
      offered(g).map((i) => ({
        card: i.card,
        line1: `${i.card.num} ${i.card.name}`,
        line2: [g.set.code ?? g.set.name, pairText(i.card) ?? ''].filter(Boolean).join(' · '),
        badge: tab === 'doppie' && i.extra > 1 ? `×${i.extra}` : undefined,
      })),
    )
    const title = tab === 'mancanti' ? 'Cerco queste carte' : 'Doppie: scambio o vendo'
    if (!items.length) {
      setSharing(false)
      return showToast('Nessuna carta scambiabile')
    }
    const sets = groups.filter((g) => offered(g).length).map((g) => g.set.name).join(', ')
    try {
      const r = await shareAsImages(title, sets, items)
      if (r.truncated) showToast(`Nell'immagine ci sono le prime ${MAX_SHARE} carte`)
      else if (!r.shared && r.count) showToast(r.count === 1 ? 'Immagine scaricata' : `${r.count} immagini scaricate`)
    } catch {
      showToast('Non riesco a creare l’immagine', { tone: 'error' })
    }
    setSharing(false)
  }

  const copy = async () => {
    if (!groups) return
    const title = tab === 'mancanti' ? 'CERCO' : 'HO DOPPIE (scambio/vendo)'
    const text =
      `${title}\n\n` +
      groups
        .filter((g) => offered(g).length)
        .map(
          (g) =>
            `${g.set.name}${g.set.code ? ` (${g.set.code})` : ''}\n` +
            offered(g).map((i) => `  ${i.card.num} ${i.card.name}${i.extra > 1 ? ` ×${i.extra}` : ''}`).join('\n'),
        )
        .join('\n\n')
    await navigator.clipboard.writeText(text)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <>

      <div className="list-summary">
        <div>
          <div className="eyebrow">{tab === 'mancanti' ? 'Carte mancanti' : 'Copie in più'}</div>
          <div className="num">{totalCount.toLocaleString('it-IT')}</div>
          <div className="muted small sp" style={{ marginTop: 4 }}>
            {tab === 'mancanti' ? 'Costo stimato' : 'Valore'} <span className="num">{euro(totalValue)}</span>
            {tab === 'mancanti' ? ' (solo carte con prezzo noto)' : ''}
          </div>
        </div>
        <div className="row gap">
          <button className="btn ghost small" onClick={shareImg} disabled={!groups?.length || sharing}>
            {sharing ? <Loader2 className="spin" /> : <ImageDown />}
            Immagine
          </button>
          {tab === 'doppie' && (
            <Link to="/vendi" className="btn ghost small">
              Vendi
            </Link>
          )}
          <button className="btn small" onClick={copy} disabled={!groups?.length}>
            {copied ? <Check /> : <ClipboardCopy />}
            {copied ? 'Copiata' : 'Copia lista'}
          </button>
        </div>
      </div>
      <p className="muted small">
        {tab === 'mancanti'
          ? 'Solo i set in cui hai almeno una carta. Copia la lista e incollala su Vinted, Kyub o nelle chat di scambio.'
          : `Le copie oltre la prima di ogni carta. Togli "scambiabile" a quelle che vuoi tenere: non finiscono nella lista né nell'immagine.${kept ? ` Ne tieni ${kept}.` : ''}`}
      </p>

      {groups?.length === 0 && (
        <div className="empty-state">
          <p>{tab === 'mancanti' ? 'Non hai ancora iniziato nessun set.' : 'Nessuna carta doppia, per ora.'}</p>
        </div>
      )}

      {groups?.map((g) => (
        <section key={g.set.key} className="section">
          <div className="section-head">
            <Link to={setUrl(g.set.key)}>
              <h3>{g.set.name}</h3>
            </Link>
            <span className="muted small num">{offered(g).reduce((a, i) => a + i.extra, 0)}</span>
          </div>
          <div className="mini-grid">
            {g.items.map((it, i) => (
              <div key={it.card.key} className={`mini-wrap ${it.owned?.keep ? 'kept' : ''}`} style={idx(i)}>
                <button className={`mini-card ${tab === 'mancanti' ? 'missing' : ''}`} onClick={() => setOpen(it.card.key)}>
                  <CardImage card={it.card} />
                  {tab === 'doppie' && <span className="badge">+{it.extra}</span>}
                  <span className="mini-label num">
                    {it.card.num}
                    <span className="sp"> · <PriceText card={it.card} /></span>
                    <TrustDot card={it.card} />
                  </span>
                </button>
                {tab === 'doppie' && it.owned && (
                  <button
                    className="trade-switch"
                    role="switch"
                    aria-checked={!it.owned.keep}
                    aria-label={`${it.card.name}: scambiabile`}
                    onClick={() => db.owned.update(it.card.key, { keep: !it.owned!.keep || undefined, updatedAt: Date.now() })}
                  >
                    <span className="trade-switch-track" aria-hidden="true" />
                    {it.owned.keep ? 'La tengo' : 'Scambiabile'}
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>
      ))}

      {open && <CardSheet cardKey={open} onClose={() => setOpen(undefined)} />}
    </>
  )
}
