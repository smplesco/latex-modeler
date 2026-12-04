// Units: numbers that carry their dimension. 9.81 m/s^2 is stored in SI with its dimension (m, kg, s, A, K,
// mol, cd) and the unit it was written in, so adding a length to a time is an error, km/h converts to m/s,
// and N, J, W, Pa, V, Ω … are recognised when a result comes out in them.

export type Dims = number[];   // exponents of m, kg, s, A, K, mol, cd
const Z: Dims = [0, 0, 0, 0, 0, 0, 0];
const BASE_NAMES = ['m', 'kg', 's', 'A', 'K', 'mol', 'cd'];

export class Qty {
  constructor(public v: number, public d: Dims, public u?: string) {}
}
export const isQty = (x: any): x is Qty => x instanceof Qty;

const dim = (m = 0, kg = 0, s = 0, A = 0, K = 0, mol = 0, cd = 0): Dims => [m, kg, s, A, K, mol, cd];
/** symbol → [factor to SI, dims] */
const UNITS: Record<string, [number, Dims]> = {
  m: [1, dim(1)], g: [1e-3, dim(0, 1)], s: [1, dim(0, 0, 1)], A: [1, dim(0, 0, 0, 1)], K: [1, dim(0, 0, 0, 0, 1)], mol: [1, dim(0, 0, 0, 0, 0, 1)], cd: [1, dim(0, 0, 0, 0, 0, 0, 1)],
  N: [1, dim(1, 1, -2)], J: [1, dim(2, 1, -2)], W: [1, dim(2, 1, -3)], Pa: [1, dim(-1, 1, -2)], Hz: [1, dim(0, 0, -1)], C: [1, dim(0, 0, 1, 1)],
  V: [1, dim(2, 1, -3, -1)], ohm: [1, dim(2, 1, -3, -2)], 'Ω': [1, dim(2, 1, -3, -2)], F: [1, dim(-2, -1, 4, 2)], T: [1, dim(0, 1, -2, -1)],
  Wb: [1, dim(2, 1, -2, -1)], H: [1, dim(2, 1, -2, -2)], S: [1, dim(-2, -1, 3, 2)], Bq: [1, dim(0, 0, -1)], Gy: [1, dim(2, 0, -2)],
  eV: [1.602176634e-19, dim(2, 1, -2)], L: [1e-3, dim(3)], l: [1e-3, dim(3)], min: [60, dim(0, 0, 1)], h: [3600, dim(0, 0, 1)], day: [86400, dim(0, 0, 1)],
  yr: [3.15576e7, dim(0, 0, 1)], year: [3.15576e7, dim(0, 0, 1)], ft: [0.3048, dim(1)], inch: [0.0254, dim(1)], mi: [1609.344, dim(1)], mph: [0.44704, dim(1, 0, -1)],
  lb: [0.45359237, dim(0, 1)], atm: [101325, dim(-1, 1, -2)], bar: [1e5, dim(-1, 1, -2)], cal: [4.184, dim(2, 1, -2)], kWh: [3.6e6, dim(2, 1, -2)],
  ly: [9.4607e15, dim(1)], AU: [1.495978707e11, dim(1)], u: [1.66053907e-27, dim(0, 1)], rad: [1, Z], deg: [Math.PI / 180, Z], '°': [Math.PI / 180, Z], rev: [2 * Math.PI, Z],
  rpm: [2 * Math.PI / 60, dim(0, 0, -1)], t: [1000, dim(0, 1)],
  e: [1.602176634e-19, dim(0, 0, 1, 1)], c: [299792458, dim(1, 0, -1)],
};
const PREFIX: Record<string, number> = { Y: 1e24, Z: 1e21, E: 1e18, P: 1e15, T: 1e12, G: 1e9, M: 1e6, k: 1e3, h: 1e2, da: 10, d: 0.1, c: 1e-2, m: 1e-3, u: 1e-6, 'μ': 1e-6, 'µ': 1e-6, n: 1e-9, p: 1e-12, f: 1e-15 };
// units that take no prefix, or would clash ("min" is not milli-inch, "t" stays a tonne only on its own)
const NO_PREFIX = new Set(['min', 'h', 'day', 'yr', 'year', 'ft', 'inch', 'mi', 'mph', 'lb', 'atm', 'cal', 'kWh', 'ly', 'AU', 'u', 'deg', '°', 'rev', 'rpm', 't', 'rad', 'kg', 'l', 'e', 'c']);

/** one unit symbol, maybe with a prefix: "km", "mA", "MeV", "kΩ" */
export function unitSymbol(s: string): [number, Dims] | null {
  if (s === 'kg') return [1, dim(0, 1)];
  if (UNITS[s]) return UNITS[s];
  for (const p of ['da', ...Object.keys(PREFIX).filter(k => k !== 'da')]) {
    if (s.startsWith(p) && s.length > p.length) { const u = s.slice(p.length); if (UNITS[u] && !NO_PREFIX.has(u)) return [PREFIX[p] * UNITS[u][0], UNITS[u][1]]; }
  }
  return null;
}
export const isUnitName = (s: string) => unitSymbol(s) !== null;

/** "m/s^2", "kg m^2", "N·m", "km/h", "1/s" → factor to SI and dims; null if any part isn't a unit */
export function parseUnit(src: string): [number, Dims] | null {
  let s = src.trim().replace(/\*\*/g, '^').replace(/[·⋅*×]/g, ' ').replace(/\s*\^\s*/g, '^').replace(/\s*\/\s*/g, '/');
  // J/(mol K) → J/mol/K
  s = s.replace(/\/\(([^)]*)\)/g, (_, inner: string) => '/' + inner.trim().split(/\s+/).join('/'));
  // a leading power of ten: 10^24 kg, 1e6 m/s
  let f = 1; const lead = /^(\d+(?:\.\d+)?(?:e-?\d+)?)?\s*(?:x\s*)?(?:10\^(-?\d+))?\s+/.exec(s + ' ');
  if (lead && (lead[1] || lead[2])) { f = (lead[1] ? +lead[1] : 1) * (lead[2] ? 10 ** +lead[2] : 1); s = s.slice(lead[0].length - 1).trim(); }
  if (!s) return null;
  let d = [...Z], sign = 1;
  for (const part of s.split(/(\/)/)) {
    if (part === '/') { sign = -1; continue; }
    for (const w of part.split(/\s+/).filter(Boolean)) {
      const m = /^([^\^]+)(?:\^\(?(-?\d+(?:\.\d+)?)\)?)?$/.exec(w); if (!m) return null;
      if (m[1] === '1') continue;
      const u = unitSymbol(m[1]); if (!u) return null;
      const e = (m[2] !== undefined ? +m[2] : 1) * sign;
      f *= u[0] ** e; d = d.map((x, i) => x + u[1][i] * e);
    }
  }
  return [f, d];
}
export function quantity(v: number, unit: string): Qty | number {
  const u = parseUnit(unit); if (!u) throw new Error(`"${unit}" isn't a unit I know (try m, kg, s, N, J, km/h, m/s^2 …)`);
  return make(v * u[0], u[1], unit.trim());
}
/** a dimensionless result is a plain number */
export const make = (v: number, d: Dims, u?: string): Qty | number => (d.every(x => Math.abs(x) < 1e-12) ? v : new Qty(v, d, u));
const sameDims = (a: Dims, b: Dims) => a.every((x, i) => Math.abs(x - b[i]) < 1e-9);

// names for dimensions, used for display units and messages
const NAMED: [string, Dims, string][] = [
  ['m', dim(1), 'a length'], ['kg', dim(0, 1), 'a mass'], ['s', dim(0, 0, 1), 'a time'], ['A', dim(0, 0, 0, 1), 'a current'], ['K', dim(0, 0, 0, 0, 1), 'a temperature'],
  ['mol', dim(0, 0, 0, 0, 0, 1), 'an amount'], ['m/s', dim(1, 0, -1), 'a speed'], ['m/s^2', dim(1, 0, -2), 'an acceleration'], ['N', dim(1, 1, -2), 'a force'],
  ['J', dim(2, 1, -2), 'an energy'], ['W', dim(2, 1, -3), 'a power'], ['Pa', dim(-1, 1, -2), 'a pressure'], ['Hz', dim(0, 0, -1), 'a frequency'], ['C', dim(0, 0, 1, 1), 'a charge'],
  ['V', dim(2, 1, -3, -1), 'a voltage'], ['Ω', dim(2, 1, -3, -2), 'a resistance'], ['F', dim(-2, -1, 4, 2), 'a capacitance'], ['T', dim(0, 1, -2, -1), 'a magnetic field'],
  ['kg m/s', dim(1, 1, -1), 'a momentum'], ['m^2', dim(2), 'an area'], ['m^3', dim(3), 'a volume'], ['kg/m^3', dim(-3, 1), 'a density'], ['N m', dim(2, 1, -2), 'a torque or an energy'],
  ['kg m^2', dim(2, 1), 'a moment of inertia'], ['N/m', dim(0, 1, -2), 'a spring constant'], ['Wb', dim(2, 1, -2, -1), 'a magnetic flux'],
];
/** the unit to show a result in: one that was written, a named one, or base units */
export function unitFor(d: Dims): string {
  const n = NAMED.find(x => sameDims(x[1], d)); if (n) return n[0];
  const num: string[] = [], den: string[] = [];
  d.forEach((e, i) => { if (Math.abs(e) < 1e-12) return; const p = Math.abs(e) === 1 ? BASE_NAMES[i] : `${BASE_NAMES[i]}^${+Math.abs(e).toFixed(3)}`; (e > 0 ? num : den).push(p); });
  return (num.join(' ') || '1') + (den.length ? '/' + (den.length > 1 ? den.join('/') : den[0]) : '');
}
export const dimName = (d: Dims) => NAMED.find(x => sameDims(x[1], d))?.[2] ?? `something in ${unitFor(d)}`;
const valueIn = (q: Qty) => { const u = q.u && parseUnit(q.u); return u && sameDims(u[1], q.d) ? [q.v / u[0], q.u!] as const : [q.v, unitFor(q.d)] as const; };
const num6 = (v: number) => (Math.abs(v) >= 1e6 || (Math.abs(v) < 1e-4 && v !== 0) ? v.toExponential(3).replace(/\.?0+e/, 'e') : String(+v.toPrecision(6)));
export function showQty(q: Qty): string { const [v, u] = valueIn(q); return `${num6(v)} ${u}`; }
/** TeX for a unit: "m/s^2" → \mathrm{m/s^{2}}, Ω kept as a symbol */
export function unitTex(u: string): string {
  return '\\mathrm{' + u.replace(/\s+/g, '\\,').replace(/\^(-?[\d.]+)/g, '^{$1}').replace(/Ω|ohm/g, '\\Omega').replace(/[μµ]/g, '\\mu ').replace(/°|deg/g, '^\\circ') + '}';
}
export function texQty(q: Qty, digits?: number): string {
  const [v, u] = valueIn(q);
  const s = digits === undefined ? num6(v) : v.toFixed(Math.max(0, Math.min(10, digits)));
  return `${s}\\,${unitTex(u)}`;
}

/** arithmetic where at least one side has units */
export function qtyOp(op: string, a: any, b: any): any {
  const A = a instanceof Qty ? a : typeof a === 'number' ? new Qty(a, Z) : null;
  const B = b instanceof Qty ? b : typeof b === 'number' ? new Qty(b, Z) : null;
  if (!A || !B) return undefined;
  const label = (x: Qty) => (x.d.every(e => e === 0) ? `the plain number ${num6(x.v)}` : `${showQty(x)} (${dimName(x.d)})`);
  const need = (verb: string) => { if (!sameDims(A.d, B.d) && !(A.v === 0 && A.d.every(e => e === 0)) && !(B.v === 0 && B.d.every(e => e === 0))) throw new Error(`can't ${verb} ${label(A)} and ${label(B)}: the units don't match`); };
  switch (op) {
    case '+': need('add'); return make(A.v + B.v, a instanceof Qty ? A.d : B.d, (a instanceof Qty ? A : B).u);
    case '-': need('subtract'); return make(A.v - B.v, a instanceof Qty ? A.d : B.d, (a instanceof Qty ? A : B).u);
    case '*': return make(A.v * B.v, A.d.map((x, i) => x + B.d[i]), !(b instanceof Qty) ? A.u : !(a instanceof Qty) ? B.u : undefined);
    case '/': return make(A.v / B.v, A.d.map((x, i) => x - B.d[i]), !(b instanceof Qty) ? A.u : undefined);
    case '^': {
      if (b instanceof Qty) throw new Error(`a power must be a plain number, got ${label(B)}`);
      const u = A.u && /^[A-Za-zΩμ°]+$/.test(A.u) ? `${A.u}^${b}` : undefined;
      return make(A.v ** b, A.d.map(x => x * b), u);
    }
    case '%': need('take the remainder of'); return make(((A.v % B.v) + B.v) % B.v, A.d, A.u);
    case '<': need('compare'); return +(A.v < B.v);
    case '>': need('compare'); return +(A.v > B.v);
    case '<=': need('compare'); return +(A.v <= B.v);
    case '>=': need('compare'); return +(A.v >= B.v);
    case '==': return +(sameDims(A.d, B.d) && Math.abs(A.v - B.v) <= 1e-12 * Math.max(1, Math.abs(A.v)));
    case '!=': return +!(sameDims(A.d, B.d) && Math.abs(A.v - B.v) <= 1e-12 * Math.max(1, Math.abs(A.v)));
  }
  return undefined;
}
/** a function that keeps units: sqrt halves them, abs keeps them */
export function qtySqrt(q: Qty) { return make(Math.sqrt(q.v), q.d.map(x => x / 2)); }
export function qtyTo(q: any, unit: string): Qty | number {
  const u = parseUnit(unit); if (!u) throw new Error(`"${unit}" isn't a unit I know`);
  const d = q instanceof Qty ? q.d : Z;
  if (!sameDims(d, u[1])) throw new Error(`can't show ${q instanceof Qty ? showQty(q) : num6(q)} (${dimName(d)}) in ${unit} (${dimName(u[1])})`);
  return new Qty(q instanceof Qty ? q.v : q, d, unit.trim());
}
export function qtyValue(q: any, unit?: string): number {
  if (!(q instanceof Qty)) { if (unit) { const u = parseUnit(unit); if (u && !u[1].every(e => e === 0)) throw new Error(`a plain number has no units to convert to ${unit}`); return q / (u ? u[0] : 1); } return q; }
  if (!unit) return valueIn(q)[0];
  const u = parseUnit(unit); if (!u) throw new Error(`"${unit}" isn't a unit I know`);
  if (!sameDims(q.d, u[1])) throw new Error(`${showQty(q)} is ${dimName(q.d)}, not ${dimName(u[1])} like ${unit}`);
  return q.v / u[0];
}
export { sameDims, Z as NO_DIMS };

/** a unit written in TeX ("\mathrm{m/s^2}", "\mathrm{N\,m}", "\Omega", "^\circ", "\mu\mathrm{m}") as a plain unit string */
export function unitFromTex(tex: string): string {
  return tex.replace(/\\mathrm\{([^}]*)\}|\\text\{([^}]*)\}|\\operatorname\{([^}]*)\}/g, (_, a, b, c) => a ?? b ?? c)
    .replace(/\\[,;:! ]|~|\\quad/g, ' ').replace(/\\Omega/g, 'Ω').replace(/\\mu\s*/g, 'μ').replace(/\^\\circ|\^\{\\circ\}|\\circ|\\degree/g, 'deg')
    .replace(/\^\{([^}]*)\}/g, '^$1').replace(/[{}]/g, '').replace(/\\cdot/g, ' ').trim();
}
