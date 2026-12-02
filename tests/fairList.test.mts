// Lista per la fiera: budget rispettato, set chiusi interi, priorità giuste
import assert from 'node:assert/strict'
import { DEFAULT_PREFS, planFair, type FairCand, type FairSet } from '../src/lib/fairList.ts'

const sets: FairSet[] = [
  { key: 's151', name: '151', total: 10, owned: 8, missing: ['a', 'b'] },
  { key: 'sObs', name: 'Ossidiana', total: 10, owned: 3, missing: ['c', 'd', 'e', 'f', 'g', 'h', 'i'] },
]
const cands: FairCand[] = [
  { key: 'a', setKey: 's151', price: 8 },
  { key: 'b', setKey: 's151', price: 10 },
  { key: 'c', setKey: 'sObs', price: 3, low: 2 }, // sotto prezzo oggi
  { key: 'd', setKey: 'sObs', price: 40, wish: true, wishMax: 35 },
  { key: 'e', setKey: 'sObs', price: 1 },
]

const p = planFair(cands, sets, 50, DEFAULT_PREFS)
const keys = p.picks.map((x) => x.key)
assert.ok(p.used <= 50, `budget ${p.used}`)
assert.ok(keys.includes('a') && keys.includes('b'), 'chiude 151 (entrambe)')
assert.deepEqual(p.closed, ['151'])
assert.ok(keys.includes('c'), 'la carta sotto prezzo')
assert.equal(p.picks.find((x) => x.key === 'c')!.max, 2.7, 'max: l’offerta buona, ma non meno del 90% del mercato')
console.log('OK budget e set chiusi')

// con più budget entra anche il desiderio, al tuo prezzo massimo
const big = planFair(cands, sets, 100, DEFAULT_PREFS)
const d = big.picks.find((x) => x.key === 'd')
assert.ok(d && d.max === 35 && d.label === 'desiderio', JSON.stringify(d))
console.log('OK desideri con il tuo prezzo')

// mai metà set: con 10 € non si prende solo una delle due di 151
const small = planFair(cands, sets, 10, DEFAULT_PREFS)
assert.ok(!(small.picks.some((x) => x.key === 'a') && !small.picks.some((x) => x.key === 'b')))
assert.ok(small.used <= 10)
// solo sotto prezzo
const deals = planFair(cands, sets, 100, { ...DEFAULT_PREFS, onlyDeals: true })
assert.deepEqual(deals.picks.map((x) => x.key), ['c'])
console.log('LISTA FIERA OK')
