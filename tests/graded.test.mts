// Gradate: tabella per casa e voto, la tua copia, conviene gradare
import assert from 'node:assert/strict'
import { gradeAdvice, mine, splitKey, table } from '../src/lib/gradedCore.ts'

assert.deepEqual(splitKey('psa10'), ['PSA', '10'])
assert.deepEqual(splitKey('cgc9.5'), ['CGC', '9.5'])
assert.deepEqual(splitKey('bgs_9_5'), ['BGS', '9.5'])
assert.equal(splitKey('raw'), undefined)

const rec = { at: '2026-12-14', g: { psa10: { m: 2600, c: 3 }, psa9: { m: 1200, c: 19 }, psa8: { m: 800, c: 7 }, cgc9: { m: 1050, c: 4 }, bgs10: { m: 3100, c: 1 }, psa5: { m: 300, c: 2 } } }
const t = table(rec, 0.9)!
assert.deepEqual(t.companies, ['PSA', 'CGC', 'BGS'])
assert.deepEqual(t.grades, ['10', '9', '8'], 'voti sotto il 7 non servono')
assert.equal(t.cell('PSA', '9')?.eur, 1080)
assert.equal(t.cell('CGC', '10'), undefined)
assert.equal(t.sales, 34)
assert.equal(mine(t, 'cgc', '9')?.eur, 945)
assert.equal(mine(t, 'PSA', '9,0')?.eur, 1080)
assert.equal(mine(t, 'SGC', '9'), undefined)
const adv = gradeAdvice(t, 690)!
assert.equal(adv.company, 'PSA')
assert.equal(adv.gain9, 1080 - 690 - 40)
assert.equal(adv.gain8, 720 - 690 - 40)
assert.equal(table({ at: 'x', miss: true }, 1), undefined)
console.log('OK prezzi gradate')
