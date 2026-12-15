import type { CardRec, SetRec } from '../db'
import { cmCode } from './cmCore'
import type { CardLang } from './langPriceCore'

export interface MarketLink {
  label: string
  url: string
}

/** Link per cercare la carta sui mercati che usi */
export function marketLinks(card: CardRec, set?: SetRec): MarketLink[] {
  const setLabel = set?.game === 'custom' ? (set.publisher ? `${set.publisher} ${set.name}` : set.name) : set?.name ?? ''
  const q = encodeURIComponent(`${card.name} ${setLabel}`.trim())
  const links: MarketLink[] = []
  if (card.marketUrl) {
    links.push({ label: 'Cardmarket', url: card.marketUrl })
  } else if (card.game !== 'custom') {
    const game = card.game === 'pokemon' ? 'Pokemon' : 'Magic'
    // sigla del set + numero ("MEW199"): Cardmarket apre direttamente la pagina della carta;
    // altrimenti il nome inglese del prodotto, o il nome della carta
    const code = card.game === 'pokemon' ? cmCode(set?.code, card.num, set?.serieId) : undefined
    const q = code ?? card.cmName ?? card.name
    links.push({
      label: 'Cardmarket',
      url: `https://www.cardmarket.com/it/${game}/Products/Search?searchString=${encodeURIComponent(q)}`,
    })
  }
  links.push({ label: 'eBay', url: `https://www.ebay.it/sch/i.html?_nkw=${q}` })
  links.push({ label: 'eBay venduti', url: `https://www.ebay.it/sch/i.html?_nkw=${q}&LH_Sold=1&LH_Complete=1` })
  links.push({ label: 'Vinted', url: `https://www.vinted.it/catalog?search_text=${q}` })
  return links
}

/** Cerca su Cardmarket le copie in italiano (5) o in inglese (1) */
export function langLink(card: CardRec, set: SetRec | undefined, lang: CardLang): string {
  const code = cmCode(set?.code, card.num, set?.serieId)
  const l = `language=${lang === 'IT' ? 5 : 1}`
  return card.cmId && card.priceSrc !== 'tcgplayer'
    ? `https://www.cardmarket.com/it/Pokemon/Products?idProduct=${card.cmId}&${l}`
    : `https://www.cardmarket.com/it/Pokemon/Products/Search?searchString=${encodeURIComponent(code ?? card.cmName ?? card.name)}&${l}`
}
