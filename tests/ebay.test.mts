// Cacciatore di affari: quali annunci eBay sono davvero la carta cercata
import assert from 'node:assert/strict'
// @ts-expect-error modulo JavaScript senza tipi
import { buildQuery, limitFor, rejectItem, rejectReason, totalPrice } from '../scripts/ebay-match.mjs'

const zard = { g: 'pokemon', name: 'Charizard-ex', en: 'Charizard ex', num: '199', tot: 165 }
assert.equal(buildQuery(zard), 'Charizard ex 199/165')
const ok = (t: string, c = zard) => assert.equal(rejectReason(t, c), null, t)
const no = (t: string, c = zard) => assert.notEqual(rejectReason(t, c), null, t)

ok('Pokemon Charizard ex 199/165 SIR 151 italiano NM')
ok('CHARIZARD EX 199/165 Special Illustration Rare - Pokémon 151 ENG')
ok('Charizard-ex 199 / 165 MEW carta pokemon')
no('Charizard ex 006/165 Double Rare 151') // altra versione
no('Charizard ex 199/165 PSA 10 Gem Mint') // gradata
no('Charizard ex 199/165 proxy full art') // falsa
no('Lotto 10 carte pokemon 151 Charizard ex 199/165') // lotto
no('Charizard ex 201/165 Japanese') // giapponese e numero diverso
no('Blastoise ex 200/165 SIR 151') // altra carta
// accessori con nome e numero della carta
no('Magnete Pokemon Charizard ex 199/165 151')
no('Charizard ex 199/165 Magnetic Card Holder')
no('Espansore illustrazione Charizard ex 199/165')
no('Charizard ex 199/165 Extended Art Case Pokemon 151')
no('Custodia acrilica per carte gradate Charizard ex 199/165')
no('Charizard ex 199/165 artwork display, card not included')
// una carta vera "da gradare" resta, e le parole del nome non la fanno scartare
ok('Charizard ex 199/165 perfetta da gradare espansione 151')
ok('Metal Energy 163/165 reverse', { g: 'pokemon', name: 'Energia Metallo', en: 'Metal Energy', num: '163', tot: 165 })
ok('Sol Ring extended art', { g: 'magic', name: 'Sol Ring', en: undefined as unknown as string, num: '1', tot: undefined as unknown as number })
assert.equal(rejectItem({ leafCategoryIds: ['183454'], conditionId: '4000' }), null)
assert.equal(rejectItem({ categories: [{ categoryId: '183454' }] }), null)
assert.notEqual(rejectItem({ leafCategoryIds: ['183454'], conditionId: '2750' }), null) // gradata
assert.notEqual(rejectItem({ leafCategoryIds: ['476'] }), null) // magneti
assert.notEqual(rejectItem({}), null)
console.log('OK Charizard ex 199/165')

const ray = { g: 'pokemon', name: 'Mega Rayquaza-ex', en: 'Mega Rayquaza ex', num: '141', tot: 103 }
ok('Mega Rayquaza ex 141/103 MUR Dominio Delta', ray)
ok('M Rayquaza EX 141/103 Mega Hyper Rare ITA', ray)
no('Mega Rayquaza ex 084/103 Double Rare', ray)
console.log('OK Mega Rayquaza-ex 141/103')

const trainer = { g: 'pokemon', name: 'Invito di Erika', en: "Erika's Invitation", num: '203', tot: 165 }
assert.equal(buildQuery(trainer), "Erika's Invitation 203/165")
ok("Erika's Invitation 203/165 SIR Pokemon 151", trainer)
ok('Invito di Erika 203/165 Pokémon 151 italiano', trainer)
console.log('OK aiuto con nome inglese e italiano')

const promo = { g: 'pokemon', name: 'Pikachu', en: 'Pikachu', num: '085' }
ok('Pikachu SVP 085 Black Star Promo', promo)
no('Pikachu SVP 086 Black Star Promo', promo)
console.log('OK promo senza totale')

assert.deepEqual(totalPrice({ price: { value: '80.00', currency: 'EUR' }, shippingOptions: [{ shippingCost: { value: '5.50' } }, { shippingCost: { value: '2.00' } }] }), { p: 80, ship: 2, tot: 82 })
assert.equal(totalPrice({ price: { value: '80.00', currency: 'GBP' }, shippingOptions: [] }), undefined)
assert.deepEqual(limitFor({ t: 100 }, 300), { lim: 100, why: 't' })
assert.deepEqual(limitFor({}, 300), { lim: 225, why: 'm' })
assert.equal(limitFor({}, 1), undefined, 'carte da pochi euro: niente caccia senza un tuo prezzo')
console.log('EBAY OK')
