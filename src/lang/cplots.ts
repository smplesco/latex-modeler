// Complex-function plots: domain colouring, the modulus surface coloured by phase, the Riemann sphere and the
// sheets of a Riemann surface. Like every plot they are drawn into a frame as ordinary page marks.
import { Vec, isObj } from './values';
import { num } from './builtins';
import { Cpx, asCpx, cabs, carg, cfinite, phaseColor } from './cpx';
import { parseLatex } from '../model/latex';
import { simplify, MathError } from '../model/sym';
import { ccompile, branchCombos, sheetCount, CFun } from '../model/complex';

/** compile a Riemann-surface expression once per source text */
const cache = new Map<string, { cf: CFun; sheets: number; logLike: boolean }>();
export function riemannFunction(src: string, K = 1) {
  const k = K + '|' + src;
  let r = cache.get(k);
  if (!r) {
    let stmts;
    try { stmts = parseLatex(src); } catch (e: any) { throw new Error('riemannsurf: could not read "' + src + '": ' + e.message); }
    let n = stmts[stmts.length - 1];
    if (n.k === 'rel' && n.ops.length === 1 && n.ops[0] === '=') n = n.terms[1];
    try {
      const cf = ccompile(simplify(n), { K });
      const logLike = /\((ln|log10|log2|atan|asin|acos) /.test(cf.branches.map(b => b.key).join(' ')) || cf.branches.some(b => b.count > 12);
      r = { cf, sheets: sheetCount(cf), logLike };
    } catch (e: any) { throw new Error('riemannsurf: ' + (e instanceof MathError ? e.message : e.message)); }
    if (cache.size > 50) cache.clear();
    cache.set(k, r);
  }
  return r;
}

export function complexBuiltins(ctx: any, add: (p: any, fig?: number) => any, _ink: any, _W: any, B: any): Record<string, any> {
  const m = Math;
  const no = (v: any) => v === false || v === 0;
  const frame = (F: any, what: string, dim: number) => {
    if (!isObj(F) || typeof F._raw !== 'function') throw new Error(`${what}: first argument must be a frame made by frame${dim}d()`);
    if (F.dim !== dim) throw new Error(`${what} needs a ${dim}D frame (use frame${dim}d)`);
    return F;
  };
  /** f(z) for a page function: complex in, complex (or a plain number) out */
  const callC = (f: any, z: Cpx): Cpx => { const r = ctx.call(f, [z]); return asCpx(r) ?? new Cpx(NaN, NaN); };
  const segs = (pos: number[], color: string, width: number, fig: number) => { if (pos.length >= 6) add({ kind: 'segs', pos, color, width, opacity: 1 }, fig); };
  function gridIndex(ok: (k: number) => boolean, n: number, nv: number) {
    const idx: number[] = []; const Wd = n + 1;
    for (let j = 0; j < nv; j++) for (let i = 0; i < n; i++) {
      const a = j * Wd + i, b = a + 1, c = a + Wd, d = c + 1;
      const fa = ok(a), fb = ok(b), fc = ok(c), fd = ok(d);
      if (fa && fb && fd) idx.push(a, b, d);
      if (fa && fd && fc) idx.push(a, d, c);
      if (!fa && fb && fc && fd) idx.push(b, d, c);
      if (!fd && fa && fb && fc) idx.push(a, b, c);
    }
    return idx;
  }
  function gridWire(pos: number[], ok: (k: number) => boolean, n: number, nv: number, wire: number) {
    const seg: number[] = []; const Wd = n + 1;
    const at = (k: number) => [pos[3 * k], pos[3 * k + 1], pos[3 * k + 2]];
    const si = m.max(1, m.round(n / wire)), sj = m.max(1, m.round(nv / wire));
    for (let i = 0; i <= n; i += si) for (let j = 0; j < nv; j++) { const a = j * Wd + i, b = a + Wd; if (ok(a) && ok(b)) seg.push(...at(a), ...at(b)); }
    for (let j = 0; j <= nv; j += sj) for (let i = 0; i < n; i++) { const a = j * Wd + i; if (ok(a) && ok(a + 1)) seg.push(...at(a), ...at(a + 1)); }
    return seg;
  }

  const P: Record<string, any> = {
    /** domain colouring of w = f(z) in a 2D frame: hue = arg w, dark at zeros, white at poles, rings where |w| doubles */
    domaincolor: (F: any, f: any, o: any = {}) => {
      frame(F, 'domaincolor', 2);
      const n = m.max(8, m.min(400, m.round(num(o.n ?? 120, 'n'))));
      const asp = F.size.y / F.size.x; const nx = asp <= 1 ? n : m.max(8, m.round(n / asp)), ny = asp <= 1 ? m.max(8, m.round(n * asp)) : n;
      const rings = !no(o.rings ?? 1);
      const pos: number[] = [], cols: number[] = [];
      for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
        const x = F.x0 + (F.x1 - F.x0) * i / nx, y = F.y0 + (F.y1 - F.y0) * j / ny;
        pos.push(...F._raw([x, y])); cols.push(...phaseColor(callC(f, new Cpx(x, y)), rings));
      }
      add({ kind: 'trimesh', pos, idx: gridIndex(() => true, nx, ny), colors: cols, color: '#ffffff', opacity: o.opacity ?? 1, lit: false }, 0);
      // under the frame's axes and labels, which were drawn first
      const me = ctx.prims[ctx.prims.length - 1]; if (me && me.kind === 'trimesh' && F._o0 !== undefined) me.order = F._o0 - 0.5;
      return null;
    },

    /** the surface height = |f(z)| (or re, im, log|f| with {height: …}) over the z-plane, coloured by the phase of f */
    csurf: (F: any, f: any, o: any = {}) => {
      frame(F, 'csurf', 3);
      const n = m.max(4, m.min(220, m.round(num(o.n ?? 72, 'n')))), Wd = n + 1;
      const h = String(o.height ?? 'abs');
      const H = h === 're' ? (w: Cpx) => w.re : h === 'im' ? (w: Cpx) => w.im : h === 'logabs' ? (w: Cpx) => m.log(cabs(w)) : (w: Cpx) => cabs(w);
      const { x0, x1, y0, y1, z0, z1 } = F; const tol = (z1 - z0) * 1e-9;
      const Z = new Float64Array(Wd * Wd); const pos: number[] = [], cols: number[] = [];
      const rings = !no(o.rings ?? 0); const cap = (o.clip ?? 'cap') === 'cap';
      for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
        const x = x0 + (x1 - x0) * i / n, y = y0 + (y1 - y0) * j / n;
        const w = callC(f, new Cpx(x, y)); let z = cfinite(w) ? H(w) : (h === 'abs' && !Number.isNaN(w.re) ? Infinity : NaN);
        // above the frame: a flat lid at the top (the default, so poles end in clean plateaus), or a hole with {clip: true}
        if (cap && z > z1) z = z1;
        else if (cap && z < z0) z = z0;
        else if (!no(o.clip) && (z < z0 - tol || z > z1 + tol)) z = NaN;
        Z[j * Wd + i] = z;
        if (!isFinite(z)) { pos.push(NaN, NaN, NaN); cols.push(0, 0, 0); continue; }
        pos.push(...F._raw([x, y, z]));
        // the lid is a paler shade of the phase colour
        const c = phaseColor(cfinite(w) ? w : new Cpx(1e9, 0), rings);
        cols.push(...(cap && z === z1 ? c.map(v => 0.55 + 0.45 * v) : c));
      }
      const ok = (k: number) => isFinite(Z[k]);
      add({ kind: 'trimesh', pos, idx: gridIndex(ok, n, n), colors: cols, color: '#ffffff', opacity: o.opacity ?? 1, lit: true }, F.fig);
      const wire = o.wire ?? 12;
      if (wire > 0) segs(gridWire(pos, ok, n, n, wire), o.wireColor ?? 'rgba(20,28,45,0.3)', o.wireWidth ?? 0.1, F.fig);
      return null;
    },

    /** the Riemann sphere (radius 1, centred at the frame's origin) domain-coloured by f: the south pole is 0, the north pole ∞ */
    riemannsphere: (F: any, f: any, o: any = {}) => {
      frame(F, 'riemannsphere', 3);
      const nl = m.max(8, m.min(160, m.round(num(o.n ?? 72, 'n')))), np = 2 * nl, Wd = np + 1;
      const rings = !no(o.rings ?? 1);
      const pos: number[] = [], cols: number[] = [];
      for (let j = 0; j <= nl; j++) {
        // θ from the north pole; the very pole is ∞, sampled just off it
        const th = m.min(m.PI - 1e-6, m.max(1e-4, m.PI * j / nl));
        for (let i = 0; i <= np; i++) {
          const ph = 2 * m.PI * i / np;
          const X = m.sin(th) * m.cos(ph), Y = m.sin(th) * m.sin(ph), Zs = m.cos(th);
          pos.push(...F._raw([m.sin(m.PI * j / nl) * m.cos(ph), m.sin(m.PI * j / nl) * m.sin(ph), m.cos(m.PI * j / nl)]));
          const s = 1 / (1 - Zs);
          cols.push(...phaseColor(callC(f, new Cpx(X * s, Y * s)), rings));
        }
      }
      add({ kind: 'trimesh', pos, idx: gridIndex(() => true, np, nl), colors: cols, color: '#ffffff', opacity: o.opacity ?? 1, lit: true }, F.fig);
      if (!no(o.grid ?? 1)) {
        // the unit circle |z| = 1 is the equator; the real axis is the meridian through 0, 1 and ∞
        const eq: number[] = [], mer: number[] = []; const k = 1.003;
        for (let i = 0; i < 128; i++) {
          const a = 2 * m.PI * i / 128, b = 2 * m.PI * (i + 1) / 128;
          eq.push(...F._raw([k * m.cos(a), k * m.sin(a), 0]), ...F._raw([k * m.cos(b), k * m.sin(b), 0]));
          mer.push(...F._raw([k * m.sin(a), 0, k * m.cos(a)]), ...F._raw([k * m.sin(b), 0, k * m.cos(b)]));
        }
        segs(eq, o.gridColor ?? 'rgba(20,28,45,0.55)', 0.22, F.fig);
        segs(mer, o.gridColor ?? 'rgba(20,28,45,0.35)', 0.14, F.fig);
      }
      return null;
    },

    /**
     * The sheets of the Riemann surface of a multivalued w = f(z), given as LaTeX ("\sqrt{z^2-1}", "\log z", "z^{1/3}").
     * Every branch is computed over a disc |z| ≤ r (or a square with {square: true}); neighbouring values are joined
     * where they continue each other, so the sheets meet along the cuts the way the real surface does.
     * The height is Re w (Im w for logarithms, or {height: "re" | "im" | "abs"}); the colour is the phase of w.
     */
    riemannsurf: (F: any, src: any, o: any = {}) => {
      frame(F, 'riemannsurf', 3);
      if (typeof src !== 'string') throw new Error('riemannsurf needs the function as a LaTeX string, e.g. riemannsurf(F, "\\sqrt{z}")');
      const { cf, sheets, logLike } = riemannFunction(src, m.max(0, m.min(3, m.round(num(o.sheets ?? 1, 'sheets')))));
      const combos = branchCombos(cf);
      const h = String(o.height ?? (logLike ? 'im' : 're'));
      const H = h === 'im' ? (w: Cpx) => w.im : h === 'abs' ? (w: Cpx) => cabs(w) : (w: Cpx) => w.re;
      const R = num(o.r ?? m.min(F.x1 - F.x0, F.y1 - F.y0) / 2, 'r');
      const cx = (F.x0 + F.x1) / 2, cy = (F.y0 + F.y1) / 2;
      const square = !no(o.square ?? 0);
      const n = m.max(6, m.min(120, m.round(num(o.n ?? (square ? 64 : 40), 'n')))), na = square ? n : m.max(12, 3 * n);
      const Wd = na + 1;
      // the grid: a polar disc (rings × angles) or a square
      const at = (i: number, j: number): [number, number] => square
        ? [F.x0 + (F.x1 - F.x0) * i / na, F.y0 + (F.y1 - F.y0) * j / n]
        : [cx + R * (j + 0.02) / n * m.cos(2 * m.PI * i / na + 0.013), cy + R * (j + 0.02) / n * m.sin(2 * m.PI * i / na + 0.013)];
      const S = sheets;
      // every distinct value at every grid point (padded to S where branches meet, at a branch point)
      const vals: Cpx[][] = new Array(Wd * (n + 1));
      for (let j = 0; j <= n; j++) for (let i = 0; i <= na; i++) {
        const [x, y] = at(i, j); const z = new Cpx(x, y); const list: Cpx[] = [];
        for (const c of combos) {
          const w = cf.f(z, c); if (!cfinite(w)) continue;
          if (!list.some(u => cabs(new Cpx(u.re - w.re, u.im - w.im)) < 1e-9 * (1 + cabs(w)))) list.push(w);
          if (list.length >= S) break;
        }
        while (list.length && list.length < S) list.push(list[list.length - 1]);
        vals[j * Wd + i] = list;
      }
      const zr = F.z1 - F.z0, jump = zr * 0.18 + 1e-9;
      const pos: number[] = [], cols: number[] = [], idx: number[] = [];
      const vid = new Map<number, number>();
      const vert = (k: number, s: number) => {
        const key = k * 64 + s; let id = vid.get(key);
        if (id === undefined) {
          const w = vals[k][s]; const [x, y] = at(k % Wd, m.floor(k / Wd)); const hz = H(w);
          id = pos.length / 3; vid.set(key, id);
          pos.push(...F._raw([x, y, m.max(F.z0, m.min(F.z1, hz))])); cols.push(...phaseColor(w, false));
        }
        return id;
      };
      const inZ = (w: Cpx) => { const hz = H(w); return hz >= F.z0 - zr * 1e-6 && hz <= F.z1 + zr * 1e-6; };
      const nearest = (list: Cpx[], w: Cpx) => { let b = -1, bd = Infinity; list.forEach((u, s) => { const d = cabs(new Cpx(u.re - w.re, u.im - w.im)); if (d < bd) { bd = d; b = s; } }); return [b, bd] as const; };
      const wireSeg: number[] = []; const wire = o.wire ?? 10;
      const wi = m.max(1, m.round(na / (square ? wire : 2 * wire))), wj = m.max(1, m.round(n / wire));
      const span = m.max(F.x1 - F.x0, F.y1 - F.y0);
      for (let j = 0; j < n; j++) for (let i = 0; i < na; i++) {
        const a = j * Wd + i, b = a + 1, c = a + Wd, d = c + 1;
        const la = vals[a], lb = vals[b], lc = vals[c], ld = vals[d];
        if (!la.length || !lb.length || !lc.length || !ld.length) continue;
        // a cell's corners lie close together, so each value at one corner continues to the nearest value at the others
        const cell = m.hypot(...at(i + 1, j + 1).map((v, q) => v - at(i, j)[q]));
        for (let s = 0; s < la.length; s++) {
          const wa = la[s]; const [sb, db] = nearest(lb, wa), [sc, dc] = nearest(lc, wa), [sd, dd] = nearest(ld, wa);
          const lim = m.max(jump, 6 * cell / span * zr);
          if (db > lim || dc > lim || dd > lim) continue;
          if (![wa, lb[sb], lc[sc], ld[sd]].every(inZ)) continue;
          const A = vert(a, s), Bv = vert(b, sb), Cv = vert(c, sc), D = vert(d, sd);
          idx.push(A, Bv, D, A, D, Cv);
          if (wire > 0 && i % wi === 0) wireSeg.push(...pos.slice(3 * A, 3 * A + 3), ...pos.slice(3 * Cv, 3 * Cv + 3));
          if (wire > 0 && j % wj === 0) wireSeg.push(...pos.slice(3 * A, 3 * A + 3), ...pos.slice(3 * Bv, 3 * Bv + 3));
        }
      }
      if (idx.length) add({ kind: 'trimesh', pos, idx, colors: cols, color: '#ffffff', opacity: o.opacity ?? 1, lit: true }, F.fig);
      if (wireSeg.length) segs(wireSeg, o.wireColor ?? 'rgba(20,28,45,0.28)', o.wireWidth ?? 0.1, F.fig);
      return null;
    },

    /** the point of the Riemann sphere above z (stereographic projection; ∞ is the north pole) */
    stereo: (z: any) => {
      const w = asCpx(z); if (!w) throw new Error('stereo needs a complex number');
      if (!cfinite(w)) return new Vec([0, 0, 1]);
      const r2 = w.re * w.re + w.im * w.im;
      return new Vec([2 * w.re / (r2 + 1), 2 * w.im / (r2 + 1), (r2 - 1) / (r2 + 1)]);
    },
    /** how many sheets a multivalued LaTeX expression in z has */
    sheets: (src: any, K: any = 1) => { if (typeof src !== 'string') throw new Error('sheets needs the function as a LaTeX string'); return riemannFunction(src, num(K, 'sheets')).sheets; },
    /** the value of a LaTeX expression in z on branch k (0 is the principal value) */
    branchval: (src: any, z: any, k: any = 0) => {
      if (typeof src !== 'string') throw new Error('branchval needs the function as a LaTeX string');
      const { cf } = riemannFunction(src); const w = asCpx(z); if (!w) throw new Error('branchval needs a complex number');
      const combos = branchCombos(cf); return cf.f(w, combos[((m.round(num(k, 'branch')) % combos.length) + combos.length) % combos.length]);
    },
  };
  void carg;
  // ---- bookkeeping for the Figure Explorer (as for the other plots)
  const site = () => (ctx.sites && ctx.sites.length ? ctx.sites[0] : ctx.line);
  for (const name of ['domaincolor', 'csurf', 'riemannsphere', 'riemannsurf']) {
    const impl = P[name];
    P[name] = (F: any, ...rest: any[]) => {
      frame(F, name, name === 'domaincolor' ? 2 : 3);
      const idx = ctx.noHooks ? ctx.curHook : ctx.hooks.push({ name, frame: F.id, args: rest, line: site() }) - 1;
      const prevR = ctx.role, prevH = ctx.curHook; ctx.role = { frame: F.id, role: 'plot' }; ctx.curHook = idx;
      try { return impl(F, ...rest); } finally { ctx.role = prevR; ctx.curHook = prevH; }
    };
  }
  void B;
  return P;
}
