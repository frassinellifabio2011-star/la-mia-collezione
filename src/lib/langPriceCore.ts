// Prezzo italiano e prezzo inglese di una carta occidentale: conti puri, provati in tests/langPrice.test.mts.
// Il listino gratuito di Cardmarket ha un prezzo solo, che mescola lingue e condizioni.
// - Carte dal 2020: le vendite sono quasi tutte Near Mint, il listino va bene come prezzo inglese.
// - Carte vecchie: il listino è pieno di copie rovinate. Misurato il 15/12/2026 su 17.288 carte, rispetto al prezzo
//   americano (copie inglesi Near Mint): set dal 2020 ~100%, 2011–2019 ~80%, fino al 2010 solo ~30%.
//   Lì il prezzo inglese parte da quello americano, ridotto perché in Europa le vecchie costano meno.
// Quello italiano è una STIMA: il prezzo inglese meno lo sconto medio delle copie italiane su Cardmarket
// (studio di tcg-pricetracker.com, 21 ottobre 2026: 1–5 € −34%, 5–20 € −36%, 20–100 € −32%, da 100 € −20%).
// È una media: non può sapere quali carte, una per una, costano meno in inglese.

export type CardLang = 'IT' | 'EN'
export const CARD_LANGS: CardLang[] = ['IT', 'EN']
export const LANG_LABEL: Record<CardLang, string> = { IT: 'Italiano', EN: 'Inglese' }

const GAP: [price: number, off: number][] = [
  [2.2, 0.34],
  [10, 0.36],
  [45, 0.32],
  [150, 0.2],
]

/**
 * Quello che l'app ha imparato dai prezzi visti da te (lib/seenCore.ts):
 * en = di quanto correggere la quota del prezzo americano, per gruppo di carte; it = sconto italiano di una fascia.
 */
export type Group = 'old' | 'mid' | 'ecard' | 'ecardRev' | 'ecardHolo'
export interface Learned {
  en: Partial<Record<Group, number>>
  it: Partial<Record<number, number>> // posizione in GAP → sconto
}
export const NOTHING: Learned = { en: {}, it: {} }
let learned = NOTHING
export const getLearned = () => learned
export const setLearned = (l: Learned) => void (learned = l)
export const IT_BANDS = ['fino a 5 €', '5–20 €', '20–100 €', 'sopra 100 €']
export const bandOf = (p: number) => (p <= 5 ? 0 : p <= 20 ? 1 : p <= 100 ? 2 : 3)
export const baseOff = (band: number) => GAP[band][1]

/** Sconto medio delle copie italiane a quel prezzo (0,34 = −34%), senza salti tra una fascia e l'altra */
export function itOff(p: number, l: Learned = learned): number {
  const off = (i: number) => l.it[i] ?? GAP[i][1]
  if (!(p > GAP[0][0])) return off(0)
  for (let i = 1; i < GAP.length; i++) {
    const [b] = GAP[i]
    const y = off(i)
    if (p > b) continue
    const [a] = GAP[i - 1]
    const x = off(i - 1)
    return x + ((y - x) * Math.log(p / a)) / Math.log(b / a)
  }
  return off(GAP.length - 1)
}

/** Set fino al 2010, dal 2011 al 2019, dal 2020: dalla sigla TCGdex ("dp4-5") */
export function eraOf(id: string): 'old' | 'mid' | 'new' {
  if (/^(base|basep|jumbo|gym|neo|si1|lc|sp-|wp|bog|ecard|ex|np|pop|tk-ex|tk-dp|tk-hs|dp|pl\d|ru1|hgss|col1|miscp)/.test(id)) return 'old'
  if (/^(bw|rc|dv1|tk-bw|xy|tk-xy|g1|dc1|sm|tk-sm|det1|201\d)/.test(id)) return 'mid'
  return 'new'
}
export const US_SHARE = { old: 0.65, mid: 0.8, new: 1 } // prezzo Near Mint inglese in Europa rispetto agli USA (stima)
/** Gruppo di carte che sbagliano allo stesso modo. Expedition, Aquapolis e Skyridge stanno a parte, divise per versione */
export function groupOf(id: string, reverse = false): Group | undefined {
  const m = /^ecard([123])-(H?)(\d+)/.exec(id)
  if (m) {
    if (reverse) return 'ecardRev'
    const n = Number(m[3])
    return m[2] || (m[1] === '1' ? n <= 32 : n > 144) ? 'ecardHolo' : 'ecard' // da 145 in su: le carte di cristallo
  }
  const e = eraOf(id)
  return e === 'new' ? undefined : e
}
const US_WEIGHT = { old: 1, mid: 0.5, new: 0 } // quanto conta rispetto al listino

/**
 * Prezzo di una copia inglese Near Mint.
 * cm = listino Cardmarket, us = prezzo americano in euro della stessa versione, onlyUs = cm è già un prezzo americano
 */
export function enPrice(cm: number, us: number | undefined, id: string, onlyUs = false, reverse = false, l: Learned = learned): number {
  const era = eraOf(id)
  if (!(cm > 0) || era === 'new') return cm
  const share = US_SHARE[era] * (l.en[groupOf(id, reverse)!] ?? 1)
  if (onlyUs) return Math.round(cm * share * 100) / 100
  if (!us || !(us > 0)) return cm
  const target = us * share
  // carte da pochi centesimi: il prezzo americano ha un minimo alto, conta meno
  let w = US_WEIGHT[era] * Math.min(1, us / 2)
  if (cm > target) w /= 2 // il listino è più alto: si sta a metà strada
  return Math.round(Math.exp((1 - w) * Math.log(cm) + w * Math.log(target)) * 100) / 100
}

/** Set che nel catalogo italiano di TCGdex non hanno nemmeno il nome: forse in italiano non sono usciti (non è sicuro) */
const MAYBE_NO_IT = new Set('miscp jumbo base4 gym1 gym2 si1 lc sp bog ex5.5 ex7 pop6 ex16 pop8 pl3 ru1 tk-bw-z tk-bw-e bw11 rc dc1 fut2020 mfb'.split(' '))
export const maybeNoIt = (id: string) => MAYBE_NO_IT.has(id.slice(0, id.lastIndexOf('-')))

/** Per quanto moltiplicare il prezzo inglese per averlo in quella lingua */
export const langFactor = (p: number, lang: CardLang, l: Learned = learned) => (lang === 'IT' ? 1 - itOff(p, l) : 1)

/** Il prezzo in quella lingua (mai sotto i 2 centesimi, il minimo di Cardmarket) */
export function langPrice(p: number, lang: CardLang, l: Learned = learned): number {
  if (lang !== 'IT' || !(p > 0)) return p
  return Math.max(Math.min(p, 0.02), Math.round(p * langFactor(p, 'IT', l) * 100) / 100)
}
/** Al contrario: il prezzo inglese di una copia che in italiano costa così */
export function fromIt(p: number, l: Learned = learned): number {
  let lo = p
  let hi = p * 3
  for (let i = 0; i < 40; i++) {
    const m = (lo + hi) / 2
    if (m * langFactor(m, 'IT', l) < p) lo = m
    else hi = m
  }
  return Math.round(hi * 100) / 100
}

/** Carta Pokémon occidentale, dalla chiave ("pokemon:sv03-223"): le giapponesi hanno il loro prezzo */
export const isWestKey = (key: string) => key.startsWith('pokemon:') && !key.startsWith('pokemon:jp-')
