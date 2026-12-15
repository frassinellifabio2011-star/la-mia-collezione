// Ogni notte (GitHub Actions, dopo il listino Cardmarket): decide a quale prodotto Cardmarket corrisponde ogni carta Pokémon.
// Circa una carta su dieci nel catalogo pubblico punta al prodotto sbagliato o a nessuno (dicembre 2026): qui si guarda
// tutto il set insieme (src/lib/cmMatchCore.ts) e si scrive il risultato, usato sia dall'app sia dagli avvisi.
//   abbina/catalogo.json   le carte come le descrive TCGdex (nome, attacchi, numero, prezzo americano): si rinfresca un po' per notte
//   abbina/<set>.json      { carta: prodotto Cardmarket }, 0 = nessun prodotto sicuro
// Prova: OUT=/tmp/dati node --experimental-strip-types scripts/abbina.mjs
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { baseName } from '../src/lib/cmCore.ts'
import { expansionsOf, matchSet } from '../src/lib/cmMatchCore.ts'
import { tcgdexFetch } from './tcgdex-fetch.mjs'

const OUT = process.env.OUT ?? 'dati'
const DAY = 86400000
const LIMIT = Number(process.env.MINUTI ?? 25) * 60000
const t0 = Date.now()
const API = 'https://api.tcgdex.net/v2/en'
const json = async (p) => JSON.parse(await readFile(p, 'utf8'))
async function get(path) {
  for (let i = 0; i < 4; i++) {
    try {
      const r = await tcgdexFetch(API + path)
      if (r.ok) return await r.json()
      if (r.status === 404) return null
    } catch {
      /* riprova */
    }
    await new Promise((r) => setTimeout(r, 400 * (i + 1)))
  }
  return undefined
}

// ---------- 1. catalogo: prima i set mai visti, poi quelli nuovi, poi i più vecchi da ricontrollare ----------
await mkdir(`${OUT}/abbina`, { recursive: true })
const cat = await json(`${OUT}/abbina/catalogo.json`).catch(() => ({ sets: {} }))
const all = (await get('/sets')) ?? []
const pocket = (id) => /^(A\d|B\d|P-A|P-B)/.test(id)
const todo = all.filter((s) => !pocket(s.id)).map((s) => ({ id: s.id, n: s.cardCount?.total ?? 0, old: cat.sets[s.id] }))
const age = (s) => (s.old ? (Date.now() - s.old.at) / DAY : Infinity)
const young = (s) => s.old && Date.now() - Date.parse(s.old.release ?? 0) < 90 * DAY
todo.sort((a, b) => Number(!!a.old) - Number(!!b.old) || Number(young(b)) - Number(young(a)) || age(b) - age(a))
const USD = ['holofoil', 'normal', 'unlimited-holofoil', 'unlimited', 'unlimitedHolofoil', '1st-edition-holofoil', '1st-edition', '1stEditionHolofoil', 'reverse-holofoil', 'reverseHolofoil']
const usdOf = (tp) => {
  for (const k of USD) {
    const v = tp?.[k]?.marketPrice || tp?.[k]?.midPrice
    if (v > 0) return v
  }
  return 0
}
let done = 0
let again = 0
for (const s of todo) {
  if (Date.now() - t0 > LIMIT) break
  // quelli già visti: i set nuovi ogni notte, gli altri 12 a notte
  if (s.old && !young(s) && (age(s) < 10 || again >= 12)) continue
  if (s.old && !young(s)) again++
  const set = await get(`/sets/${encodeURIComponent(s.id)}`)
  if (!set?.cards?.length) continue
  const cards = []
  let ko = 0
  let i = 0
  await Promise.all(
    Array.from({ length: 12 }, async () => {
      while (i < set.cards.length) {
        const c = await get(`/cards/${encodeURIComponent(set.cards[i++].id)}`)
        if (!c) {
          ko++
          continue
        }
        cards.push([c.id, c.localId, c.name, [...(c.attacks ?? []), ...(c.abilities ?? [])].map((a) => a.name).filter(Boolean), c.pricing?.cardmarket?.idProduct ?? 0, usdOf(c.pricing?.tcgplayer)])
      }
    }),
  )
  // catalogo arrivato a metà: meglio tenere quello di prima
  if (ko > set.cards.length * 0.02) {
    console.log(`  ${s.id}: ${ko} carte non arrivate, salto`)
    continue
  }
  cards.sort((a, b) => a[0].localeCompare(b[0], 'en', { numeric: true }))
  cat.sets[s.id] = { at: Date.now(), release: set.releaseDate, cards }
  done++
}
await writeFile(`${OUT}/abbina/catalogo.json`, JSON.stringify(cat))
console.log(`Catalogo: ${done} set rinfrescati, ${Object.keys(cat.sets).length} in tutto su ${todo.length}`)

// nomi → carte, per comporre le regole nell'app («una carta di Umbreon»)
const n = {}
for (const s of Object.values(cat.sets)) for (const c of s.cards) (n[c[2]] ??= []).push(c[0])
await writeFile(`${OUT}/abbina/nomi.json`, JSON.stringify({ at: new Date().toISOString().slice(0, 10), n, s: Object.fromEntries(all.map((s) => [s.id, s.name])) }))

// uscite dei set con lo storico settimanale, per provare le strategie (lib/strategyCore.ts)
try {
  const { map } = JSON.parse(await readFile(`${OUT}/storico/indice.json`, 'utf8'))
  const u = Object.fromEntries(Object.entries(map.rel).filter(([, d]) => d >= '2023-12-01'))
  await writeFile(`${OUT}/abbina/uscite.json`, JSON.stringify({ at: new Date().toISOString().slice(0, 10), u, s: Object.fromEntries(all.filter((s) => u[s.id]).map((s) => [s.id, s.name])) }))
} catch (e) {
  console.log(`Uscite non scritte: ${e.message}`)
}

// ---------- 2. listino di stanotte ----------
const byExp = new Map()
const expOf = new Map()
const names = new Map()
for (const f of await readdir(`${OUT}/cardmarket/e`)) {
  const e = Number(f.replace('.json', ''))
  const { rows } = await json(`${OUT}/cardmarket/e/${f}`)
  byExp.set(e, rows)
  for (const r of rows) {
    expOf.set(r[0], e)
    const k = baseName(r[1])
    if (!names.has(k)) names.set(k, new Set())
    names.get(k).add(e)
  }
}
let rate = 0.87
try {
  const r = (await (await fetch('https://api.frankfurter.dev/v1/latest?from=USD&to=EUR')).json())?.rates?.EUR
  if (r > 0.5 && r < 1.5) rate = r
} catch {
  /* va bene quello di riserva */
}

// ---------- 3. abbinamento, set per set ----------
let tot = 0
let fixed = 0
let none = 0
for (const [id, s] of Object.entries(cat.sets)) {
  const cards = s.cards.map(([cid, num, name, attacks, cm, usd]) => ({ id: cid, num, name, attacks, cm: cm || undefined, eur: usd ? usd * rate : undefined }))
  const exps = expansionsOf(cards, expOf, byExp, names, baseName)
  if (!exps.length) continue
  const rows = new Map(exps.flatMap((e) => byExp.get(e)).map((r) => [r[0], r]))
  // carte del set che su Cardmarket stanno in un'altra espansione (solo se l'espansione del set è quella di TCGdex)
  if (cards.some((c) => c.cm && expOf.get(c.cm) === exps[0])) for (const c of cards) if (c.cm && !rows.has(c.cm) && expOf.has(c.cm)) rows.set(c.cm, byExp.get(expOf.get(c.cm)).find((r) => r[0] === c.cm))
  const res = matchSet(cards, [...rows.values()])
  for (const c of cards) {
    tot++
    if (!res[c.id]) none++
    else if (res[c.id] !== c.cm) fixed++
  }
  await writeFile(`${OUT}/abbina/${id}.json`, JSON.stringify({ at: new Date().toISOString().slice(0, 10), c: res }))
}
console.log(`Abbinamenti: ${tot} carte, ${fixed} corretti rispetto a TCGdex, ${none} senza un prodotto sicuro`)
