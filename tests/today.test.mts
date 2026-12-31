// «Oggi»: prima quello che scade
import assert from 'node:assert/strict'
import { shipTodos, sortTodos } from '../src/lib/todayCore.ts'

const now = new Date('2026-12-31T10:00').getTime()
const H = 3600000
const s = (key: string, x: any) => ({ key, title: key, direction: 'out', status: 0, createdAt: now, updatedAt: now, ...x })
const xs = shipTodos(
  [
    s('senza-data', { statusAt: now - 72 * H }),
    s('dopo', { by: now + 96 * H }),
    s('scaduta', { by: now - 2 * H }),
    s('presto', { by: now + 5 * H }),
    s('spedita', { status: 1, by: now - H }),
    s('fermo', { direction: 'in', status: 1, statusAt: now - 6 * 24 * H, platform: 'Vinted' }),
    s('arriva', { direction: 'in', status: 1 }),
    s('arrivata', { direction: 'in', status: 3, statusAt: now - 30 * 24 * H }),
  ] as any,
  new Map([['presto', 'v1']]),
  now,
)
const all = sortTodos([{ id: 'b', kind: 'backup', t: '', b: '', to: '' }, { id: 'tg', kind: 'tg', t: '', b: '', to: '' }, ...xs])
assert.deepEqual(all.map((x) => x.id), ['scaduta', 'presto', 'dopo', 'senza-data', 'tg', 'fermo', 'b', 'in'])
const by = (id: string) => all.find((x) => x.id === id)!
assert.ok(by('scaduta').late && !by('scaduta').soon)
assert.equal(by('scaduta').b, 'scaduta: era entro oggi, ore 08:00')
assert.ok(by('presto').soon && !by('dopo').soon)
assert.equal(by('presto').to, '/vendi/venduta/v1')
assert.equal(by('dopo').to, '/spedizioni/dopo')
assert.equal(by('senza-data').b, 'da spedire, da 3 giorni')
assert.equal(by('fermo').t, 'fermo: fermo da 6 giorni')
assert.equal(by('in').t, '1 pacco in arrivo')
console.log('OK oggi')
