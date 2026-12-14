// Quanto offrire all'asta: conti puri (provati in tests/auction.test.mts)

export interface AuctionIn {
  market: number // prezzo di mercato oggi (€)
  fees: number // spedizione e commissioni per comprarla (€)
  mode: 'tieni' | 'rivendi'
  oracle?: number // variazione prevista in 3 mesi, se l'Oracolo è affidabile per questa carta (-0,05 = calo del 5%)
  oracleChance?: number // quante volte ci azzecca (0-1)
  setPct?: number // quanto hai del set (0-1), se la carta ti manca
}
export interface AuctionLine {
  label: string
  v: number
  note?: string
}
export interface AuctionOut {
  max: number
  good: number
  lines: AuctionLine[]
}

const r2 = (x: number) => Math.round(x * 100) / 100
/** cifra comoda per un'offerta: 113,4 → 113; 8,37 → 8,30 */
const round = (x: number) => (x >= 20 ? Math.floor(x) : Math.floor(x * 10) / 10)

export function auction(x: AuctionIn): AuctionOut | undefined {
  if (!(x.market > 0)) return undefined
  const lines: AuctionLine[] = [{ label: 'Prezzo di mercato oggi', v: r2(x.market) }]
  if (x.fees > 0) lines.push({ label: 'Spedizione e commissioni', v: -r2(x.fees) })
  // l'Oracolo conta solo se la previsione è passata alla verifica; pesa metà, per prudenza
  if (x.oracle != null && Math.abs(x.oracle) >= 0.02) {
    const v = r2((x.market * x.oracle) / 2)
    lines.push({ label: `Oracolo: in 3 mesi probabile ${x.oracle < 0 ? 'calo' : 'salita'}`, v, note: x.oracleChance ? `giusto ${Math.round(x.oracleChance * 100)} volte su 100 su carte come questa` : undefined })
  }
  if (x.mode === 'tieni' && x.setPct != null && x.setPct >= 0.8) {
    lines.push({ label: 'Ti manca per chiudere il set', v: r2(x.market * 0.05), note: `hai il ${Math.round(x.setPct * 100)}% del set: per te vale un po’ di più` })
  }
  if (x.mode === 'rivendi') {
    // per guadagnare: commissioni di vendita (~5%) e un margine del 10%
    lines.push({ label: 'Commissioni quando la rivendi', v: -r2(x.market * 0.05) })
    lines.push({ label: 'Il tuo guadagno minimo (10%)', v: -r2(x.market * 0.1) })
  }
  const sum = lines.reduce((a, l) => a + l.v, 0)
  const max = Math.max(0, round(sum))
  return { max, good: round(max * 0.88), lines }
}
