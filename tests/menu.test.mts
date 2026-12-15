// Menu ordinati: cosa sta in alto
import assert from 'node:assert/strict'
import { addUse, topItems, useAt } from '../src/lib/menuCore.ts'

const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g']
const start = ['a', 'b', 'c', 'd']
const M = '2026-12'
const auto = { pins: [], auto: true }
assert.deepEqual(topItems(ids, start, {}, auto, M), start)
// aperta una volta sola: non cambia niente; aperta spesso: entra, e l'ordine resta quello del menu
assert.deepEqual(topItems(ids, start, { f: { m: M, n: 1, p: 0 } }, auto, M), start)
assert.deepEqual(topItems(ids, start, { f: { m: M, n: 5, p: 0 }, a: { m: M, n: 3, p: 0 } }, auto, M), ['a', 'b', 'c', 'f'])
// fissate: sempre in alto, anche mai aperte
assert.deepEqual(topItems(ids, start, { f: { m: M, n: 9, p: 0 } }, { pins: ['g'], auto: true }, M), ['a', 'b', 'f', 'g'])
assert.deepEqual(topItems(ids, start, { f: { m: M, n: 9, p: 0 } }, { pins: ['g', 'b'], auto: false }, M), ['b', 'g'])
assert.deepEqual(topItems(ids, start, {}, { pins: [], auto: false }, M), start) // niente fissate: mai vuoto
// cambio di mese
assert.deepEqual(addUse({ m: '2026-11', n: 8, p: 2 }, M), { m: M, n: 1, p: 8 })
assert.deepEqual(useAt({ m: '2026-12', n: 4, p: 0 }, '2027-01'), { m: '2027-01', n: 0, p: 4 })
assert.deepEqual(useAt({ m: '2026-09', n: 4, p: 0 }, M), { m: M, n: 0, p: 0 })
console.log('OK menu ordinati')
