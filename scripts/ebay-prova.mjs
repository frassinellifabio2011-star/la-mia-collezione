// Prova del filtro degli affari su annunci eBay veri, con carte d'esempio: mostra cosa tiene e cosa scarta.
import { SINGLE_CARDS, buildQuery, rejectItem, rejectReason } from './ebay-match.mjs'

const CARDS = [
  { g: 'pokemon', name: 'Charizard-ex', en: 'Charizard ex', num: '199', tot: 165 },
  { g: 'pokemon', name: 'Umbreon-ex', en: 'Umbreon ex', num: '161', tot: 131 },
  { g: 'pokemon', name: 'Invito di Erika', en: "Erika's Invitation", num: '203', tot: 165 },
  { g: 'pokemon', name: 'Pikachu-ex', en: 'Pikachu ex', num: '238', tot: 191 },
  { g: 'pokemon', name: 'Bulbasaur', en: 'Bulbasaur', num: '166', tot: 165 },
]

export async function proveFilter(id, secret) {
  const tok = await fetch('https://api.ebay.com/identity/v1/oauth2/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: 'Basic ' + Buffer.from(`${id}:${secret}`).toString('base64') },
    body: 'grant_type=client_credentials&scope=' + encodeURIComponent('https://api.ebay.com/oauth/api_scope'),
  })
  if (!tok.ok) return console.log(`eBay non accetta le chiavi (${tok.status})`), 1
  const token = (await tok.json()).access_token
  const search = async (c, extra) => {
    const filter = 'buyingOptions:{FIXED_PRICE|AUCTION},deliveryCountry:IT'
    const r = await fetch(`https://api.ebay.com/buy/browse/v1/item_summary/search?q=${encodeURIComponent(buildQuery(c))}${extra}&filter=${encodeURIComponent(filter)}&sort=price&limit=50`, {
      headers: { Authorization: `Bearer ${token}`, 'X-EBAY-C-MARKETPLACE-ID': 'EBAY_IT', 'X-EBAY-C-ENDUSERCTX': 'contextualLocation=country=IT', 'Accept-Language': 'it-IT' },
    })
    if (!r.ok) throw new Error(`ricerca non riuscita (${r.status})`)
    return (await r.json()).itemSummaries ?? []
  }
  const line = (it, why) => `   ${why ? `NO [${why}]` : 'OK'} ${it.price?.value} ${it.price?.currency} · ${it.title} · ${it.categories?.[0]?.categoryName ?? '?'} · ${it.condition ?? '?'} (${it.conditionId ?? '?'})`
  for (const c of CARDS) {
    const all = await search(c, '')
    const cards = await search(c, `&category_ids=${SINGLE_CARDS}`)
    console.log(`\n=== ${buildQuery(c)}: ${all.length} in tutto eBay, ${cards.length} fra le carte singole`)
    console.log(' Esclusi dalla categoria:')
    for (const it of all.filter((x) => rejectItem(x) && !rejectReason(x.title ?? '', c)).slice(0, 8)) console.log(line(it, rejectItem(it)))
    console.log(' Fra le carte singole:')
    for (const it of cards.slice(0, 25)) console.log(line(it, rejectItem(it) ?? rejectReason(it.title ?? '', c)))
  }
  // che cosa dice eBay su condizioni e lingua nella scheda completa
  for (const c of CARDS) {
    const good = (await search(c, `&category_ids=${SINGLE_CARDS}`)).filter((it) => !rejectItem(it) && !rejectReason(it.title ?? '', c)).slice(0, 5)
    for (const it of good) {
      const r = await fetch(`https://api.ebay.com/buy/browse/v1/item/${encodeURIComponent(it.itemId)}`, {
        headers: { Authorization: `Bearer ${token}`, 'X-EBAY-C-MARKETPLACE-ID': 'EBAY_IT', 'Accept-Language': 'it-IT' },
      })
      const d = r.ok ? await r.json() : {}
      console.log(`SCHEDA ${r.status} ${it.title} | ${JSON.stringify(d.conditionDescriptors)} | ${JSON.stringify((d.localizedAspects ?? []).filter((x) => /lingu|langu|sprach|idiom|condi|zustand/i.test(x.name)).map((x) => [x.name, x.value]))}`)
    }
  }
  return 0
}
