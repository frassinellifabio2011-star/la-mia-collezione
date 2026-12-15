// Ogni mattina (GitHub Actions, vedi .github/workflows/prezzi.yml):
// 1. legge dal tuo Firebase le carte da tenere d'occhio (quelle che hai e i desideri)
// 2. scarica i prezzi di oggi (TCGdex per Pokémon, Scryfall per Magic) e li aggiunge allo storico
// 3. se un desiderio è sotto il tuo prezzo o una tua carta è salita molto, manda una notifica
//
// Modalità (variabile MODE):
//   (vuota)  controllo di ogni mattina
//   prova    manda solo una notifica di prova a tutti i telefoni iscritti
//   set      avvisa dei nuovi set Tomodachi Press (NAMES = elenco dei nomi)
//
// Segreti richiesti: FIREBASE_SERVICE_ACCOUNT (JSON), VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY
// Facoltativo: TELEGRAM_BOT_TOKEN (gli stessi avvisi anche nella chat del bot, se collegato e acceso nell'app)
import admin from 'firebase-admin'
import webpush from 'web-push'
import { tcgdexFetch } from './tcgdex-fetch.mjs'

const MODE = process.env.MODE || ''
const sa = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT || '{}')
admin.initializeApp({ credential: admin.credential.cert(sa) })
const fs = admin.firestore()
webpush.setVapidDetails('https://frassinellifabio2011-star.github.io/la-mia-collezione/', process.env.VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY)

const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Rome' })
const DAY = 86400000
const docId = (k) => k.replace(/\//g, '__')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const euro = (n) => new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' }).format(n)
const APP = 'https://frassinellifabio2011-star.github.io/la-mia-collezione/'

const users = (await fs.collection('users').get()).docs.map((d) => ({ id: d.id, ref: d.ref, ...d.data() }))
console.log(`Dispositivi collegati: ${users.length}, con notifiche: ${users.filter((u) => u.push).length}`)

const TG = process.env.TELEGRAM_BOT_TOKEN || ''
/** Il bot di Telegram è collegato e gli avvisi in chat sono accesi */
const tgOn = (u) => !!(TG && u.tg?.chat && u.tg?.opt?.avvisi !== false)
/** Si può avvisare: notifiche del telefono o chat di Telegram */
const reach = (u) => !!u.push || tgOn(u)
const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

async function sendTg(u, msg) {
  try {
    const link = msg.url ? `\n<a href="${esc(msg.url)}">Apri nell’app</a>` : ''
    const r = await fetch(`https://api.telegram.org/bot${TG}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: u.tg.chat, text: `<b>${esc(msg.title)}</b>\n${esc(msg.body)}${link}`, parse_mode: 'HTML', disable_web_page_preview: true }),
    }).then((x) => x.json())
    return !!r.ok
  } catch {
    return false
  }
}

/** Manda una notifica (telefono e/o Telegram); se il telefono non c'è più, toglie l'iscrizione */
async function send(u, msg) {
  const viaTg = tgOn(u) && msg.tag !== 'prova' ? await sendTg(u, msg) : false
  if (!u.push) return viaTg
  try {
    await webpush.sendNotification(JSON.parse(u.push), JSON.stringify(msg), { TTL: 12 * 3600 })
    return true
  } catch (e) {
    console.log(`  invio non riuscito (${e.statusCode ?? e.message})`)
    if (e.statusCode === 404 || e.statusCode === 410) await u.ref.update({ push: null })
    return viaTg
  }
}

if (MODE === 'prova') {
  let n = 0
  for (const u of users) if (await send(u, { title: 'Gli avvisi funzionano', body: 'Da domani mattina ti avviso se un prezzo cambia.', url: APP, tag: 'prova' })) n++
  console.log(`Notifiche di prova inviate: ${n}`)
  process.exit(0)
}

if (MODE === 'set') {
  const names = (process.env.NAMES || '').split('\n').map((s) => s.trim()).filter(Boolean)
  if (!names.length) process.exit(0)
  let n = 0
  for (const u of users) {
    if (u.prefs?.sets === false) continue
    const body = names.length === 1 ? names[0] : `${names.slice(0, 3).join(', ')}${names.length > 3 ? '…' : ''}`
    if (await send(u, { title: names.length === 1 ? 'Nuovo set Tomodachi Press' : `${names.length} nuovi set Tomodachi Press`, body, url: `${APP}#/esplora/custom`, tag: 'set' })) n++
  }
  console.log(`Avvisi nuovi set inviati: ${n}`)
  process.exit(0)
}

// ---------- 1. carte da controllare ----------
const cards = new Map()
for (const u of users) for (const c of u.watch ?? []) if (c?.k && c.g !== 'custom') cards.set(c.k, c)
console.log(`Carte da controllare: ${cards.size}`)

// ---------- 2. prezzi di oggi ----------
// cambio dollaro → euro, per le carte che TCGdex collega al prodotto Cardmarket sbagliato
let rate = 0.92
try {
  const r = (await (await fetch('https://api.frankfurter.dev/v1/latest?from=USD&to=EUR')).json())?.rates?.EUR
  if (r > 0.5 && r < 1.5) rate = r
} catch {}
const pos = (x) => (typeof x === 'number' && x > 0 ? x : undefined)
function usdOf(tp) {
  for (const k of ['holofoil', 'normal', 'unlimitedHolofoil', '1stEditionHolofoil', 'reverseHolofoil']) {
    const v = pos(tp?.[k]?.marketPrice) ?? pos(tp?.[k]?.midPrice)
    if (v) return v
  }
}

/** TCGdex con più tentativi: ha più server e a volte uno risponde male (es. certificato scaduto) */
async function tcgdex(url) {
  for (let i = 0; i < 8; i++) {
    try {
      const r = await tcgdexFetch(url)
      if (r.ok || r.status === 404) return r
    } catch {}
    await sleep(250 * (i + 1))
  }
  return undefined
}

// carte giapponesi: prezzo americano dal file del set preparato ogni notte (ramo dati, oriente/jp)
const jpSets = new Map()
async function jpPrice(a) {
  const m = /^jp-(\d+)-(\d+)$/.exec(a)
  if (!m) return undefined
  if (!jpSets.has(m[1]))
    jpSets.set(
      m[1],
      fetch(`https://raw.githubusercontent.com/frassinellifabio2011-star/la-mia-collezione/dati/oriente/jp/${m[1]}.json`)
        .then((r) => (r.ok ? r.json() : []))
        .catch(() => []),
    )
  const row = (await jpSets.get(m[1])).find((x) => String(x[0]) === m[2])
  const pr = row?.[5] ?? {}
  const usd = pr.h ?? pr.n ?? pr.f ?? pr.r
  return usd ? { p: Math.round(usd * rate * 100) / 100, usd } : undefined
}

async function priceOf(c) {
  try {
    if (c.g === 'pokemon' && c.a?.startsWith('jp-')) return await jpPrice(c.a)
    if (c.g === 'pokemon') {
      let r = await tcgdex(`https://api.tcgdex.net/v2/it/cards/${encodeURIComponent(c.a)}`)
      // carte che esistono solo nel catalogo inglese
      if (r?.status === 404) r = await tcgdex(`https://api.tcgdex.net/v2/en/cards/${encodeURIComponent(c.a)}`)
      if (!r?.ok) return undefined
      const pricing = (await r.json()).pricing ?? {}
      const cm = pricing.cardmarket ?? {}
      const usd = usdOf(pricing.tcgplayer)
      const v = [cm.trend, cm.avg30, cm.avg].find((x) => typeof x === 'number' && x > 0)
      // stessa regola dell'app: TCGplayer vale oltre 4 volte di più → Cardmarket è la carta sbagliata
      if (usd && (!v || ((usd * rate) / v > 4 && usd * rate > 3))) return { p: Math.round(usd * rate * 100) / 100, usd, cm: pos(cm.idProduct) }
      return v ? { p: v, avg30: cm.avg30 > 0 ? cm.avg30 : undefined, usd, cm: pos(cm.idProduct) } : undefined
    }
    if (c.g === 'magic') {
      await sleep(110) // Scryfall chiede al massimo 10 richieste al secondo
      const r = await fetch(`https://api.scryfall.com/cards/${encodeURIComponent(c.a)}`, { headers: { 'User-Agent': 'LaMiaCollezione/1.0', Accept: 'application/json' } })
      if (!r.ok) return undefined
      const v = Number((await r.json()).prices?.eur)
      return v > 0 ? { p: v } : undefined
    }
  } catch {
    return undefined
  }
}

const todayPrice = new Map()
const list = [...cards.values()]
for (let i = 0; i < list.length; i += 6) {
  const batch = list.slice(i, i + 6)
  const res = await Promise.all(batch.map(priceOf))
  batch.forEach((c, j) => res[j] && todayPrice.set(c.k, res[j]))
}
// più carte dello stesso set sullo stesso prodotto Cardmarket: solo la prima (la più comune) lo tiene
const firstOf = new Map()
for (const c of [...list].sort((a, b) => a.a.localeCompare(b.a, 'en', { numeric: true }))) {
  const t = todayPrice.get(c.k)
  if (!t?.cm || c.g !== 'pokemon') continue
  const id = c.a.slice(0, c.a.lastIndexOf('-')) + ':' + t.cm
  if (!firstOf.has(id)) firstOf.set(id, c.k)
  else if (t.usd) todayPrice.set(c.k, { p: Math.round(t.usd * rate * 100) / 100 })
}
console.log(`Prezzi trovati: ${todayPrice.size}`)
// data per il controllo «i dati sono freschi?»: solo se i prezzi sono arrivati davvero
if (todayPrice.size >= list.length / 2) await fs.collection('prices').doc('_stato').set({ prezzi: Date.now() }, { merge: true })

// storico: aggiunge il punto di oggi
const history = new Map()
const keys = [...todayPrice.keys()]
for (let i = 0; i < keys.length; i += 300) {
  const refs = keys.slice(i, i + 300).map((k) => fs.collection('prices').doc(docId(k)))
  const snaps = await fs.getAll(...refs)
  const batch = fs.batch()
  snaps.forEach((s, j) => {
    const k = keys[i + j]
    const pts = (s.exists ? s.data().points : []) ?? []
    const { p, avg30 } = todayPrice.get(k)
    const next = [...pts.filter((x) => x.d !== today), { d: today, p: Math.round(p * 100) / 100 }].sort((a, b) => a.d.localeCompare(b.d)).slice(-400)
    history.set(k, { points: next, avg30 })
    batch.set(refs[j], { points: next, updatedAt: Date.now() })
  })
  await batch.commit()
}

// ---------- 3. avvisi ----------
// prezzo di un mese fa: mediana dei giorni tra 25 e 40 giorni fa (un giorno strano non conta),
// altrimenti la media Cardmarket a 30 giorni
const priceMonthAgo = (k) => {
  const h = history.get(k)
  if (!h) return undefined
  const from = new Date(Date.now() - 40 * DAY).toLocaleDateString('sv-SE')
  const to = new Date(Date.now() - 25 * DAY).toLocaleDateString('sv-SE')
  const xs = h.points.filter((x) => x.d >= from && x.d <= to).map((x) => x.p).sort((a, b) => a - b)
  if (xs.length >= 2) return xs.length % 2 ? xs[xs.length >> 1] : (xs[xs.length / 2 - 1] + xs[xs.length / 2]) / 2
  return h.avg30
}

// sigillati: listino Cardmarket e possibili ristampe, preparati la notte nel ramo "dati"
const DATI = 'https://raw.githubusercontent.com/frassinellifabio2011-star/la-mia-collezione/dati'
const getDati = async (path) => {
  try {
    const r = await fetch(`${DATI}/${path}`)
    return r.ok ? await r.json() : undefined
  } catch {
    return undefined
  }
}
const needSealed = users.some((u) => reach(u) && (u.sw?.length || u.so?.length))
const sealedNow = new Map()
let reprints = {}
if (needSealed) {
  const [list, rist] = await Promise.all([getDati('cardmarket/sigillati.json'), getDati('sig-storico/ristampe.json')])
  // stesso prezzo che usa l'app: media del mese (o settimana, o tendenza), mai troppo sopra l'offerta più bassa
  for (const r of list?.rows ?? []) {
    const base = r[5] ?? r[7] ?? r[4]
    const low = r[6]
    const p = base == null ? low : low != null ? Math.min(base, low * 1.3) : base
    if (p != null) sealedNow.set(r[0], Math.round(p * 100) / 100)
  }
  reprints = rist ?? {}
  console.log(`Sigillati nel listino: ${sealedNow.size}, possibili ristampe: ${Object.keys(reprints).length}`)
}

let sentTotal = 0
for (const u of users) {
  const sent = { ...(u.sent ?? {}) }
  const recently = (id, days) => sent[id] && Date.now() - sent[id] < days * DAY
  const msgs = []

  if (reach(u) && u.prefs?.wishes !== false) {
    const deals = (u.watch ?? []).filter((c) => c.t != null && todayPrice.has(c.k) && todayPrice.get(c.k).p <= c.t && !recently(`w:${c.k}`, 7))
    if (deals.length) {
      const d = deals[0]
      msgs.push({
        title: deals.length === 1 ? `${d.name} è sotto il tuo prezzo` : `${deals.length} desideri sotto il tuo prezzo`,
        body: deals.length === 1 ? `Oggi ${euro(todayPrice.get(d.k).p)} (il tuo prezzo: ${euro(d.t)}).` : deals.slice(0, 3).map((x) => `${x.name} ${euro(todayPrice.get(x.k).p)}`).join(' · '),
        url: `${APP}#/liste?tab=desideri`,
        tag: 'desideri',
      })
      deals.forEach((x) => (sent[`w:${x.k}`] = Date.now()))
    }
  }

  if (reach(u) && u.prefs?.risers !== false) {
    const risers = (u.watch ?? [])
      .filter((c) => c.n > 0 && !c.manual && todayPrice.has(c.k) && !recently(`r:${c.k}`, 14))
      .map((c) => {
        const now = todayPrice.get(c.k).p
        const old = priceMonthAgo(c.k)
        const avg = todayPrice.get(c.k).avg30
        // salto non confermato dalle vendite del mese, o carta da pochi spiccioli: niente avviso
        if (now < 3 || (avg && now / avg >= 1.35)) return undefined
        return old ? { c, now, pct: ((now - old) / old) * 100, gain: now - old } : undefined
      })
      .filter((r) => r && r.pct >= 25 && r.gain >= 1)
      .sort((a, b) => b.gain * b.c.n - a.gain * a.c.n)
    if (risers.length) {
      const r = risers[0]
      const spare = risers.some((x) => x.c.n > 1)
      msgs.push({
        title: risers.length === 1 ? `${r.c.name} è salita del ${Math.round(r.pct)}%` : `${risers.length} tue carte sono salite di valore`,
        body:
          (risers.length === 1 ? `Ora vale ${euro(r.now)}.` : risers.slice(0, 3).map((x) => `${x.c.name} +${Math.round(x.pct)}%`).join(' · ')) +
          (spare ? ' Hai delle doppie: buon momento per venderle.' : ''),
        url: `${APP}#/statistiche#in-salita`,
        tag: 'salita',
      })
      risers.forEach((x) => (sent[`r:${x.c.k}`] = Date.now()))
    }
  }

  // investimenti: la carta ha raggiunto il prezzo a cui volevi venderla
  if (reach(u) && u.prefs?.risers !== false) {
    const hits = (u.watch ?? []).filter((c) => c.s != null && c.n > 0 && todayPrice.has(c.k) && todayPrice.get(c.k).p >= c.s && !recently(`s:${c.k}`, 14))
    if (hits.length) {
      const h = hits[0]
      msgs.push({
        title: hits.length === 1 ? `${h.name} ha raggiunto il tuo obiettivo` : `${hits.length} investimenti hanno raggiunto l'obiettivo`,
        body: hits.length === 1 ? `Oggi ${euro(todayPrice.get(h.k).p)} (obiettivo: ${euro(h.s)}). Buon momento per venderla.` : hits.slice(0, 3).map((x) => `${x.name} ${euro(todayPrice.get(x.k).p)}`).join(' · '),
        url: `${APP}#/investimenti`,
        tag: 'obiettivo',
      })
      hits.forEach((x) => (sent[`s:${x.k}`] = Date.now()))
    }
  }

  // desideri sigillati: sotto il tuo prezzo o sotto il prezzo di negozio
  if (reach(u) && u.prefs?.wishes !== false && sealedNow.size) {
    const deals = (u.sw ?? [])
      .map((w) => ({ w, p: sealedNow.get(w.id) }))
      .filter(({ w, p }) => p != null && ((w.t != null && p <= w.t) || (w.shop != null && p <= w.shop)) && !recently(`sw:${w.id}`, 7))
    if (deals.length) {
      const { w, p } = deals[0]
      const why = w.t != null && p <= w.t ? `È sotto il tuo prezzo (${euro(w.t)})` : `È sotto il prezzo di negozio (${euro(w.shop)})`
      msgs.push({
        title: deals.length === 1 ? `${w.name} a ${euro(p)}` : `${deals.length} sigillati desiderati sotto il tuo prezzo`,
        body: deals.length === 1 ? `${why}.` : deals.slice(0, 3).map((x) => `${x.w.name} ${euro(x.p)}`).join(' · '),
        url: `${APP}#/sigillati?tab=desideri`,
        tag: 'desideri-sigillati',
      })
      deals.forEach((x) => (sent[`sw:${x.w.id}`] = Date.now()))
    }
  }

  // possibile ristampa di un set di cui hai dei sigillati
  if (reach(u) && u.prefs?.risers !== false) {
    const hits = (u.so ?? []).filter((s) => reprints[s.e] && !recently(`rp:${s.e}`, 21))
    if (hits.length) {
      const s = hits[0]
      const r = reprints[s.e]
      msgs.push({
        title: `Possibile ristampa: ${s.name}`,
        body: `${r.n} prodotti scesi insieme in una settimana (in media ${r.pct}%). Ne hai ${s.n}: guarda l'andamento.`,
        url: `${APP}#/sigillati`,
        tag: 'ristampa',
      })
      hits.forEach((x) => (sent[`rp:${x.e}`] = Date.now()))
    }
  }

  // il 1° del mese: il piano del mese è pronto (solo a chi ha degli investimenti)
  const now = new Date(new Date().toLocaleString('en-US', { timeZone: 'Europe/Rome' }))
  const planId = `plan:${now.getFullYear()}-${now.getMonth() + 1}`
  if (reach(u) && u.prefs?.risers !== false && now.getDate() === 1 && u.inv > 0 && !sent[planId]) {
    const mese = now.toLocaleDateString('it-IT', { month: 'long' })
    msgs.push({
      title: `Il piano di ${mese} è pronto`,
      body: 'Cosa vendere, cosa comprare con il budget e cosa tenere: guardalo in un minuto.',
      url: `${APP}#/piano`,
      tag: 'piano',
    })
    sent[planId] = Date.now()
  }

  // riepilogo della domenica, solo su Telegram (se acceso)
  if (tgOn(u) && u.tg?.opt?.settimana && now.getDay() === 0 && !recently('settimana', 6)) {
    try {
      const snap = JSON.parse(u.askJson ?? 'null')
      if (snap?.total) {
        const prev = u.weekTotal
        const d = prev ? snap.total - prev : 0
        await sendTg(u, {
          title: 'La tua settimana',
          body: `La collezione vale ${euro(snap.total)}${prev ? ` (${d >= 0 ? '+' : ''}${euro(d)} rispetto a domenica scorsa)` : ''}.`,
          url: `${APP}#/valore`,
        })
        sent.settimana = Date.now()
        await u.ref.update({ weekTotal: snap.total })
      }
    } catch {
      /* riassunto non valido: niente riepilogo */
    }
  }

  let ok = 0
  for (const m of msgs) if (await send(u, m)) ok++
  sentTotal += ok
  // dimentica gli avvisi vecchi di più di 60 giorni
  for (const [k, ts] of Object.entries(sent)) if (Date.now() - ts > 60 * DAY) delete sent[k]
  await u.ref.update({ sent, lastRun: Date.now() })
}
console.log(`Notifiche inviate: ${sentTotal}`)
