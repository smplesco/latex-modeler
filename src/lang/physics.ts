// Physics built-ins: free-body diagrams, energy bar charts, and lab tools — data with uncertainties,
// best-fit and max/min gradient lines, CSV import, simulated measurements and data tables.
import { Vec, isObj, typeName, show } from './values';
import { num, vec } from './builtins';

export const FORCE_COLORS = ['#d64545', '#1f6fd1', '#2e9e5b', '#e08a1e', '#8a4fd6', '#0f8b8d', '#b5475e'];

/** one measured point: x, y and their absolute uncertainties */
export interface Pt { x: number; y: number; dx: number; dy: number }
export interface Fit {
  m: number; b: number; dm: number; db: number; r2: number; n: number;
  mmax: number; bmax: number; mmin: number; bmin: number;
  /** how dm and db were found: "extreme lines", "first and last points" or "standard error" */
  method: string;
}

/** (x, y) · (x, y, ±y) · (x, y, ±x, ±y), as vectors or lists */
export function readData(data: any, what: string): Pt[] {
  if (!Array.isArray(data)) throw new Error(`${what}: the data must be a list of points like [(1, 2.1, 0.1), (2, 3.9, 0.1)], got ${typeName(data)}`);
  return data.map((p: any, i: number) => {
    const c = p instanceof Vec ? p.c : Array.isArray(p) && p.every((x: any) => typeof x === 'number') ? p as number[] : null;
    if (!c || c.length < 2) throw new Error(`${what}: point ${i + 1} must be (x, y), (x, y, ±y) or (x, y, ±x, ±y), got ${typeName(p)}`);
    const [x, y] = c; const dx = c.length >= 4 ? Math.abs(c[2]) : 0; const dy = c.length >= 4 ? Math.abs(c[3]) : c.length === 3 ? Math.abs(c[2]) : 0;
    if (![x, y, dx, dy].every(isFinite)) throw new Error(`${what}: point ${i + 1} has a value that isn't a number`);
    return { x, y, dx, dy };
  });
}

/** least squares line, plus the steepest and shallowest lines that still pass through every error bar */
export function fitLine(pts: Pt[], origin = false): Fit {
  const n = pts.length;
  if (n < 2) throw new Error('fit needs at least two points');
  const mx = pts.reduce((s, p) => s + p.x, 0) / n, my = pts.reduce((s, p) => s + p.y, 0) / n;
  let sxx = 0, sxy = 0, syy = 0;
  for (const p of pts) { sxx += (p.x - mx) ** 2; sxy += (p.x - mx) * (p.y - my); syy += (p.y - my) ** 2; }
  if (sxx < 1e-300) throw new Error('fit: all the points have the same x, so there is no slope to find');
  let m: number, b: number;
  if (origin) { const sx2 = pts.reduce((s, p) => s + p.x * p.x, 0); m = pts.reduce((s, p) => s + p.x * p.y, 0) / sx2; b = 0; }
  else { m = sxy / sxx; b = my - m * mx; }
  const res = pts.reduce((s, p) => s + (p.y - (m * p.x + b)) ** 2, 0);
  const r2 = syy > 0 ? Math.max(0, 1 - res / syy) : 1;
  const hasBars = pts.some(p => p.dx > 0 || p.dy > 0);
  if (!hasBars || n < 2) {
    // no uncertainties given: the statistical standard error of the slope and intercept
    const s2 = n > 2 ? res / (n - 2) : 0; const dm = Math.sqrt(s2 / sxx); const db = origin ? 0 : Math.sqrt(s2 * (1 / n + mx * mx / sxx));
    return { m, b, dm, db, r2, n, mmax: m + dm, bmax: b - dm * mx, mmin: m - dm, bmin: b + dm * mx, method: 'standard error' };
  }
  const ext = extremeLines(pts, origin);
  let method = 'extreme lines', mmax: number, bmax: number, mmin: number, bmin: number;
  if (ext) ({ mmax, bmax, mmin, bmin } = ext);
  else {
    // no straight line passes through every bar: the usual fallback, through the first and last bars
    const s = [...pts].sort((a, c) => a.x - c.x); const A = s[0], Z = s[s.length - 1];
    const slope = (x1: number, y1: number, x2: number, y2: number) => (y2 - y1) / (x2 - x1);
    mmax = slope(A.x + A.dx, A.y - A.dy, Z.x - Z.dx, Z.y + Z.dy); bmax = A.y - A.dy - mmax * (A.x + A.dx);
    mmin = slope(A.x - A.dx, A.y + A.dy, Z.x + Z.dx, Z.y - Z.dy); bmin = A.y + A.dy - mmin * (A.x - A.dx);
    if (origin) { bmax = 0; bmin = 0; }
    method = 'first and last points';
  }
  return { m, b, dm: Math.abs(mmax - mmin) / 2, db: origin ? 0 : Math.abs(bmax - bmin) / 2, r2, n, mmax, bmax, mmin, bmin, method };
}

/** the steepest and shallowest lines through every error box (each lies on two box corners); null if none fits */
function extremeLines(pts: Pt[], origin: boolean) {
  if (pts.length > 60) return null;
  const corners: [number, number, number][] = [];
  pts.forEach((p, i) => {
    const xs = p.dx > 0 ? [p.x - p.dx, p.x + p.dx] : [p.x], ys = p.dy > 0 ? [p.y - p.dy, p.y + p.dy] : [p.y];
    for (const x of xs) for (const y of ys) corners.push([x, y, i]);
  });
  if (origin) corners.push([0, 0, -1]);
  const span = Math.max(...pts.map(p => Math.abs(p.y) + p.dy), 1e-300);
  const fits = (m: number, b: number) => (!origin || Math.abs(b) <= 1e-9 * span) && pts.every(p => {
    const a = m * (p.x - p.dx) + b, c = m * (p.x + p.dx) + b, eps = 1e-9 * span;
    return Math.max(a, c) >= p.y - p.dy - eps && Math.min(a, c) <= p.y + p.dy + eps;
  });
  let best: { mmax: number; bmax: number; mmin: number; bmin: number } | null = null;
  for (let i = 0; i < corners.length; i++) for (let j = i + 1; j < corners.length; j++) {
    const [x1, y1, a] = corners[i], [x2, y2, c] = corners[j];
    if (a === c || Math.abs(x2 - x1) < 1e-12) continue;
    const m = (y2 - y1) / (x2 - x1), b = y1 - m * x1;
    if (!fits(m, b)) continue;
    if (!best) best = { mmax: m, bmax: b, mmin: m, bmin: b };
    else { if (m > best.mmax) { best.mmax = m; best.bmax = b; } if (m < best.mmin) { best.mmin = m; best.bmin = b; } }
  }
  return best;
}

/** "(2.43 \pm 0.06)" — the uncertainty to one or two significant figures, the value rounded to match */
export function pmTex(v: number, dv: number, unit = ''): string {
  if (!isFinite(v)) return String(v);
  dv = Math.abs(dv);
  const u = unit ? '\\,' + unit : '';
  const big = Math.max(Math.abs(v), dv);
  const e = big > 0 && (big >= 1e4 || big < 1e-3) ? Math.floor(Math.log10(big)) : 0;
  const sv = v / 10 ** e, sd = dv / 10 ** e;
  let d: number;
  if (sd > 0) { const lead = Math.floor(Math.log10(sd)); const first = sd / 10 ** lead; d = Math.max(0, -lead + (first < 2 ? 1 : 0)); }
  else d = Math.max(0, 3 - Math.max(0, Math.floor(Math.log10(Math.abs(sv) || 1))));
  d = Math.min(d, 8);
  const f = (x: number) => { const s = x.toFixed(d); return /^-0(\.0*)?$/.test(s) ? s.slice(1) : s; };
  const core = sd > 0 ? `(${f(sv)} \\pm ${f(sd)})` : f(sv);
  return e ? `${core} \\times 10^{${e}}${u}` : core + u;
}

/** x to n significant figures as TeX, with a power of ten when it is very large or very small */
export function sciTex(x: number, n = 3): string {
  if (!isFinite(x)) return Number.isNaN(x) ? '\\text{undefined}' : x > 0 ? '\\infty' : '-\\infty';
  if (x === 0) return '0';
  const a = Math.abs(x);
  const trim = (s: string) => s.includes('.') && !s.includes('e') ? s.replace(/0+$/, '').replace(/\.$/, '') : s;
  if (a >= 1e-3 && a < 1e5) { let s = x.toPrecision(n); if (s.includes('e')) s = String(+s); return trim(s); }
  const e = Math.floor(Math.log10(a)); let mant = x / 10 ** e;
  let s = trim(mant.toPrecision(n));
  if (Math.abs(+s) >= 10) { mant /= 10; s = trim(mant.toPrecision(n)); return `${s} \\times 10^{${e + 1}}`; }
  return `${s} \\times 10^{${e}}`;
}

/** a repeatable normal random number (Box–Muller on a hashed seed) */
function gauss(i: number, seed: number) {
  const h = (k: number) => {
    let x = (Math.imul((i * 7919 + k) | 0, 0x9e3779b1) ^ Math.imul((seed + 17) | 0, 0x85ebca6b)) >>> 0;
    x ^= x >>> 16; x = Math.imul(x, 0x7feb352d) >>> 0; x ^= x >>> 15; x = Math.imul(x, 0x846ca68b) >>> 0; x ^= x >>> 16;
    return ((x >>> 0) + 0.5) / 4294967297;
  };
  return Math.sqrt(-2 * Math.log(h(1))) * Math.cos(2 * Math.PI * h(2));
}

/** numbers out of CSV / TSV text (header lines and text cells are skipped; "1,5" works when ';' separates cells) */
export function parseCsv(text: string): number[][] {
  const rows: number[][] = [];
  const lines = /\n/.test(text) ? text.split(/\r?\n/) : text.split('\\n');   // a one-line string can use \n between rows
  for (const raw of lines) {
    const line = raw.trim(); if (!line || line.startsWith('#')) continue;
    const sep = line.includes('\t') ? '\t' : line.includes(';') ? ';' : line.includes(',') ? ',' : /\s+/;
    const cells = line.split(sep as any).map(c => c.trim().replace(/^"|"$/g, ''));
    const vals = cells.map(c => (sep === ';' || sep === '\t') && /^-?\d+,\d+(e[-+]?\d+)?$/i.test(c) ? Number(c.replace(',', '.')) : c === '' ? NaN : Number(c));
    if (vals.length && vals.every(v => isFinite(v))) rows.push(vals);
  }
  return rows;
}

/** a unit for a label: plain letters are set upright ("J" → \mathrm{J}); anything with a backslash is kept as written */
export const unitTex = (u: string) => (!u ? '' : /\\/.test(u) ? u : `\\mathrm{${u}}`);

export function physicsBuiltins(ctx: any, add: (p: any, fig?: number) => any, ink: (o: any) => string, W: (o: any) => number, B: any): Record<string, any> {
  const m = Math;
  const no = (v: any) => v === false || v === 0;
  const yes = (v: any) => v !== undefined && v !== null && !no(v);
  const dark = () => !!ctx.pageStyle().dark;
  const quiet = () => (dark() ? '#9aa6bb' : '#6b7280');
  const V = (a: number[], fig?: number) => new Vec(a, fig);
  const opt = (o: any, what: string) => { if (o === undefined || o === null) return {}; if (!isObj(o)) throw new Error(`${what}: options go last, like {scale: 2}`); return o; };
  // which side of a label touches the tip of an arrow pointing along (dx, dy)
  const anchorFor = (dx: number, dy: number) => {
    const a = (m.atan2(dy, dx) * 180 / m.PI + 360) % 360;
    return ['w', 'sw', 's', 'se', 'e', 'ne', 'n', 'nw'][m.round(a / 45) % 8];
  };
  const texLabel = (s: any) => (typeof s === 'string' ? s : s === undefined || s === null ? '' : show(s));

  // ------------------------------------------------------------ free-body diagrams
  /** fbd(p, [{F: (0, -9.8), label: "F_g"}, …], {scale, len, box, net, components, axes, title}) */
  const fbd = (p: any, forces: any, o: any = {}) => {
    o = opt(o, 'fbd');
    const P = vec(p, 'fbd position'); const [px, py, pz] = P.v3(); const fig = P.fig;
    if (!Array.isArray(forces)) throw new Error('fbd: the second argument is a list of forces, e.g. [{F: (0, -9.8), label: "F_g"}, {F: (0, 9.8), label: "F_N"}]');
    const list = forces.map((f: any, i: number) => {
      const color = FORCE_COLORS[i % FORCE_COLORS.length];
      if (f instanceof Vec) return { F: f.v3(), label: '', color, at: [0, 0, 0], dash: undefined };
      if (!isObj(f)) throw new Error(`fbd: force ${i + 1} must look like {F: (0, -9.8), label: "F_g"}, got ${typeName(f)}`);
      const F = vec(f.F ?? f.f ?? f.force, `fbd: force ${i + 1}`).v3();
      const at = f.at !== undefined ? vec(f.at, `fbd: force ${i + 1} "at"`).v3() : [0, 0, 0];
      return { F, label: texLabel(f.label ?? f.name), color: typeof f.color === 'string' ? f.color : color, at, dash: f.dash };
    });
    const mags = list.map(f => m.hypot(f.F[0], f.F[1], f.F[2]));
    const big = m.max(0, ...mags);
    const scale = o.scale !== undefined ? num(o.scale, 'fbd scale') : big > 0 ? num(o.len ?? 16, 'fbd len') / big : 1;
    const ls = o.size !== undefined ? num(o.size, 'fbd label size') : 9;
    const width = o.width !== undefined ? num(o.width, 'fbd width') : 0.4;
    const ang = o.axes !== undefined ? num(o.axes, 'fbd axes angle') : 0;
    const ux = [m.cos(ang), m.sin(ang)], uy = [-m.sin(ang), m.cos(ang)];
    // the object: a box (side in mm) or a dot, with forces drawn from its centre
    let half = 0;
    if (yes(o.box)) {
      const s = o.box === 1 || o.box === true ? 9 : num(o.box, 'fbd box'); half = s / 2;
      const c = [[-half, -half], [half, -half], [half, half], [-half, half]].map(([a, b]) => [px + a * ux[0] + b * uy[0], py + a * ux[1] + b * uy[1], pz]);
      add({ kind: 'poly', pts: c, fill: o.fill ?? (dark() ? '#3a4660' : '#dbe5f1'), opacity: 1 }, fig);
      add({ kind: 'line', pts: c, color: ink({}), width: 0.3, closed: true, opacity: 1 }, fig);
    }
    add({ kind: 'dot', p: [px, py, pz + 0.05], r: o.r ?? 1.1, color: ink({}) }, fig);
    // tilted axes (an incline): dashed x and y through the object
    if (o.axes !== undefined && !no(o.showAxes)) {
      const L = m.max(10, big * scale * 0.9 + 4);
      for (const [u, name] of [[ux, 'x'], [uy, 'y']] as const) {
        // a force pointing along this axis: run the axis past that force's label, so the two names don't collide
        const near = list.find(f => { const g = m.hypot(f.F[0], f.F[1]); return g > 0 && (f.F[0] * u[0] + f.F[1] * u[1]) / g > 0.94; });
        const La = near ? m.max(L, (near.F[0] * u[0] + near.F[1] * u[1]) * scale + 8) : L;
        add({ kind: 'line', pts: [[px - u[0] * L, py - u[1] * L, pz], [px + u[0] * La, py + u[1] * La, pz]], color: quiet(), width: 0.18, dash: 0.8, opacity: 1 }, fig);
        B.tex(name, V([px + u[0] * (La + 2.2), py + u[1] * (La + 2.2), pz], fig), { size: 8, color: quiet() });
      }
    }
    let lowest = py - half;
    let sum = [0, 0, 0];
    list.forEach((f, i) => {
      sum = sum.map((s, k) => s + f.F[k]);
      if (mags[i] <= 1e-12 * (big || 1)) return;
      const a = [px + f.at[0], py + f.at[1], pz + f.at[2]];
      const b = [a[0] + f.F[0] * scale, a[1] + f.F[1] * scale, a[2] + f.F[2] * scale];
      B.arrow(V(a, fig), V(b, fig), { color: f.color, width, dash: f.dash });
      lowest = m.min(lowest, b[1]);
      if (yes(o.components) && o.axes !== undefined) {
        const along = f.F[0] * ux[0] + f.F[1] * ux[1], perp = f.F[0] * uy[0] + f.F[1] * uy[1];
        const isAlong = m.abs(perp) < 1e-9 * mags[i], isPerp = m.abs(along) < 1e-9 * mags[i];
        if (!isAlong && !isPerp) for (const [c, u] of [[along, ux], [perp, uy]] as const)
          B.arrow(V(a, fig), V([a[0] + c * u[0] * scale, a[1] + c * u[1] * scale, a[2]], fig), { color: f.color, width: width * 0.55, dash: 0.7 });
      }
      if (f.label && !no(o.labels)) {
        const d = m.hypot(f.F[0], f.F[1]) || 1; const an = anchorFor(f.F[0], f.F[1]);
        const ly = b[1] + f.F[1] / d * 1.4;
        B.tex(f.label, V([b[0] + f.F[0] / d * 1.4, ly, b[2]], fig), { size: ls, color: f.color, anchor: an });
        lowest = m.min(lowest, ly - (an.includes('n') ? 0.5 : an.includes('s') ? 0 : 0.25) * ls * 0.5);
      }
    });
    const nmag = m.hypot(sum[0], sum[1], sum[2]);
    if (yes(o.net)) {
      const netLabel = typeof o.netLabel === 'string' ? o.netLabel : '\\vec F_{\\text{net}}';
      if (nmag > 1e-6 * (big || 1)) {
        // along one of the forces? draw it a little to the side so both stay readable
        const along = list.some((f, i) => mags[i] > 0 && (f.F[0] * sum[0] + f.F[1] * sum[1]) / (mags[i] * nmag) > 0.995);
        const sx = along ? sum[1] / nmag * 2.2 : 0, sy = along ? -sum[0] / nmag * 2.2 : 0;
        const b = [px + sx + sum[0] * scale, py + sy + sum[1] * scale, pz];
        B.arrow(V([px + sx, py + sy, pz], fig), V(b, fig), { color: ink({}), width: width * 0.9, dash: 1.1 });
        const lb = along ? [b[0] + sx * 1.2, b[1] + sy * 1.2] : [b[0] + sum[0] / nmag * 1.4, b[1] + sum[1] / nmag * 1.4];
        B.tex(netLabel, V([lb[0], lb[1], pz], fig), { size: ls, color: ink({}), anchor: along ? anchorFor(sx, sy) : anchorFor(sum[0], sum[1]) });
        lowest = m.min(lowest, b[1]);
      } else {
        B.tex('\\Sigma\\vec F = 0', V([px, lowest - 3.5, pz], fig), { size: ls * 0.9, color: quiet(), anchor: 'n' }); lowest -= 6;
      }
    }
    if (o.title !== undefined) B.tex(texLabel(o.title), V([px, lowest - 4, pz], fig), { size: ls, color: quiet(), anchor: 'n' });
    const along = sum[0] * ux[0] + sum[1] * ux[1], perp = sum[0] * uy[0] + sum[1] * uy[1];
    return { net: V(sum), x: sum[0], y: sum[1], mag: nmag, along, perp, scale };
  };

  // ------------------------------------------------------------ energy bar charts
  /** energybars(p, [{name: "K", value: 12}, …], {size, max, values, unit, digits, title, total}) — p is the bottom-left corner */
  const energybars = (p: any, bars: any, o: any = {}) => {
    o = opt(o, 'energybars');
    const P = vec(p, 'energybars position'); const [x0, y0, z0] = P.v3(); const fig = P.fig;
    if (!Array.isArray(bars) || !bars.length) throw new Error('energybars: the second argument is a list like [{name: "K", value: 12}, {name: "U_g", value: 8}]');
    const items = bars.map((b: any, i: number) => {
      if (!isObj(b)) throw new Error(`energybars: bar ${i + 1} must look like {name: "K", value: 12}, got ${typeName(b)}`);
      return { name: texLabel(b.name ?? b.label ?? ''), value: num(b.value ?? b.v ?? 0, `energybars: bar ${i + 1} value`), color: typeof b.color === 'string' ? b.color : FORCE_COLORS[(i + 1) % FORCE_COLORS.length] };
    });
    const [w, h] = o.size !== undefined ? vec(o.size, 'energybars size').v3() : [m.max(26, items.length * 11), 32];
    const pos = items.reduce((s, b) => s + m.max(0, b.value), 0);
    const neg = items.some(b => b.value < 0);
    const top = o.max !== undefined ? m.abs(num(o.max, 'energybars max')) : m.max(pos, ...items.map(b => m.abs(b.value)), 1e-12);
    const base = neg ? y0 + h / 2 : y0, span = neg ? h / 2 : h;
    const sc = span / (top || 1);
    const slot = w / items.length, bw = m.min(9, slot * 0.62);
    const axis = ink({});
    add({ kind: 'line', pts: [[x0, y0, z0], [x0, y0 + h, z0]], color: axis, width: 0.25, opacity: 1 }, fig);
    add({ kind: 'line', pts: [[x0, base, z0], [x0 + w, base, z0]], color: axis, width: 0.3, opacity: 1 }, fig);
    const grid = o.grid !== undefined ? m.max(0, m.min(40, m.round(num(o.grid, 'energybars grid')))) : 0;
    for (let k = 1; k <= grid; k++) {
      for (const sgn of neg ? [1, -1] : [1]) { const y = base + sgn * span * k / grid; add({ kind: 'line', pts: [[x0, y, z0], [x0 + w, y, z0]], color: dark() ? '#3a4458' : '#e3e8ef', width: 0.15, opacity: 1 }, fig); }
    }
    const digits = o.digits !== undefined ? num(o.digits, 'energybars digits') : 1;
    const unit = typeof o.unit === 'string' ? unitTex(o.unit) : '';
    items.forEach((b, i) => {
      const cx = x0 + slot * (i + 0.5); const hgt = m.max(-span, m.min(span * 1.15, b.value * sc));
      if (m.abs(hgt) > 0.05) {
        const pts = [[cx - bw / 2, base, z0 + 0.02], [cx + bw / 2, base, z0 + 0.02], [cx + bw / 2, base + hgt, z0 + 0.02], [cx - bw / 2, base + hgt, z0 + 0.02]];
        add({ kind: 'poly', pts, fill: b.color, opacity: 0.85 }, fig);
        add({ kind: 'line', pts, color: b.color, width: 0.25, closed: true, opacity: 1 }, fig);
      }
      B.tex(b.name, V([cx, y0 - 1.8, z0], fig), { size: o.labelSize ?? 8.5, color: axis, anchor: 'n' });
      if (!no(o.values)) B.tex(fmtN(b.value, digits) + (unit ? '\\,' + unit : ''), V([cx, base + hgt + (hgt >= 0 ? 1.2 : -1.2), z0], fig), { size: 6.5, color: quiet(), anchor: hgt >= 0 ? 's' : 'n' });
    });
    if (o.total !== undefined && !no(o.total)) {
      const tv = o.total === 1 || o.total === true ? pos : num(o.total, 'energybars total'); const y = base + tv * sc;
      add({ kind: 'line', pts: [[x0, y, z0], [x0 + w, y, z0]], color: quiet(), width: 0.2, dash: 0.8, opacity: 1 }, fig);
      B.tex('E_{\\text{total}}', V([x0 + w + 1, y, z0], fig), { size: 7, color: quiet(), anchor: 'w' });
    }
    if (o.title !== undefined) B.tex(texLabel(o.title), V([x0 + w / 2, y0 + h + 2.5, z0], fig), { size: o.titleSize ?? 9, color: axis, anchor: 's' });
    return { total: items.reduce((s, b) => s + b.value, 0) };
  };
  const fmtN = (v: number, d: number) => { const s = v.toFixed(m.max(0, m.min(8, d))); return /^-0(\.0*)?$/.test(s) ? s.slice(1) : s; };

  // ------------------------------------------------------------ lab tools
  const fitObj = (f: Fit) => ({ ...f, method: f.method });
  /** fit(data, {origin}) → {m, b, dm, db, r2, mmax, mmin, bmax, bmin, n, method} */
  const fit = (data: any, o: any = {}) => fitObj(fitLine(readData(data, 'fit'), yes(opt(o, 'fit').origin)));

  /** labplot(F, data, {color, fit, worst, label, unit, origin, mark}) draws points, error bars and lines into a frame2d; returns the fit */
  const labplot = (F: any, data: any, o: any = {}) => {
    o = opt(o, 'labplot');
    if (!isObj(F) || typeof F._raw !== 'function' || F.dim !== 2) throw new Error('labplot: first argument must be a frame made by frame2d()');
    const pts = readData(data, 'labplot');
    const col = typeof o.color === 'string' ? o.color : dark() ? '#6fb0ff' : '#1f6fd1';
    const raw = F._raw as (p: number[]) => number[];
    const cap = o.cap !== undefined ? num(o.cap, 'labplot cap') : 0.9;
    const inX = (x: number) => x >= F.x0 - 1e-9 && x <= F.x1 + 1e-9, inY = (y: number) => y >= F.y0 - 1e-9 && y <= F.y1 + 1e-9;
    const clampY = (y: number) => m.min(F.y1, m.max(F.y0, y)), clampX = (x: number) => m.min(F.x1, m.max(F.x0, x));
    const seg: number[] = [];
    for (const p of pts) {
      if (!inX(p.x) || !inY(p.y)) continue;
      if (p.dy > 0) {
        const a = raw([p.x, clampY(p.y - p.dy)]), b = raw([p.x, clampY(p.y + p.dy)]);
        seg.push(...a, ...b);
        if (inY(p.y - p.dy)) seg.push(a[0] - cap, a[1], 0, a[0] + cap, a[1], 0);
        if (inY(p.y + p.dy)) seg.push(b[0] - cap, b[1], 0, b[0] + cap, b[1], 0);
      }
      if (p.dx > 0) {
        const a = raw([clampX(p.x - p.dx), p.y]), b = raw([clampX(p.x + p.dx), p.y]);
        seg.push(...a, ...b);
        if (inX(p.x - p.dx)) seg.push(a[0], a[1] - cap, 0, a[0], a[1] + cap, 0);
        if (inX(p.x + p.dx)) seg.push(b[0], b[1] - cap, 0, b[0], b[1] + cap, 0);
      }
    }
    if (seg.length >= 6) add({ kind: 'segs', pos: seg, color: col, width: 0.22, opacity: 1 }, F.fig);
    for (const p of pts) if (inX(p.x) && inY(p.y)) add({ kind: 'dot', p: raw([p.x, p.y]), r: o.r ?? 0.75, color: col }, F.fig);
    if (no(o.fit) || pts.length < 2) return null;
    const f = fitLine(pts, yes(o.origin));
    // a line y = k x + c across the frame (or o.from .. o.to), clipped to the y range
    const drawLine = (k: number, c: number, style: any) => {
      let a = o.from !== undefined ? num(o.from, 'labplot from') : F.x0, b = o.to !== undefined ? num(o.to, 'labplot to') : F.x1;
      const ys = (x: number) => k * x + c;
      if (m.abs(k) > 1e-300) {
        const xa = (F.y0 - c) / k, xb = (F.y1 - c) / k; const lo = m.min(xa, xb), hi = m.max(xa, xb);
        a = m.max(a, lo); b = m.min(b, hi);
      } else if (!inY(c)) return;
      if (!(b > a)) return;
      add({ kind: 'line', pts: [raw([a, ys(a)]), raw([b, ys(b)])], color: style.color, width: style.width, dash: style.dash, opacity: style.opacity ?? 1 }, F.fig);
    };
    if (!no(o.worst) && f.method !== 'standard error') {
      drawLine(f.mmax, f.bmax, { color: o.worstColor ?? quiet(), width: 0.22, dash: 1 });
      drawLine(f.mmin, f.bmin, { color: o.worstColor ?? quiet(), width: 0.22, dash: 1 });
    }
    drawLine(f.m, f.b, { color: o.lineColor ?? (dark() ? '#ff8a8a' : '#d64545'), width: 0.35 });
    if (!no(o.label)) {
      const unit = typeof o.unit === 'string' ? unitTex(o.unit) : '';
      const lines = [`${typeof o.mname === 'string' ? o.mname : 'm'} = ${pmTex(f.m, f.dm, unit)}`];
      if (!yes(o.origin)) lines.push(`${typeof o.cname === 'string' ? o.cname : 'c'} = ${pmTex(f.b, f.db, typeof o.cunit === 'string' ? unitTex(o.cunit) : '')}`);
      const at = o.labelAt !== undefined ? vec(o.labelAt, 'labplot labelAt').v3() : [F.x0 + (F.x1 - F.x0) * 0.04, F.y1 - (F.y1 - F.y0) * 0.04];
      const q = raw([at[0], at[1]]);
      lines.forEach((s, i) => B.tex(s, V([q[0], q[1] - i * 4.6, 0], F.fig), { size: o.labelSize ?? 8, color: ink({}), anchor: 'nw' }));
    }
    return fitObj(f);
  };

  /** csv(text, {cols}) → a list of points from comma-, tab- or semicolon-separated numbers (header lines are skipped) */
  const csv = (text: any, o: any = {}) => {
    if (typeof text !== 'string') throw new Error('csv needs the data as a string, e.g. csv("t,x\\n0,0\\n0.1,0.05")');
    o = opt(o, 'csv'); let rows = parseCsv(text);
    if (o.cols !== undefined) {
      const cols = (o.cols instanceof Vec ? o.cols.c : Array.isArray(o.cols) ? o.cols : null);
      if (!cols || !cols.every((c: any) => typeof c === 'number')) throw new Error('csv: cols must list column numbers, e.g. {cols: [0, 2]} (counting from 0)');
      rows = rows.map(r => cols.map((c: number) => r[c])).filter(r => r.every(v => isFinite(v)));
    }
    if (rows.length > 20000) rows = rows.slice(0, 20000);
    return rows.map(r => V(r));
  };

  /** measure(f, xs, {dy, rel, dx, noise, seed}) → simulated readings (x, y, ±x, ±y) scattered around y = f(x) */
  const measure = (f: any, xs: any, o: any = {}) => {
    o = opt(o, 'measure');
    const list = xs instanceof Vec ? xs.c : xs;
    if (!Array.isArray(list)) throw new Error('measure: the second argument is a list of x values, e.g. linspace(0.2, 1, 6)');
    const seed = o.seed !== undefined ? num(o.seed, 'measure seed') : 1;
    const dyAbs = o.dy !== undefined ? m.abs(num(o.dy, 'measure dy')) : 0, rel = o.rel !== undefined ? m.abs(num(o.rel, 'measure rel')) : 0;
    const dx = o.dx !== undefined ? m.abs(num(o.dx, 'measure dx')) : 0;
    return list.map((x: any, i: number) => {
      num(x, 'measure x');
      // a reading the formula can't give (a square root of a negative, say) comes back as nan, for filter() to drop
      let y0: any; try { y0 = ctx.call(f, [x]); } catch { y0 = NaN; }
      if (typeof y0 !== 'number') throw new Error(`measure: f(x) must give a number, got ${typeName(y0)}`);
      if (!isFinite(y0) || !isFinite(x)) return V([x, NaN, dx, 0]);
      const dy = dyAbs + rel * m.abs(y0);
      const spread = o.noise !== undefined ? num(o.noise, 'measure noise') : 0.5;
      return V([x + (dx ? gauss(i, seed + 101) * dx * 0.4 : 0), y0 + gauss(i, seed) * dy * spread, dx, dy]);
    });
  };

  /** table(p, rows, {head, digits, w, h, size}) — p is the top-left corner */
  const table = (p: any, rows: any, o: any = {}) => {
    o = opt(o, 'table');
    const P = vec(p, 'table position'); const [x0, y0, z0] = P.v3(); const fig = P.fig;
    if (!Array.isArray(rows)) throw new Error('table: the second argument is a list of rows, e.g. [(0.2, 0.9), (0.4, 1.27)]');
    const cells: any[][] = rows.map((r: any, i: number) => r instanceof Vec ? r.c : Array.isArray(r) ? r : (() => { throw new Error(`table: row ${i + 1} must be a list or a point, got ${typeName(r)}`); })());
    const head: any[] | null = Array.isArray(o.head) ? o.head : null;
    const ncol = m.max(head ? head.length : 0, ...cells.map(r => r.length));
    if (!ncol) return null;
    const widths: number[] = Array.isArray(o.w) ? o.w.map((v: any) => num(v, 'table width')) : Array(ncol).fill(o.w !== undefined ? num(o.w, 'table width') : 18);
    while (widths.length < ncol) widths.push(widths[widths.length - 1] ?? 18);
    const rh = o.h !== undefined ? num(o.h, 'table row height') : 5.2;
    const size = o.size !== undefined ? num(o.size, 'table text size') : 8;
    const digits: number[] = Array.isArray(o.digits) ? o.digits.map((v: any) => num(v, 'table digits')) : Array(ncol).fill(o.digits !== undefined ? num(o.digits, 'table digits') : 2);
    const total = widths.slice(0, ncol).reduce((a, b) => a + b, 0);
    const rule = (y: number, wd: number) => add({ kind: 'line', pts: [[x0, y, z0], [x0 + total, y, z0]], color: ink({}), width: wd, opacity: 1 }, fig);
    let y = y0; rule(y, 0.35);
    const cellText = (v: any, j: number) => typeof v === 'number' ? fmtN(v, digits[j] ?? 2) : typeof v === 'string' ? v : show(v);
    const row = (r: any[], bold = false) => {
      let x = x0;
      for (let j = 0; j < ncol; j++) { if (r[j] !== undefined && r[j] !== null) B.tex(cellText(r[j], j), V([x + widths[j] / 2, y - rh / 2, z0], fig), { size, color: bold ? ink({}) : ink({}), anchor: 'c' }); x += widths[j]; }
      y -= rh;
    };
    if (head) { row(head, true); rule(y, 0.2); }
    for (const r of cells) row(r);
    rule(y, 0.35);
    return y;
  };

  const mean = (list: any) => { if (!Array.isArray(list) || !list.length) throw new Error('mean needs a non-empty list of numbers'); return list.reduce((s: number, v: any) => s + num(v, 'mean item'), 0) / list.length; };
  const stdev = (list: any) => {
    if (!Array.isArray(list) || list.length < 2) throw new Error('stdev needs a list of at least two numbers');
    const a = mean(list); return m.sqrt(list.reduce((s: number, v: number) => s + (v - a) ** 2, 0) / (list.length - 1));
  };
  /** pm(v, dv, unit) → "(2.43 \pm 0.06)\,unit" for a tex() label */
  const pm = (v: any, dv: any, unit: any = '') => pmTex(num(v, 'pm value'), num(dv, 'pm uncertainty'), typeof unit === 'string' ? unitTex(unit) : '');

  /** sci(x, 3) → "4.56 \times 10^{-3}" (or plain "0.0456" when it is short) for a tex() label */
  const sci = (x: any, n: any = 3) => { if (typeof x !== 'number') num(x, 'sci'); return sciTex(x, m.max(1, m.min(12, m.round(num(n, 'sci digits'))))); };
  /** filter(list, f) keeps the items where f(item) is true */
  const filter = (list: any, f: any) => { if (!Array.isArray(list)) throw new Error('filter: first argument must be a list'); return list.filter((x, i) => { const r = ctx.call(f, [x, i]); return !(r === 0 || r === null || r === undefined || r === '' || Number.isNaN(r)); }); };
  return { fbd, energybars, fit, labplot, csv, measure, table, mean, stdev, pm, sci, filter };
}
