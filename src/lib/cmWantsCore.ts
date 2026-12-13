// Righe della mancolista per Cardmarket (senza database: si provano da sole in tests/cmWants.test.mts)

export interface WantLine {
  text: string
  sure: boolean // false = nome italiano, Cardmarket potrebbe non trovarla
}

/** Una riga: "2x Gardevoir ex Psychic Embrace Miracle Force" (solo il nome per allenatori ed energie) */
export function wantLine(n: number, name: string, moves: string[] = []) {
  const clean = (s: string) => s.replace(/\s+/g, ' ').trim()
  return clean(`${n > 1 ? `${n}x ` : ''}${clean(name)} ${moves.map(clean).join(' ')}`)
}

/** Righe uguali (stessa carta in più posti) diventano una sola con le quantità sommate */
export function mergeLines(xs: { key: string; n: number; name: string; moves: string[]; sure: boolean }[]): WantLine[] {
  const by = new Map<string, { n: number; name: string; moves: string[]; sure: boolean }>()
  for (const x of xs) {
    const k = `${x.name}|${x.moves.join('|')}`.toLowerCase()
    const cur = by.get(k)
    if (cur) cur.n += x.n
    else by.set(k, { ...x })
  }
  return [...by.values()].map((x) => ({ text: wantLine(x.n, x.name, x.moves), sure: x.sure }))
}
