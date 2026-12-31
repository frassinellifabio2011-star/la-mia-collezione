// Backup su file: rivendite, prezzi visti e obiettivi escono e rientrano
import assert from 'node:assert/strict'
import { restoreExtras } from '../src/lib/backupCore.ts'

const flip = { key: 'x:flip:a', v: { id: 'a', name: 'Eevee', n: 1, paid: 8.77 }, at: 100 }
const goal = { key: 'x:goal:b', v: 2, at: 100 }
const fix = { key: 'x:fix:c', v: { t: 1, diff: -5 }, at: 100 }

// telefono nuovo: torna tutto uguale
for (const mode of ['replace', 'merge'] as const) {
  const r = restoreExtras([], JSON.parse(JSON.stringify([flip, goal, fix])), mode, {}, 900)
  assert.deepEqual(r.put.map((x) => [x.key, x.v]), [flip, goal, fix].map((x) => [x.key, x.v]))
  assert.deepEqual(r.del, [])
}
// file vecchio, senza questi dati: non si tocca niente
assert.deepEqual(restoreExtras([flip], undefined, 'replace', { z: 1 }, 900), { put: [], del: [], tombs: { z: 1 } })
// sostituisci: vince il file anche se è più vecchio, e quello che non c'è sparisce ovunque; le correzioni del grafico restano
{
  const r = restoreExtras([{ ...flip, v: 'nuovo', at: 500 }, goal, fix], [flip], 'replace', {}, 900)
  assert.deepEqual(r.put, [{ ...flip, at: 900 }])
  assert.deepEqual(r.del, ['x:goal:b'])
  assert.deepEqual(r.tombs, { 'x:goal:b': 900 })
}
// unisci: vince il più recente, niente sparisce
{
  const r = restoreExtras([{ ...flip, v: 'nuovo', at: 500 }, fix], [flip, goal], 'merge', {}, 900)
  assert.deepEqual(r.put, [goal])
  assert.deepEqual(r.del, [])
}
// cancellato e poi ripreso dal file: la lapide si toglie e la data è di adesso
{
  const r = restoreExtras([], [flip], 'merge', { 'x:flip:a': 700 }, 900)
  assert.deepEqual(r.put, [{ ...flip, at: 900 }])
  assert.deepEqual(r.tombs, {})
}
// righe rovinate o estranee: ignorate
assert.deepEqual(restoreExtras([], [null, { key: 'tombstones', v: {}, at: 1 }, { key: 'x:q' }], 'replace', {}, 900).put, [])
console.log('backup: ok')
