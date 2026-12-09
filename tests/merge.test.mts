import assert from 'node:assert/strict'
import { mergeSnapshots, type Snapshot } from '../src/sync/merge.ts'

const base = (device: string, at: number): Snapshot => ({ app: 'la-mia-collezione', v: 2, at, device, sets: [], cards: [], owned: [], uniques: [], wishlist: [], tombstones: {}, history: [], images: [] })
const own = (cardKey: string, total: number, updatedAt: number, game: any = 'pokemon', setKey = 'pokemon:sv01') => ({ cardKey, setKey, game, qty: { normal: total }, total, updatedAt })
let n = 0; const ok = (m: string) => console.log('OK', ++n, m)

// 1. telefono e PC aggiungono carte diverse: le tiene tutte
{ const a = base('tel', 10); a.owned = [own('pokemon:sv01-001', 1, 5)]
  const b = base('pc', 12); b.owned = [own('pokemon:sv01-002', 2, 6)]
  const m = mergeSnapshots(a, b); assert.equal(m.owned.length, 2); ok('unione di carte diverse') }
// 2. stessa carta modificata su entrambi: vince la più recente
{ const a = base('tel', 10); a.owned = [own('k', 3, 100)]
  const b = base('pc', 12); b.owned = [own('k', 1, 200)]
  assert.equal(mergeSnapshots(a, b).owned[0].total, 1)
  assert.equal(mergeSnapshots(b, a).owned[0].total, 1); ok('vince la modifica più recente (in entrambi i versi)') }
// 3. carta tolta (zero copie) sul PC dopo: resta tolta
{ const a = base('tel', 10); a.owned = [own('k', 2, 100)]
  const b = base('pc', 12); b.owned = [own('k', 0, 150)]
  assert.equal(mergeSnapshots(a, b).owned[0].total, 0); ok('una carta tolta non ricompare') }
// 4. pezzo unico cancellato su un dispositivo non ricompare dall'altro
{ const u = { key: 'unique:a', kind: 'sketch', title: 'X', photos: ['photo:1'], createdAt: 50, updatedAt: 60 } as any
  const a = base('tel', 10); a.uniques = [u]; a.images = ['photo:1']
  const b = base('pc', 12); b.tombstones = { 'unique:a': 70, 'photo:1': 70 }
  const m = mergeSnapshots(a, b); assert.equal(m.uniques.length, 0); assert.equal(m.images.length, 0); ok('pezzo unico cancellato resta cancellato, foto comprese') }
// 5. ...ma se lo modifichi DOPO la cancellazione altrove, vince la modifica
{ const u = { key: 'unique:a', kind: 'sketch', title: 'X', photos: [], createdAt: 50, updatedAt: 90 } as any
  const a = base('tel', 10); a.uniques = [u]
  const b = base('pc', 12); b.tombstones = { 'unique:a': 70 }
  assert.equal(mergeSnapshots(a, b).uniques.length, 1); ok('modifica successiva alla cancellazione vince') }
// 6. set personalizzato cancellato: spariscono set, carte e copie
{ const a = base('tel', 10)
  a.sets = [{ key: 'custom:s', game: 'custom', id: 's', name: 'Cuphead', total: 1, userAt: 10 } as any]
  a.cards = [{ key: 'custom:s-1', game: 'custom', setKey: 'custom:s', apiId: '', num: '1', idx: 0, name: 'Cuphead', userAt: 10, photoKey: 'photo:c' } as any]
  a.owned = [own('custom:s-1', 1, 20, 'custom', 'custom:s')]
  const b = base('pc', 12); b.tombstones = { 'custom:s': 30, 'custom:s-1': 30 }
  const m = mergeSnapshots(a, b)
  assert.equal(m.sets.length, 0); assert.equal(m.cards.length, 0); assert.equal(m.owned.length, 0); assert.equal(m.images.length, 0)
  ok('set personalizzato cancellato: via set, carte, copie e foto') }
// 7. carta del catalogo: se c'è già si tiene la locale, altrimenti arriva dal remoto
{ const a = base('tel', 10); a.cards = [{ key: 'pokemon:x', game: 'pokemon', setKey: 'pokemon:sv01', name: 'Locale', prices: { normal: 2 } } as any]
  const b = base('pc', 12); b.cards = [{ key: 'pokemon:x', game: 'pokemon', setKey: 'pokemon:sv01', name: 'Remoto' } as any, { key: 'pokemon:y', game: 'pokemon', setKey: 'pokemon:sv01', name: 'Nuova' } as any]
  const m = mergeSnapshots(a, b)
  assert.equal(m.cards.find((c) => c.key === 'pokemon:x')!.name, 'Locale'); assert.ok(m.cards.find((c) => c.key === 'pokemon:y'))
  ok('catalogo: dati locali conservati, mancanti presi dal remoto') }
// 8. prezzo manuale cambiato sul PC (userAt più recente) arriva sul telefono
{ const a = base('tel', 10); a.cards = [{ key: 'pokemon:x', game: 'pokemon', setKey: 's', name: 'X', manualPrice: 1, userAt: 5 } as any]
  const b = base('pc', 12); b.cards = [{ key: 'pokemon:x', game: 'pokemon', setKey: 's', name: 'X', manualPrice: 9, userAt: 8 } as any]
  assert.equal(mergeSnapshots(a, b).cards[0].manualPrice, 9); ok('prezzo manuale più recente vince') }
// 9. desideri: tolto su un dispositivo resta tolto
{ const w = { key: 'pokemon:z', cardKey: 'pokemon:z', setKey: 's', name: 'Z', num: '1', addedAt: 1, updatedAt: 5 } as any
  const a = base('tel', 10); a.wishlist = [w]
  const b = base('pc', 12); b.tombstones = { 'wish:pokemon:z': 6 }
  assert.equal(mergeSnapshots(a, b).wishlist.length, 0); ok('desiderio tolto resta tolto') }
// 10. storico: un punto per giorno, vince il più recente
{ const a = base('tel', 10); a.history = [{ d: '2026-11-27', v: 10, n: 1, t: 1 }, { d: '2026-11-28', v: 20, n: 2, t: 5 }]
  const b = base('pc', 12); b.history = [{ d: '2026-11-28', v: 25, n: 3, t: 9 }, { d: '2026-11-26', v: 5, n: 1, t: 1 }]
  const m = mergeSnapshots(a, b); assert.deepEqual(m.history.map((p) => p.d), ['2026-11-26', '2026-11-27', '2026-11-28']); assert.equal(m.history[2].v, 25)
  ok('storico unito per giorno') }
// 11. lapidi unite col massimo
{ const a = base('tel', 10); a.tombstones = { x: 5, y: 9 }
  const b = base('pc', 12); b.tombstones = { x: 7 }
  assert.deepEqual(mergeSnapshots(a, b).tombstones, { x: 7, y: 9 }); ok('lapidi unite') }
// 12. nessuna copia remota (primo avvio): resta tutto com'è
{ const a = base('tel', 10); a.owned = [own('k', 1, 1)]; assert.equal(mergeSnapshots(a, null), a); ok('primo caricamento') }
// 13. Blu-ray e spedizioni: unione, modifica più recente e cancellazioni
{ const mv = (key: string, title: string, updatedAt: number) => ({ key, title, format: 'bluray', photos: ['photo:' + key], addedAt: 1, updatedAt }) as any
  const sh = (key: string, status: number, updatedAt: number) => ({ key, direction: 'in', title: 'Pacco', status, createdAt: 1, updatedAt }) as any
  const a = base('tel', 10); a.movies = [mv('movie:a', 'Inception', 5), mv('movie:b', 'Vecchio', 5)]; a.shipments = [sh('ship:1', 1, 5)]
  const b = base('pc', 12); b.movies = [mv('movie:c', 'Il gladiatore', 6)]; b.shipments = [sh('ship:1', 3, 9)]; b.tombstones = { 'movie:b': 8, 'photo:movie:b': 8 }
  const m = mergeSnapshots(a, b)
  assert.deepEqual(m.movies!.map((x) => x.title).sort(), ['Il gladiatore', 'Inception'])
  assert.equal(m.shipments![0].status, 3)
  assert.ok(m.images.includes('photo:movie:a') && !m.images.includes('photo:movie:b'))
  ok('Blu-ray e spedizioni sincronizzati (con cancellazioni e foto)') }
// 14. copia remota di una versione precedente (senza Blu-ray né spedizioni)
{ const a = base('tel', 10); a.movies = [{ key: 'movie:a', title: 'X', format: 'bluray', photos: [], addedAt: 1, updatedAt: 1 } as any]
  const b = base('pc', 12); delete (b as any).movies; delete (b as any).shipments
  assert.equal(mergeSnapshots(a, b).movies!.length, 1); ok('compatibile con le copie della versione precedente') }
// 15. ripristino da una copia: l'altro dispositivo (con dati più vecchi) non lo annulla
{ const now = 1000
  // copia ripristinata: carta A di nuovo con 2 copie, carta B aggiunta dopo la copia azzerata, Blu-ray tornato
  const restored = base('tel', now)
  restored.owned = [own('k:a', 2, now), { ...own('k:b', 0, now + 1), qty: {} }]
  restored.movies = [{ key: 'movie:x', title: 'Tornato', format: 'bluray', photos: [], addedAt: 1, updatedAt: now } as any]
  restored.tombstones = { 'movie:y': now + 1 } // Blu-ray aggiunto dopo la copia
  // Drive: lo stato "rovinato" di prima del ripristino
  const remote = base('pc', 900)
  remote.owned = [own('k:a', 0, 800), own('k:b', 1, 850)]
  remote.movies = [{ key: 'movie:y', title: 'Dopo', format: 'bluray', photos: [], addedAt: 1, updatedAt: 850 } as any]
  remote.tombstones = { 'movie:x': 700 }
  const m = mergeSnapshots(remote, restored)
  assert.equal(m.owned.find((o) => o.cardKey === 'k:a')!.total, 2)
  assert.equal(m.owned.find((o) => o.cardKey === 'k:b')!.total, 0)
  assert.deepEqual(m.movies!.map((x) => x.title), ['Tornato'])
  ok('il ripristino vince sullo stato vecchio dell’altro dispositivo') }
// extra (temi, lista fiera, etichette NFC): unione per record, vince il più recente, le cancellazioni restano
{ const a = base('tel', 10); a.extras = [{ key: 'x:theme:a', v: { title: 'Charizard' }, at: 100 }, { key: 'x:fairList', v: { budget: 50 }, at: 300 }]
  const b = base('pc', 12); b.extras = [{ key: 'x:theme:b', v: { title: 'Eevee' }, at: 120 }, { key: 'x:fairList', v: { budget: 100 }, at: 200 }]
  const m = mergeSnapshots(a, b)
  assert.equal(m.extras!.length, 3)
  assert.deepEqual(m.extras!.find((x) => x.key === 'x:fairList')!.v, { budget: 50 })
  const c = base('pc', 14); c.tombstones = { 'x:theme:a': 150 }
  assert.ok(!mergeSnapshots(a, c).extras!.some((x) => x.key === 'x:theme:a'))
  ok('temi, lista fiera ed etichette NFC si sincronizzano') }

// prezzi: vince la copia aggiornata più di recente, ma il nome cambiato a mano resta
{ const card = (name: string, price: number, priceAt: number, userAt?: number) => ({ key: 'pokemon:sv01-001', game: 'pokemon', setKey: 'pokemon:sv01', apiId: 'sv01-001', num: '1', idx: 1, name, prices: { normal: price }, priceAt, userAt }) as any
  const a = base('tel', 10); a.cards = [card('Nome mio', 2, 100, 50)]
  const b = base('pc', 12); b.cards = [card('Sprigatito', 5, 900)]
  const m = mergeSnapshots(a, b)
  assert.equal(m.cards[0].name, 'Nome mio')
  assert.equal(m.cards[0].prices?.normal, 5)
  assert.equal(m.cards[0].priceAt, 900)
  const m2 = mergeSnapshots(b, a)
  assert.equal(m2.cards[0].prices?.normal, 5)
  ok('i prezzi più recenti vincono su tutti e due i dispositivi') }
console.log('TUTTI I TEST SUPERATI')
