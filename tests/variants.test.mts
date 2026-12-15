// Versioni delle carte: solo quelle che esistono davvero (es. Charizard del set base = solo Holo)
import assert from 'node:assert/strict'
import { fitVariant, priceFor, variantsOf } from '../src/lib/value.ts'
import { fetchPokemonCardDetails, isPocketSetId, printsOf } from '../src/sources/pokemon.ts'
import { ownedValue } from '../src/lib/value.ts'
import { atLang } from '../src/lib/value.ts'
// prezzi senza lingua: qui si provano i conti, la lingua ha la sua prova (langPrice.test.mts)
const priceFor0: typeof priceFor = (...a) => atLang('raw', () => priceFor(...a))
const ownedValue0: typeof ownedValue = (...a) => atLang('raw', () => ownedValue(...a))

const card0 = () => ({ key: 'pokemon:x', game: 'pokemon', setKey: 's', apiId: 'x', num: '4', idx: 0, name: 'X' })
const card = (variants?: string[], prices = {}) => ({ key: 'pokemon:x', game: 'pokemon', setKey: 's', apiId: 'x', num: '4', idx: 0, name: 'X', variants, prices }) as any

// TCGdex finto: risponde come per base1-4 (solo holo) e sv01-010 (normale + reverse)
const fake: Record<string, unknown> = {
  'base1-4': { rarity: 'Rara', variants: { normal: false, reverse: false, holo: true, firstEdition: true }, pricing: { cardmarket: { trend: 372.28, 'trend-holo': 123.63 } } },
  'sv01-010': { rarity: 'Non comune', variants: { normal: true, reverse: true, holo: false }, pricing: { cardmarket: { trend: 0.1, 'trend-holo': 0.3 } } },
  // Dominio Delta: TCGdex collega la Mega Iper Rara allo stesso prodotto Cardmarket della rara doppia
  'me06-084': { rarity: 'Rara doppia', variants: { holo: true }, pricing: { cardmarket: { idProduct: 918912, trend: 2.36 }, tcgplayer: { unit: 'USD', holofoil: { marketPrice: 4.57 } } } },
  'me06-141': { rarity: 'Mega Iper Raro', variants: { holo: true }, pricing: { cardmarket: { idProduct: 918912, trend: 2.38 }, tcgplayer: { unit: 'USD', holofoil: { marketPrice: 210.92 } } } },
  'old-1': { rarity: 'Comune', pricing: { cardmarket: { trend: 1, 'trend-holo': 2 } } },
}
globalThis.fetch = (async (url: string) => {
  const id = decodeURIComponent(url.split('/cards/')[1])
  return { ok: true, json: async () => fake[id] }
}) as any

const zard = { ...card(), apiId: 'base1-4' }
const d1 = await fetchPokemonCardDetails(zard)
assert.deepEqual(d1.variants, ['holo'])
assert.deepEqual(d1.prices, { holo: 372.28 }, 'la holo prende il prezzo base, non quello reverse')
const z = { ...zard, ...d1 }
assert.deepEqual(variantsOf(z), ['holo'])
assert.equal(fitVariant(z, 'reverse'), 'holo')
assert.equal(fitVariant(z, 'normal'), 'holo')
assert.equal(priceFor0(z), 372.28, 'nell\'elenco si vede il prezzo della holo')
// copie già segnate come "Normale": restano visibili finché non vengono spostate
assert.deepEqual(variantsOf(z, { qty: { normal: 1 } } as any), ['normal', 'holo'])
console.log('OK Charizard set base: solo Holo')

const viv = { ...card(), apiId: 'sv01-010' }
const d2 = await fetchPokemonCardDetails(viv)
assert.deepEqual(d2.variants, ['normal', 'reverse'])
assert.deepEqual(d2.prices, { normal: 0.1, reverse: 0.3 })
assert.equal(fitVariant({ ...viv, ...d2 }, 'holo'), 'reverse')
console.log('OK carta moderna: Normale e Reverse')

const old = { ...card(), apiId: 'old-1' }
const d3 = await fetchPokemonCardDetails(old)
assert.deepEqual(d3.variants, [])
assert.deepEqual(variantsOf({ ...old, ...d3 }), ['normal', 'reverse', 'holo'], 'se TCGdex non lo sa, si mostrano tutte')
console.log('OK versioni sconosciute: tutte')
const dr = await fetchPokemonCardDetails({ ...card(), apiId: 'me06-084' }, 0.9)
assert.deepEqual(dr.prices, { holo: 2.36 }, 'la rara doppia tiene il prezzo Cardmarket')
assert.equal(dr.priceSrc, undefined)
const mega = await fetchPokemonCardDetails({ ...card(), apiId: 'me06-141' }, 0.9)
assert.equal(mega.priceSrc, 'tcgplayer')
assert.deepEqual(mega.prices, { holo: 189.83 }, 'la Mega Iper Rara prende il prezzo TCGplayer in €')
assert.equal(mega.market, undefined, 'niente medie Cardmarket sbagliate')
console.log('OK Mega Rayquaza-ex: prezzi diversi per rarità')
for (const id of ['A1', 'A2b', 'P-A', 'B2a']) assert.ok(isPocketSetId(id), id)
for (const id of ['sv03.5', 'base1', 'me06', 'swsh12pt5', '2024sv', 'svp']) assert.ok(!isPocketSetId(id), id)
console.log('OK set di Pokémon TCG Pocket riconosciuti')
// stampe speciali (dati veri di TCGdex)
{
  const zard = printsOf([
    { type: 'Olografica', subtype: 'illimitato', size: 'Standard', pricing: { cardmarket: { trend: 387 } } },
    { type: 'Olografica', subtype: 'senza ombra', size: 'Standard', stamp: ['1a Edizione'], variantId: 'fe', pricing: { cardmarket: { trend: 3096 } } },
    { type: 'Olografica', subtype: 'senza ombra', size: 'Standard', variantId: 'so', pricing: { cardmarket: { trend: 1280 } } },
    { type: 'Olografica', subtype: 'Copyright 1999-2000', size: 'Standard', variantId: 'cr' },
  ])
  assert.deepEqual(zard.map((p) => [p.label, p.tag]), [['1ª edizione · senza ombra', '1ª ed.'], ['Senza ombra', 'senza ombra'], ['Copyright 1999-2000', 'variante']])
  assert.equal(zard[0].base, 'holo')
  const pika = printsOf([
    { type: 'Normale', size: 'Standard' },
    { type: 'Reverse', size: 'Standard' },
    { type: 'Normale', size: 'Standard', stamp: ['pokemon-together'], variantId: 'pt', pricing: { cardmarket: { trend: 57.94 } } },
    { type: 'Normale', size: 'Jumbo', variantId: 'j' },
  ])
  assert.deepEqual(pika.map((p) => p.tag), ['timbro', 'Jumbo'])
  assert.equal(pika[0].label, 'Timbro Pokémon Together')
  // valore: 1 copia normale a 387 € + 1 prima edizione a 3096 €
  const card = { ...card0(), prices: { holo: 387 }, variants: ['holo'], prints: zard } as any
  const owned = { qty: { holo: 1 }, total: 2, prints: { fe: 1 } } as any
  assert.equal(Math.round(ownedValue0(card, owned)), 3483)
  console.log('OK stampe speciali: nomi, etichette e valore')
}
console.log('VERSIONI OK')
