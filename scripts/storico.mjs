// Storico dei prezzi per l'Oracolo (GitHub Actions, .github/workflows/oracolo.yml).
// TCGCSV conserva ogni giorno, da febbraio 2024, i prezzi TCGplayer di tutte le carte (archivi .7z).
// Qui ne prendiamo uno a settimana (la domenica), teniamo solo i Pokémon e li colleghiamo alle carte di TCGdex
// con il numero stampato ("006/165" nel set "151" → sv03.5-006). Risultato: dati/storico/<set>.json,
// una serie settimanale per carta, che l'Oracolo usa per imparare e per disegnare il grafico.
// Uso: OUT=cartella node scripts/storico.mjs   (PASSO=4 prende una domenica ogni 4, per le prove)
import SevenZip from '7z-wasm'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { tcgdexFetch } from './tcgdex-fetch.mjs'

const OUT = (process.env.OUT || 'dati') + '/storico'
const FIRST = '2024-02-11' // prima domenica con l'archivio
const STEP = Number(process.env.PASSO || 1)
// TCGCSV accetta poche decine di archivi all'ora: lo storico arretrato si riempie a blocchi, una notte dopo l'altra
const MAX_NEW = Number(process.env.MAX_SETTIMANE ?? 30)
const CSV = 'https://tcgcsv.com'
const DAY = 86400000

const readJson = async (f, def) => (existsSync(f) ? JSON.parse(await readFile(f, 'utf8')) : def)
async function getJson(url, tries = 5) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = url.includes('tcgdex') ? await tcgdexFetch(url) : await fetch(url, { headers: { 'User-Agent': 'LaMiaCollezione/1.0' } })
      if (r.ok) return await r.json()
      if (r.status === 404) return undefined
    } catch {
      /* si riprova */
    }
    await new Promise((res) => setTimeout(res, 500 * (i + 1)))
  }
  return undefined
}
const norm = (s) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/^[a-z0-9.]+:\s*/, '') // "SV: Scarlet & Violet 151" → "scarlet & violet 151"
    .replace(/^(sm|xy)\s+-\s+/, '') // "SM - Cosmic Eclipse" → "cosmic eclipse"
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
// sigle diverse tra TCGplayer e TCGdex
const ALIAS = { CCC: 'cel25cc', 'CEL:CC': 'cel25cc', CES: 'sm7' }
// gruppi con la stessa sigla di un altro: si decide per numero di gruppo
const GROUP = { 1853: null, 24722: '30th', 24837: '30th-c' }
// rarità giapponesi con il nome inglese equivalente, così l'Oracolo le mette nella stessa classe
const JP_RAR = { 'special art rare': 'Special Illustration Rare', 'character super rare': 'Special Illustration Rare', 'art rare': 'Illustration Rare', 'character rare': 'Illustration Rare', 'super rare': 'Ultra Rare', 'ultra rare': 'Hyper Rare', 'shiny super rare': 'Shiny Ultra Rare', 'shiny rare': 'Shiny Rare', 'mega attack rare': 'Hyper Rare', 'ace spec rare': 'ACE SPEC Rare', 'triple rare': 'Double Rare', 'mega ultra rare': 'Hyper Rare' }
const jpRarity = (r) => JP_RAR[String(r ?? '').toLowerCase()] ?? r ?? ''
const numOf = (v) => (v ? String(v).split('/')[0].trim().toUpperCase() : undefined)

await mkdir(OUT + '/set', { recursive: true })
const meta = await readJson(OUT + '/indice.json', { weeks: [], map: { at: 0, groups: {}, products: {} } })

// ---------- 1. collegamento TCGplayer → TCGdex (rifatto ogni settimana: escono set nuovi) ----------
if (Date.now() - meta.map.at > 6 * DAY || !meta.map.rel || !meta.map.sealed || !meta.map.jp || !meta.map.jpp) {
  const groups = (await getJson(`${CSV}/tcgplayer/3/groups`))?.results ?? []
  const en = (await getJson('https://api.tcgdex.net/v2/en/sets')) ?? []
  const catalog = await readJson((process.env.OUT || 'dati') + '/oracolo/catalogo.json', { sets: {} })
  const byCode = new Map()
  for (const [id, s] of Object.entries(catalog.sets)) if (s.code) byCode.set(String(s.code).toUpperCase(), id)
  const byName = new Map(en.map((s) => [norm(s.name), s.id]))
  const gmap = {}
  for (const g of groups) {
    const n = norm(g.name)
    const ab = String(g.abbreviation ?? '').toUpperCase()
    const id =
      (g.groupId in GROUP ? GROUP[g.groupId] : undefined) ??
      ALIAS[ab] ??
      (/^SM0?\d+$/.test(ab) ? `sm${Number(ab.slice(2))}` : undefined) ??
      byCode.get(ab) ??
      byName.get(n) ??
      byName.get(n.replace(/^(scarlet and violet|sword and shield|sun and moon|xy|mega evolution)\s+/, '')) ??
      undefined
    if (id && GROUP[g.groupId] !== null && !/promo|energ|trainer kit/i.test(g.name)) gmap[g.groupId] = id
  }
  // prodotti di ogni gruppo collegato: numero e rarità
  const products = {}
  // prodotti sigillati (senza numero di carta): buste, box, display, tin… per lo storico dei sigillati
  const sealed = {}
  const ids = Object.keys(gmap)
  let i = 0
  await Promise.all(
    Array.from({ length: 6 }, async () => {
      while (i < ids.length) {
        const gid = ids[i++]
        const res = (await getJson(`${CSV}/tcgplayer/3/${gid}/products`))?.results ?? []
        for (const p of res) {
          const ext = Object.fromEntries((p.extendedData ?? []).map((e) => [e.name, e.value]))
          const num = numOf(ext.Number)
          if (num) products[p.productId] = [gmap[gid], num, ext.Rarity ?? '']
          else if (p.name && !/code card|online code|jumbo|oversize/i.test(p.name)) sealed[p.productId] = [gmap[gid], p.name]
        }
      }
    }),
  )
  // data di uscita di ogni set (la più vecchia tra i gruppi collegati)
  const rel = {}
  for (const g of groups) {
    const id = gmap[g.groupId]
    const d = g.publishedOn?.slice(0, 10)
    if (id && d && (!rel[id] || d < rel[id])) rel[id] = d
  }
  for (const [id, s] of Object.entries(catalog.sets)) if (s.release && rel[id]) rel[id] = s.release
  // sigillati giapponesi (categoria "Pokemon Japan"): un "set" per gruppo TCGplayer, "jp-<gruppo>"
  const jpGroups = (await getJson(`${CSV}/tcgplayer/85/groups`))?.results ?? []
  const jpIds = jpGroups.map((g) => g.groupId)
  // carte giapponesi: una serie per prodotto TCGplayer (i numeri si ripetono: stessa carta con dorso o motivo diverso)
  const jpp = {}
  const jrel = {}
  for (const g of jpGroups) if (g.publishedOn) jrel[`jp-${g.groupId}`] = g.publishedOn.slice(0, 10)
  let j = 0
  await Promise.all(
    Array.from({ length: 6 }, async () => {
      while (j < jpIds.length) {
        const gid = jpIds[j++]
        const res = (await getJson(`${CSV}/tcgplayer/85/${gid}/products`))?.results ?? []
        for (const p of res) {
          const ext = Object.fromEntries((p.extendedData ?? []).map((e) => [e.name, e.value]))
          if (!ext.Number && p.name && !/code card|online code/i.test(p.name)) sealed[p.productId] = [`jp-${gid}`, p.name, 1]
          else if (ext.Number) jpp[p.productId] = [`jp-${gid}`, jpRarity(ext.Rarity)]
        }
      }
    }),
  )
  meta.map = { at: Date.now(), groups: gmap, products, rel, sealed, jp: jpIds.length, jpp, jrel }
  console.log(`Sigillati: ${Object.keys(sealed).length} (di cui giapponesi ${Object.values(sealed).filter((x) => x[2]).length})`)
  console.log(`Collegati ${ids.length} set su ${groups.length}, ${Object.keys(products).length} carte`)
}

// ---------- 2. domeniche che mancano ----------
const sundays = []
const last = new Date(Date.now() - DAY) // l'archivio di oggi arriva in serata
for (let d = new Date(FIRST + 'T12:00:00Z'); d <= last; d = new Date(d.getTime() + 7 * DAY)) sundays.push(d.toISOString().slice(0, 10))
const wanted = sundays.filter((_, k) => k % STEP === 0 || k === sundays.length - 1)
// prima le settimane più recenti: servono subito per il grafico e per i motivi
// i sigillati sono arrivati dopo: per loro lo storico arretrato si recupera a parte (meta.sw)
meta.sw ??= []
meta.jw ??= [] // settimane con le carte giapponesi (arrivate dopo: si recuperano a parte)
const missing = wanted.filter((d) => !meta.weeks.includes(d) || !meta.sw.includes(d) || !meta.jw.includes(d)).reverse().slice(0, MAX_NEW)
console.log(`Settimane già nello storico: ${meta.weeks.length}, da scaricare: ${missing.length}`)

// serie in memoria: set → numero → { data: prezzo }
const series = new Map()
async function setData(id) {
  if (!series.has(id)) {
    // sul disco: { d: [date], r: {numero: rarità}, c: {numero: [prezzi allineati alle date]} }
    const f = await readJson(`${OUT}/set/${id}.json`, { d: [], r: {}, c: {} })
    const p = {}
    for (const [num, arr] of Object.entries(f.c)) arr.forEach((v, k) => v != null && ((p[num] ??= {})[f.d[k]] = v))
    series.set(id, { r: f.r, p })
  }
  return series.get(id)
}
// sigillati: set → { n: {prodotto: nome}, p: {prodotto: {data: prezzo}} }
const sealedSeries = new Map()
async function sealedData(id) {
  if (!sealedSeries.has(id)) {
    const f = await readJson(`${OUT}/sigillati/${id}.json`, { d: [], n: {}, c: {} })
    const p = {}
    for (const [pid, arr] of Object.entries(f.c)) arr.forEach((v, k) => v != null && ((p[pid] ??= {})[f.d[k]] = v))
    sealedSeries.set(id, { n: f.n, p })
  }
  return sealedSeries.get(id)
}
// un prezzo per carta: la versione "normale" o olografica, non la reverse
const RANK = { Holofoil: 0, Normal: 1, '1st Edition Holofoil': 2, 'Unlimited Holofoil': 2, 'Reverse Holofoil': 9 }

const sz = await SevenZip({ print: () => {}, printErr: () => {} })
let misses = 0
for (const date of missing) {
  let buf
  // TCGCSV rallenta chi scarica troppo in fretta (429): pausa tra un archivio e l'altro, e si riprova con calma
  await new Promise((res) => setTimeout(res, 2500))
  for (const d of [date, new Date(new Date(date).getTime() - DAY).toISOString().slice(0, 10)]) {
    for (let t = 0; t < 5 && !buf; t++) {
      const r = await fetch(`${CSV}/archive/tcgplayer/prices-${d}.ppmd.7z`, { headers: { 'User-Agent': 'LaMiaCollezione/1.0' } }).catch(() => undefined)
      if (r?.ok) buf = new Uint8Array(await r.arrayBuffer())
      else if (r?.status === 429) await new Promise((res) => setTimeout(res, 20000 * (t + 1)))
      else break
    }
    if (buf) break
  }
  if (!buf) {
    console.log(`  ${date}: archivio non disponibile, riprovo la prossima volta`)
    if (++misses >= 3) break // probabilmente ci ha fermati per troppe richieste: basta per oggi
    continue
  }
  sz.FS.writeFile('/a.7z', buf)
  try {
    sz.FS.mkdir('/x')
  } catch {
    /* c'è già */
  }
  sz.callMain(['x', '/a.7z', '-o/x', '-y', '-r', '*/3/*', '*/85/*'])
  const day = sz.FS.readdir('/x').find((n) => /^\d{4}-/.test(n))
  let n = 0
  let ns = 0
  const needCards = !meta.weeks.includes(date)
  const needSealed = !meta.sw.includes(date)
  const needJp = !meta.jw.includes(date)
  const best = new Map()
  for (const gid of day ? sz.FS.readdir(`/x/${day}/3`).filter((x) => !x.startsWith('.')) : []) {
    if (!meta.map.groups[gid]) continue
    let rows
    try {
      rows = JSON.parse(sz.FS.readFile(`/x/${day}/3/${gid}/prices`, { encoding: 'utf8' })).results ?? []
    } catch {
      continue
    }
    for (const row of rows) {
      const sp = needSealed && meta.map.sealed[row.productId]
      if (sp) {
        const price = row.marketPrice ?? row.midPrice
        if (price) {
          const s = await sealedData(sp[0])
          s.n[row.productId] = sp[1]
          ;(s.p[row.productId] ??= {})[date] = Math.round(price * 100) / 100
          ns++
        }
        continue
      }
      if (!needCards) continue
      const prod = meta.map.products[row.productId]
      const price = row.marketPrice ?? row.midPrice
      if (!prod || !price) continue
      const k = `${prod[0]}|${prod[1]}`
      const rank = RANK[row.subTypeName] ?? 5
      const prev = best.get(k)
      if (!prev || rank < prev.rank) best.set(k, { rank, price, prod })
    }
  }
  // giapponesi: sigillati e carte
  const bestJp = new Map()
  let nj = 0
  for (const gid of day && (needSealed || needJp) && sz.FS.analyzePath(`/x/${day}/85`).exists ? sz.FS.readdir(`/x/${day}/85`).filter((x) => !x.startsWith('.')) : []) {
    let rows
    try {
      rows = JSON.parse(sz.FS.readFile(`/x/${day}/85/${gid}/prices`, { encoding: 'utf8' })).results ?? []
    } catch {
      continue
    }
    for (const row of rows) {
      const price = row.marketPrice ?? row.midPrice
      if (!price) continue
      const jc = needJp && meta.map.jpp[row.productId]
      if (jc) {
        const rank = RANK[row.subTypeName] ?? 5
        const prev = bestJp.get(row.productId)
        if (!prev || rank < prev.rank) bestJp.set(row.productId, { rank, price, jc })
        continue
      }
      const sp = needSealed && meta.map.sealed[row.productId]
      if (!sp) continue
      const s = await sealedData(sp[0])
      s.n[row.productId] = sp[1]
      ;(s.p[row.productId] ??= {})[date] = Math.round(price * 100) / 100
      ns++
    }
  }
  for (const [pid, { price, jc }] of bestJp) {
    const s = await setData(jc[0])
    ;(s.p[pid] ??= {})[date] = Math.round(price * 100) / 100
    if (jc[1]) s.r[pid] = jc[1]
    nj++
  }
  for (const { price, prod } of best.values()) {
    const s = await setData(prod[0])
    ;(s.p[prod[1]] ??= {})[date] = Math.round(price * 100) / 100
    if (prod[2]) s.r[prod[1]] = prod[2]
    n++
  }
  // libera la memoria del disco virtuale
  const rm = (p) => {
    for (const f of sz.FS.readdir(p)) {
      if (f === '.' || f === '..') continue
      const q = `${p}/${f}`
      if (sz.FS.isDir(sz.FS.stat(q).mode)) {
        rm(q)
        sz.FS.rmdir(q)
      } else sz.FS.unlink(q)
    }
  }
  rm('/x')
  sz.FS.unlink('/a.7z')
  if (needCards) meta.weeks.push(date)
  if (needSealed) meta.sw.push(date)
  if (needJp) meta.jw.push(date)
  console.log(`  ${date}: ${n} carte, ${nj} giapponesi, ${ns} sigillati`)
}
meta.weeks.sort()
meta.sw.sort()
meta.jw.sort()

// ---------- 3. salvataggio: date comuni, prezzi in colonna ----------
for (const [id, s] of series) {
  const d = [...new Set(Object.values(s.p).flatMap((x) => Object.keys(x)))].sort()
  const c = {}
  for (const [num, x] of Object.entries(s.p)) c[num] = d.map((k) => x[k] ?? null)
  await writeFile(`${OUT}/set/${id}.json`, JSON.stringify({ d, r: s.r, c }))
}
await mkdir(OUT + '/sigillati', { recursive: true })
for (const [id, s] of sealedSeries) {
  const d = [...new Set(Object.values(s.p).flatMap((x) => Object.keys(x)))].sort()
  const c = {}
  for (const [pid, x] of Object.entries(s.p)) c[pid] = d.map((k) => x[k] ?? null)
  await writeFile(`${OUT}/sigillati/${id}.json`, JSON.stringify({ d, n: s.n, c }))
}
await writeFile(OUT + '/indice.json', JSON.stringify(meta))
console.log(`Storico: ${meta.weeks.length} settimane, ${series.size} set aggiornati`)
