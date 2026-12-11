// Regole del cacciatore di affari: come cercare una carta su eBay e quali annunci tenere.
// Senza dipendenze, così si può provare da solo (tests/ebay.test.mts).

/** Parole che indicano che l'annuncio non è la carta singola originale che cerchi */
const EXCLUDE = [
  'proxy', 'custom', 'fake', 'replica', 'repro', 'orica', 'non originale', 'not original', 'fan made', 'fanmade',
  'metal', 'metallo', '24k', 'placcata', 'gold plated',
  'lotto', 'lot', 'bundle', 'set completo', 'complete set', 'collezione completa', 'x10', 'x20', 'x50', 'x100',
  'psa', 'cgc', 'bgs', 'beckett', 'graded', 'gradata', 'gradato', 'slab',
  'jumbo', 'oversize', 'oversized',
  'japanese', 'japan', 'jap', 'jpn', 'giapponese', 'giappone', 'chinese', 'cinese', 's-chinese', 't-chinese', 'korean', 'coreana', 'coreano',
  'sleeve', 'bustine', 'bustina', 'booster', 'display', 'etb', 'elite trainer', 'tin', 'blister', 'box',
  'empty', 'vuota', 'vuoto', 'digital', 'digitale', 'code card', 'codice online', 'tcg live', 'ptcgl',
  'cerco', 'wanted', 'scambio solo', 'leggi descrizione',
  // accessori con il nome della carta nel titolo: magneti, custodie, espositori, cornici che "allargano" il disegno
  'magnete', 'magneti', 'magnet', 'magnets', 'magnetic', 'magnetico', 'magnetica', 'magnetici', 'calamita', 'calamite',
  'case', 'cases', 'custodia', 'custodie', 'cover', 'toploader', 'top loader', 'one touch', 'card saver', 'protector', 'protettore', 'protezione',
  'espositore', 'espositori', 'teca', 'acrylic', 'acrilico', 'acrilica', 'plexiglass', 'plexiglas',
  'espansore', 'espansori', 'estensore', 'estensori', 'extender', 'extenders', 'extension', 'artwork', 'art case', 'espansione illustrazione',
  'gradate', 'gradati', 'grading case', 'grading label', 'sticker', 'stickers', 'adesivo', 'adesivi', 'skin', 'poster', 'quadro', 'quadretto',
  'portachiavi', 'keychain', 'playmat', 'tappetino', 'segnalibro', 'spilla', 'stampa 3d', '3d printed', '3d print',
  'per carte', 'per carta', 'for card', 'for cards', 'compatibile', 'compatible',
  'senza carta', 'carta non inclusa', 'carta esclusa', 'no card', 'without card', 'card not included', 'not included', 'senza scheda',
  'keyring', 'charm', 'ciondolo', 'novelty', 'decal', 'decals', 'insert', 'inserto', 'vetrina', 'binder art', 'binder insert', 'incorniciato', 'incorniciata', 'tela',
  'carta di credito', 'carte di credito', 'credit card', 'personalizzato', 'personalizzata', 'inspired', 'non tcg', 'fan art', 'fanart',
  // lotterie e buste a sorpresa: paghi un biglietto, non la carta
  'pokelotteria', 'lotteria', 'estrazione', 'raffle', 'mistero', 'mystery', 'sorpresa',
  'jp',
]
/** Sigle dei set giapponesi e coreani ("SV2a", "S12a"): quelli italiani e inglesi non finiscono con una lettera */
const ASIAN_SET = / (sv|sm|s|m)\d{1,2}[a-z] /
/** Accessori per le altre carte, ma in Magic sono versioni vere ("extended art", "borderless frame") */
const EXCLUDE_NOT_MAGIC = ['extended', 'estesa', 'esteso', 'frame', 'cornice']

/** Su eBay "Carte collezionabili singole": fuori da qui ci sono accessori, buste e gadget */
export const SINGLE_CARDS = '183454'
const GRADED = '2750' // condizione "Gradata"
const SMALL = new Set(['ex', 'gx', 'v', 'vmax', 'vstar', 'mega', 'm', 'di', 'de', 'la', 'il', 'lo', 'le', 'of', 'the', 'and', 'e', 'tera', 'radiant', 'radioso'])

export const norm = (s) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9/]+/g, ' ')
    .trim()

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Le parole del nome che contano (es. "Mega Rayquaza-ex" → ["rayquaza"]) */
export function nameWords(name) {
  const w = norm(name).split(/[\s/]+/).filter((x) => x.length >= 3 && !SMALL.has(x))
  return w.length ? w : norm(name).split(/\s+/).filter(Boolean)
}

/** Numero della carta come compare negli annunci: "199/165", "199 / 165", "0199/165", "SVP 085" */
export function numberRegex(num, tot) {
  const n = String(num).replace(/^0+(?=\d)/, '')
  if (!/^\d+$/.test(n)) return new RegExp(`(^|[^a-z0-9])${esc(norm(String(num)))}([^a-z0-9]|$)`)
  if (tot) return new RegExp(`(^|\\D)0*${n}\\s*/\\s*0*${String(tot).replace(/^0+/, '')}(\\D|$)`)
  return new RegExp(`(^|\\D)0*${n}(\\D|$)`)
}

/** Testo da cercare su eBay */
export function buildQuery(c) {
  const name = (c.en || c.name).replace(/-/g, ' ')
  if (c.g === 'magic') return name
  const n = String(c.num).replace(/^0+(?=\d)/, '')
  return c.tot && /^\d+$/.test(n) ? `${name} ${n}/${c.tot}` : `${name} ${c.num}`
}

/** L'annuncio sta fra le carte singole e non è una carta gradata? Restituisce il motivo dello scarto, o null */
export function rejectItem(item) {
  const cats = [...(item.leafCategoryIds ?? []), ...(item.categories ?? []).map((c) => c.categoryId)].map(String)
  if (!cats.includes(SINGLE_CARDS)) return 'non è fra le carte singole'
  if (String(item.conditionId ?? '') === GRADED) return 'gradata'
  return null
}

/** L'annuncio è proprio quella carta? Restituisce il motivo dello scarto, o null se va bene */
export function rejectReason(title, c) {
  const t = ` ${norm(title)} `
  // una parola che fa parte del nome della carta non la fa scartare
  const own = [c.name, c.en].filter(Boolean).map((n) => ` ${norm(n)} `)
  for (const w of c.g === 'magic' ? EXCLUDE : [...EXCLUDE, ...EXCLUDE_NOT_MAGIC])
    if (t.includes(` ${norm(w)} `) && !own.some((n) => n.includes(` ${norm(w)} `))) return `parola "${w}"`
  if (c.g === 'pokemon' && ASIAN_SET.test(t)) return 'set giapponese'
  // il nome: basta una delle parole importanti, in italiano o in inglese
  const words = [...new Set([...nameWords(c.name), ...(c.en ? nameWords(c.en) : [])])]
  if (!words.some((w) => t.includes(` ${w} `) || t.includes(` ${w}`))) return 'nome diverso'
  if (c.g === 'pokemon' && c.num && !numberRegex(c.num, c.tot).test(norm(title))) return 'numero diverso'
  return null
}

/** Condizioni dichiarate dal venditore nella scheda dell'annuncio (testo in varie lingue): NM, EX, GD, PO o null */
export function gradeOf(detail) {
  const d = (detail.conditionDescriptors ?? []).flatMap((x) => (x.values ?? []).map((v) => norm(v.content ?? ''))).join(' ')
  if (/near mint|neuwertig/.test(d)) return 'NM'
  if (/excellent|lightly/.test(d)) return 'EX'
  if (/very good|moderately/.test(d)) return 'GD'
  if (/poor|heavily/.test(d)) return 'PO'
  return null
}

const LANGS = [
  ['it', /^(ita|italian|italiano|italiana|italienisch|italien)$/],
  ['en', /^(eng|english|inglese|englisch|anglais|ingles)$/],
  ['pt', /^(por|portuguese|portoghese|portugues|portugiesisch|portugais)$/],
  ['fr', /^(fra|french|francese|franzosisch|francais|frances)$/],
  ['de', /^(ger|deu|german|tedesco|tedesca|deutsch|allemand|aleman)$/],
  ['es', /^(esp|spanish|spagnolo|spagnola|spanisch|espagnol|espanol)$/],
  ['ja', /^(jap|jpn|japanese|giapponese|japanisch|japonais|japones)$/],
  ['ko', /^(kor|korean|coreano|coreana|koreanisch|coreen)$/],
  ['zh', /^(chi|chinese|cinese|chinesisch|chinois|chino)$/],
]
const langIn = (text) => {
  const words = norm(text).split(/[\s/]+/)
  const hit = LANGS.filter(([, re]) => words.some((w) => re.test(w)))
  return hit.length === 1 ? hit[0][0] : null
}
/** Lingua della carta: dalla scheda dell'annuncio o, se manca, dal titolo; null se non è scritta o è ambigua */
export function langOf(detail, title) {
  const a = (detail.localizedAspects ?? []).find((x) => /^(lingua|language|sprache|langue|idioma)$/.test(norm(x.name ?? '')))
  return (a && langIn(String(a.value))) || langIn(title ?? '')
}

/** Prezzo totale (oggetto + spedizione più economica verso l'Italia); undefined se la spedizione non è nota */
export function totalPrice(item) {
  const p = Number(item.price?.value)
  if (!(p > 0) || item.price?.currency !== 'EUR') return undefined
  const ships = (item.shippingOptions ?? []).map((o) => Number(o.shippingCost?.value)).filter((x) => x >= 0)
  const ship = ships.length ? Math.min(...ships) : undefined
  return ship == null ? undefined : { p, ship, tot: Math.round((p + ship) * 100) / 100 }
}

/** Sotto questo prezzo non è la carta vera: accessorio, copia o biglietto di una lotteria (0 = non lo sappiamo) */
export function floorFor(lim, market) {
  return market && market >= 10 ? Math.round(Math.min(market * 0.35, lim * 0.5) * 100) / 100 : 0
}

/** Soglia sotto cui è un affare: il tuo prezzo, oppure il 25% sotto il prezzo di mercato */
export function limitFor(c, market) {
  if (c.t != null && c.t > 0) return { lim: c.t, why: 't' }
  if (market && market >= 2) return { lim: Math.round(market * 0.75 * 100) / 100, why: 'm' }
  return undefined
}
