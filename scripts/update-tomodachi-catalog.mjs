// Aggiorna public/catalog/tomodachi.json con i nuovi set di carte Tomodachi Press.
//
// Legge SOLO la mappa dei prodotti del sito ufficiale (sitemap: il file che i siti
// pubblicano apposta per essere letto dai programmi; robots.txt lo consente), una volta
// a settimana. Riconosce i prodotti che sono set di carte e ne ricava nome e numerazione
// dal titolo, es. "Masterpiece Card Series® • Volume 2: Silver - Lupo Alberto (#37 ~ #81)".
//
// Uso: node scripts/update-tomodachi-catalog.mjs   (scrive i nuovi set in $GITHUB_OUTPUT)
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const FILE = fileURLToPath(new URL('../public/catalog/tomodachi.json', import.meta.url))
const SITE = 'https://tomodachipress.com'
const UA = 'LaMiaCollezione-catalogo/1.0 (aggiornamento settimanale del catalogo personale)'

// è un set di carte? (e non un raccoglitore, buste, libri, confezioni multiple…)
const IS_CARDS = /(card|carte|masterpiece|\bbox\b)/i
const NOT_CARDS = /(binder|sleeve|buste|bundle|\bcase\b|gift|artbook|pagine extra|ristampa|libro|book|poster|tombini|animali)/i

const norm = (s) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
const decode = (s) => s.replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&apos;/g, "'")

async function get(url) {
  const res = await fetch(url, { headers: { 'User-Agent': UA } })
  if (!res.ok) throw new Error(`${url}: errore ${res.status}`)
  return res.text()
}

export function parseProduct(title, handle) {
  const t = decode(title).replace(/®/g, '').replace(/\s+/g, ' ').trim()
  // numerazione: "(#37 ~ #81)" oppure "(PR1 ~ PR9)"
  const m = t.match(/\(\s*#?([A-Z]*)(\d+)\s*[~\-–]\s*#?[A-Z]*(\d+)\s*\)/i)
  const name = t
    .replace(/\(.*?\)/g, '')
    .replace(/\s*-\s*Box Singolo/i, '')
    .replace(/^Box\s+/i, '')
    .replace(/["“”]/g, '')
    .replace(/\s*•\s*/g, ' · ')
    .replace(/\s+-\s+/g, ' – ')
    .replace(/[\s–·-]+$/, '')
    .trim()
  const series = /masterpiece/i.test(name) ? 'Masterpiece Card Series' : name.split(/[:–·]/)[0].trim()
  return {
    id: handle.slice(0, 60),
    series,
    name,
    ...(m ? { from: Number(m[2]), to: Number(m[3]), ...(m[1] ? { prefix: m[1].toUpperCase() } : {}) } : {}),
    source: 'ufficiale',
  }
}

export function isKnown(entry, catalog) {
  const keys = [norm(entry.name)]
  return catalog.sets.some((s) => {
    if (s.id === entry.id) return true
    const mine = [s.name, ...(s.aliases ?? [])].map(norm)
    // stessa numerazione = stesso volume
    if (s.from != null && s.from === entry.from && s.to === entry.to && (s.prefix ?? '') === (entry.prefix ?? '')) return true
    return keys.some((k) => mine.some((a) => a.length > 3 && (k.includes(a) || a.includes(k))))
  })
}

async function main() {
  const catalog = JSON.parse(readFileSync(FILE, 'utf8'))
  const index = await get(`${SITE}/sitemap.xml`)
  // la mappa dei prodotti in italiano (la prima, senza /en/ /fr/…)
  const productMaps = [...index.matchAll(/<loc>([^<]*sitemap_products_[^<]*)<\/loc>/g)]
    .map((m) => decode(m[1]))
    .filter((u) => !/\.com\/[a-z]{2}\//.test(u))
  const found = []
  for (const url of productMaps) {
    const xml = await get(url)
    for (const m of xml.matchAll(/<url>([\s\S]*?)<\/url>/g)) {
      const loc = m[1].match(/<loc>([^<]+)<\/loc>/)?.[1] ?? ''
      const title = m[1].match(/<image:title>([^<]*)<\/image:title>/)?.[1]
      if (!title || !loc.includes('/products/')) continue
      const t = decode(title)
      if (!IS_CARDS.test(t) || NOT_CARDS.test(t)) continue
      found.push(parseProduct(t, loc.split('/products/')[1]))
    }
  }
  const today = new Date().toISOString().slice(0, 10)
  const added = found.filter((e) => !isKnown(e, catalog)).map((e) => ({ ...e, auto: true, addedAt: today }))
  console.log(`Prodotti "carte" sul sito ufficiale: ${found.length}. Nuovi set: ${added.length}.`)
  added.forEach((e) => console.log(' +', e.name, e.from != null ? `(${e.prefix ?? '#'}${e.from}–${e.to})` : '(numerazione da indicare)'))
  if (added.length) {
    catalog.sets.push(...added)
    catalog.updatedAt = today
    writeFileSync(FILE, JSON.stringify(catalog, null, 2) + '\n')
  }
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(process.env.GITHUB_OUTPUT, `added=${added.length}\n`)
    appendFileSync(process.env.GITHUB_OUTPUT, `names<<EOF\n${added.map((e) => `- ${e.name}`).join('\n')}\nEOF\n`)
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((e) => {
    console.error(e.message)
    process.exit(1)
  })
}
