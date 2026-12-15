// Chiedi alla collezione (idea 60): capisce le domande semplici e risponde dai dati, senza mandare niente fuori.
// Funziona su una "fotografia" compatta della collezione (AskSnap), così lo usa sia l'app sia il bot di Telegram.
// Niente import: si prova da solo (tests/ask.test.mts) e viene copiato nel bot (scripts/bot-core.mjs).

export interface AskCard {
  k: string // chiave della carta
  name: string
  num: string
  set: string // chiave del set
  n: number // copie che hai
  p: number // prezzo di una copia oggi (0 = non noto)
  p30?: number // prezzo di 30 giorni fa
  x?: number // doppie che puoi vendere (tolte quelle da tenere e quelle nei mazzi)
}
/** Un acquisto possibile: consiglio dell'Oracolo (con p) oppure solo un'informazione (senza p) */
export interface AskDeal {
  name: string
  sub: string
  eur: number
  p?: number // probabilità che salga, 0-1
  to?: number // prezzo obiettivo tra 3 mesi
  why?: string
}
export interface AskAdvice {
  cards: AskDeal[] // consigliate dall'Oracolo delle carte
  sealed: AskDeal[] // consigliati dall'Oracolo dei sigillati (vuoto se non supera la prova)
  sealedOk: boolean
  look: AskDeal[] // sigillati che segui o dei set che stai completando: solo prezzi, nessun consiglio
}
export interface AskSet {
  k: string
  name: string
  have: number // carte diverse che hai
  total: number // carte del set
  missing: { name: string; num: string; p: number }[] // le mancanti più care (al massimo 5)
}
export interface AskSnap {
  at: number
  total: number // valore di tutta la collezione
  lg?: string // lingua dei prezzi (IT = italiani stimati)
  cards: AskCard[]
  sets: AskSet[]
  sealed?: { name: string; n: number; p: number }[]
  spent?: { month: number; year: number } // speso in investimenti
  advice?: AskAdvice
}

export interface AskItem {
  k?: string
  name: string
  sub: string
  v?: number
}
export interface AskAnswer {
  kind: 'total' | 'count' | 'cards' | 'missing' | 'top' | 'risers' | 'spent' | 'buy' | 'todo' | 'unknown'
  text: string // risposta in italiano; **grassetto** tra doppi asterischi
  items: AskItem[]
}

export const askNorm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[’'`]/g, ' ')
    .replace(/[^a-z0-9/ ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

const eur = (n: number) => `${n.toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`
const plur = (n: number, one: string, many: string) => `${n.toLocaleString('it-IT')} ${n === 1 ? one : many}`

// parole che non sono il nome di una carta o di un set
const STOP = new Set(
  (
    'quanto quanta quanti quante vale valgono valore costa costano ho mio mia miei mie la il lo le gli i un una uno di del della dei degli delle ' +
    'da dal dalla per a al alla ai e che cosa quali quale carte carta collezione tutta tutte tutto mi manca mancano mancanti finire completare ' +
    'set serie oggi adesso in ne sono ci si con piu meno quante copie copia possiedo dimmi mostrami fammi vedere elenco lista prezzo prezzi ' +
    'euro tot totale sigillati sigillato care cari preziose preziosi costose costosi top salite salita salito saliti aumentate aumentato ' +
    'cresciute cresciuto ultimo ultimi mese mesi anno quest questo speso spesa investimenti investito sono'
  ).split(' '),
)

function nameWords(q: string) {
  return askNorm(q)
    .split(' ')
    .filter((w) => w && !STOP.has(w) && !/^\d+$/.test(w))
}

/** Le carte il cui nome contiene tutte le parole (o il numero della carta) */
function findCards(snap: AskSnap, words: string[]) {
  if (!words.length) return []
  return snap.cards.filter((c) => {
    const n = askNorm(c.name)
    return words.every((w) => n.split(' ').some((x) => x === w || (w.length >= 4 && x.startsWith(w))))
  })
}

/** Il set più adatto alle parole (nome che le contiene tutte, oppure il numero, es. "151") */
function findSet(snap: AskSnap, q: string): AskSet | undefined {
  const t = askNorm(q)
  const toks = t.split(' ').filter((w) => w && !STOP.has(w))
  let best: { s: AskSet; score: number } | undefined
  for (const s of snap.sets) {
    const n = askNorm(s.name)
    const nt = n.split(' ')
    const hit = toks.filter((w) => nt.includes(w) || (w.length >= 4 && nt.some((x) => x.startsWith(w)))).length
    if (!hit) continue
    // conta soprattutto quante parole della domanda tornano; a parità, il set con il nome più corto
    const share = hit / toks.length
    if (share < 0.5) continue
    const score = share + (hit / nt.length) * 0.5
    if (!best || score > best.score) best = { s, score }
  }
  return best?.s
}

const cardItem = (c: AskCard, setName: (k: string) => string): AskItem => ({
  k: c.k,
  name: c.name,
  sub: `${setName(c.set)} · ${c.num}${c.n > 1 ? ` · ×${c.n}` : ''}`,
  v: c.p ? Math.round(c.p * c.n * 100) / 100 : undefined,
})

/** Budget scritto nella domanda: «100€», «100 euro», «budget di 100», «con 50» */
export function budgetOf(question: string): number | undefined {
  const t = question.toLowerCase()
  const N = '(\\d{1,3}(?:\\.\\d{3})+|\\d+(?:,\\d{1,2})?)'
  const m = new RegExp(`${N}\\s*(?:€|euro\\b|eur\\b)`).exec(t) ?? new RegExp(`€\\s*${N}`).exec(t) ?? new RegExp(`\\b(?:budget|spendere|massimo|max|con)\\s+(?:di\\s+|da\\s+)?${N}(?![\\d/])`).exec(t)
  const n = m ? Number(m[1].replace(/\./g, '').replace(',', '.')) : 0
  return n > 0 ? n : undefined
}

/** Più acquisti possibili dentro il budget, partendo dai più promettenti */
function fill(list: AskDeal[], budget: number | undefined, max: number): AskDeal[] {
  if (budget == null) return list.slice(0, max)
  const out: AskDeal[] = []
  let left = budget
  for (const d of list) {
    if (out.length >= max) break
    if (d.eur > left) continue
    out.push(d)
    left -= d.eur
  }
  return out
}
const trustOf = (p: number) => (p >= 0.75 ? 'alta' : p >= 0.6 ? 'media' : 'bassa')
const dealItem = (d: AskDeal): AskItem => ({
  name: d.name,
  sub: [d.sub, d.p != null ? `fiducia ${trustOf(d.p)}` : '', d.to ? `obiettivo ${eur(d.to)}` : ''].filter(Boolean).join(' · '),
  v: d.eur,
})
const sum = (l: AskDeal[]) => l.reduce((a, d) => a + d.eur, 0)

function buyAnswer(question: string, q: string, snap: AskSnap): AskAnswer {
  const adv = snap.advice
  if (!adv) return { kind: 'buy', text: 'Non ho ancora i consigli di acquisto: apri l’app con internet, aspetta qualche secondo e richiedi.', items: [] }
  const budget = budgetOf(question)
  const sealed = /\b(sigillat|box|etb|bust|display|tin\b|elite|blister)/.test(q)
  const cards = !sealed && /\b(carte|carta|singol)/.test(q)
  const intro = budget != null ? `Con **${eur(budget)}** ` : ''
  const note = ' È una stima, non una certezza.'
  const pool = sealed ? adv.sealed : cards ? adv.cards : [...adv.cards, ...adv.sealed].sort((a, b) => (b.p ?? 0) - (a.p ?? 0))
  const pick = fill(pool, budget, 5)
  if (pick.length) {
    const what = sealed ? 'i sigillati' : cards ? 'le carte' : 'gli acquisti'
    return {
      kind: 'buy',
      text: `${intro}${intro ? 'ecco' : 'Ecco'} ${what} che l’Oracolo vede in salita nei prossimi 3 mesi${budget != null ? `: in tutto **${eur(sum(pick))}**` : ''}.${note}`,
      items: pick.map(dealItem),
    }
  }
  if (sealed) {
    const why = adv.sealedOk
      ? `${intro}${intro ? 'l' : 'L'}’Oracolo non vede sigillati da comprare adesso.`
      : 'Oggi **non ti consiglio sigillati da investimento**: nelle prove sul passato l’Oracolo dei sigillati non è abbastanza preciso, e preferisco dirtelo.'
    const look = fill(adv.look, budget, 4)
    const alt = look.length ? undefined : fill(adv.cards, budget, 4)
    return {
      kind: 'buy',
      text: look.length
        ? `${why}\nSe vuoi comprarli per aprirli o completare i tuoi set, ${budget != null ? `con ${eur(budget)} ci stanno questi (in tutto **${eur(sum(look))}**)` : 'guarda questi'}:`
        : alt?.length
          ? `${why}\nL’Oracolo delle carte invece ha dei consigli${budget != null ? ` dentro il budget (in tutto **${eur(sum(alt))}**)` : ''}:`
          : why,
      items: (look.length ? look : (alt ?? [])).map(dealItem),
    }
  }
  return { kind: 'buy', text: `${intro}${intro ? 'l' : 'L'}’Oracolo non ha acquisti da consigliarti adesso: meglio aspettare.`, items: [] }
}

/** Cosa fare con le carte che hai: doppie da vendere, carte salite molto, il set più vicino alla fine */
function todoAnswer(snap: AskSnap, setName: (k: string) => string): AskAnswer {
  const spare = snap.cards.filter((c) => (c.x ?? 0) > 0 && c.p >= 3).sort((a, b) => b.p * b.x! - a.p * a.x!)
  const up = snap.cards.filter((c) => c.n > 0 && c.p >= 5 && c.p30 && c.p / c.p30 >= 1.2 && !spare.includes(c)).sort((a, b) => b.p - b.p30! - (a.p - a.p30!))
  const near = snap.sets.filter((s) => s.total > 0 && s.have < s.total && s.have / s.total >= 0.6).sort((a, b) => b.have / b.total - a.have / a.total)[0]
  const parts: string[] = []
  if (spare.length) parts.push(`**Vendi le doppie**: ${spare.length === 1 ? 'una vale' : `${spare.length} valgono`} almeno 3 € (in tutto circa **${eur(spare.reduce((a, c) => a + c.p * c.x!, 0))}**).`)
  if (up.length) parts.push(`**Guarda quelle salite**: ${up.length === 1 ? 'una carta è cresciuta' : `${up.length} carte sono cresciute`} di oltre il 20% in un mese. Se non ci tieni, può essere un buon momento.`)
  if (near) parts.push(`**Completa ${near.name}**: ti ${near.total - near.have === 1 ? 'manca solo 1 carta' : `mancano ${near.total - near.have} carte`} su ${near.total}.`)
  if (!parts.length) return { kind: 'todo', text: 'Niente di urgente: non hai doppie di valore da vendere né carte salite molto. Tienile così.', items: [] }
  const item = (c: AskCard, why: string): AskItem => ({ k: c.k, name: c.name, sub: `${setName(c.set)} · ${c.num} · ${why}`, v: c.p })
  return {
    kind: 'todo',
    text: parts.join('\n'),
    items: [...spare.slice(0, 5).map((c) => item(c, c.x === 1 ? '1 doppia' : `${c.x} doppie`)), ...up.slice(0, 3).map((c) => item(c, `+${Math.round((c.p / c.p30! - 1) * 100)}% in un mese`))],
  }
}

export function answer(question: string, snap: AskSnap): AskAnswer {
  const q = askNorm(question)
  const sets = new Map(snap.sets.map((s) => [s.k, s.name]))
  const setName = (k: string) => sets.get(k) ?? ''
  const nTop = Number(/\b(\d{1,2})\b/.exec(q)?.[1] ?? 10)
  const owned = snap.cards.filter((c) => c.n > 0)

  // consigli: cosa comprare (anche con un budget), cosa fare o cosa vendere
  const asks = /\b(consigl|convien|dovrei|suggeri|cosa|che|quali|quale|budget)/.test(q)
  if (asks && !/\bmazz|\bspes[oa]\b|\bho (compr|acquist|pres)/.test(q)) {
    if (/\b(compr|acquist|prender|investire|budget)/.test(q)) return buyAnswer(question, q, snap)
    if (/\bvend(ere|o)\b/.test(q) || (/\b(consigl|dovrei|suggeri)/.test(q) && /\b(fare|carte|collezione)\b/.test(q)) || /\b(cosa|che) (faccio|posso fare)\b/.test(q)) return todoAnswer(snap, setName)
  }

  // quanto ho speso
  if (/\bspes[oa]\b|\binvestit/.test(q)) {
    if (!snap.spent) return { kind: 'spent', text: 'So quanto spendi solo per gli investimenti, e non ne hai ancora segnati.', items: [] }
    const year = /\bmese\b/.test(q) ? undefined : snap.spent.year
    return {
      kind: 'spent',
      text: year != null ? `Quest’anno hai speso **${eur(year)}** in investimenti (questo mese ${eur(snap.spent.month)}).` : `Questo mese hai speso **${eur(snap.spent.month)}** in investimenti.`,
      items: [],
    }
  }

  // cosa mi manca di un set
  if (/\b(manca|mancano|mancanti|finire|completare|completo)\b/.test(q)) {
    const s = findSet(snap, question)
    if (!s) return { kind: 'unknown', text: 'Di quale set? Scrivi il nome, per esempio «cosa mi manca di 151».', items: [] }
    const miss = s.total - s.have
    return {
      kind: 'missing',
      text: miss <= 0 ? `**${s.name}** è completo: hai tutte le ${s.total} carte.` : `Di **${s.name}** te ne mancano **${miss} su ${s.total}**.${s.missing.length ? ' Le più care:' : ''}`,
      items: s.missing.map((m) => ({ name: m.name, sub: `${s.name} · ${m.num}`, v: m.p || undefined })),
    }
  }

  // le più care
  if (/\b(piu care|piu cari|piu preziose|piu preziosi|piu costose|valgono di piu|top)\b/.test(q)) {
    const top = [...owned].filter((c) => c.p > 0).sort((a, b) => b.p - a.p).slice(0, Math.min(25, Math.max(1, nTop)))
    return { kind: 'top', text: `Le ${top.length} carte che valgono di più (una copia):`, items: top.map((c) => ({ ...cardItem(c, setName), v: c.p })) }
  }

  // carte salite
  if (/\b(salit|in salita|aumentat|cresciut|guadagnat)/.test(q)) {
    const up = owned
      .filter((c) => c.p > 0 && c.p30 && c.p30 > 0)
      .map((c) => ({ c, d: c.p / c.p30! - 1 }))
      .filter((x) => x.d > 0.02)
      .sort((a, b) => b.d - a.d)
      .slice(0, 10)
    if (!up.length) return { kind: 'risers', text: 'In questo mese nessuna delle tue carte è salita in modo deciso.', items: [] }
    return {
      kind: 'risers',
      text: `Le tue carte più salite in un mese:`,
      items: up.map(({ c, d }) => ({ k: c.k, name: c.name, sub: `${setName(c.set)} · ${c.num} · +${Math.round(d * 100)}%`, v: c.p })),
    }
  }

  const words = nameWords(question)
  const found = findCards(snap, words).filter((c) => c.n > 0)

  // una carta o un Pokémon: quali ho, quante, quanto valgono
  if (words.length && found.length) {
    const copies = found.reduce((a, c) => a + c.n, 0)
    const value = Math.round(found.reduce((a, c) => a + c.p * c.n, 0) * 100) / 100
    const sorted = [...found].sort((a, b) => b.p * b.n - a.p * a.n)
    const best = sorted[0]
    const label = words.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')
    let text: string
    if (found.length === 1) text = `**${best.name}** (${setName(best.set)} · ${best.num}): ne hai ${best.n}${best.p ? `, oggi **${eur(best.p)}** l’una` : ''}.`
    else text = `Hai **${plur(copies, 'carta', 'carte')} di ${label}**${value ? `, in tutto **${eur(value)}**` : ''}. La più preziosa è ${best.name} ${best.num}${best.p ? ` (${eur(best.p)})` : ''}.`
    if (found.length === 1 && best.p && best.p30) {
      const d = Math.round((best.p / best.p30 - 1) * 100)
      if (Math.abs(d) >= 3) text += ` Un mese fa valeva ${eur(best.p30)} (${d > 0 ? '+' : ''}${d}%).`
    }
    return { kind: /\bquant[ei]\b/.test(q) && !/\bval/.test(q) ? 'count' : 'cards', text, items: sorted.slice(0, 12).map((c) => cardItem(c, setName)) }
  }
  if (words.length && !found.length && findCards(snap, words).length === 0 && !/\bcollezione\b/.test(q)) {
    // nome che non hai: forse è un set
    const s = findSet(snap, question)
    if (s) {
      const inSet = owned.filter((c) => c.set === s.k)
      const value = Math.round(inSet.reduce((a, c) => a + c.p * c.n, 0) * 100) / 100
      return {
        kind: 'cards',
        text: `Di **${s.name}** hai **${s.have} carte diverse su ${s.total}**${value ? `, che valgono **${eur(value)}**` : ''}.`,
        items: [...inSet].sort((a, b) => b.p - a.p).slice(0, 8).map((c) => cardItem(c, setName)),
      }
    }
    // una o due parole sembrano un nome; di più è una domanda libera
    if (words.length <= 2) return { kind: 'unknown', text: `Non trovo carte con «${words.join(' ')}» nella tua collezione.`, items: [] }
  }

  // quanto vale tutta la collezione / quante carte ho
  if (/\bval|\bvalore\b|\bvalgono\b/.test(q)) {
    const top = [...owned].sort((a, b) => b.p * b.n - a.p * a.n).slice(0, 3)
    return { kind: 'total', text: `La collezione oggi vale **${eur(snap.total)}**.${top.length ? ' Quelle che pesano di più:' : ''}`, items: top.map((c) => cardItem(c, setName)) }
  }
  if (/\bquant[ei]\b/.test(q)) {
    const copies = owned.reduce((a, c) => a + c.n, 0)
    return {
      kind: 'count',
      text: `Hai **${plur(copies, 'carta', 'carte')}** (${plur(owned.length, 'diversa', 'diverse')}) in ${plur(snap.sets.filter((s) => s.have > 0).length, 'set', 'set')}${snap.sealed?.length ? ` e ${plur(snap.sealed.reduce((a, x) => a + x.n, 0), 'sigillato', 'sigillati')}` : ''}.`,
      items: [],
    }
  }
  return { kind: 'unknown', text: '', items: [] }
}

/** Il riassunto da mandare a un'intelligenza artificiale per le domande libere: solo il necessario */
export function aiContext(question: string, snap: AskSnap, max = 40) {
  const words = nameWords(question)
  const hits = findCards(snap, words).filter((c) => c.n > 0)
  const top = [...snap.cards].filter((c) => c.n > 0).sort((a, b) => b.p * b.n - a.p * a.n)
  const pick = [...new Map([...hits, ...top].map((c) => [c.k, c])).values()].slice(0, max)
  const sets = new Map(snap.sets.map((s) => [s.k, s]))
  return {
    totale_eur: snap.total,
    carte: pick.map((c) => ({ nome: c.name, numero: c.num, set: sets.get(c.set)?.name ?? '', copie: c.n, prezzo_eur: c.p, prezzo_30gg_fa: c.p30 })),
    set: snap.sets
      .filter((s) => s.have > 0)
      .sort((a, b) => b.have - a.have)
      .slice(0, 30)
      .map((s) => ({ nome: s.name, ho: s.have, totale: s.total })),
    sigillati_che_ho: snap.sealed?.slice(0, 20).map((x) => ({ nome: x.name, pezzi: x.n, prezzo_eur: x.p })),
    doppie_vendibili: snap.cards.filter((c) => (c.x ?? 0) > 0 && c.p >= 3).sort((a, b) => b.p - a.p).slice(0, 10).map((c) => ({ nome: c.name, numero: c.num, doppie: c.x, prezzo_eur: c.p })),
    consigli_acquisto_oracolo: snap.advice && [...snap.advice.cards.slice(0, 8), ...snap.advice.sealed.slice(0, 8)].map((d) => ({ nome: d.name, tipo: d.sub, prezzo_eur: d.eur, obiettivo_eur: d.to })),
    oracolo_sigillati_affidabile: snap.advice?.sealedOk,
  }
}
