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
  cards: AskCard[]
  sets: AskSet[]
  sealed?: { name: string; n: number; p: number }[]
  spent?: { month: number; year: number } // speso in investimenti
}

export interface AskItem {
  k?: string
  name: string
  sub: string
  v?: number
}
export interface AskAnswer {
  kind: 'total' | 'count' | 'cards' | 'missing' | 'top' | 'risers' | 'spent' | 'unknown'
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

export function answer(question: string, snap: AskSnap): AskAnswer {
  const q = askNorm(question)
  const sets = new Map(snap.sets.map((s) => [s.k, s.name]))
  const setName = (k: string) => sets.get(k) ?? ''
  const nTop = Number(/\b(\d{1,2})\b/.exec(q)?.[1] ?? 10)
  const owned = snap.cards.filter((c) => c.n > 0)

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
  }
}
