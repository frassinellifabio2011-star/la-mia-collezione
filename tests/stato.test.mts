// Dati della notte: freschi o fermi?
import assert from 'node:assert/strict'
import { checkSources, lateText } from '../src/lib/statoCore.ts'

const now = Date.parse('2026-12-15T12:00:00Z')
const c = checkSources({ prezzi: now - 14 * 3600000, cardmarket: '2026-12-12T02:44:37+0100', storico: '2026-12-13', hype: '2026-12-01' }, now)
assert.deepEqual(c.map((x) => [x.id, x.days, x.late]), [['prezzi', 0, false], ['cardmarket', 3, false], ['storico', 2, false], ['hype', 14, true]])
assert.match(lateText(c)!, /^Radar dell’hype: fermi da 14 giorni/)
assert.equal(lateText(c.filter((x) => !x.late)), undefined)
assert.match(lateText(checkSources({ prezzi: now - 5 * 86400000, affari: now - 3 * 86400000 }, now))!, /Prezzi delle tue carte \(5 giorni\), Affari su eBay \(3 giorni\)/)
assert.deepEqual(checkSources({ prezzi: null, oracolo: 'boh' }, now), []) // date mancanti o rotte: non si controllano
console.log('OK dati freschi')
