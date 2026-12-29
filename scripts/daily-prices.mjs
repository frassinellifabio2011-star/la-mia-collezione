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
import { rowFields, stablePrice } from '../src/lib/cmCore.ts'
import { cls2, numKey, shown2 } from '../src/lib/oracle2.ts'
import { holdText, stratTitle, turns } from '../src/lib/strategyCore.ts'
import { enPrice, eraOf, isWestKey, langPrice, maybeNoIt, NOTHING } from '../src/lib/langPriceCore.ts'
import { matches, nameHit, onlyNew, ruleText } from '../src/lib/rulesCore.ts'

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
const reach = (u) => !!u.push || tgOn(u) || !!u.widget?.key // anche il widget della Home mostra gli avvisi
const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

async function sendTg(u, msg) {
  try {
    // pulsanti sotto l'avviso di una regola (li riceve servizi/bot/api/telegram.mjs)
    const keys = msg.buttons ? { reply_markup: { inline_keyboard: [...(msg.url ? [[{ text: 'Apri nell’app', url: msg.url }]] : []), ...msg.buttons.map((b) => [b])] } } : {}
    const link = msg.url && !msg.buttons ? `\n<a href="${esc(msg.url)}">Apri nell’app</a>` : ''
    const r = await fetch(`https://api.telegram.org/bot${TG}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: u.tg.chat, text: `<b>${esc(msg.title)}</b>\n${esc(msg.body)}${link}`, parse_mode: 'HTML', disable_web_page_preview: true, ...keys }),
    }).then((x) => x.json())
    return !!r.ok
  } catch {
    return false
  }
}

/** Manda una notifica (telefono e/o Telegram); se il telefono non c'è più, toglie l'iscrizione */
async function send(u, msg) {
  // le regole dicono dove avvisare; se quel canale non c'è si usa l'altro
  if (msg.via === 'tg' && tgOn(u) && (await sendTg(u, msg))) return true
  const viaTg = tgOn(u) && msg.tag !== 'prova' && !(msg.via && u.push) ? await sendTg(u, msg) : false
  if (!u.push) return viaTg
  try {
    await webpush.sendNotification(JSON.parse(u.push), JSON.stringify({ title: msg.title, body: msg.body, url: msg.url, tag: msg.tag }), { TTL: 12 * 3600 })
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

// le tue regole (src/lib/rulesCore.ts): si aggiungono le carte che guardano, anche quelle che non hai
const DATI = 'https://raw.githubusercontent.com/frassinellifabio2011-star/la-mia-collezione/dati'
const files = new Map()
const dati = (path) => {
  if (!files.has(path))
    files.set(
      path,
      fetch(`${DATI}/${path}`)
        .then((r) => (r.ok ? r.json() : undefined))
        .catch(() => undefined),
    )
  return files.get(path)
}
for (const u of users) {
  u.ruleList = []
  try {
    const list = JSON.parse(u.rules ?? '[]')
    if (Array.isArray(list)) u.ruleList = list.filter((r) => r?.id && r.on && !((u.ruleOff?.[r.id] ?? 0) > r.at))
  } catch {
    /* elenco rovinato: niente regole oggi */
  }
}
/** Le carte di una regola: [chiave, nome] */
async function cardsOfRule(u, r) {
  const watch = (u.watch ?? []).filter((c) => c.g === 'pokemon')
  if (r.who === 'mine') return watch.filter((c) => c.n > 0).map((c) => [c.k, c.name])
  if (r.who === 'wish') return watch.filter((c) => c.w).map((c) => [c.k, c.name])
  if (r.who !== 'name' && r.who !== 'set') return []
  const sets = (await dati('abbina/catalogo.json'))?.sets ?? {}
  const all = r.who === 'set' ? (sets[String(r.v).replace(/^pokemon:/, '')]?.cards ?? []) : Object.values(sets).flatMap((s) => s.cards.filter((c) => nameHit(r.v ?? '', c[2])))
  return all.slice(0, 400).map((c) => [`pokemon:${c[0]}`, c[2]])
}
for (const u of users)
  for (const r of u.ruleList) {
    r.cards = await cardsOfRule(u, r)
    for (const [k, name] of r.cards) if (!cards.has(k)) cards.set(k, { k, g: 'pokemon', a: k.slice(8), name })
  }
console.log(`Carte da controllare: ${cards.size}, regole accese: ${users.reduce((a, u) => a + u.ruleList.length, 0)}`)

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

// listino Cardmarket di stanotte e abbinamenti (ramo dati): lo stesso calcolo dell'app, così i prezzi sono uguali dappertutto
async function listPrice(a) {
  const id = (await dati(`abbina/${encodeURIComponent(a.slice(0, a.lastIndexOf('-')))}.json`))?.c?.[a]
  const runs = (await dati('cardmarket/idx.json'))?.runs
  if (!id || !runs?.length) return undefined
  const exp = runs.findLast((r) => r[0] <= id)?.[1]
  const row = (await dati(`cardmarket/e/${exp}.json`))?.rows?.find((r) => r[0] === id)
  if (!row) return undefined
  const { price } = stablePrice(rowFields(row))
  return price ? { p: price, avg30: row[5] ?? undefined, cm: id, sure: true } : undefined
}

async function priceOf(c) {
  try {
    if (c.g === 'pokemon' && c.a?.startsWith('jp-')) return await jpPrice(c.a)
    if (c.g === 'pokemon') {
      const ok = await listPrice(c.a)
      if (ok) return ok
      let r = await tcgdex(`https://api.tcgdex.net/v2/it/cards/${encodeURIComponent(c.a)}`)
      // carte che esistono solo nel catalogo inglese
      if (r?.status === 404) r = await tcgdex(`https://api.tcgdex.net/v2/en/cards/${encodeURIComponent(c.a)}`)
      if (!r?.ok) return undefined
      const pricing = (await r.json()).pricing ?? {}
      const cm = pricing.cardmarket ?? {}
      const usd = usdOf(pricing.tcgplayer)
      const v = [cm.trend, cm.avg30, cm.avg].find((x) => typeof x === 'number' && x > 0)
      // stessa regola dell'app: TCGplayer vale oltre 4 volte di più → Cardmarket è la carta sbagliata
      if (usd && (!v || ((usd * rate) / v > 4 && usd * rate > 3))) return { p: Math.round(usd * rate * 100) / 100, usd, us: true, cm: pos(cm.idProduct) }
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
  if (!t?.cm || t.sure || c.g !== 'pokemon') continue
  const id = c.a.slice(0, c.a.lastIndexOf('-')) + ':' + t.cm
  if (!firstOf.has(id)) firstOf.set(id, c.k)
  else if (t.usd) todayPrice.set(c.k, { p: Math.round(t.usd * rate * 100) / 100, us: true })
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
    const { p, avg30, cm, sure } = todayPrice.get(k)
    const old = s.exists ? s.data() : {}
    // prodotto Cardmarket cambiato (collegamento corretto): lo storico era di un'altra carta, si ricomincia
    const lastP = old.points?.at(-1)?.p
    const moved = sure && (old.cm ? old.cm !== cm : lastP > 0 && Math.max(p, lastP) / Math.min(p, lastP) > 2 && Math.abs(p - lastP) > 1)
    const pts = moved ? [] : (old.points ?? [])
    const next = [...pts.filter((x) => x.d !== today), { d: today, p: Math.round(p * 100) / 100 }].sort((a, b) => a.d.localeCompare(b.d)).slice(-400)
    history.set(k, { points: next, avg30 })
    batch.set(refs[j], { points: next, updatedAt: Date.now(), ...(sure ? { cm } : {}) })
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

// l'app dice in che lingua sono i prezzi (u.lg): italiano stimato o inglese, come li mostra lei.
// Telefoni con l'app vecchia: prezzo unico, come prima
const langOf = (u, k, en) => (u.lg === 'IT' && isWestKey(k) && !en && !maybeNoIt(k.slice(8)) ? 'IT' : 'EN')
// quello che l'app ha imparato dai prezzi visti (src/lib/seenCore.ts)
const learnedOf = (u) => {
  if (u.learned) return u.learned
  try {
    const l = JSON.parse(u.pf ?? 'null')
    u.learned = l?.en && l?.it ? l : NOTHING
  } catch {
    u.learned = NOTHING
  }
  return u.learned
}
const enOn = (u, c) => {
  const t = todayPrice.get(c.k)
  return u.lg && isWestKey(c.k) ? enPrice(t.p, c.u, c.k.slice(8), t.us, false, learnedOf(u)) : t.p
}
const priceOn = (u, c) => langPrice(enOn(u, c), langOf(u, c.k, c.en), learnedOf(u))
const lab = (u, c) => (u.lg && isWestKey(c.k) ? (langOf(u, c.k, c.en) === 'IT' ? ' in italiano (stima)' : ' in inglese') : '')

// sigillati: listino Cardmarket e possibili ristampe, preparati la notte nel ramo "dati"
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

// ---------- le tue regole ----------
const oracle2 = (a) => a.slice(0, a.lastIndexOf('-'))
/** Storico settimanale americano e consiglio dell'Oracolo di una carta */
async function weekly(k) {
  const a = k.slice(8)
  const h = await dati(`storico/set/${encodeURIComponent(oracle2(a))}.json`)
  const num = numKey(a.slice(a.lastIndexOf('-') + 1))
  const key = h && Object.keys(h.c).find((x) => numKey(x) === num)
  return key ? { usd: h.c[key], f: h.f?.[num], r: h.r?.[key] } : undefined
}
/** Prezzo di 7, 30 o 90 giorni fa: dallo storico salvato, o dalla variazione dello storico americano */
async function priceAgo(k, days, now) {
  const [a, b] = { 7: [5, 10], 30: [25, 40], 90: [80, 105] }[days]
  const from = new Date(Date.now() - b * DAY).toLocaleDateString('sv-SE')
  const to = new Date(Date.now() - a * DAY).toLocaleDateString('sv-SE')
  const h = history.get(k)
  const xs = (h?.points ?? []).filter((x) => x.d >= from && x.d <= to).map((x) => x.p).sort((x, y) => x - y)
  if (xs.length) return xs[xs.length >> 1]
  if (days === 30 && h?.avg30) return h.avg30
  const usd = (await weekly(k))?.usd
  const last = usd?.at(-1)
  const old = usd?.at(-1 - { 7: 1, 30: 4, 90: 13 }[days])
  return last && old ? (now * old) / last : undefined
}
async function verdictOf(k) {
  const m = await dati('storico/modello.json')
  const w = await weekly(k)
  if (!m || !w?.f) return undefined
  return shown2([w.f[0], w.f[1], w.f[2]], cls2(w.r), m, w.f[4], w.f[5])
}
/** Gli avvisi delle regole di un telefono; aggiorna sent e lo stato «già vera» */
async function ruleMsgs(u, sent, state) {
  const msgs = []
  const mute = new Set(u.ruleMute ?? [])
  const copies = new Map((u.watch ?? []).map((c) => [c.k, c.n]))
  const usBy = new Map((u.watch ?? []).map((c) => [c.k, c.u]))
  // carte che non hai: il prezzo americano dallo storico settimanale
  for (const r of u.ruleList) for (const [k] of r.cards ?? []) if (!usBy.has(k) && isWestKey(k) && eraOf(k.slice(8)) !== 'new') usBy.set(k, ((await weekly(k))?.usd?.findLast((x) => x) ?? 0) * rate || undefined)
  for (const r of u.ruleList) {
    const items =
      r.who === 'sealed'
        ? (u.sw ?? []).map((w) => ({ k: `cm:${w.id}`, name: w.name, p: sealedNow.get(w.id), url: `${APP}#/sigillati?tab=desideri` }))
        : r.cards.map(([k, name]) => ({ k, name: `${name} ${k.slice(k.lastIndexOf('-') + 1)}`, raw: todayPrice.get(k)?.p, p: todayPrice.has(k) ? priceOn(u, { k, u: usBy.get(k) }) : undefined, url: `${APP}#/set/${encodeURIComponent(k.slice(0, k.lastIndexOf('-')))}?carta=${encodeURIComponent(k)}` }))
    const on = []
    for (const it of items) {
      if (!it.p) continue
      const x = { p: it.p, n: copies.get(it.k) ?? 0 }
      if (r.move && r.who !== 'sealed') x.old = ((await priceAgo(it.k, r.move.days, it.raw)) ?? 0) * (it.p / it.raw) || undefined
      // l'Oracolo costa più lavoro: solo se il resto è vero
      if (r.oracle && matches({ ...r, oracle: undefined }, x)) x.verdict = await verdictOf(it.k)
      if (matches(r, x)) on.push({ ...it, ...x })
    }
    const before = state[r.id]
    const fresh = before?.at !== r.at // appena creata o cambiata
    const first = onlyNew(r) && fresh // quelle già vere non sono una novità
    const known = new Set(fresh ? [] : (before?.k ?? []))
    state[r.id] = { at: r.at, k: on.map((x) => x.k).slice(0, 1500) }
    if (first) continue
    const news = on.filter((x) => !known.has(x.k) && !mute.has(`${r.id}|${x.k}`) && !(sent[`ru:${r.id}:${x.k}`] && Date.now() - sent[`ru:${r.id}:${x.k}`] < (r.every - 0.5) * DAY))
    if (!news.length) continue
    news.sort((a, b) => b.p - a.p)
    const off = { text: 'Spegni la regola', callback_data: `r:off:${r.id}` }
    const rule = `Dalla tua regola «${ruleText(r)}».`
    const line = (x) => {
      const ch = x.old ? Math.round((x.p / x.old - 1) * 100) : undefined
      return `Ora costa ${euro(x.p)}${lab(u, { k: x.k })}${x.old ? `, ${{ 7: 'una settimana', 30: 'un mese', 90: 'tre mesi' }[r.move.days]} fa ${euro(x.old)} (${ch > 0 ? '+' : ''}${ch}%)` : ''}.${x.verdict ? ` L’Oracolo dice: ${x.verdict}.` : ''}`
    }
    if (news.length <= 2)
      for (const x of news) {
        const ch = x.old ? Math.abs(Math.round((x.p / x.old - 1) * 100)) : undefined
        const cb = `r:mute:${r.id}:${x.k}`
        msgs.push({
          title: x.old ? `${x.name} è ${r.move.d === 'down' ? 'scesa' : 'salita'} del ${ch}%` : `${x.name}: ${euro(x.p)}`,
          body: `${line(x)}\n${rule}`,
          url: x.url,
          tag: `regola-${r.id}-${x.k}`,
          via: r.via,
          buttons: [...(cb.length <= 64 ? [{ text: r.who === 'sealed' ? 'Non avvisarmi più per questo' : 'Non avvisarmi più per questa carta', callback_data: cb }] : []), off],
        })
      }
    else
      msgs.push({
        title: `${news.length} carte per una tua regola`,
        body: `${news.slice(0, 8).map((x) => `${x.name}: ${euro(x.p)}`).join('\n')}${news.length > 8 ? `\ne altre ${news.length - 8}` : ''}\n${rule}`,
        url: `${APP}#/regole`,
        tag: `regola-${r.id}`,
        via: r.via,
        buttons: [off],
      })
    for (const x of news) sent[`ru:${r.id}:${x.k}`] = Date.now()
  }
  return msgs
}

// ---------- strategie: «avvisami quando è il momento» ----------
async function stratMsgs(u, sent) {
  let list = []
  try {
    list = JSON.parse(u.strats ?? '[]')
  } catch {
    /* elenco rovinato */
  }
  if (!Array.isArray(list) || !list.length) return []
  const [out, names] = [await dati('abbina/uscite.json'), (await dati('abbina/nomi.json'))?.n]
  if (!out?.u) return []
  const recent = Object.entries(out.u).filter(([, d]) => Date.now() - Date.parse(d) < 250 * DAY)
  const hists = Object.fromEntries(await Promise.all(recent.map(async ([id]) => [id, await dati(`storico/set/${encodeURIComponent(id)}.json`)])))
  const byId = new Map()
  for (const [name, ids] of Object.entries(names ?? {})) for (const id of ids) byId.set(`${oracle2(id)}|${numKey(id.slice(id.lastIndexOf('-') + 1))}`, { id, name })
  const msgs = []
  for (const s of list) {
    for (const t of turns(s, hists, Object.fromEntries(recent), today, rate)) {
      if (!t.now) continue
      // comprando dopo un calo si avvisa carta per carta, altrimenti una volta per set
      const key = (num) => `st:${s.id}:${t.set}${s.drop ? `:${num}` : ''}`
      const news = t.cards.filter((c) => !sent[key(c.num)])
      if (!news.length) continue
      const lines = []
      for (const c of news.slice(0, 8)) {
        const card = byId.get(`${t.set}|${numKey(c.num)}`)
        const p = (card && (await listPrice(card.id))?.p) ?? Math.round(c.usd * rate * 100) / 100
        lines.push(`${card?.name ?? 'Carta'} ${c.num}: ${euro(langPrice(u.lg && card ? enPrice(p, c.usd * rate, card.id, false, false, learnedOf(u)) : p, u.lg === 'IT' ? 'IT' : 'EN', learnedOf(u)))}`)
      }
      msgs.push({
        title: `${out.s?.[t.set] ?? t.set}: è il momento`,
        body: `La tua strategia «${stratTitle(s)}, ${holdText(s)}» oggi compra:\n${lines.join('\n')}${news.length > 8 ? `\ne altre ${news.length - 8}` : ''}`,
        url: `${APP}#/strategie/${s.id}?vista=oggi`,
        tag: `strategia-${s.id}-${t.set}`,
      })
      for (const c of news) sent[key(c.num)] = Date.now()
    }
  }
  return msgs
}

/** Valore della collezione per il widget: la fotografia mandata dall'app, con i prezzi di oggi al posto di quelli di allora */
function widgetData(u, msgs) {
  const snap = JSON.parse(u.askJson ?? 'null')
  const prev = u.wData ?? {}
  const now = Date.now()
  let v = snap?.total
  let n = 0
  if (snap?.cards) {
    const snapDay = new Date(snap.at).toLocaleDateString('sv-SE')
    for (const c of snap.cards) {
      n += c.n
      const t = todayPrice.get(c.k)
      const then = history.get(c.k)?.points.filter((x) => x.d <= snapDay).at(-1)?.p
      // prezzo che non si è mosso, o carta senza storico: resta il valore di allora
      if (t && then > 0 && c.p > 0) v += c.n * c.p * (t.p / then - 1)
    }
  }
  const hist = (prev.hist ?? []).filter((x) => x.d !== today)
  if (v != null) hist.push({ d: today, v: Math.round(v * 100) / 100 })
  const last30 = hist.slice(-30)
  const yesterday = last30.length > 1 ? last30.at(-2).v : undefined
  const fresh = msgs.map((m) => ({ t: m.title, b: m.body, u: m.url ?? null, tag: m.tag ?? null, at: now }))
  // avvisi: i nuovi prima, quelli vecchi restano 3 giorni
  const alerts = [...fresh, ...(prev.alerts ?? []).filter((a) => now - a.at < 3 * DAY)].slice(0, 3)
  return { v: v != null ? Math.round(v * 100) / 100 : null, d: v != null && yesterday != null ? Math.round((v - yesterday) * 100) / 100 : null, n, lg: snap?.lg ?? null, hist: last30, alerts, at: now, snapAt: snap?.at ?? null }
}

let sentTotal = 0
for (const u of users) {
  const sent = { ...(u.sent ?? {}) }
  const recently = (id, days) => sent[id] && Date.now() - sent[id] < days * DAY
  const msgs = []
  const switched = (u.lg ? `${u.lg}2` : null) !== (u.lgSeen ?? null)

  if (reach(u) && u.prefs?.wishes !== false) {
    const deals = (u.watch ?? []).filter((c) => c.t != null && todayPrice.has(c.k) && priceOn(u, c) <= c.t && !recently(`w:${c.k}`, 7))
    if (deals.length && switched) {
      // è cambiata la lingua dei prezzi, non il mercato: niente raffica di avvisi
      deals.forEach((x) => (sent[`w:${x.k}`] = Date.now()))
    } else if (deals.length) {
      const d = deals[0]
      msgs.push({
        title: deals.length === 1 ? `${d.name} è sotto il tuo prezzo` : `${deals.length} desideri sotto il tuo prezzo`,
        body: deals.length === 1 ? `Oggi ${euro(priceOn(u, d))}${lab(u, d)} (il tuo prezzo: ${euro(d.t)}).` : deals.slice(0, 3).map((x) => `${x.name} ${euro(priceOn(u, x))}`).join(' · '),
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
        const k = priceOn(u, c) / now
        // carte vecchie: il listino salta a ogni copia rovinata venduta, non è una salita vera
        if (isWestKey(c.k) && eraOf(c.k.slice(8)) !== 'new' && (enOn(u, c) / now > 1.4 || enOn(u, c) / now < 0.7)) return undefined
        return old ? { c, now: now * k, pct: ((now - old) / old) * 100, gain: (now - old) * k } : undefined
      })
      .filter((r) => r && r.pct >= 25 && r.gain >= 1)
      .sort((a, b) => b.gain * b.c.n - a.gain * a.c.n)
    if (risers.length) {
      const r = risers[0]
      const spare = risers.some((x) => x.c.n > 1)
      msgs.push({
        title: risers.length === 1 ? `${r.c.name} è salita del ${Math.round(r.pct)}%` : `${risers.length} tue carte sono salite di valore`,
        body:
          (risers.length === 1 ? `Ora vale ${euro(r.now)}${lab(u, r.c)}.` : risers.slice(0, 3).map((x) => `${x.c.name} +${Math.round(x.pct)}%`).join(' · ')) +
          (spare ? ' Hai delle doppie: buon momento per venderle.' : ''),
        url: `${APP}#/statistiche#in-salita`,
        tag: 'salita',
      })
      risers.forEach((x) => (sent[`r:${x.c.k}`] = Date.now()))
    }
  }

  // investimenti: la carta ha raggiunto il prezzo a cui volevi venderla
  if (reach(u) && u.prefs?.risers !== false) {
    const hits = (u.watch ?? []).filter((c) => c.s != null && c.n > 0 && todayPrice.has(c.k) && priceOn(u, c) >= c.s && !recently(`s:${c.k}`, 14))
    if (hits.length) {
      const h = hits[0]
      msgs.push({
        title: hits.length === 1 ? `${h.name} ha raggiunto il tuo obiettivo` : `${hits.length} investimenti hanno raggiunto l'obiettivo`,
        body: hits.length === 1 ? `Oggi ${euro(priceOn(u, h))}${lab(u, h)} (obiettivo: ${euro(h.s)}). Buon momento per venderla.` : hits.slice(0, 3).map((x) => `${x.name} ${euro(priceOn(u, x))}`).join(' · '),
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
        const prev = u.weekLg === (snap.lg ?? null) || (!u.weekLg && !snap.lg) ? u.weekTotal : undefined // altra lingua: cifre non confrontabili
        const d = prev ? snap.total - prev : 0
        await sendTg(u, {
          title: 'La tua settimana',
          body: `La collezione vale ${euro(snap.total)}${prev ? ` (${d >= 0 ? '+' : ''}${euro(d)} rispetto a domenica scorsa)` : ''}.`,
          url: `${APP}#/valore`,
        })
        sent.settimana = Date.now()
        await u.ref.update({ weekTotal: snap.total, weekLg: snap.lg ?? null })
      }
    } catch {
      /* riassunto non valido: niente riepilogo */
    }
  }

  if (reach(u)) {
    try {
      msgs.push(...(await stratMsgs(u, sent)))
    } catch (e) {
      console.log(`  strategie non controllate: ${e.message}`)
    }
  }

  // le tue regole
  const ruleNow = { ...(u.ruleNow ?? {}) }
  for (const id of Object.keys(ruleNow)) if (!u.ruleList.some((r) => r.id === id)) delete ruleNow[id]
  if (reach(u) && u.ruleList.length) {
    try {
      msgs.push(...(await ruleMsgs(u, sent, ruleNow)))
    } catch (e) {
      console.log(`  regole non controllate: ${e.message}`)
    }
  }

  // widget della Home: valore con i prezzi di oggi e gli ultimi avvisi (li legge servizi/bot/api/widget.mjs)
  if (u.widget?.key) {
    try {
      await u.ref.update({ wData: widgetData(u, msgs) })
    } catch (e) {
      console.log(`  widget non aggiornato: ${e.message}`)
    }
  }

  let ok = 0
  for (const m of msgs) if (await send(u, m)) ok++
  sentTotal += ok
  // dimentica gli avvisi vecchi di più di 60 giorni
  for (const [k, ts] of Object.entries(sent)) if (Date.now() - ts > (k.startsWith('st:') ? 200 : 60) * DAY) delete sent[k]
  await u.ref.update({ sent, ruleNow, lgSeen: u.lg ? `${u.lg}2` : null, lastRun: Date.now() })
}
console.log(`Notifiche inviate: ${sentTotal}`)
