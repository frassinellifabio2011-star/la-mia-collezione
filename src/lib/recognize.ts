// Riconoscimento di una carta dalla foto: leggiamo il testo stampato in basso
// (numero "025/198", sigla del set "SVI"…) e cerchiamo le carte corrispondenti.
// La lettura avviene sul dispositivo: la foto non viene inviata a nessun server.
import { db, type CardRec, type Game, type SetRec } from '../db'
import { ensureSetList, loadSetCards, normNum } from './catalog'
import { hintedSets, hypotheses, nameMatch, type SetInfo } from './identifyCore'

export interface Reading {
  num?: string // numero della carta (es. "25", "TG05")
  total?: string // totale stampato (es. "198")
  codes: string[] // possibili sigle del set lette sulla carta
  text: string // testo grezzo letto
}

/** Prepara la foto: ritaglia la parte bassa, scala di grigi e contrasto */
async function prepare(file: Blob): Promise<HTMLCanvasElement[]> {
  const bmp = await createImageBitmap(file)
  const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height))
  const w = Math.round(bmp.width * scale)
  const h = Math.round(bmp.height * scale)
  const make = (sy: number, sh: number) => {
    const c = document.createElement('canvas')
    c.width = w * 2
    c.height = sh * 2
    const ctx = c.getContext('2d')!
    ctx.filter = 'grayscale(1) contrast(1.6)'
    ctx.drawImage(bmp, 0, sy / scale, bmp.width, sh / scale, 0, 0, c.width, c.height)
    return c
  }
  // prima la fascia in basso (dove sta il numero), poi tutta la carta
  const out = [make(Math.round(h * 0.72), Math.round(h * 0.28)), make(0, h)]
  bmp.close()
  return out
}

let workerPromise: Promise<import('tesseract.js').Worker> | null = null
/** Scarica e avvia il lettore del testo in anticipo (prima della fiera, con la rete) */
export const warmOcr = () => getWorker().then(() => undefined)
async function getWorker(onProgress?: (p: number) => void) {
  workerPromise ??= (async () => {
    const { createWorker, PSM } = await import('tesseract.js')
    const w = await createWorker('eng', 1, {
      logger: (m: { status: string; progress: number }) => m.status === 'recognizing text' && onProgress?.(m.progress),
    })
    await w.setParameters({
      tessedit_pageseg_mode: PSM.SPARSE_TEXT,
      tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789/#★ ',
    })
    return w
  })()
  return workerPromise
}

export function parseReading(text: string): Reading {
  const t = text.toUpperCase().replace(/[|]/g, '/').replace(/\s*\/\s*/g, '/')
  const frac = t.match(/\b([A-Z]{0,3}\d{1,3})\/([A-Z]{0,3}\d{2,3})\b/)
  // numero isolato (es. Magic "0123") se non c'è la frazione
  const lone = frac ? undefined : t.match(/\b(\d{3,4})\b/)?.[1]
  // sigle del set: il lettore a volte scambia lettere e cifre simili (5↔S, 1↔I, 0↔O…)
  const LETTER: Record<string, string> = { '5': 'S', '1': 'I', '0': 'O', '8': 'B', '2': 'Z', '6': 'G', '4': 'A', '7': 'T' }
  const raw = (t.match(/\b[A-Z0-9]{3,5}\b/g) ?? []).filter((c) => /[A-Z]/.test(c))
  const codes = [
    ...new Set(
      raw.flatMap((c) => {
        const fixed = c.replace(/[0-9]/g, (d) => LETTER[d] ?? d)
        // "SVIIT": sigla attaccata alla lingua
        const trimmed = fixed.length > 3 ? [fixed.slice(0, 3)] : []
        return [c, fixed, ...trimmed]
      }),
    ),
  ].filter((c) => c.length === 3 && !/^(EN|IT|DE|FR|ES|JP|PT|HP|GX|EX|THE|AND)$/.test(c))
  return { num: frac?.[1] ?? lone, total: frac?.[2], codes, text }
}

/** Legge il testo della carta nella foto */
export async function readCard(file: Blob, onProgress?: (p: number) => void): Promise<Reading> {
  const worker = await getWorker(onProgress)
  // prima la foto (fascia in basso, poi tutta); se non basta, la carta trovata e raddrizzata
  // (misurato: partire dalla carta raddrizzata legge più spesso altri numeri, come i punti vita)
  const { cardTextRegions } = await import('./visual')
  const regions = [...(await prepare(file)), ...(await cardTextRegions(file).catch(() => []))]
  let best: Reading = { codes: [], text: '' }
  for (const r of regions) {
    const { data } = await worker.recognize(r)
    const reading = parseReading(data.text)
    if (reading.num) return { ...reading, codes: [...new Set([...reading.codes, ...best.codes])] }
    best = { ...best, codes: [...best.codes, ...reading.codes], text: best.text + '\n' + data.text }
  }
  return best
}

/** Per i set Pokémon recenti scarichiamo una volta le sigle (SVI, PAL, MEW…) */
async function ensurePokemonCodes() {
  const sets = await db.sets.where('game').equals('pokemon').toArray()
  const recentSeries = [...new Set(sets.sort((a, b) => (b.order ?? 0) - (a.order ?? 0)).map((s) => s.serieId))].slice(0, 3)
  const missing = sets.filter((s) => !s.code && recentSeries.includes(s.serieId))
  await Promise.all(
    missing.map(async (s) => {
      try {
        let r = await fetch(`https://api.tcgdex.net/v2/it/sets/${encodeURIComponent(s.id)}`)
        if (!r.ok) r = await fetch(`https://api.tcgdex.net/v2/en/sets/${encodeURIComponent(s.id)}`)
        const d = await r.json()
        if (d.abbreviation?.official) await db.sets.update(s.key, { code: d.abbreviation.official })
      } catch {
        /* pazienza: si va per numero e totale */
      }
    }),
  )
}

export interface Candidate {
  card: CardRec
  set: SetRec
  score: number // più alto = più probabile
  why?: string[] // perché la proponiamo: numero, sigla, nome, disegno
  d?: number // distanza del disegno dalla foto (più bassa = più simile)
  sim?: number // somiglianza del disegno con il riconoscimento nuovo (0–1, più alta = più simile)
  byArt?: boolean // trovata solo dal disegno (numero non letto o diverso)
}

/** Carte che corrispondono a quanto letto (o scritto a mano) */
export async function findCandidates(r: Pick<Reading, 'num' | 'total' | 'codes'>, games: Game[] = ['pokemon', 'magic']): Promise<Candidate[]> {
  if (!r.num) return []
  for (const g of games) if (g !== 'custom') await ensureSetList(g)
  if (games.includes('pokemon')) await ensurePokemonCodes()
  const sets = (await db.sets.toArray()).filter((s) => games.includes(s.game))
  const codes = new Set(r.codes.map((c) => c.toUpperCase()))
  const total = r.total ? Number(r.total.replace(/\D/g, '')) : undefined

  // set possibili: sigla letta sulla carta, oppure stesso numero ufficiale di carte
  const scored = sets
    .map((s) => {
      let score = 0
      if (s.code && codes.has(s.code.toUpperCase())) score += 10
      if (total && s.official === total) score += 5
      else if (total && s.total === total) score += 3
      return { s, score }
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || (b.s.order ?? 0) - (a.s.order ?? 0))
    .slice(0, 10)

  const out: Candidate[] = []
  for (const { s, score } of scored) {
    try {
      await loadSetCards(s.key)
    } catch {
      continue
    }
    const cards = await db.cards.where('setKey').equals(s.key).toArray()
    const card = cards.find((c) => normNum(c.num) === normNum(r.num!))
    if (card) out.push({ card, set: s, score })
  }
  return out.sort((a, b) => b.score - a.score)
}

/**
 * Legge il numero di una carta di un set personalizzato (es. "#37", "PR3", "37/153"),
 * accettando solo i numeri che esistono in quel set: così gli altri numeri stampati
 * sulla carta non confondono il risultato.
 */
export async function readNumberIn(file: Blob, nums: string[], onProgress?: (p: number) => void): Promise<string | undefined> {
  return (await readNumberDetail(file, nums, onProgress))?.num
}

/** Come readNumberIn, ma dice anche se il numero è "sicuro" (#37, 37/150, PR3) o solo una cifra isolata */
export async function readNumberDetail(file: Blob, nums: string[], onProgress?: (p: number) => void): Promise<{ num: string; strong: boolean } | undefined> {
  const wanted = new Map(nums.map((n) => [normNum(n), n]))
  const worker = await getWorker(onProgress)
  const regions = await prepare(file)
  let weak: string | undefined
  // prima la fascia in basso, poi tutta la carta (alcune carte hanno il numero in alto)
  for (const r of regions) {
    const { data } = await worker.recognize(r)
    const t = data.text.toUpperCase().replace(/[|]/g, '/')
    // in ordine di affidabilità: "#37", "37/153", "PR3", poi un numero isolato
    const strong = [
      ...[...t.matchAll(/#\s*([A-Z]{0,3}\d{1,4})/g)].map((m) => m[1]),
      ...[...t.matchAll(/\b([A-Z]{0,3}\d{1,4})\s*\/\s*\d{1,4}\b/g)].map((m) => m[1]),
      ...[...t.matchAll(/\b([A-Z]{1,3}\d{1,3})\b/g)].map((m) => m[1]),
    ]
    for (const x of strong) {
      const hit = wanted.get(normNum(x))
      if (hit) return { num: hit, strong: true }
    }
    weak ??= [...t.matchAll(/\b(\d{1,4})\b/g)].map((m) => wanted.get(normNum(m[1]))).find(Boolean)
  }
  return weak ? { num: weak, strong: false } : undefined
}

const nameKey = (s: string) =>
  s
    .toUpperCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim()
// "Hilda Berg II" → "HILDA BERG": sulla carta il numero romano spesso non c'è
const baseName = (s: string) => nameKey(s).replace(/\s+(I{1,3}|IV|V|VI{0,3}|IX|X)$/, '')

/**
 * Riconosce una carta di un set personalizzato: prima dal numero stampato, poi — per le
 * carte senza numero, come quelle di Cuphead — dal nome scritto sulla carta.
 * `sure: false` quando più carte hanno lo stesso nome (es. Cuphead normale e promo).
 */
export async function recognizeCustomCard(
  file: Blob,
  cards: { key: string; num: string; name: string; owned?: boolean; taken?: boolean }[],
): Promise<{ key: string; by: 'numero' | 'nome'; sure: boolean } | undefined> {
  const read = await readNumberDetail(
    file,
    cards.map((c) => c.num),
  )
  const byNum = read && cards.find((x) => x.num === read.num)
  if (byNum && read.strong) return { key: byNum.key, by: 'numero', sure: true }
  // dal nome: tutto il testo della carta, cerchiamo il nome più lungo che compare
  const worker = await getWorker()
  const regions = await prepare(file)
  let text = ''
  for (const r of regions) text += ' ' + (await worker.recognize(r)).data.text
  const t = ` ${nameKey(text)} `
  let best: { score: number; list: typeof cards } = { score: 0, list: [] }
  for (const c of cards) {
    const full = nameKey(c.name),
      base = baseName(c.name)
    const score = full.length > 2 && t.includes(` ${full} `) ? full.length + 1 : base.length > 2 && t.includes(` ${base} `) ? base.length : 0
    if (score > best.score) best = { score, list: [c] }
    else if (score && score === best.score) best.list.push(c)
  }
  // nessun nome riconosciuto: resta la cifra isolata, da controllare
  if (!best.list.length) return byNum ? { key: byNum.key, by: 'numero', sure: false } : undefined
  // a parità di nome: prima le carte che hai e non ancora fotografate
  const pick = [...best.list].sort((a, b) => Number(!!a.taken) - Number(!!b.taken) || Number(!!b.owned) - Number(!!a.owned))[0]
  return { key: pick.key, by: 'nome', sure: best.list.length === 1 }
}

/** Le carte su cui fare il confronto a vista: i set che stai collezionando (i più recenti prima) */
export async function lookPool(games: Game[], max = 900): Promise<{ cards: CardRec[]; sets: Map<string, SetRec> }> {
  const owned = (await db.owned.toArray()).filter((o) => o.total > 0 && games.includes(o.game))
  const last = new Map<string, number>()
  for (const o of owned) last.set(o.setKey, Math.max(last.get(o.setKey) ?? 0, o.updatedAt))
  if (games.includes('custom')) for (const s of await db.sets.where('game').equals('custom').toArray()) if (!last.has(s.key)) last.set(s.key, 0)
  const setKeys = [...last.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k)
  const sets = new Map((await db.sets.bulkGet(setKeys)).filter(Boolean).map((s) => [s!.key, s!]))
  const cards: CardRec[] = []
  for (const k of setKeys) {
    if (cards.length >= max) break
    const list = await db.cards.where('setKey').equals(k).toArray()
    cards.push(...list.filter((c) => c.img || c.imgAlt || c.hasPhoto || c.photoKey))
  }
  return { cards: cards.slice(0, max), sets }
}

// ——— Riconoscimento completo da foto ———
// 1. legge il testo nella fascia in basso (carta raddrizzata e foto), poi se serve tutta la carta
// 2. tiene solo le combinazioni numero/totale/sigla che esistono nel catalogo (identifyCore)
// 3. controlla che la carta esista davvero nell'elenco del set
// 4. se restano più carte, legge il nome in alto e confronta il disegno
// 5. se il testo non basta, confronta il disegno con le carte dei set suggeriti (sigla o totale letti) e con le tue

export interface Identified {
  cands: Candidate[]
  read: string // cosa abbiamo letto di utile, es. "025/198 · SVI"
  sure: boolean // una sola carta convincente
  text: string // testo grezzo, per controllo
}

const UNSURE_LOOK = 0.85 // sopra questa distanza il disegno non conferma (misurato su tests/bench-visual.mjs)
// riconoscimento nuovo: soglie misurate su 218 foto simulate (storte, riflessi, luce calda/fredda, sfocate, JPEG)
// di 437 carte (Fiamme Ossidiana + 151): la carta giusta ha di solito 0,72–0,85 (mediana 0,80); quando la prima
// arriva ad almeno 0,72 e stacca la seconda di 0,05 era giusta 157 volte su 157. Prima al primo colpo: 94 su 100.
export const SIM_WEAK = 0.55 // sotto: non somiglia
export const SIM_OK = 0.68 // sopra: il disegno conferma
export const SIM_SURE = 0.72 // sopra (e staccata dalla seconda di 0,05): è lei

/** Legge il testo di un'immagine; con `names` accetta anche minuscole e accenti (per il nome della carta) */
async function ocr(img: HTMLCanvasElement, names = false): Promise<string> {
  const worker = await getWorker()
  if (!names) return (await worker.recognize(img)).data.text
  await worker.setParameters({ tessedit_char_whitelist: '' })
  try {
    return (await worker.recognize(img)).data.text
  } finally {
    await worker.setParameters({ tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789/#★ ' })
  }
}

async function setInfos(games: Game[]): Promise<{ infos: SetInfo[]; sets: Map<string, SetRec> }> {
  for (const g of games) if (g !== 'custom') await ensureSetList(g).catch(() => undefined)
  if (games.includes('pokemon')) await ensurePokemonCodes()
  const list = (await db.sets.toArray()).filter((s) => games.includes(s.game))
  return {
    infos: list.map((s) => ({ key: s.key, game: s.game, official: s.official, total: s.total, code: s.code ?? (s.game === 'magic' ? s.id.toUpperCase() : undefined) })),
    sets: new Map(list.map((s) => [s.key, s])),
  }
}

async function cardsOf(setKey: string): Promise<CardRec[]> {
  try {
    await loadSetCards(setKey)
  } catch {
    /* offline: usiamo quello che c'è già */
  }
  return db.cards.where('setKey').equals(setKey).toArray()
}

export async function identifyPhoto(file: Blob, games: Game[], step: (s: string) => void = () => undefined): Promise<Identified> {
  const { infos, sets } = await setInfos(games)
  const { cardTextRegions, rankByLook } = await import('./visual')
  step('Leggo numero e sigla…')
  const [cardBottom = undefined, cardTop = undefined] = await cardTextRegions(file, [
    [0.82, 1],
    [0.02, 0.13],
  ]).catch(() => [])
  const [photoBottom, photoFull] = await prepare(file)
  const texts: { text: string; bottom?: boolean }[] = []
  const strong = () => (hypotheses(texts, infos)[0]?.score ?? 0) >= 15 // numero, totale e sigla d'accordo
  for (const img of [cardBottom, photoBottom]) {
    if (!img) continue
    texts.push({ text: await ocr(img), bottom: true })
    if (strong()) break
  }
  if (!strong()) {
    step('Leggo tutta la carta…')
    const [, cardFull] = await cardTextRegions(file).catch(() => [])
    for (const img of [cardFull, photoFull]) if (img) texts.push({ text: await ocr(img) })
  }
  const hyps = hypotheses(texts, infos).slice(0, 12)

  // le carte vere dietro le ipotesi (al massimo 8 set da controllare)
  step('Cerco la carta nel catalogo…')
  const cands: Candidate[] = []
  const bySet = new Map<string, CardRec[]>()
  for (const h of hyps) {
    if (!bySet.has(h.setKey)) {
      if (bySet.size >= 8) continue
      bySet.set(h.setKey, await cardsOf(h.setKey))
    }
    const card = bySet.get(h.setKey)!.find((c) => normNum(c.num) === normNum(h.num))
    const set = sets.get(h.setKey)
    if (card && set && !cands.some((c) => c.card.key === card.key)) cands.push({ card, set, score: h.score, why: [...h.why] })
  }

  // il nome in alto: decide tra più carte, o aiuta quando il numero manca
  let nameText = ''
  if (cardTop && cands.length !== 1) {
    step('Leggo il nome…')
    nameText = await ocr(cardTop, true).catch(() => '')
  }
  const addName = (c: Candidate) => {
    const m = nameText ? nameMatch(c.card.name, nameText) : 0
    if (m >= 0.5) {
      c.score += 6 * m
      c.why = [...(c.why ?? []), 'nome']
    }
  }
  cands.forEach(addName)

  // il disegno: conferma la carta letta o la trova tra i set suggeriti e le tue carte
  const looked = async (list: Candidate[]) => {
    const ranked = await rankByLook(file, list.map((c) => ({ ...c.card, _c: c })))
    for (const r of ranked) {
      const c = r.card._c
      c.d = r.d
      const bonus = Math.max(0, Math.min(6, (1.1 - r.d) * 12))
      c.score += bonus
      if (r.d <= UNSURE_LOOK) c.why = [...(c.why ?? []), 'disegno']
    }
  }
  // riconoscimento nuovo (Pokémon): impronta del disegno confrontata con tutto il catalogo
  const dino = games.includes('pokemon') ? await import('./dino') : undefined
  const useDino = !!dino && (await dino.dinoReady().catch(() => false))
  if (useDino && dino) {
    step('Guardo il disegno…')
    try {
      const sims = await dino.simFor(file, cands.map((c) => c.card.key))
      for (const c of cands) {
        const sm = sims.get(c.card.key)
        if (sm == null) continue
        c.sim = sm
        c.score += Math.max(0, Math.min(8, (sm - SIM_WEAK) * 40))
        if (sm >= SIM_OK) c.why = [...(c.why ?? []), 'disegno']
      }
      // quelle senza impronta (Magic, carte con foto tua) col confronto di prima
      const rest = cands.filter((c) => c.sim == null)
      if (rest.length) await looked(rest)
      const bestSim = Math.max(-1, ...cands.map((c) => c.sim ?? -1))
      const { hits } = await dino.nearest(file, 8)
      const top = hits[0]
      // il disegno indica un'altra carta, chiaramente, o il numero non ha trovato niente di convincente
      if (top && (!cands.length || bestSim < SIM_OK || top.sim > bestSim + 0.06)) {
        step('Cerco la carta dal disegno…')
        const hadText = cands.length > 0
        const setsToOpen = [...new Set(hits.filter((h) => h.sim >= SIM_WEAK).map((h) => h.setKey))].slice(0, 4)
        for (const sk of setsToOpen) {
          if (!bySet.has(sk)) bySet.set(sk, await cardsOf(sk).catch(() => []))
        }
        for (const h of hits) {
          // le altre proposte solo se vicine alla prima
          if (h.sim < SIM_WEAK || h.sim < top.sim - 0.12 || cands.some((c) => c.card.key === h.key)) continue
          const card = bySet.get(h.setKey)?.find((c) => c.key === h.key)
          const set = sets.get(h.setKey)
          if (!card || !set) continue
          // "corrisponde: disegno" solo per la più somigliante, se lo è davvero
          const why = h === top && h.sim >= SIM_SURE ? ['disegno'] : []
          const c: Candidate = { card, set, score: 2 + Math.max(0, Math.min(8, (h.sim - SIM_WEAK) * 40)), why, sim: h.sim, byArt: true }
          if (hadText && h.sim > bestSim + 0.06) c.score += 8
          addName(c)
          cands.push(c)
        }
      }
    } catch {
      // modello non caricabile: si va col confronto di prima
      if (cands.length) await looked(cands)
    }
  } else if (cands.length) {
    step('Confronto il disegno…')
    await looked(cands)
  }
  const bestLook = useDino ? (cands.some((c) => (c.sim ?? 0) >= SIM_WEAK) ? 0 : Infinity) : Math.min(...cands.map((c) => c.d ?? Infinity))
  if (!cands.length || bestLook > UNSURE_LOOK) {
    // set indicati dalla sigla o dal totale letti, anche se non li collezioni, più i set che collezioni
    const hinted = hintedSets(texts, infos).slice(0, 4)
    const pool = new Map<string, Candidate>()
    for (const k of hinted) {
      const set = sets.get(k)
      if (set) for (const card of await cardsOf(k)) if (card.img || card.imgAlt) pool.set(card.key, { card, set, score: 2, why: [set.code ? `sigla o totale del set` : 'totale del set'] })
    }
    const mine = await lookPool(games)
    for (const card of mine.cards) if (!pool.has(card.key) && mine.sets.get(card.setKey)) pool.set(card.key, { card, set: mine.sets.get(card.setKey)!, score: 0, why: [] })
    const extra = [...pool.values()].filter((c) => !cands.some((x) => x.card.key === c.card.key))
    if (extra.length) {
      step(`Confronto il disegno con ${extra.length} carte…`)
      if (!nameText && cardTop) nameText = await ocr(cardTop, true).catch(() => '')
      extra.forEach(addName)
      await looked(extra)
      // tra quelle trovate a vista teniamo solo le più somiglianti
      const best = extra.sort((a, b) => (a.d ?? 9) - (b.d ?? 9)).slice(0, 6)
      const hadText = cands.length > 0
      for (const c of best.filter((c) => (c.d ?? 9) < bestLook - 0.15 || !hadText)) {
        // il numero letto non somiglia alla foto e questa sì, chiaramente: vince il disegno
        if (hadText) c.score += 8
        cands.push(c)
      }
    }
  }

  cands.sort((a, b) => b.score - a.score)
  const [a, b] = cands
  const sure =
    !!a &&
    (a.sim != null
      ? // riconoscimento nuovo: disegno molto simile e staccato dalla seconda, oppure disegno e numero d'accordo
        (a.sim >= SIM_SURE && (!b || (b.sim ?? 0) < a.sim - 0.05)) || ((a.why?.length ?? 0) >= 2 && a.sim >= SIM_OK && (!b || a.score - b.score >= 4))
      : (a.why?.length ?? 0) >= 2 && (!b || a.score - b.score >= 4) && (a.d == null || a.d <= UNSURE_LOOK))
  const h0 = hyps[0]
  const read = h0 ? h0.why.map((w) => w.replace(/^numero |^sigla /, '')).join(' · ') : ''
  return { cands: cands.slice(0, 8), read, sure, text: texts.map((t) => t.text).join(' ').replace(/\s+/g, ' ').trim() }
}
