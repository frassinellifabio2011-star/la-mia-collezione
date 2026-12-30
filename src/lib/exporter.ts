// Esportazione della collezione: Excel (più fogli), CSV (reimportabile) e dati per il report PDF.
import { db, type CardRec, type CopyLot, type MovieRec, type OwnedRec, type SetRec, type UniqueRec, type Variant, type WishRec } from '../db'
import { downloadBlob } from './backup'
import { FORMAT_LABEL, movieValue } from './movies'
import { KIND_LABEL, uniqueValue } from './uniques'
import { GAME_LABEL, lotNoPrice, priceFor, VARIANT_LABEL } from './value'

/** Una riga del registro: un gruppo di copie identiche di una carta */
export interface CardLine {
  game: string
  set: SetRec
  card: CardRec
  variant: Variant
  qty: number
  lang?: string
  cond?: string
  firstEd?: boolean
  grade?: string
  location?: string
  unit?: number // valore per copia
  total: number
}

export interface ExportData {
  date: Date
  lines: CardLine[]
  owned: OwnedRec[]
  movies: MovieRec[]
  uniques: UniqueRec[]
  wishlist: (WishRec & { price?: number })[]
  value: { cards: number; movies: number; uniques: number; total: number; paid: number }
}

/** Raccoglie tutto ciò che serve, ordinato per gioco, set e numero */
export async function collectExport(): Promise<ExportData> {
  const owned = (await db.owned.toArray()).filter((o) => o.total > 0)
  const cards = await db.cards.bulkGet(owned.map((o) => o.cardKey))
  const sets = new Map((await db.sets.bulkGet([...new Set(owned.map((o) => o.setKey))])).filter(Boolean).map((s) => [s!.key, s!]))
  const lines: CardLine[] = []

  owned.forEach((o, i) => {
    const card = cards[i]
    const set = sets.get(o.setKey)
    if (!card || !set) return
    for (const [v, q] of Object.entries(o.qty) as [Variant, number][]) {
      let rest = q ?? 0
      const add = (n: number, lot?: CopyLot) => {
        if (n <= 0) return
        const unit = lot && lotNoPrice(card, lot) ? undefined : (lot?.value ?? priceFor(card, v, lot?.lang))
        lines.push({
          game: GAME_LABEL[set.game],
          set,
          card,
          variant: v,
          qty: n,
          lang: lot?.lang,
          cond: lot?.cond,
          firstEd: lot?.firstEd,
          grade: lot?.grade ? `${lot.grade.by} ${lot.grade.score}` : undefined,
          location: lot?.location ?? o.location,
          unit,
          total: (unit ?? 0) * n,
        })
      }
      for (const lot of (o.lots ?? []).filter((l) => l.variant === v)) {
        const n = Math.min(lot.n, rest)
        add(n, lot)
        rest -= n
      }
      add(rest)
    }
  })
  const order = { Pokémon: 0, Magic: 1, 'Le mie serie': 2 } as Record<string, number>
  lines.sort(
    (a, b) =>
      (order[a.game] ?? 9) - (order[b.game] ?? 9) ||
      a.set.name.localeCompare(b.set.name, 'it') ||
      a.card.idx - b.card.idx ||
      a.variant.localeCompare(b.variant),
  )

  const movies = (await db.movies.toArray()).sort((a, b) => a.title.localeCompare(b.title, 'it'))
  const uniques = (await db.uniques.toArray()).sort((a, b) => a.kind.localeCompare(b.kind) || a.title.localeCompare(b.title, 'it'))
  const wishes = await db.wishlist.toArray()
  const wcards = await db.cards.bulkGet(wishes.map((w) => w.cardKey))
  const cardsValue = lines.reduce((a, l) => a + l.total, 0)
  const moviesValue = movies.reduce((a, m) => a + movieValue(m), 0)
  const uniquesValue = uniques.reduce((a, u) => a + uniqueValue(u), 0)
  const paid =
    owned.reduce((a, o) => a + (o.paid ?? 0), 0) +
    movies.reduce((a, m) => a + (m.paid ?? 0), 0) +
    uniques.reduce((a, u) => a + (u.paid ?? 0) * (u.qty ?? 1), 0)
  return {
    date: new Date(),
    lines,
    owned,
    movies,
    uniques,
    wishlist: wishes.map((w, i) => ({ ...w, price: priceFor(wcards[i]) })),
    value: { cards: cardsValue, movies: moviesValue, uniques: uniquesValue, total: cardsValue + moviesValue + uniquesValue, paid },
  }
}

const day = () => new Date().toLocaleDateString('sv-SE')
const r2 = (n?: number) => (n == null ? undefined : Math.round(n * 100) / 100)

async function deliver(blob: Blob, filename: string, title: string) {
  const file = new File([blob], filename, { type: blob.type })
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title })
      return 'shared'
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'cancelled'
    }
  }
  downloadBlob(blob, filename)
  return 'downloaded'
}

// ---------- Excel ----------

export async function exportXlsx(d: ExportData) {
  const { default: writeXlsxFile } = await import('write-excel-file/browser')
  const H = (v: string) => ({ value: v, fontWeight: 'bold' as const, backgroundColor: '#E6F4F1', color: '#0B3B35' })
  const EUR = '#,##0.00 "€"'
  const money = (n?: number) => (n == null ? null : { value: r2(n)!, type: Number, format: EUR })
  const text = (s?: string | number | boolean) => (s == null || s === '' ? null : { value: String(s), type: String })
  const int = (n: number) => ({ value: n, type: Number })

  const summary = [
    [{ value: 'La Mia Collezione', fontWeight: 'bold' as const, fontSize: 16 }],
    [text(`Esportata il ${d.date.toLocaleDateString('it-IT')}`)],
    [],
    [H('Sezione'), H('Pezzi'), H('Valore')],
    [text('Carte'), int(d.lines.reduce((a, l) => a + l.qty, 0)), money(d.value.cards)],
    [text('Blu-ray'), int(d.movies.length), money(d.value.movies)],
    [text('Pezzi unici'), int(d.uniques.reduce((a, u) => a + (u.qty ?? 1), 0)), money(d.value.uniques)],
    [{ value: 'Totale', fontWeight: 'bold' as const }, null, { ...money(d.value.total)!, fontWeight: 'bold' as const }],
    [],
    [text('Speso (dove l’hai segnato)'), null, money(d.value.paid)],
  ]

  const cards = [
    ['Gioco', 'Set', 'Sigla', 'Numero', 'Nome', 'Rarità', 'Variante', 'Quantità', 'Lingua', 'Condizioni', 'Prima ed.', 'Gradata', 'Posizione', 'Valore cad.', 'Valore totale'].map(H),
    ...d.lines.map((l) => [
      text(l.game),
      text(l.set.name),
      text(l.set.code),
      text(l.card.num),
      text(l.card.name),
      text(l.card.rarity),
      text(VARIANT_LABEL[l.variant]),
      int(l.qty),
      text(l.lang),
      text(l.cond),
      text(l.firstEd ? 'Sì' : undefined),
      text(l.grade),
      text(l.location),
      money(l.unit),
      money(l.unit == null ? undefined : l.total),
    ]),
  ]

  const movies = [
    ['Titolo', 'Anno', 'Regia', 'Formato', 'Edizione', 'Condizioni', 'Codice a barre', 'Posizione', 'Pagato', 'Valore'].map(H),
    ...d.movies.map((m) => [
      text(m.title),
      text(m.year),
      text(m.director),
      text(FORMAT_LABEL[m.format]),
      text(m.edition),
      text(m.condition),
      text(m.ean),
      text(m.location),
      money(m.paid),
      money(movieValue(m) || undefined),
    ]),
  ]

  const uniques = [
    ['Tipo', 'Titolo', 'Artista', 'Serie / gioco', 'Carta originale', 'Numerazione', 'Quantità', 'Posizione', 'Pagato cad.', 'Valore totale'].map(H),
    ...d.uniques.map((u) => [
      text(KIND_LABEL[u.kind]),
      text(u.title),
      text(u.artist),
      text(u.franchise),
      text(u.baseCard),
      text(u.edition),
      int(u.qty ?? 1),
      text(u.location),
      money(u.paid),
      money(uniqueValue(u) || undefined),
    ]),
  ]

  const wishes = [
    ['Carta', 'Numero', 'Set', 'Prezzo oggi', 'Il tuo prezzo massimo'].map(H),
    ...d.wishlist.map((w) => [text(w.name), text(w.num), text(w.setName), money(w.price), money(w.targetPrice)]),
  ]

  const blob = await writeXlsxFile(
    [
      { sheet: 'Riepilogo', data: summary as never, columns: [{ width: 30 }, { width: 10 }, { width: 16 }] },
      {
        sheet: 'Carte',
        data: cards as never,
        stickyRowsCount: 1,
        columns: [10, 26, 7, 8, 26, 14, 10, 9, 8, 10, 9, 10, 22, 12, 13].map((width) => ({ width })),
      },
      { sheet: 'Blu-ray', data: movies as never, stickyRowsCount: 1, columns: [32, 6, 20, 12, 18, 12, 15, 18, 10, 10].map((width) => ({ width })) },
      { sheet: 'Pezzi unici', data: uniques as never, stickyRowsCount: 1, columns: [12, 30, 18, 16, 26, 12, 9, 18, 11, 13].map((width) => ({ width })) },
      { sheet: 'Desideri', data: wishes as never, stickyRowsCount: 1, columns: [26, 8, 26, 12, 18].map((width) => ({ width })) },
    ],
    {},
  ).toBlob()
  return deliver(blob, `la-mia-collezione-${day()}.xlsx`, 'La Mia Collezione (Excel)')
}

// ---------- CSV (si può reimportare nell'app) ----------

export async function exportCsv(d: ExportData) {
  const esc = (v: unknown) => {
    const s = v == null ? '' : String(v)
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const num = (n?: number) => (n == null ? '' : r2(n)!.toFixed(2).replace('.', ','))
  const rows = [
    ['Gioco', 'Set', 'Sigla', 'Numero', 'Nome', 'Quantità', 'Variante', 'Foil', 'Reverse', 'Lingua', 'Condizioni', 'Prima edizione', 'Gradata', 'Posizione', 'Valore cad.', 'Valore totale'],
    ...d.lines.map((l) => [
      l.game,
      l.set.name,
      l.set.code ?? '',
      l.card.num,
      l.card.name,
      l.qty,
      VARIANT_LABEL[l.variant],
      l.variant === 'foil' || l.variant === 'holo' ? 'sì' : '',
      l.variant === 'reverse' ? 'sì' : '',
      l.lang ?? '',
      l.cond ?? '',
      l.firstEd ? 'sì' : '',
      l.grade ?? '',
      l.location ?? '',
      num(l.unit),
      num(l.unit == null ? undefined : l.total),
    ]),
  ]
  // BOM + punto e virgola: Excel in italiano lo apre già diviso in colonne
  const blob = new Blob(['﻿' + rows.map((r) => r.map(esc).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' })
  return deliver(blob, `la-mia-collezione-carte-${day()}.csv`, 'La Mia Collezione (CSV)')
}
