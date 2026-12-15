// Il bot di Telegram (idea 62). Telegram manda qui ogni messaggio; rispondiamo con le API di Telegram.
// - un codice "1234-AB" creato nell'app in Profilo › Telegram collega la chat al telefono
// - una foto finisce in coda: l'app la riconosce alla prossima apertura (la collezione vive sul telefono)
// - «comprato Charizard 199 a 25€ in fiera» (o una foto con «25€ fiera»): in coda con il prezzo, l'app lo segna negli acquisti
// - una domanda: risposta dalla fotografia della collezione che l'app carica (campo "ask"), come in Chiedi
// Salviamo solo l'id della chat e gli id delle foto (cancellati dopo 7 giorni o quando l'app le ha prese).
import { FieldValue } from 'firebase-admin/firestore'
import { isBuy, parseBuy } from './_buy.mjs'
import { aiContext, answer } from './_core.mjs'
import { db, gemini, hookSecret, json, tg } from './_fb.mjs'

const DAY = 86400000
const say = (chat, text) => tg('sendMessage', { chat_id: chat, text, parse_mode: 'HTML', disable_web_page_preview: true })
// **grassetto** → <b>, e niente HTML dai dati
const html = (t) =>
  t
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
const eur = (n) => `${n.toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`

const WHERE = { fiera: 'in fiera', negozio: 'in negozio', cardmarket: 'su Cardmarket', online: 'online', scambio: 'con uno scambio' }
const buyText = (b) => `${b.n > 1 ? `${b.n} copie, ` : ''}${eur(b.p)}${b.w ? ` ${WHERE[b.w]}` : ''}`

/** Mette in coda una foto o un acquisto scritto: l'app li mostra da confermare */
async function enqueue(user, item) {
  const now = Date.now()
  const queue = (user.get('tgIn') ?? []).filter((x) => now - x.at < 7 * DAY && x.id !== item.id).slice(-29)
  queue.push({ ...item, at: now })
  await user.ref.update({ tgIn: queue })
  return queue.length
}

async function userOfChat(chat) {
  const q = await db().collection('users').where('tg.chat', '==', chat).limit(1).get()
  return q.empty ? undefined : q.docs[0]
}

function reply(a) {
  let t = html(a.text)
  if (a.items.length) t += '\n' + a.items.slice(0, 10).map((it) => `• ${html(it.name)} <i>${html(it.sub)}</i>${it.v != null ? ` — ${eur(it.v)}` : ''}`).join('\n')
  return t
}

export async function POST(request) {
  // se qualcosa va storto rispondiamo comunque ok, altrimenti Telegram rimanda lo stesso messaggio all'infinito
  const copy = request.clone()
  try {
    return await handle(request)
  } catch (e) {
    console.error(e)
    const chat = (await copy.json().catch(() => ({}))).message?.chat?.id
    if (chat) await say(chat, 'Ho avuto un problema a leggere i tuoi dati. Riprova tra poco.').catch(() => {})
    return json({ ok: true })
  }
}

/** I pulsanti sotto gli avvisi delle regole: «non avvisarmi più per questa carta», «spegni la regola» */
async function button(cb) {
  const done = (text) => tg('answerCallbackQuery', { callback_query_id: cb.id, text })
  const chat = cb.message?.chat?.id
  const user = chat && (await userOfChat(chat))
  const m = /^r:(off|mute):([a-z0-9]{1,16})(?::(.+))?$/.exec(cb.data ?? '')
  if (!user || !m) {
    await done('Non riesco a farlo: apri l’app, in Valore › Le tue regole.')
    return json({ ok: true })
  }
  if (m[1] === 'off') await user.ref.update({ [`ruleOff.${m[2]}`]: Date.now() })
  else if (m[3]) await user.ref.update({ ruleMute: FieldValue.arrayUnion(`${m[2]}|${m[3]}`) })
  await done(m[1] === 'off' ? 'Regola spenta. La riaccendi nell’app.' : 'Va bene: per questa non ti avviso più.')
  return json({ ok: true })
}

async function handle(request) {
  if (request.headers.get('x-telegram-bot-api-secret-token') !== hookSecret()) return new Response('no', { status: 401 })
  const up = await request.json().catch(() => ({}))
  if (up.callback_query) return button(up.callback_query)
  const m = up.message
  if (!m?.chat?.id || m.chat.type !== 'private') return json({ ok: true })
  const chat = m.chat.id
  const text = (m.text ?? m.caption ?? '').trim()

  // collegamento con il codice dell'app
  const code = /^(\d{4})[- ]?([a-z]{2})$/i.exec(text)
  if (code) {
    const c = `${code[1]}-${code[2].toUpperCase()}`
    const q = await db().collection('users').where('tg.code', '==', c).limit(1).get()
    const doc = q.docs[0]
    if (!doc || (doc.get('tg.exp') ?? 0) < Date.now()) {
      await say(chat, 'Questo codice non è valido o è scaduto. Creane uno nuovo nell’app: Profilo › Telegram.')
      return json({ ok: true })
    }
    // una chat può essere collegata a un solo telefono
    const old = await userOfChat(chat)
    if (old && old.id !== doc.id) await old.ref.update({ 'tg.chat': FieldValue.delete() })
    await doc.ref.update({ 'tg.chat': chat, 'tg.code': FieldValue.delete(), 'tg.exp': FieldValue.delete(), 'tg.linkedAt': Date.now() })
    await say(chat, '<b>Collegato!</b> Ora puoi:\n• mandarmi la foto di una carta (una per foto): la trovi nell’app da confermare\n• scrivermi un acquisto: «comprato Charizard 199 a 25€ in fiera»\n• chiedermi cose come «quanto vale il mio Charizard?» o «cosa mi manca di 151?»\n• ricevere qui gli avvisi, se li hai accesi nell’app.\n\nPer scollegarmi scrivi /stop.')
    return json({ ok: true })
  }

  if (/^\/start/.test(text)) {
    await say(chat, 'Ciao! Sono il bot della tua app <b>La Mia Collezione</b>.\nPer collegarmi apri l’app, vai in <b>Profilo › Telegram</b> e mandami il codice che vedi.')
    return json({ ok: true })
  }

  const user = await userOfChat(chat)
  if (!user) {
    await say(chat, 'Non sono ancora collegato alla tua app. Apri l’app, vai in <b>Profilo › Telegram</b> e mandami il codice.')
    return json({ ok: true })
  }
  const opt = user.get('tg.opt') ?? {}

  if (/^\/stop/.test(text)) {
    await user.ref.update({ 'tg.chat': FieldValue.delete(), tgIn: FieldValue.delete(), askJson: FieldValue.delete() })
    await say(chat, 'Scollegato. Ho cancellato le foto in attesa e il riassunto della collezione. Per ricollegarmi crea un codice nuovo nell’app.')
    return json({ ok: true })
  }

  // foto: in coda per l'app
  const photo = m.photo?.[m.photo.length - 1] ?? (m.document?.mime_type?.startsWith('image/') ? m.document : undefined)
  if (photo) {
    if (opt.foto === false) {
      await say(chat, 'Le foto sono spente: puoi accenderle nell’app, in Profilo › Telegram.')
      return json({ ok: true })
    }
    // didascalia con il prezzo («25€ fiera»): è un acquisto
    const b = text ? parseBuy(text, true) : undefined
    const buy = b?.p ? { p: b.p, n: b.n, ...(b.w ? { w: b.w } : {}) } : undefined
    const waiting = await enqueue(user, { id: photo.file_id, ...(buy ? { buy } : {}) })
    await say(chat, `Foto ricevuta${buy ? ` con l’acquisto: <b>${buyText(buy)}</b>` : ''} (${waiting} in attesa). La trovi nell’app, in Home, da confermare: la riconosce il telefono.`)
    return json({ ok: true })
  }

  if (!text) return json({ ok: true })

  // acquisto scritto a parole: lo cerca e lo conferma l'app
  if (isBuy(text)) {
    const b = parseBuy(text)
    if (!b?.q || !b.p) {
      await say(chat, 'Per segnare un acquisto scrivimi carta e prezzo, per esempio:\n«comprato Charizard 199 a 25€ in fiera»\n\nOppure mandami la foto della carta con scritto «25€ fiera».')
      return json({ ok: true })
    }
    const waiting = await enqueue(user, { id: `t:${m.message_id}`, q: b.q, buy: { p: b.p, n: b.n, ...(b.w ? { w: b.w } : {}) } })
    await say(chat, `Segnato: <b>${html(b.q)}</b>, ${buyText(b)} (${waiting} in attesa). Aprendo l’app lo trovi in Home: confermi la carta giusta e finisce nei tuoi acquisti.`)
    return json({ ok: true })
  }

  if (opt.domande === false) {
    await say(chat, 'Le domande sono spente: puoi accenderle nell’app, in Profilo › Telegram.')
    return json({ ok: true })
  }
  let snap
  try {
    snap = JSON.parse(user.get('askJson') ?? 'null')
  } catch {
    snap = null
  }
  if (!snap) {
    await say(chat, 'Non ho ancora il riassunto della tua collezione: apri l’app una volta e riprova.')
    return json({ ok: true })
  }
  const q = text.replace(/^\/valore\b.*/, 'quanto vale la mia collezione').replace(/^\/piu_care\b.*/, 'le 10 più care')
  const a = answer(q, snap)
  if (a.kind !== 'unknown' || a.text) {
    const age = Math.round((Date.now() - snap.at) / 3600000)
    await say(chat, reply(a) + (age >= 24 ? `\n\n<i>Dati di ${Math.round(age / 24)} giorni fa: apri l’app per aggiornarli.</i>` : ''))
    return json({ ok: true })
  }
  // domanda libera: solo se nell'app hai dato il permesso per Gemini
  if (!user.get('tg.ai')) {
    await say(chat, 'Questa domanda non la capisco da solo. Prova con «quanto vale…», «quante carte di…», «cosa mi manca di…», «le più care». Per le domande libere accendi Gemini nell’app, in Profilo › Telegram.')
    return json({ ok: true })
  }
  const day = new Date().toISOString().slice(0, 10)
  const used = user.get('tg.aiDay') === day ? (user.get('tg.aiN') ?? 0) : 0
  if (used >= 30) {
    await say(chat, 'Per oggi ho già fatto 30 domande a Gemini: riprova domani.')
    return json({ ok: true })
  }
  await user.ref.update({ 'tg.aiDay': day, 'tg.aiN': used + 1 })
  await tg('sendChatAction', { chat_id: chat, action: 'typing' })
  try {
    await say(chat, html(await gemini(text.slice(0, 400), aiContext(text, snap))))
  } catch (e) {
    await say(chat, html(e.message))
  }
  return json({ ok: true })
}
