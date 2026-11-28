import type { CardRec, SetRec } from '../db'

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
    links.push({
      label: 'Cardmarket',
      url: `https://www.cardmarket.com/it/${game}/Products/Search?searchString=${encodeURIComponent(card.name)}`,
    })
  }
  links.push({ label: 'eBay', url: `https://www.ebay.it/sch/i.html?_nkw=${q}` })
  links.push({ label: 'eBay venduti', url: `https://www.ebay.it/sch/i.html?_nkw=${q}&LH_Sold=1&LH_Complete=1` })
  links.push({ label: 'Vinted', url: `https://www.vinted.it/catalog?search_text=${q}` })
  return links
}
