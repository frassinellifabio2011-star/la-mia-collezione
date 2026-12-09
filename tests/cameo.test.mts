// Cameo: dal foglio dei collezionisti alle carte di TCGdex
import assert from 'node:assert/strict'
// @ts-expect-error modulo JavaScript degli script
import { csvRow, findCard, normSet, parseTab, relatedSets, sameName, setIndex } from '../scripts/cameo-core.mjs'

// campi con virgole tra virgolette
assert.deepEqual(csvRow('1,"Gold, Silver, to a New World...",x'), ['1', 'Gold, Silver, to a New World...', 'x'])

// le celle vuote ripetono Pokémon e nome della carta di sopra
const rows = parseTab(`Ndex,Cameo Pokémon,Card name,Set,#,Notes
43,Oddish,Warp Point,Gym Challenge,126,
,,,Expedition,152,
,,Totodile,Expedition,134,
44,Gloom,Energy Switch,Unseen Forces,84,sticker`)
assert.equal(rows.length, 4)
assert.deepEqual(rows[1], { dex: 43, poke: 'Oddish', card: 'Warp Point', set: 'Expedition', num: '152', note: '' })
assert.equal(rows[3].poke, 'Gloom')

// nomi di espansione: alias e semplificazioni
const sets = [
  { id: 'ecard1', name: 'Expedition Base Set' },
  { id: 'swshp', name: 'SWSH Black Star Promos' },
  { id: 'hgss1', name: 'HeartGold SoulSilver' },
  { id: 'swsh12.5', name: 'Crown Zenith' },
  { id: 'swsh12.5gg', name: 'Crown Zenith Galarian Gallery' },
]
const idx = setIndex(sets)
assert.equal(idx.get(normSet('Expedition')), 'ecard1')
assert.equal(idx.get(normSet('SWSH Promos')), 'swshp')
assert.equal(idx.get(normSet('HeartGold & SoulSilver')), 'hgss1')
assert.deepEqual(relatedSets(sets, 'swsh12.5'), ['swsh12.5gg'])

// numeri: esatto, con prefisso, con zeri; il nome deve tornare
const cards = [
  { id: 'swshp-SWSH137', localId: 'SWSH137', name: 'Light Toxtricity' },
  { id: 'x-001', localId: '001', name: 'Bulbasaur' },
  { id: 'x-GG61', localId: 'GG61', name: "Gardenia's Vigor" },
]
assert.equal(findCard(cards, '137', 'Light Toxtricity')?.id, 'swshp-SWSH137')
assert.equal(findCard(cards, '1', 'Bulbasaur')?.id, 'x-001')
assert.equal(findCard(cards, 'GG61', "Gardenia's Vigor")?.id, 'x-GG61')
assert.equal(findCard(cards, '137', 'Raticate'), undefined, 'nome diverso: meglio non collegarla')
assert.equal(findCard(cards, '-', 'Bulbasaur'), undefined)
assert.ok(sameName('Cincinno', 'Cinccino'), 'refuso del foglio')
assert.ok(sameName('Mew', 'Mew ex'))
assert.ok(!sameName('Antique Helix Fossil', 'Grabber'))

console.log('OK cameo')
