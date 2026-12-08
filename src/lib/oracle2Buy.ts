// Oracolo 2, "compra adesso?": tanti piccoli alberi di decisione (gradient boosting) che imparano dallo storico
// quando comprare una carta si è rivelato giusto (nei 3 mesi dopo è salita almeno del 3% e non è scesa più del 5%).
// Lo allena GitHub ogni notte (scripts/oracolo2.mjs); l'app riceve solo la probabilità già calcolata per ogni carta.
// Niente import: deve funzionare anche in Node (tests/oracle2Buy.test.mts).

export interface Tree {
  j?: number // indizio usato per dividere
  t?: number // soglia: a sinistra se ≤
  l?: number
  r?: number
  v?: number // foglia: valore
}
export interface Forest {
  base: number
  trees: Tree[][]
}

export interface BuyRow {
  f: number[]
  lab: 0 | 1
}

/** Generatore casuale ripetibile (stessi risultati a ogni allenamento) */
export function rng(seed = 11) {
  let s = seed
  return () => (s = (s * 16807) % 2147483647) / 2147483647
}

function makeBins(rows: BuyRow[], nf: number, nb = 32) {
  const bins: number[][] = []
  for (let j = 0; j < nf; j++) {
    const v = rows.map((r) => r.f[j]).sort((a, b) => a - b)
    const b: number[] = []
    for (let k = 1; k < nb; k++) {
      const x = v[Math.floor((v.length * k) / nb)]
      if (!b.length || x > b[b.length - 1]) b.push(x)
    }
    bins.push(b)
  }
  return bins
}
function binOf(b: number[], x: number) {
  let lo = 0,
    hi = b.length
  while (lo < hi) {
    const m = (lo + hi) >> 1
    if (x > b[m]) lo = m + 1
    else hi = m
  }
  return lo
}

export function evalTree(tree: Tree[], f: number[]) {
  let k = 0
  for (;;) {
    const nd = tree[k]
    if (nd.v !== undefined) return nd.v
    k = f[nd.j!] <= nd.t! ? nd.l! : nd.r!
  }
}

/** Probabilità che comprare oggi sia giusto */
export function buyProb(m: Forest, f: number[]) {
  let z = m.base
  for (const t of m.trees) z += evalTree(t, f)
  return 1 / (1 + Math.exp(-z))
}

/** Allena gli alberi (perdita logistica, istogrammi di 32 gradini per indizio) */
export function trainBuy(rows: BuyRow[], { trees = 150, depth = 4, lr = 0.08, minLeaf = 300, sub = 0.5, seed = 11 } = {}): Forest {
  const rnd = rng(seed)
  const nf = rows[0].f.length
  const bins = makeBins(rows, nf)
  const B = rows.map((r) => Uint8Array.from(r.f.map((x, j) => binOf(bins[j], x))))
  const n = rows.length
  const pos = rows.reduce((a, r) => a + r.lab, 0)
  const base = Math.log((pos + 1) / (n - pos + 1))
  const F = new Float64Array(n).fill(base)
  const out: Tree[][] = []
  const g = new Float64Array(n)
  const h = new Float64Array(n)
  for (let t = 0; t < trees; t++) {
    for (let i = 0; i < n; i++) {
      const p = 1 / (1 + Math.exp(-F[i]))
      g[i] = p - rows[i].lab
      h[i] = p * (1 - p)
    }
    const idx: number[] = []
    for (let i = 0; i < n; i++) if (rnd() < sub) idx.push(i)
    const tree: Tree[] = []
    const leaf = (G: number, H: number) => ({ v: Math.round((-G / (H + 1)) * lr * 1e5) / 1e5 })
    const grow = (ids: number[], d: number): number => {
      const node = tree.length
      tree.push({})
      let G = 0,
        H = 0
      for (const i of ids) {
        G += g[i]
        H += h[i]
      }
      if (d === depth || ids.length < 2 * minLeaf) {
        tree[node] = leaf(G, H)
        return node
      }
      let best: { gain: number; j?: number; k?: number } = { gain: 0 }
      for (let j = 0; j < nf; j++) {
        const nb = bins[j].length + 1
        const hg = new Float64Array(nb),
          hh = new Float64Array(nb),
          hc = new Int32Array(nb)
        for (const i of ids) {
          const k = B[i][j]
          hg[k] += g[i]
          hh[k] += h[i]
          hc[k]++
        }
        let gl = 0,
          hl = 0,
          cl = 0
        for (let k = 0; k < nb - 1; k++) {
          gl += hg[k]
          hl += hh[k]
          cl += hc[k]
          if (cl < minLeaf || ids.length - cl < minLeaf) continue
          const gr = G - gl,
            hr = H - hl
          const gain = (gl * gl) / (hl + 1) + (gr * gr) / (hr + 1) - (G * G) / (H + 1)
          if (gain > best.gain) best = { gain, j, k }
        }
      }
      if (best.j === undefined) {
        tree[node] = leaf(G, H)
        return node
      }
      const L: number[] = [],
        R: number[] = []
      for (const i of ids) (B[i][best.j] <= best.k! ? L : R).push(i)
      const l = grow(L, d + 1)
      const r = grow(R, d + 1)
      tree[node] = { j: best.j, t: best.k! < bins[best.j].length ? bins[best.j][best.k!] : Number.MAX_VALUE, l, r }
      return node
    }
    grow(idx, 0)
    out.push(tree)
    for (let i = 0; i < n; i++) F[i] += evalTree(tree, rows[i].f)
  }
  return { base, trees: out }
}

/** Come è andato il segnale "compra" nella verifica sul passato, per una famiglia di carte */
export interface BuyStat {
  on: boolean // il segnale funziona per queste carte (altrimenti l'Oracolo non dice "compra")
  prec: number // quando ha detto "compra", quante volte era giusto
  base: number // quante volte sarebbe stato giusto comprare a caso
  n: number // quante volte ha detto "compra"
  tot: number // prove in tutto
}
export interface BuyInfo {
  thr: number // probabilità minima per dire "compra"
  cls: Record<string, BuyStat>
  weeks: number // settimane di verifica
}

/** Il segnale vale solo se è chiaramente meglio del caso, su abbastanza prove */
export function buyStat(res: { p: number; lab: number }[], thr: number): BuyStat {
  const hit = res.filter((x) => x.p >= thr)
  const prec = hit.length ? hit.reduce((a, x) => a + x.lab, 0) / hit.length : 0
  const base = res.length ? res.reduce((a, x) => a + x.lab, 0) / res.length : 0
  const r3 = (x: number) => Math.round(x * 1000) / 1000
  return { on: hit.length >= 100 && prec >= 0.6 && prec >= base + 0.08, prec: r3(prec), base: r3(base), n: hit.length, tot: res.length }
}
