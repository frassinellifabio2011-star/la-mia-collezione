// «Venduta»: le copie escono e tornano esattamente com'erano, l'incasso si divide al centesimo
import assert from 'node:assert/strict'
import { copiesOf } from '../src/lib/copies.ts'
import { giveBack, leftOver, regroup, sameThing, share, takeCopies } from '../src/lib/soldCore.ts'

// incasso
assert.deepEqual(share(11, [10, 10, 1.25]).reduce((a, b) => Math.round((a + b) * 100) / 100, 0), 11)
assert.deepEqual(share(10, [1, 1, 1]), [3.33, 3.34, 3.33])
assert.deepEqual(share(9, [2, 0, 4]), [2, 3, 4]) // senza prezzo: vale la media
assert.deepEqual(share(1, [0, 0]), [0.5, 0.5])
assert.deepEqual(share(0, [5]), [0])

const card: any = { key: 'magic:a', game: 'magic', apiId: 'a', num: '1', name: 'A', prices: { normal: 10, foil: 20 }, variants: ['normal', 'foil'], prints: [{ id: 'fe', label: 'Timbro', tag: 'timbro', base: 'normal', price: 5 }] }
const o: any = {
  cardKey: 'magic:a', setKey: 's', game: 'magic', qty: { normal: 4, foil: 1 }, prints: { fe: 2 }, total: 7, paid: 14, updatedAt: 1, inv: { at: 'x' },
  lots: [
    { id: 'l1', variant: 'normal', n: 2, lang: 'IT', cond: 'EX', location: 'Rosso' },
    { id: 'l2', variant: 'normal', n: 1, lang: 'IT', cond: 'NM', grade: { by: 'PSA', score: '9' } },
    { id: 'l3', variant: 'foil', n: 1, lang: 'EN', cond: 'NM' },
  ],
}
const clean = (x: any) => JSON.parse(JSON.stringify({ ...x, lots: [...(x.lots ?? [])].sort((a: any, b: any) => a.id.localeCompare(b.id)) }))

// ogni tipo di copia, per ogni quantità: escono proprio quelle, e annullando torna tutto uguale
for (const c of copiesOf(card, o))
  for (let n = 1; n <= c.n; n++) {
    const r = takeCopies(o, c.id, n)!
    assert.ok(r, c.id)
    assert.equal(r.owned.total, 7 - n)
    assert.equal(copiesOf(card, r.owned).find((x) => x.id === c.id)?.n ?? 0, c.n - n)
    for (const other of copiesOf(card, o)) if (other.id !== c.id) assert.equal(copiesOf(card, r.owned).find((x) => x.id === other.id)?.n, other.n, `${c.id} ha toccato ${other.id}`)
    assert.deepEqual(clean(giveBack(r.owned, r.taken)), clean(o))
  }
assert.equal(copiesOf(card, o).length, 5)
assert.equal(takeCopies(o, 'normal|IT|EX|||', 3), undefined) // ne ho solo 2
assert.equal(takeCopies(o, 'normal|IT|LP|||', 1), undefined) // non c'è più
assert.equal(takeCopies(o, 'normal|IT|EX|||', 1)!.owned.paid, 12) // pagate 2 € l'una

// l'ultima copia: l'investimento si chiude, e annullando si riapre
const one: any = { ...o, qty: { normal: 1 }, prints: undefined, lots: undefined, total: 1, paid: 3 }
const last = takeCopies(one, 'normal|||||', 1)!
assert.equal(last.owned.total, 0)
assert.equal(last.owned.inv, undefined)
assert.equal(last.owned.paid, 0)
assert.deepEqual(giveBack(last.owned, last.taken).inv, { at: 'x' })
// nel frattempo ne ho comprata un'altra: resta
assert.equal(giveBack({ ...last.owned, qty: { normal: 2 }, total: 2 }, last.taken).total, 3)
// nel frattempo ho cambiato i dettagli delle copie rimaste: non si mescolano
const part = takeCopies(o, 'normal|IT|EX|||', 1)!
const edited: any = { ...part.owned, lots: part.owned.lots!.map((l) => (l.id === 'l1' ? { ...l, cond: 'GD' } : l)) }
assert.deepEqual(giveBack(edited, part.taken).lots!.filter((l) => l.id.startsWith('l1')).map((l) => [l.id, l.cond, l.n]), [['l1', 'GD', 1], ['l1-r', 'EX', 1]])

// il gruppo
const it = (id: string): any => ({ id, name: id, n: 1 })
const g: any = { id: 'g', at: 1, items: [it('a'), it('b')] }
assert.equal(leftOver(g, ['a', 'b']), undefined)
assert.deepEqual(leftOver(g, ['a'])!.items.map((x) => x.id), ['b'])
assert.deepEqual(regroup(leftOver(g, ['a']), { group: g, items: [it('a')] }).items.map((x) => x.id), ['b', 'a'])
assert.deepEqual(regroup(undefined, { group: g, items: g.items }), g)

assert.ok(sameThing('Eevee Skyridge 54', { ...it('x'), name: 'Eevee', sub: 'Skyridge 54/144' }))
assert.ok(!sameThing('Eevee Aquapolis 75', { ...it('x'), name: 'Eevee', sub: 'Skyridge 54/144' }))
console.log('OK venduta')
