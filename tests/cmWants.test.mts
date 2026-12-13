// Mancolista per Cardmarket: formato delle righe
import assert from 'node:assert/strict'
import { mergeLines, wantLine } from '../src/lib/cmWantsCore.ts'

assert.equal(wantLine(2, 'Umbreon ex', ['Moon Mirage', 'Onyx']), '2x Umbreon ex Moon Mirage Onyx', 'come nella guida di Cardmarket')
assert.equal(wantLine(1, 'Ultra Ball'), 'Ultra Ball', 'una copia: senza quantità')
assert.equal(wantLine(4, '  Rare   Candy '), '4x Rare Candy')
const m = mergeLines([
  { key: 'a', n: 1, name: 'Ultra Ball', moves: [], sure: true },
  { key: 'b', n: 2, name: 'Ultra Ball', moves: [], sure: true },
  { key: 'c', n: 1, name: 'Umbreon ex', moves: ['Moon Mirage', 'Onyx'], sure: true },
])
assert.deepEqual(m.map((x) => x.text), ['3x Ultra Ball', 'Umbreon ex Moon Mirage Onyx'], 'stesse carte sommate')
console.log('OK mancolista Cardmarket')
