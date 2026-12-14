// Radar dell'hype (ogni notte, nel workflow oracolo.yml → ramo dati, cartella hype/).
// Fonti aperte e senza chiavi:
//  - visite giornaliere alle pagine Wikipedia (inglese) di ogni Pokémon (API ufficiale Wikimedia);
//  - titoli di Google News su carte Pokémon (feed RSS pubblico).
// Scrive hype/oggi.json (chi sta salendo adesso) e hype/storia.json (una riga al giorno, per l'Oracolo).
import { mkdir, readFile, writeFile } from 'node:fs/promises'

const OUT = `${process.env.OUT || 'dati'}/hype`
const UA = 'LaMiaCollezione-hype/1.0 (https://github.com/frassinellifabio2011-star/la-mia-collezione)'
const DAY = 86400000
const ymd = (t) => new Date(t).toISOString().slice(0, 10).replaceAll('-', '')
const iso = (t) => new Date(t).toISOString().slice(0, 10)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function get(url, as = 'json') {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA } })
      if (r.status === 404) return undefined
      if (r.ok) return as === 'json' ? r.json() : r.text()
    } catch {}
    await sleep(800 * (i + 1))
  }
  return undefined
}
const readJson = async (p, d) => {
  try {
    return JSON.parse(await readFile(p, 'utf8'))
  } catch {
    return d
  }
}

await mkdir(OUT, { recursive: true })

// 1. Elenco dei Pokémon (PokeAPI), tenuto in cache: cambia solo quando escono nuove specie
let specie = await readJson(`${OUT}/specie.json`, null)
if (!specie || Date.now() - specie.at > 30 * DAY) {
  const d = await get('https://pokeapi.co/api/v2/pokemon-species?limit=2000')
  if (d?.results?.length) specie = { at: Date.now(), n: d.results.map((x) => x.name) }
}
if (!specie) throw new Error('elenco Pokémon non disponibile')
// "mr-mime" → "Mr. Mime"; i nomi su Wikipedia seguono la grafia ufficiale
const FIX = { 'mr-mime': 'Mr. Mime', 'mime-jr': 'Mime Jr.', 'mr-rime': 'Mr. Rime', farfetchd: "Farfetch'd", sirfetchd: "Sirfetch'd", 'ho-oh': 'Ho-Oh', 'porygon-z': 'Porygon-Z', 'type-null': 'Type: Null', 'jangmo-o': 'Jangmo-o', 'hakamo-o': 'Hakamo-o', 'kommo-o': 'Kommo-o', 'nidoran-f': 'Nidoran♀', 'nidoran-m': 'Nidoran♂', flabebe: 'Flabébé' }
const nice = (s) => FIX[s] ?? s.split('-').map((w) => w[0].toUpperCase() + w.slice(1)).join(' ')
const names = specie.n.map(nice)

// 2. Visite Wikipedia: ultimi 60 giorni (ieri compreso). Le specie senza una pagina propria non contano.
const end = Date.now() - DAY
const start = end - 59 * DAY
const wiki = {}
let i = 0
async function worker() {
  while (i < names.length) {
    const n = names[i++]
    const art = encodeURIComponent(n.replaceAll(' ', '_'))
    const d = await get(`https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/en.wikipedia/all-access/user/${art}/daily/${ymd(start)}00/${ymd(end)}00`)
    const v = d?.items?.map((x) => x.views)
    if (v?.length >= 30) wiki[n] = v
  }
}
await Promise.all(Array.from({ length: 12 }, worker))

// 3. Google News: titoli degli ultimi giorni sulle carte Pokémon
const QUERIES = ['pokemon card', 'pokemon tcg', 'carte pokemon', 'pokemon card price']
const seen = new Set()
const news = []
for (const q of QUERIES) {
  const xml = await get(`https://news.google.com/rss/search?q=${encodeURIComponent(q)}+when:7d&hl=en-US&gl=US&ceid=US:en`, 'text')
  for (const it of xml?.match(/<item>[\s\S]*?<\/item>/g) ?? []) {
    const title = (it.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? '').replace(/<!\[CDATA\[|\]\]>/g, '').replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"')
    const link = it.match(/<link>([\s\S]*?)<\/link>/)?.[1] ?? ''
    const at = Date.parse(it.match(/<pubDate>([\s\S]*?)<\/pubDate>/)?.[1] ?? '')
    if (!title || seen.has(title) || !(at > Date.now() - 8 * DAY)) continue
    seen.add(title)
    news.push({ title, link, at })
  }
  await sleep(500)
}
// nomi da cercare nei titoli: almeno 4 lettere, per non confondere "Mew" con "Mewtwo" si usano i confini di parola
const rx = new Map(names.filter((n) => n.length >= 3).map((n) => [n, new RegExp(`\\b${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i')]))
const newsBy = {}
for (const x of news)
  for (const [n, r] of rx)
    if (r.test(x.title)) (newsBy[n] ??= []).push(x)

// 4. Chi sta salendo: media degli ultimi 3 giorni contro la mediana dei 7-60 giorni prima
const median = (a) => {
  const s = [...a].sort((x, y) => x - y)
  return s.length ? s[Math.floor(s.length / 2)] : 0
}
const rows = Object.entries(wiki).map(([n, v]) => {
  const last = v.slice(-3).reduce((a, b) => a + b, 0) / 3
  const base = median(v.slice(0, -7))
  return { n, last: Math.round(last), base, r: base > 0 ? last / base : 0, v: v.slice(-30), news: newsBy[n]?.length ?? 0 }
})
// titoli: quanti ne ha di solito in una settimana (dalla storia), per capire se è un picco
const storia = await readJson(`${OUT}/storia.json`, { righe: [] })
const past = storia.righe.slice(-60)
const usual = (n) => (past.length >= 14 ? past.reduce((a, x) => a + (x.n?.[n] ?? 0), 0) / past.length : 1)
// pagine troppo poco viste fanno rumore: almeno 25 visite al giorno di solito
const hot = rows
  .filter((x) => (x.base >= 25 && x.r >= 1.5) || (x.news >= 3 && x.news >= 2 * usual(x.n) && x.r >= 1))
  .map((x) => ({ ...x, score: Math.log2(Math.max(1, x.r)) * 2 + Math.min(3, x.news / 2) }))
  .sort((a, b) => b.score - a.score)
  .slice(0, 25)
  .map(({ n, last, base, r, v, news: k }) => ({
    n,
    last,
    base,
    r: Math.round(r * 100) / 100,
    v,
    news: k,
    // un titolo d'esempio, per capire il perché
    t: newsBy[n]?.sort((a, b) => b.at - a.at).slice(0, 2).map((x) => ({ title: x.title, link: x.link, at: iso(x.at) })) ?? [],
  }))

await writeFile(`${OUT}/oggi.json`, JSON.stringify({ at: Date.now(), giorno: iso(end), specie: Object.keys(wiki).length, titoli: news.length, hot }))
await writeFile(`${OUT}/specie.json`, JSON.stringify(specie))

// 5. Storia per l'Oracolo: una riga al giorno con visite di ieri e titoli della settimana (solo i nomi con dati)
const day = iso(end)
storia.righe = storia.righe.filter((x) => x.d !== day)
const w = {}
for (const [n, v] of Object.entries(wiki)) if (v.at(-1) >= 5) w[n] = v.at(-1)
const nn = {}
for (const [n, a] of Object.entries(newsBy)) nn[n] = a.length
storia.righe.push({ d: day, w, n: nn })
storia.righe = storia.righe.sort((a, b) => a.d.localeCompare(b.d)).slice(-800)
await writeFile(`${OUT}/storia.json`, JSON.stringify(storia))

console.log(`Radar dell'hype: ${Object.keys(wiki).length} Pokémon con pagina, ${news.length} titoli, ${hot.length} in salita: ${hot.slice(0, 5).map((x) => `${x.n} ×${x.r}`).join(', ')}`)
