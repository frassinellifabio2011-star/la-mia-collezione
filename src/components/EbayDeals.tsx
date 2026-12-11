// "Affari su eBay" nella pagina Desideri: annunci delle carte che cerchi sotto il tuo prezzo.
// Li trova GitHub ogni 3 ore (scripts/ebay-deals.mjs); qui si mostrano e si aprono su eBay.
import { ExternalLink, Gavel, ImageOff, Radar } from 'lucide-react'
import { useState } from 'react'
import { useEbayDeals, type EbayDeal } from '../lib/alerts'
import { euro, timeAgo } from '../lib/value'
import { idx } from './common'

const COND: Record<string, string> = {
  New: 'Nuova',
  'Brand New': 'Nuova',
  Used: 'Usata',
  'Pre-owned': 'Usata',
  Ungraded: 'Non gradata',
}
const GRADE: Record<string, string> = { NM: 'quasi nuova (NM)', EX: 'un po’ rovinata (EX)', GD: 'rovinata (GD)', PO: 'molto rovinata (PO)' }
const LANG: Record<string, string> = { it: 'in italiano', en: 'in inglese', pt: 'in portoghese', fr: 'in francese', de: 'in tedesco', es: 'in spagnolo' }
const COUNTRY: Record<string, string> = { IT: 'Italia', DE: 'Germania', FR: 'Francia', ES: 'Spagna', NL: 'Paesi Bassi', BE: 'Belgio', AT: 'Austria', GB: 'Regno Unito', US: 'Stati Uniti', JP: 'Giappone' }

function endsIn(iso?: string | null) {
  if (!iso) return ''
  const h = (new Date(iso).getTime() - Date.now()) / 3600000
  if (h <= 0) return 'asta finita'
  return h < 1 ? 'asta, finisce tra meno di un’ora' : h < 48 ? `asta, finisce tra ${Math.round(h)} h` : `asta, finisce tra ${Math.round(h / 24)} giorni`
}

function DealRow({ d, i }: { d: EbayDeal; i: number }) {
  const [broken, setBroken] = useState(false)
  const saving = Math.round((1 - d.tot / (d.why === 't' ? d.lim : (d.mkt ?? d.lim / 0.75))) * 100)
  const meta = [
    d.auction ? endsIn(d.ends) : '',
    GRADE[d.grade ?? ''] ?? COND[d.cond ?? ''] ?? d.cond,
    LANG[d.lang ?? ''],
    d.from && d.from !== 'IT' ? `da ${COUNTRY[d.from] ?? d.from}` : '',
    d.seller?.fb != null ? `venditore ${d.seller.fb.toLocaleString('it-IT')}%` : '',
  ].filter(Boolean)
  return (
    <a className="deal-row" href={d.url} target="_blank" rel="noopener noreferrer" style={idx(i)}>
      {d.img && !broken ? <img className="deal-img" src={d.img} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)} /> : <span className="deal-img none"><ImageOff /></span>}
      <span className="deal-info">
        <span className="deal-card">{d.name}</span>
        <span className="deal-title">{d.title}</span>
        <span className="deal-meta muted small">
          {d.auction && <Gavel />}
          {meta.join(' · ')}
        </span>
      </span>
      <span className="deal-prices">
        <span className="num deal-tot">{euro(d.tot)}</span>
        <span className="small muted num">{d.ship > 0 ? `${euro(d.ship)} sped.` : 'sped. gratis'}</span>
        {saving > 0 && (
          <span className="deal-save small" title={d.why === 't' ? 'Rispetto al tuo prezzo massimo' : 'Rispetto al prezzo di mercato'}>
            −{saving}% <span className="muted">{d.why === 't' ? 'obiettivo' : 'mercato'}</span>
          </span>
        )}
        <ExternalLink className="deal-go" aria-hidden="true" />
      </span>
    </a>
  )
}

export function EbayDeals() {
  const st = useEbayDeals()
  const [all, setAll] = useState(false)
  if (!st?.active) return null
  const list = all ? st.list : st.list.slice(0, 6)
  return (
    <section className="ebay-deals" aria-label="Affari su eBay">
      <div className="deals-head">
        <div>
          <div className="eyebrow">Affari su eBay</div>
          <div className="muted small">
            {st.list.length ? `${st.list.length === 1 ? '1 annuncio conveniente' : `${st.list.length} annunci convenienti`}, spedizione compresa` : 'Nessun annuncio conveniente, per ora'}
          </div>
        </div>
        <span className="deals-radar" title={`Ultimo controllo ${timeAgo(st.at)}`}>
          <Radar />
          <span className="small">{timeAgo(st.at)}</span>
        </span>
      </div>
      {list.length > 0 && (
        <div className="deal-list">
          {list.map((d, i) => (
            <DealRow key={d.id} d={d} i={i} />
          ))}
        </div>
      )}
      {st.list.length > 6 && (
        <button className="btn ghost small deals-more" onClick={() => setAll((v) => !v)}>
          {all ? 'Mostra meno' : `Mostra tutti (${st.list.length})`}
        </button>
      )}
      <p className="muted small deals-note">Controllo ogni 3 ore. Prima di comprare guarda foto, condizioni e venditore: l’app riconosce la carta dal titolo, non dalle foto.</p>
    </section>
  )
}
