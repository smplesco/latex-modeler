// Complex functions of z: compiling an expression tree to complex arithmetic (with a choice of branch for every
// multivalued piece, so all the sheets of a Riemann surface can be enumerated), and finding zeros, poles and
// branch points numerically.
import { Node, MathError, freeSyms, key, rational } from './sym';
import {
  Cpx, I, cadd, csub, cmul, cdiv, cneg, cconj, cabs, carg, cexp, clog, cpow, cipow, csqrt, cscale, cgamma, CFUNCS, cfinite,
} from '../lang/cpx';

const TAU = 2 * Math.PI;

/** a multivalued piece of the expression and how many of its branches are tried */
export interface Branch { key: string; count: number }
export interface CFun {
  /** the value with branch choice br[k] for the k-th multivalued piece (all 0: the principal value) */
  f: (z: Cpx, br?: number[]) => Cpx;
  branches: Branch[];
  /** the arguments whose zeros (and poles) are branch points, as single-valued functions */
  branchArgs: ((z: Cpx) => Cpx)[];
  /** how many branch combinations there are */
  combos: number;
}
export interface COpts { v?: string; K?: number; params?: Record<string, number> }

/**
 * Compile a tree to a complex function of `v` (default z). `i` is the imaginary unit, \bar z is the conjugate.
 * Logarithms and irrational powers try K sheets either side of the principal one.
 */
export function ccompile(n: Node, o: COpts = {}): CFun {
  const v = o.v ?? 'z', K = Math.max(0, Math.min(4, o.K ?? 1)), params = o.params ?? {};
  const branches: Branch[] = []; const bIndex = new Map<string, number>(); const branchArgs: ((z: Cpx) => Cpx)[] = [];
  const depends = (x: Node) => freeSyms(x).has(v) || freeSyms(x).has(v + '_bar') || freeSyms(x).has(v + '_overline');
  const branch = (x: Node, count: number, arg: ((z: Cpx) => Cpx) | null): number => {
    const k = key(x);
    if (bIndex.has(k)) return bIndex.get(k)!;
    bIndex.set(k, branches.length); branches.push({ key: k, count });
    if (arg) branchArgs.push(arg);
    return branches.length - 1;
  };
  type F = (z: Cpx, br: number[]) => Cpx;
  const ONE = new Cpx(1, 0);
  function comp(n: Node): F {
    switch (n.k) {
      case 'num': { const c = new Cpx(n.v, 0); return () => c; }
      case 'sym': {
        if (n.c) { const c = new Cpx(n.n === 'pi' ? Math.PI : Math.E, 0); return () => c; }
        if (n.n === v) return z => z;
        if (n.n === v + '_bar' || n.n === v + '_overline') return z => cconj(z);
        if (n.n === 'i') return () => I;
        if (n.n in params) { const c = new Cpx(params[n.n], 0); return () => c; }
        throw new MathError(`complex functions can only use ${v} and i (found ${n.n})`);
      }
      case 'add': { const fs = n.a.map(comp); return (z, br) => { let re = 0, im = 0; for (const f of fs) { const w = f(z, br); re += w.re; im += w.im; } return new Cpx(re, im); }; }
      case 'mul': { const fs = n.a.map(comp); return (z, br) => { let r = ONE; for (const f of fs) r = cmul(r, f(z, br)); return r; }; }
      case 'pow': {
        const b = comp(n.b), e = comp(n.e);
        const ev = n.e.k === 'num' ? n.e.v : null;
        if (ev !== null && Number.isInteger(ev)) return (z, br) => cipow(b(z, br), ev);
        if (!depends(n.b) && !depends(n.e)) return (z, br) => cpow(b(z, br), e(z, br));
        // e^w with a constant positive base is single-valued by convention (2^z)
        if (!depends(n.b) && n.b.k === 'num' && n.b.v > 0) { const lb = Math.log(n.b.v); return (z, br) => cexp(cscale(e(z, br), lb)); }
        const bArg = (z: Cpx) => b(z, []);
        const r = ev !== null ? rational(ev, 12) : null;
        if (r) {
          const [p, q] = r; const k = branch(n, q, bArg);
          return (z, br) => { const w = cpow(b(z, br), new Cpx(ev!, 0)); const j = br[k] ?? 0; return j ? cmul(w, cexp(new Cpx(0, TAU * j * p / q))) : w; };
        }
        const k = branch(n, 2 * K + 1, bArg);
        return (z, br) => { const L = clog(b(z, br)); const j = (br[k] ?? K) - K; return cexp(cmul(e(z, br), new Cpx(L.re, L.im + TAU * j))); };
      }
      case 'fn': {
        const as = n.a.map(comp); const a = as[0];
        if (!a) throw new MathError(`${n.f} needs an argument`);
        const dep = depends(n.a[0]);
        const arg0 = (z: Cpx) => a(z, []);
        switch (n.f) {
          case 'ln': case 'log10': case 'log2': {
            const s = n.f === 'ln' ? 1 : n.f === 'log10' ? 1 / Math.LN10 : 1 / Math.LN2;
            if (!dep) return (z, br) => cscale(clog(a(z, br)), s);
            const k = branch(n, 2 * K + 1, arg0);
            return (z, br) => { const L = clog(a(z, br)); const j = (br[k] ?? K) - K; return cscale(new Cpx(L.re, L.im + TAU * j), s); };
          }
          case 'sqrt': {
            if (!dep) return (z, br) => csqrt(a(z, br));
            const k = branch(n, 2, arg0);
            return (z, br) => { const w = csqrt(a(z, br)); return br[k] ? cneg(w) : w; };
          }
          case 'cbrt': {
            if (!dep) return (z, br) => cpow(a(z, br), new Cpx(1 / 3, 0));
            const k = branch(n, 3, arg0);
            return (z, br) => { const w = cpow(a(z, br), new Cpx(1 / 3, 0)); const j = br[k] ?? 0; return j ? cmul(w, cexp(new Cpx(0, TAU * j / 3))) : w; };
          }
          case 'asin': case 'acos': {
            const base = n.f === 'asin' ? CFUNCS.asin : CFUNCS.acos;
            if (!dep) return (z, br) => base(a(z, br));
            // branch points where 1 − w² = 0
            const k = branch(n, 2 * (2 * K + 1), z => { const w = arg0(z); return csub(ONE, cmul(w, w)); });
            return (z, br) => {
              const w = base(a(z, br)); const idx = br[k] ?? 2 * K; const s = idx % 2, j = Math.floor(idx / 2) - K;
              const sheet = s ? (n.f === 'asin' ? new Cpx(Math.PI - w.re, -w.im) : cneg(w)) : w;
              return new Cpx(sheet.re + TAU * j, sheet.im);
            };
          }
          case 'atan': {
            if (!dep) return (z, br) => CFUNCS.atan(a(z, br));
            const k = branch(n, 2 * K + 1, z => { const w = arg0(z); return cadd(ONE, cmul(w, w)); });
            return (z, br) => { const w = CFUNCS.atan(a(z, br)); const j = (br[k] ?? K) - K; return new Cpx(w.re + Math.PI * j, w.im); };
          }
          case 're': return (z, br) => new Cpx(a(z, br).re, 0);
          case 'im': return (z, br) => new Cpx(a(z, br).im, 0);
          case 'arg': return (z, br) => new Cpx(carg(a(z, br)), 0);
          case 'abs': case 'norm': return (z, br) => new Cpx(cabs(a(z, br)), 0);
          case 'conj': return (z, br) => cconj(a(z, br));
          case 'exp': return (z, br) => cexp(a(z, br));
          case 'fact': return (z, br) => cgamma(cadd(a(z, br), ONE));
          case 'sign': return (z, br) => { const w = a(z, br), r = cabs(w); return r ? cscale(w, 1 / r) : new Cpx(0, 0); };
        }
        const g = CFUNCS[n.f];
        if (!g || n.a.length !== 1) throw new MathError(`${n.f} isn’t supported for complex numbers yet`);
        return (z, br) => g(a(z, br));
      }
    }
    throw new MathError(`can't use ${n.k} in a complex function`);
  }
  const f0 = comp(n);
  const combos = branches.reduce((p, b) => p * b.count, 1);
  return { f: (z, br = []) => { try { return f0(z, br); } catch { return new Cpx(NaN, NaN); } }, branches, branchArgs, combos };
}

/** all branch combinations, as lists of branch indices (capped) */
export function branchCombos(cf: CFun, cap = 64): number[][] {
  if (cf.combos > cap) throw new MathError(`this function has too many sheets to draw (${cf.combos})`);
  let out: number[][] = [[]];
  for (const b of cf.branches) { const nx: number[][] = []; for (const c of out) for (let j = 0; j < b.count; j++) nx.push([...c, j]); out = nx; }
  return out;
}
/** the distinct values of every branch at z */
export function allValues(cf: CFun, z: Cpx, combos = branchCombos(cf)): Cpx[] {
  const out: Cpx[] = [];
  for (const c of combos) {
    const w = cf.f(z, c); if (!cfinite(w)) continue;
    if (!out.some(u => cabs(csub(u, w)) < 1e-7 * (1 + cabs(w)))) out.push(w);
  }
  return out;
}
/** how many sheets the function has (values at a few generic points) */
export function sheetCount(cf: CFun): number {
  if (!cf.branches.length) return 1;
  const combos = branchCombos(cf);
  return Math.max(...[new Cpx(0.3712, 0.6183), new Cpx(-1.2917, 0.4471), new Cpx(0.8123, -1.731)].map(z => allValues(cf, z, combos).length));
}

// ---------------------------------------------------------------- zeros, poles and branch points
export interface Special { z: Cpx; order: number; kind: 'zero' | 'pole' | 'branch' }

const winding = (f: (z: Cpx) => Cpx, c: Cpx, r: number) => {
  let tot = 0, prev = NaN; const n = 96;
  for (let k = 0; k <= n; k++) {
    const w = f(cadd(c, new Cpx(r * Math.cos(TAU * k / n), r * Math.sin(TAU * k / n))));
    if (!cfinite(w)) return NaN;
    const a = carg(w);
    if (k) { let d = a - prev; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU; tot += d; }
    prev = a;
  }
  return tot / TAU;
};
/** zeros of f in the box [x0, x1] × [y0, y1]: local minima of |f| on a grid, refined by Newton's method */
export function complexZeros(f: (z: Cpx) => Cpx, box: number[], opts: { n?: number; needWinding?: boolean } = {}): { z: Cpx; order: number }[] {
  const [x0, x1, y0, y1] = box; const n = opts.n ?? 72; const sx = (x1 - x0) / n, sy = (y1 - y0) / n;
  // a slightly irrational offset keeps grid points off the usual special points (0, ±1, ±i)
  const gx = (i: number) => x0 + (i + 0.0137) * sx, gy = (j: number) => y0 + (j + 0.0219) * sy;
  const A = new Float64Array((n + 1) * (n + 1));
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const w = f(new Cpx(gx(i), gy(j))); A[j * (n + 1) + i] = cfinite(w) ? cabs(w) : Infinity; }
  const found: { z: Cpx; order: number }[] = []; const scale = Math.hypot(x1 - x0, y1 - y0);
  for (let j = 1; j < n; j++) for (let i = 1; i < n; i++) {
    const v = A[j * (n + 1) + i]; if (!isFinite(v)) continue;
    let isMin = true;
    for (let dj = -1; dj <= 1 && isMin; dj++) for (let di = -1; di <= 1; di++) if ((di || dj) && A[(j + dj) * (n + 1) + i + di] < v) { isMin = false; break; }
    if (!isMin) continue;
    // Newton with a numerical derivative (|f| has a minimum here; a true zero converges fast)
    let z = new Cpx(gx(i), gy(j)); let ok = false;
    for (let it = 0; it < 60; it++) {
      const w = f(z); if (!cfinite(w)) break;
      if (cabs(w) < 1e-13) { ok = true; break; }
      const h = Math.max(1e-7, 1e-6 * cabs(z));
      const d = cdiv(csub(f(cadd(z, new Cpx(h, 0))), f(csub(z, new Cpx(h, 0)))), new Cpx(2 * h, 0));
      if (!cfinite(d) || cabs(d) === 0) break;
      const step = cdiv(w, d); z = csub(z, step);
      if (cabs(step) < 1e-14 * (1 + cabs(z))) { ok = cabs(f(z)) < 1e-6; break; }
    }
    if (!ok && cabs(f(z)) < 1e-9) ok = true;
    if (!ok || !(z.re >= x0 - 1e-9 && z.re <= x1 + 1e-9 && z.im >= y0 - 1e-9 && z.im <= y1 + 1e-9)) continue;
    if (found.some(q => cabs(csub(q.z, z)) < scale * 2e-3)) continue;
    found.push({ z, order: 0 });
  }
  // order of each zero from the winding number of f around a small circle
  for (const q of found) {
    const others = found.filter(p => p !== q).map(p => cabs(csub(p.z, q.z)));
    const r = Math.min(scale * 0.01, ...others.map(d => d * 0.4));
    const w = winding(f, q.z, r);
    q.order = isFinite(w) ? Math.round(w) : 0;
    if (Math.abs(w - Math.round(w)) > 0.15) q.order = 0;
    if (q.order < 1) continue;
    // a zero of order k: |f| grows like r^k nearby (this rules out essential singularities such as e^{1/z} at 0)
    const ring = (rr: number) => { let s = 0; for (let k = 0; k < 16; k++) s += Math.log(cabs(f(cadd(q.z, new Cpx(rr * Math.cos(TAU * (k + 0.3) / 16), rr * Math.sin(TAU * (k + 0.3) / 16)))))); return s / 16; };
    const slope = (ring(r) - ring(r / 4)) / Math.log(4);
    if (!(Math.abs(slope - q.order) < 0.25)) { q.order = 0; continue; }
    // multiple zeros: Newton converges slowly, so finish with the k-fold step
    for (let it = 0; it < 30 && q.order > 1; it++) {
      const w0 = f(q.z); if (!cfinite(w0) || cabs(w0) === 0) break;
      const h = Math.max(1e-6, 1e-5 * cabs(q.z));
      const d = cdiv(csub(f(cadd(q.z, new Cpx(h, 0))), f(csub(q.z, new Cpx(h, 0)))), new Cpx(2 * h, 0));
      if (!cfinite(d) || cabs(d) === 0) break;
      const step = cscale(cdiv(w0, d), q.order); q.z = csub(q.z, step);
      if (cabs(step) < 1e-12 * (1 + cabs(q.z))) break;
    }
  }
  return found.map(q => ({ z: snap(q.z, q.order), order: q.order }));
}
const snap1 = (x: number, tol: number) => { const r = Math.round(x); if (Math.abs(x - r) < tol) return r; const h = Math.round(x * 2) / 2; if (Math.abs(x - h) < tol / 10) return h; return Math.abs(x) < tol / 100 ? 0 : x; };
const snap = (z: Cpx, order = 1) => { const tol = order > 1 ? 1e-5 : 1e-7; return new Cpx(snap1(z.re, tol), snap1(z.im, tol)); };

/** zeros (order > 0) and poles (order > 0, kind pole) of a single-valued function, and the branch points of a multivalued one */
export function specialPoints(cf: CFun, box: number[]): Special[] {
  const out: Special[] = [];
  const f = (z: Cpx) => cf.f(z);
  const near = (z: Cpx) => out.find(p => cabs(csub(p.z, z)) < 1e-6 * (1 + cabs(z)));
  const multi = cf.branches.length > 0;
  for (const g of cf.branchArgs) {
    for (const q of complexZeros(g, box)) if (!near(q.z)) out.push({ z: q.z, order: 0, kind: 'branch' });
    for (const q of complexZeros(z => cdiv(new Cpx(1, 0), g(z)), box)) if (!near(q.z)) out.push({ z: q.z, order: 0, kind: 'branch' });
  }
  for (const q of complexZeros(f, box)) if (!near(q.z) && (q.order > 0 || multi)) out.push({ z: q.z, order: Math.max(1, q.order), kind: 'zero' });
  for (const q of complexZeros(z => cdiv(new Cpx(1, 0), f(z)), box)) if (!near(q.z) && (q.order > 0 || multi)) out.push({ z: q.z, order: Math.max(1, q.order), kind: 'pole' });
  return out.sort((a, b) => cabs(a.z) - cabs(b.z) || a.z.re - b.z.re || a.z.im - b.z.im);
}
