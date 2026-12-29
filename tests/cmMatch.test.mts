// Abbinamento di tutto il set con i prodotti Cardmarket (casi veri, listino di dicembre 2026)
import assert from 'node:assert/strict'
import { assign, matchSet, type MatchCard } from '../src/lib/cmMatchCore.ts'
import { baseName, productMatch, type CmRow } from '../src/lib/cmCore.ts'

const row = (id: number, name: string, p: number): CmRow => [id, name, p, p, p, p, null, null, null, null, null, null, null, null]
assert.deepEqual(assign([[4, 1, 3], [2, 0, 5], [3, 2, 2]]), [1, 0, 2])

// Skyridge: TCGdex scambia la Ledian normale e quella olografica (H14)
const rows = [row(1, 'Ledian [Pollen Shield | Swift]', 135.56), row(2, 'Ledian [Pollen Shield | Swift]', 8.7), row(3, 'Xatu [Synchronicity | Warp Hole]', 1.37)]
const led: MatchCard[] = [
  { id: 'ecard3-15', name: 'Ledian', attacks: ['Pollen Shield', 'Swift'], num: '15', cm: 1, eur: 22 },
  { id: 'ecard3-H14', name: 'Ledian', attacks: ['Pollen Shield', 'Swift'], num: 'H14', cm: 2, eur: 206 },
]
assert.deepEqual(matchSet(led, rows), { 'ecard3-15': 2, 'ecard3-H14': 1 })
// Skyridge: Jolteon scambiato da TCGdex e senza prezzo americano per l'olografica (prodotti controllati su Cardmarket il 29/12/2026)
const jr = [row(275239, 'Jolteon [Self-healing | Thundershock | Thunderspark]', 411.32), row(275271, 'Jolteon [Self-healing | Thundershock | Thunderspark]', 22.98)]
const jol: MatchCard[] = [
  { id: 'ecard3-13', name: 'Jolteon', attacks: ['Thundershock', 'Thunderspark', 'Self-healing'], num: '13', cm: 275239, eur: 52 },
  { id: 'ecard3-H12', name: 'Jolteon', attacks: ['Thundershock', 'Thunderspark', 'Self-healing'], num: 'H12', cm: 275271 },
]
assert.deepEqual(matchSet(jol, jr), { 'ecard3-13': 275271, 'ecard3-H12': 275239 })
// una carta diversa con lo stesso nome (Kingdra 148, di cristallo) può valere più dell'olografica: non si scambia
const kr = [row(1, 'Kingdra [Aqua Pump]', 144), row(2, 'Kingdra [Crystal Blast]', 459)]
assert.deepEqual(matchSet([{ id: 'h', name: 'Kingdra', attacks: ['Aqua Pump'], num: 'H14', cm: 1 }, { id: 'n', name: 'Kingdra', attacks: ['Crystal Blast'], num: '148', cm: 2 }], kr), { h: 1, n: 2 })
// un collegamento buono non si tocca per piccole differenze di prezzo
const wal = [row(10, 'Wallace', 9.91), row(11, 'Wallace', 5.82)]
assert.deepEqual(matchSet([{ id: 'a', name: 'Wallace', num: '1', cm: 10, eur: 5.4 }, { id: 'b', name: 'Wallace', num: '2', cm: 11, eur: 9 }], wal), { a: 10, b: 11 })
// due carte sullo stesso prodotto: una sola lo tiene, l'altra trova il suo
const lys = [row(20, 'Lysandre', 0.51), row(21, 'Lysandre', 30)]
assert.deepEqual(matchSet([{ id: 'a', name: 'Lysandre', num: '90', cm: 20, eur: 0.4 }, { id: 'b', name: 'Lysandre', num: '104', cm: 20, eur: 28 }], lys), { a: 20, b: 21 })
// nessun prodotto con quel nome: 0, non un prodotto a caso
assert.deepEqual(matchSet([{ id: 'a', name: 'Pikachu', num: '1', eur: 3 }], lys), { a: 0 })
// nomi speciali
assert.equal(baseName('Gallade [4] LV.X [Blade Storm | Aimed Cut]'), baseName('Gallade E4 LV.X'))
assert.equal(productMatch({ name: 'Mewtwo Star', attacks: ['Energy Absorption', 'Psychic Star'] }, 'Mewtwo Gold Star [Energy Absorption | Psychic Star]'), 3)
assert.ok(productMatch({ name: 'Ho-Oh LEGEND', attacks: ['Bright Wing'] }, 'Ho-Oh LEGEND [Top]') >= 2)
assert.equal(productMatch({ name: 'Leafeon', attacks: ['Bind Down', 'Leaf Guard'] }, 'Leafeon Lv.42 [Bind Down | Leaf Guard]'), 3)
console.log('OK abbinamento set per set')
