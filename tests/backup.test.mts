// Backup su file: rivendite, prezzi visti e obiettivi escono e rientrano
import assert from 'node:assert/strict'
import { extrasAfterRestore, restoreExtras } from '../src/lib/backupCore.ts'
import { mergeRecords, mergeTombstones } from '../src/sync/merge.ts'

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
// copie automatiche: dopo il ripristino, Drive (che ha ancora lo stato di prima) non deve cambiare niente
{
  const later = { key: 'x:sold:z', v: 'dopo la copia', at: 600 }
  const now = [{ ...flip, v: 'cambiata dopo', at: 500 }, later, fix]
  const drive = { extras: now, tombs: { 'x:goal:b': 700 } } // l'obiettivo era stato tolto dopo la copia
  const r = extrasAfterRestore(now, [flip, goal, fix], { 'x:goal:b': 700 }, 900)
  const synced = mergeRecords(r.extras, drive.extras, (x) => x.key, (x) => x.at, mergeTombstones(r.tombs, drive.tombs))
  assert.deepEqual(Object.fromEntries(synced.map((x) => [x.key, x.v])), { 'x:flip:a': flip.v, 'x:goal:b': 2, 'x:fix:c': fix.v })
}
// copia vecchia senza questi dati: quelli di adesso restano
assert.deepEqual(extrasAfterRestore([flip], undefined, {}, 900), { extras: [flip], tombs: {} })
console.log('backup: ok')
