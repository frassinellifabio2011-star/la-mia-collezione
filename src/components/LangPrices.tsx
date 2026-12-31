// I due prezzi delle carte occidentali: italiano (stimato) e inglese. Magic, giapponesi e prezzi scritti da te ne hanno uno solo.
import { Check, ExternalLink } from 'lucide-react'
import { setMeta, type CardRec, type OwnedRec, type SetRec, type Variant } from '../db'
import { newLotId, saveLot } from '../lib/catalog'
import { CARD_LANGS, LANG_LABEL, maybeNoIt, type CardLang } from '../lib/langPriceCore'
import { langLink } from '../lib/links'
import { haptic, showToast } from '../lib/toast'
import { euro, fitVariant, fromUs, mainLang, mainOf, pairOf, priceFor, saveMainLang, seenPrice, variantsOf } from '../lib/value'
import { useState } from 'react'
import { dayLabel } from './SeenPrice'

interface P {
  card: CardRec
  variant?: Variant
  raw?: number // un prezzo del listino da usare al posto di quello della versione (stampe speciali)
}

/** «IT 12,00 € · EN 18,00 €», con in evidenza la tua lingua principale */
export function PriceText({ card, variant, raw }: P) {
  const pair = raw != null ? pairOf(card, variant, raw) : pairOf(card, variant)
  if (!pair) return <>{euro(raw ?? priceFor(card, variant))}</>
  const main = mainOf(card)
  return (
    <span className="lang-pair">
      {CARD_LANGS.map((l) => (
        <span key={l} className={l === main ? 'on' : ''} title={l === 'IT' ? 'Prezzo italiano, stimato' : 'Prezzo inglese'}>
          <abbr aria-label={LANG_LABEL[l]}>{l}</abbr> {euro(pair[l])}
        </span>
      ))}
    </span>
  )
}

/** Gli stessi prezzi come testo semplice (messaggi e immagini da condividere); undefined = nessun prezzo */
export function pairText(card: CardRec | undefined, variant?: Variant): string | undefined {
  const pair = pairOf(card, variant)
  if (pair) return CARD_LANGS.map((l) => `${l} ${euro(pair[l])}`).join(' · ')
  const p = priceFor(card, variant)
  return p != null ? euro(p) : undefined
}

/** Scheda carta: quanto costa in italiano e in inglese, e dove cercarla */
export function LangBox({ card, set }: { card: CardRec; set?: SetRec }) {
  const pair = pairOf(card, fitVariant(card, 'normal'))
  if (!pair) return null
  const main = mainOf(card)
  const us = fromUs(card)
  const seen = { IT: seenPrice(card, 'normal', 'IT'), EN: seenPrice(card, 'normal', 'EN') }
  return (
    <section className="lang-box" aria-label="Prezzo italiano e inglese">
      <div className="lang-tiles sp">
        {CARD_LANGS.map((l) => (
          <div key={l} className={l === main ? 'on' : ''}>
            <small>In {LANG_LABEL[l].toLowerCase()}</small>
            <b className="num">{euro(pair[l])}</b>
            {seen[l]?.exact ? (
              <small className="seen-mark">
                <Check aria-hidden="true" />
                visto {dayLabel(seen[l].from.t)}
              </small>
            ) : (
              <small>{seen[l] ? 'stima corretta' : l === 'IT' ? (maybeNoIt(card.apiId) ? 'stima, se esiste' : 'stima') : us ? 'stima Near Mint' : 'prezzo Cardmarket'}</small>
            )}
          </div>
        ))}
      </div>
      {seen.IT || seen.EN ? null : us ? (
        <p className="lang-warn sp">
          <b>Prezzo poco sicuro</b>
          Carta vecchia: il listino mescola copie rovinate e perfette, quindi stimo dal prezzo americano. Guarda gli annunci e dimmi quanto costa davvero.
        </p>
      ) : (
        <p className="muted small sp">L’italiano è il prezzo inglese meno lo sconto medio delle copie italiane. Prima di comprare, confronta gli annunci veri.</p>
      )}
      <div className="lang-links">
        {CARD_LANGS.map((l) => (
          <a key={l} className={`btn ${l === main ? '' : 'ghost'}`} href={langLink(card, set, l)} target="_blank" rel="noreferrer">
            Cerca in {LANG_LABEL[l].toLowerCase()}
            <ExternalLink />
          </a>
        ))}
      </div>
    </section>
  )
}

/** Scheda carta: la lingua delle copie di cui non l'hai ancora segnata */
export function LangMark({ card, owned }: { card: CardRec; owned?: OwnedRec }) {
  if (!pairOf(card, fitVariant(card, 'normal'))) return null
  const free = variantsOf(card, owned)
    .map((v) => ({ v, n: (owned?.qty[v] ?? 0) - (owned?.lots ?? []).filter((l) => l.variant === v).reduce((a, l) => a + l.n, 0) }))
    .filter((x) => x.n > 0)
  const copies = free.reduce((a, x) => a + x.n, 0)
  const mark = async (lang: CardLang) => {
    for (const x of free) await saveLot(card, { id: newLotId(), variant: x.v, n: x.n, lang })
    haptic()
    showToast(`${copies === 1 ? 'Copia segnata' : `${copies} copie segnate`} in ${LANG_LABEL[lang].toLowerCase()}`)
  }
  if (!copies) return null
  return (
    <div className="lang-mark">
      <span className="small">{copies === 1 ? 'In che lingua è la tua copia?' : `In che lingua sono le tue ${copies} copie?`}</span>
      {CARD_LANGS.map((l) => (
        <button key={l} className="chip" onClick={() => mark(l)}>
          {LANG_LABEL[l]}
        </button>
      ))}
    </div>
  )
}

/** Impostazioni: la lingua dei totali e delle copie di cui non hai segnato la lingua */
export function MainLangSection() {
  const [lang, setLang] = useState(mainLang)
  const change = async (l: CardLang) => {
    if (l === lang) return
    setLang(l)
    saveMainLang(l)
    await setMeta('watchV', 0) // alla riapertura gli avvisi ricevono la nuova lingua
    location.reload() // tutti i totali si rifanno con l'altra lingua
  }
  return (
    <div className="cond-off">
      <p className="muted small">
        Le copie Pokémon senza lingua valgono come quelle della lingua scelta qui. Vale anche per totali, consigli, obiettivi e avvisi. Magic e carte giapponesi non cambiano.
      </p>
      <div className="lang-set" role="radiogroup" aria-label="Lingua principale">
        {CARD_LANGS.map((l) => (
          <button key={l} role="radio" aria-checked={l === lang} className={`chip ${l === lang ? 'active' : ''}`} onClick={() => change(l)}>
            {LANG_LABEL[l]}
          </button>
        ))}
      </div>
      <p className="muted small">Il prezzo inglese viene da Cardmarket; per le carte fino al 2019 conta anche il prezzo americano delle copie Near Mint. Quello italiano è una stima, calcolata togliendo lo sconto medio delle copie italiane.</p>
    </div>
  )
}
