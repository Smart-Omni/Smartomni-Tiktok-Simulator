/** Largest-remainder proportional integer split preserving exact sum and sign. */
export function distribute(total: number, weights: number[]): number[] {
  const n = weights.length;
  if (n === 0) return [];
  const sign = total < 0 ? -1 : 1;
  const absTotal = Math.abs(total);
  const sumW = weights.reduce((a, b) => a + Math.max(0, b), 0);
  if (sumW === 0) {
    const base = Math.floor(absTotal / n);
    const rem = absTotal % n;
    return weights.map((_, i) => sign * (base + (i < rem ? 1 : 0)));
  }
  const raw = weights.map((w) => (absTotal * Math.max(0, w)) / sumW);
  const floors = raw.map((x) => Math.floor(x));
  const left = absTotal - floors.reduce((a, b) => a + b, 0);
  const order = raw.map((x, i) => ({ i, frac: x - floors[i] })).sort((a, b) => b.frac - a.frac || a.i - b.i);
  for (let k = 0; k < left; k++) floors[order[k].i] += 1;
  return floors.map((v) => sign * v);
}
