// Prezzo italiano e prezzo inglese di una carta occidentale: conti puri, provati in tests/langPrice.test.mts.
// Il listino gratuito di Cardmarket ha un prezzo solo, senza lingua: lo usiamo come prezzo inglese.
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

/** Sconto medio delle copie italiane a quel prezzo (0,34 = −34%), senza salti tra una fascia e l'altra */
export function itOff(p: number): number {
  if (!(p > GAP[0][0])) return GAP[0][1]
  for (let i = 1; i < GAP.length; i++) {
    const [b, y] = GAP[i]
    if (p > b) continue
    const [a, x] = GAP[i - 1]
    return x + ((y - x) * Math.log(p / a)) / Math.log(b / a)
  }
  return GAP[GAP.length - 1][1]
}

/** Per quanto moltiplicare il prezzo Cardmarket per averlo in quella lingua */
export const langFactor = (p: number, lang: CardLang) => (lang === 'IT' ? 1 - itOff(p) : 1)

/** Il prezzo in quella lingua (mai sotto i 2 centesimi, il minimo di Cardmarket) */
export function langPrice(p: number, lang: CardLang): number {
  if (lang !== 'IT' || !(p > 0)) return p
  return Math.max(Math.min(p, 0.02), Math.round(p * langFactor(p, 'IT') * 100) / 100)
}

/** Carta Pokémon occidentale, dalla chiave ("pokemon:sv03-223"): le giapponesi hanno il loro prezzo */
export const isWestKey = (key: string) => key.startsWith('pokemon:') && !key.startsWith('pokemon:jp-')
