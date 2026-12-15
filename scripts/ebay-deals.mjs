// Cacciatore di affari (GitHub Actions, vedi .github/workflows/affari.yml), ogni 3 ore:
// 1. legge dal tuo Firebase i desideri (con il tuo prezzo massimo)
// 2. cerca le carte su eBay Italia con l'interfaccia ufficiale di eBay (Browse API)
// 3. tiene solo gli annunci che sono proprio quella carta e costano, spedizione compresa,
//    meno del tuo prezzo (o, se non l'hai messo, almeno il 25% meno del prezzo di mercato)
// 4. li salva nel tuo Firebase (li vedi in Desideri) e ti manda una notifica per quelli nuovi
//
// Segreti: FIREBASE_SERVICE_ACCOUNT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY,
//          EBAY_CLIENT_ID e EBAY_CLIENT_SECRET (chiavi "Production" del tuo account sviluppatore eBay)
import admin from 'firebase-admin'
import webpush from 'web-push'
import { SINGLE_CARDS, buildQuery, floorFor, gradeOf, langOf, limitFor, rejectItem, rejectReason, totalPrice } from './ebay-match.mjs'
import { tcgdexFetch } from './tcgdex-fetch.mjs'

const { EBAY_CLIENT_ID, EBAY_CLIENT_SECRET } = process.env
if (!EBAY_CLIENT_ID || !EBAY_CLIENT_SECRET) {
  console.log('Chiavi eBay non ancora inserite (EBAY_CLIENT_ID / EBAY_CLIENT_SECRET): niente da fare.')
  process.exit(0)
}

// Prova del filtro (Actions → Run workflow → "prova"): carte d'esempio fisse, mai i tuoi desideri
// perché il registro è pubblico. Non legge e non scrive niente su Firebase e non manda notifiche.
if (process.env.PROVA === 'true') {
  const { proveFilter } = await import('./ebay-prova.mjs')
  process.exit(await proveFilter(EBAY_CLIENT_ID, EBAY_CLIENT_SECRET))
}

const sa = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT || '{}')
admin.initializeApp({ credential: admin.credential.cert(sa) })
const fs = admin.firestore()
webpush.setVapidDetails('https://frassinellifabio2011-star.github.io/la-mia-collezione/', process.env.VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY)

const DAY = 86400000
const APP = 'https://frassinellifabio2011-star.github.io/la-mia-collezione/'
const docId = (k) => k.replace(/\//g, '__')
const euro = (n) => new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' }).format(n)
const MAX_CARDS = 150 // carte cercate per giro (eBay ne permette 5000 al giorno)

// ---------- accesso a eBay ----------
const tokRes = await fetch('https://api.ebay.com/identity/v1/oauth2/token', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/x-www-form-urlencoded',
    Authorization: 'Basic ' + Buffer.from(`${EBAY_CLIENT_ID}:${EBAY_CLIENT_SECRET}`).toString('base64'),
  },
  body: 'grant_type=client_credentials&scope=' + encodeURIComponent('https://api.ebay.com/oauth/api_scope'),
})
if (!tokRes.ok) {
  console.log(`eBay non accetta le chiavi (${tokRes.status}): controlla EBAY_CLIENT_ID e EBAY_CLIENT_SECRET (devono essere quelle Production).`)
  process.exit(1)
}
const token = (await tokRes.json()).access_token

let failed = 0
async function search(q, lim, floor) {
  const filter = [`price:[${floor ? floor.toFixed(2) : ''}..${lim.toFixed(2)}]`, 'priceCurrency:EUR', 'buyingOptions:{FIXED_PRICE|AUCTION}', 'deliveryCountry:IT'].join(',')
  const url = `https://api.ebay.com/buy/browse/v1/item_summary/search?q=${encodeURIComponent(q)}&category_ids=${SINGLE_CARDS}&filter=${encodeURIComponent(filter)}&sort=price&limit=50`
  const r = await fetch(url, {
    headers: { Authorization: `Bearer ${token}`, 'X-EBAY-C-MARKETPLACE-ID': 'EBAY_IT', 'X-EBAY-C-ENDUSERCTX': 'contextualLocation=country=IT', 'Accept-Language': 'it-IT' },
  })
  if (!r.ok) {
    console.log(`  ricerca "${q}" non riuscita (${r.status})`)
    failed++
    return []
  }
  return (await r.json()).itemSummaries ?? []
}

/** Scheda completa di un annuncio: lì ci sono condizioni e lingua. Se non risponde, si resta senza */
async function detail(id) {
  try {
    const r = await fetch(`https://api.ebay.com/buy/browse/v1/item/${encodeURIComponent(id)}`, {
      headers: { Authorization: `Bearer ${token}`, 'X-EBAY-C-MARKETPLACE-ID': 'EBAY_IT', 'Accept-Language': 'it-IT' },
    })
    return r.ok ? await r.json() : {}
  } catch {
    return {}
  }
}
const ASIAN = new Set(['ja', 'ko', 'zh'])

/** Nome inglese della carta (gli annunci sono spesso in inglese) */
const enCache = new Map()
async function englishName(c) {
  if (c.g !== 'pokemon') return undefined
  if (enCache.has(c.a)) return enCache.get(c.a)
  let en
  for (let i = 0; i < 6 && en === undefined; i++) {
    try {
      const r = await tcgdexFetch(`https://api.tcgdex.net/v2/en/cards/${encodeURIComponent(c.a)}`)
      if (r.ok) en = (await r.json()).name
      else if (r.status === 404) break
    } catch {
      await new Promise((res) => setTimeout(res, 250 * (i + 1)))
    }
  }
  enCache.set(c.a, en)
  return en
}

// ---------- 1. i desideri di tutti i telefoni collegati ----------
const users = (await fs.collection('users').get()).docs.map((d) => ({ id: d.id, ref: d.ref, ...d.data() }))
const wanted = new Map() // carta → dati (la stessa carta si cerca una volta sola)
for (const u of users) for (const c of u.watch ?? []) if (c?.w && c.g !== 'custom') wanted.set(c.k, { ...wanted.get(c.k), ...c, t: Math.max(c.t ?? 0, wanted.get(c.k)?.t ?? 0) || undefined })
console.log(`Desideri da cercare: ${wanted.size}`)

// prezzo di mercato di oggi (dallo storico salvato ogni mattina)
const market = new Map()
const wk = [...wanted.keys()]
for (let i = 0; i < wk.length; i += 300) {
  const snaps = await fs.getAll(...wk.slice(i, i + 300).map((k) => fs.collection('prices').doc(docId(k))))
  snaps.forEach((s, j) => {
    const pts = s.exists ? (s.data().points ?? []) : []
    if (pts.length) market.set(wk[i + j], pts[pts.length - 1].p)
  })
}

// ---------- 2-3. ricerca su eBay ----------
const found = new Map() // carta → annunci buoni, dal più economico
let searched = 0
for (const c of [...wanted.values()].slice(0, MAX_CARDS)) {
  const l = limitFor(c, market.get(c.k))
  if (!l) continue
  const card = { ...c, en: await englishName(c) }
  const floor = floorFor(l.lim, market.get(c.k))
  const items = await search(buildQuery(card), l.lim, floor)
  searched++
  const good = []
  for (const it of items) {
    if (rejectItem(it) || rejectReason(it.title ?? '', card)) continue
    const pr = totalPrice(it)
    if (!pr || pr.tot > l.lim || pr.p < floor) continue
    good.push({
      k: c.k,
      name: c.name,
      id: it.itemId,
      title: it.title.slice(0, 120),
      p: pr.p,
      ship: pr.ship,
      tot: pr.tot,
      url: it.itemWebUrl,
      img: it.image?.imageUrl ?? it.thumbnailImages?.[0]?.imageUrl ?? null,
      cond: it.condition ?? null,
      auction: (it.buyingOptions ?? []).includes('AUCTION') && !(it.buyingOptions ?? []).includes('FIXED_PRICE'),
      ends: it.itemEndDate ?? null,
      from: it.itemLocation?.country ?? null,
      seller: it.seller ? { fb: Number(it.seller.feedbackPercentage) || null, n: it.seller.feedbackScore ?? null } : null,
      lim: l.lim,
      why: l.why,
      mkt: market.get(c.k) ?? null,
    })
  }
  // i 3 più economici, con condizioni e lingua; le asiatiche non dichiarate nel titolo si scoprono qui
  const best = []
  for (const g of good.sort((a, b) => a.tot - b.tot).slice(0, 8)) {
    if (best.length === 3) break
    const d = await detail(g.id)
    const lang = langOf(d, g.title)
    if (ASIAN.has(lang)) continue
    best.push({ ...g, grade: gradeOf(d), lang })
  }
  if (best.length) found.set(c.k, best)
}
console.log(`Carte cercate: ${searched}, con affari: ${found.size}`)
// data per il controllo «i dati sono freschi?»
if (!searched || failed < searched) await fs.collection('prices').doc('_stato').set({ affari: Date.now() }, { merge: true })

// ---------- 4. salva e avvisa ----------
let notified = 0
for (const u of users) {
  const mine = (u.watch ?? []).filter((c) => c?.w && found.has(c.k))
  // gli affari di questo telefono, rispetto al SUO prezzo
  const deals = mine
    .flatMap((c) => found.get(c.k).filter((d) => d.tot <= (limitFor(c, market.get(c.k))?.lim ?? 0)))
    .sort((a, b) => a.tot / a.lim - b.tot / b.lim)
    .slice(0, 40)
  // annunci già segnalati (campo a parte: "sent" lo usa il controllo prezzi del mattino)
  const sent = { ...(u.ebaySent ?? {}) }
  const fresh = deals.filter((d) => !sent[d.id])
  await u.ref.update({ deals, dealsAt: Date.now() })

  if (fresh.length && u.push && u.prefs?.ebay !== false) {
    const d = fresh[0]
    const msg = {
      title: fresh.length === 1 ? `${d.name} su eBay a ${euro(d.tot)}` : `${fresh.length} affari su eBay per i tuoi desideri`,
      body:
        fresh.length === 1
          ? `${d.why === 't' ? `Il tuo prezzo: ${euro(d.lim)}` : `Sul mercato vale ${euro(d.mkt)}`} · spedizione compresa${d.auction ? ' · è un’asta' : ''}.`
          : fresh.slice(0, 3).map((x) => `${x.name} ${euro(x.tot)}`).join(' · '),
      url: `${APP}#/liste?tab=desideri`,
      tag: 'ebay',
    }
    try {
      await webpush.sendNotification(JSON.parse(u.push), JSON.stringify(msg), { TTL: 6 * 3600 })
      notified++
    } catch (e) {
      if (e.statusCode === 404 || e.statusCode === 410) await u.ref.update({ push: null })
    }
  }
  fresh.forEach((d) => (sent[d.id] = Date.now()))
  // dimentica gli annunci visti più di 30 giorni fa
  for (const [k, at] of Object.entries(sent)) if (Date.now() - at > 30 * DAY) delete sent[k]
  await u.ref.update({ ebaySent: sent })
}
console.log(`Notifiche inviate: ${notified}`)
process.exit(0)
