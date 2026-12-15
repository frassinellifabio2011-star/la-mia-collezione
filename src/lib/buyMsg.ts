// «comprato Charizard 199 a 25€ in fiera»: capisce gli acquisti scritti al bot di Telegram.
// Niente import: si prova da solo (tests/buyMsg.test.mts) e viene copiato nel bot (scripts/bot-core.mjs).

export type BuyWhere = 'fiera' | 'negozio' | 'cardmarket' | 'online' | 'scambio'
export interface BuyMsg {
  q: string // nome e numero della carta (vuoto se c'è la foto)
  p?: number // pagato in tutto (€)
  n: number // copie
  w?: BuyWhere
}

const VERB = /^(?:ho\s+)?(?:appena\s+)?(?:comprat[oaie]|acquistat[oaie]|pres[oaie])(?=\s|$|[:,])[:,]?\s*/i
const WHERE: [RegExp, BuyWhere][] = [
  [/(?:\b(?:su|da)\s+)?\bcard\s?market\b/i, 'cardmarket'],
  [/(?:\b(?:in|alla|a una|ad una)\s+)?\bfiera\b/i, 'fiera'],
  [/(?:\b(?:in|al|dal)\s+)?\bnegozio\b/i, 'negozio'],
  [/(?:\b(?:su|da)\s+)?\b(?:ebay|vinted|subito|online|internet)\b/i, 'online'],
  [/(?:\b(?:in|con uno|con)\s+)?\bscambio\b/i, 'scambio'],
]
const NUM = String.raw`(\d+(?:[.,]\d{1,2})?)`

/** Il messaggio comincia come un acquisto? */
export const isBuy = (text: string) => VERB.test(text.trim())

/** undefined = non è un acquisto. Con la foto basta la didascalia («25€ fiera»): il verbo non serve */
export function parseBuy(text: string, photo = false): BuyMsg | undefined {
  let t = text.trim().replace(/\s+/g, ' ')
  const verb = VERB.test(t)
  if (!verb && !photo) return undefined
  t = t.replace(VERB, '')
  const out: BuyMsg = { q: '', n: 1 }
  for (const [re, w] of WHERE)
    if (re.test(t)) {
      out.w = w
      t = t.replace(re, ' ')
      break
    }
  // prezzo: con € o «euro», oppure dopo «a / per / pagata», oppure con i centesimi. Un numero nudo è il numero della carta
  const price =
    new RegExp(String.raw`(?:\b(?:a|per|pagat[oaie])\s+)?(?:${NUM}\s*(?:€|euro\b|eur\b)|€\s*${NUM})`, 'i').exec(t) ??
    new RegExp(String.raw`\b(?:a|per|pagat[oaie])\s+${NUM}(?=\s|$)`, 'i').exec(t) ??
    /(?:^|\s)(\d+[.,]\d{1,2})(?=\s|$)/.exec(t)
  if (price) {
    out.p = Math.round(Number((price[1] ?? price[2]).replace(',', '.')) * 100) / 100
    t = t.replace(price[0], ' ')
  }
  // copie: «2x», «x2», «2 copie», oppure il numero subito all'inizio («2 Pikachu»)
  const n = /(?:^|\s)(?:(\d{1,2})\s?x|x\s?(\d{1,2})|(\d{1,2})\s+copie(?:\s+di)?)(?=\s|$)/i.exec(t) ?? (photo ? null : /^\s*(\d{1,2})\s+(?=[a-zà-ù])/i.exec(t))
  if (n) {
    out.n = Math.max(1, Number(n[1] ?? n[2] ?? n[3]))
    t = t.replace(n[0], ' ')
  }
  out.q = t
    .replace(/[,;:]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(?:(?:un|una|uno|il|lo|la|i|gli|le|di)\s+|un['’]\s*)+/i, '')
    .replace(/(?:\s+(?:a|per|in|su|da|di|pagat[oaie]))+$/i, '')
    .trim()
    .slice(0, 80)
  if (photo && !verb && out.p == null) return undefined // una didascalia qualsiasi
  return out
}
