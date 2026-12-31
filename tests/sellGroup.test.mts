// Vendita in corso: minimi, offerte, annuncio, copie promesse due volte
import assert from 'node:assert/strict'
import { copiesOf, sparesOf } from '../src/lib/copies.ts'
import { adText, adTitle, autoMin, clashes, groupName, judge, photoList, reply, sellSteps, totals, unclear, withMin, withPrice, type GroupItem, type SellGroup } from '../src/lib/sellGroupCore.ts'

const it = (name: string, price?: number, x: Partial<GroupItem> = {}): GroupItem => withPrice({ id: name, name, n: 1, ...x }, price)

// minimo: 80%, segue il prezzo finché non lo scrivi tu
assert.equal(autoMin(12), 9.6)
assert.equal(withPrice(it('a', 10), 20).min, 16)
assert.equal(withPrice(withMin(it('a', 10), 9), 20).min, 9)
assert.equal(withMin(withMin(it('a', 10), 9), undefined).min, 8)
assert.equal(it('a').min, undefined)

// i numeri dei disegni
const four = [it('Eevee', 12), it('Pachirisu', 15), it('Umbreon', 10), it('Stitch', 3)]
const t = totals(four)
assert.deepEqual([t.full, t.shown, t.min], [40, 34, 32])
assert.equal(judge(four, 28)!.verdict, 'rilancia')
assert.equal(judge(four, 28)!.counter, 33)
assert.equal(judge(four, 32)!.verdict, 'accetta')
assert.equal(judge(four, 31.99)!.verdict, 'rilancia')
// si rifiuta solo sotto il 60% dei minimi (32 → 19,20)
assert.equal(judge(four, 19.2)!.verdict, 'rilancia')
assert.equal(judge(four, 19.19)!.verdict, 'rifiuta')
{
  // caso vero: 11 € su 4 carte da 21, minimi 16: si rilancia a 17
  const real = [withMin(it('a', 6), 4), withMin(it('b', 5), 4), withMin(it('c', 5), 4), withMin(it('d', 5), 4)]
  assert.equal(judge(real, 11)!.verdict, 'rilancia')
  assert.equal(judge(real, 11)!.counter, 17)
}
assert.equal(judge(four, undefined), undefined)
assert.equal(judge([], 10), undefined)

// la vendita vera del 29/12: 7 carte a 15,25, Vinted mostra 12,96, minimi 11, offerta 10 → 12
const seven = [{ ...it('lotto', 15.25), min: 11, own: true }, it('b', 0)]
assert.equal(totals(seven).shown, 12.96)
assert.equal(judge(seven, 10)!.counter, 12)
assert.equal(judge(seven, 11)!.verdict, 'accetta')

// una cosa sola: niente sconto lotto; due copie della stessa sì
assert.equal(totals([it('a', 15)]).shown, 15)
assert.deepEqual([totals([it('a', 10, { n: 2 })]).full, totals([it('a', 10, { n: 2 })]).shown, totals([it('a', 10, { n: 2 })]).min], [20, 17, 16])
// minimo mancante: non si indovina
assert.equal(judge([it('a', 10), it('b')], 100)!.verdict, 'manca')
// minimo più alto del prezzo scontato: si rilancia al minimo, mai sotto
assert.equal(judge([withMin(it('a', 10), 10), withMin(it('b', 10), 10)], 18)!.counter, 20)
for (let o = 0.5; o < 40; o += 0.5) {
  const j = judge(four, o)!
  if (j.counter) assert.ok(j.counter >= j.t.min && j.counter > o && j.counter <= j.t.shown)
}
assert.match(reply(judge(four, 28)!, 4), /questi 4 articoli posso arrivare a 33 €/)
assert.match(reply(judge([it('a', 15)], 5)!, 1), /per questo articolo chiedo 15 €/)

// annuncio: mai il minimo, titolo corto
const cards = [it('Eevee', 12, { k: 'pokemon:ecard2-75', sub: 'Aquapolis 75/147', v: 'normal', l: 'IT', c: 'EX' }), it('Umbreon', 3, { k: 'pokemon:neo2-32', sub: 'Neo Discovery 32/75', v: 'holo', l: 'EN', c: 'GD' })]
assert.equal(adTitle(cards), 'Lotto di 2 carte Pokémon: Eevee, Umbreon')
assert.match(adText(cards), /• Eevee, Aquapolis 75\/147, italiano, Excellent\n• Umbreon, Neo Discovery 32\/75, Holo, inglese, Good/)
assert.ok(!adText(cards).includes('9,6') && !adText(cards).includes('minimo'))
assert.ok(adTitle(Array.from({ length: 21 }, (_, i) => it(`Personaggio ${i}`, 1))).length <= 80)
assert.match(photoList(cards)[2], /Umbreon.*graffi/) // la più rovinata prima
assert.deepEqual(unclear([...cards, it('X', 1, { k: 'pokemon:x' }), it('Libro', 2)]).map((x) => x.name), ['X'])
assert.equal(groupName({ items: four }), 'Eevee e altri 3')

// la stessa copia in due gruppi
const g = (id: string, items: GroupItem[]): SellGroup => ({ id, at: 1, items })
const u = { k: 'pokemon:neo2-32', copy: 'holo|EN|GD' }
const a = g('a', [it('Umbreon', 10, { ...u, id: 'u1' }), it('Stitch', 3)])
const b = g('b', [it('Umbreon', 10, { ...u, id: 'u2' })])
assert.deepEqual(clashes(a, [a, b], () => 1).map((x) => [x.item, x.kind, x.other]), [['u1', 'doppia', 'Umbreon']])
assert.deepEqual(clashes(a, [a, b], () => 2), []) // ne hai due: va bene
assert.deepEqual(clashes(a, [a], () => 0).map((x) => x.kind), ['sparita'])

// le copie vere: ognuna col suo prezzo, si vendono quelle che valgono meno
const card = { key: 'pokemon:dp4-5', apiId: 'dp4-5', game: 'pokemon', variants: ['holo'], prices: { holo: 1.68 }, us: { holo: 24.7 } } as never
const own = { qty: { holo: 3 }, total: 3, lots: [{ id: '1', variant: 'holo', n: 1, lang: 'EN', cond: 'NM' }, { id: '2', variant: 'holo', n: 1, lang: 'IT', cond: 'PL' }] } as never
const cs = copiesOf(card, own)
assert.equal(cs.reduce((x, c) => x + c.n, 0), 3)
assert.deepEqual(cs.map((c) => [c.l, c.c]), [['EN', 'NM'], [undefined, undefined], ['IT', 'PL']])
assert.ok(cs[2].price! < cs[0].price! * 0.4)
assert.deepEqual(sparesOf(cs, 2).map((c) => c.c), ['PL', undefined])

// la fila: solo i pacchi in partenza, e i soldi finché non sono consegnati
assert.deepEqual(
  sellSteps([
    { direction: 'out', status: 0, amount: 11, done: false },
    { direction: 'out', status: 1, amount: 7.1, done: false },
    { direction: 'out', status: 0, done: false },
    { direction: 'out', status: 3, amount: 50, done: true },
    { direction: 'in', status: 0, amount: 20, done: false },
  ]),
  { toShip: 2, money: 18.1 },
)
console.log('OK vendita in corso')
