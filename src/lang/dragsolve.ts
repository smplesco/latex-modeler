// Drag the picture, the code changes. Given a mark someone grabbed in the viewer, find the numbers in the code
// (or the sliders) that move it, and as the pointer moves, solve for new values that put the mark under the
// pointer. It works by re-running the page with each number nudged a little (finite differences), so it follows
// the number through any arithmetic, function or frame on the way: no special cases per drawing command.
import { numLiterals, relatedLiterals, writeLits, fmtNum, type Lit } from './literals';
import type { Control } from './extras';
import { tweakables } from './interp';

/** what one run of the page gives back; null when the page doesn't run */
export type RunOut = { prims: any[]; controls: Control[] } | null;
export type Runner = (src: string, vals: Record<string, number> | undefined) => RunOut;
/** a point in the page's own coordinates → screen pixels */
export type Project = (p: number[]) => [number, number];

/** which part of a mark is held: one point of it, or (for a sampled curve or surface) wherever it is nearest */
export type Handle =
  | { kind: 'point'; field: 'p' | 'pos' | 'a' | 'b' }
  | { kind: 'vertex'; field: 'pts'; i: number }
  | { kind: 'vertex'; field: 'pos'; i: number }   // flat [x, y, z, x, y, z, …] arrays (meshes, segments)
  | { kind: 'curve' };

export type Param =
  | { kind: 'lit'; lit: Lit; depth: number; named?: boolean }
  | { kind: 'slider'; name: string; min: number; max: number; step: number; value: number; depth: number; line: number };

type V2 = [number, number];
/** the parts of a mark other than the held one */
function restSig(p: any, h: Handle): string {
  if (!p) return '';
  if (h.kind === 'point' && (h.field === 'a' || h.field === 'b')) return String(p[h.field === 'a' ? 'b' : 'a']);
  if (h.kind === 'vertex' && h.field === 'pts') return p.pts.filter((_: any, i: number) => i !== h.i).slice(0, 8).map(String).join(';');
  if (h.kind === 'vertex') { const a = p.pos as number[], j = h.i === 0 ? 1 : 0; return a.slice(j * 3, j * 3 + 3).join(','); }
  return '';
}
/** a few numbers that change when a mark moves or changes shape */
function sig(p: any): string {
  const q: number[] = [];
  const add = (a: any) => { if (Array.isArray(a)) for (const x of a.slice(0, 3)) q.push(+(+x).toFixed(5)); };
  add(p.p); add(p.a); add(p.b);
  if (Array.isArray(p.pos)) { add(p.pos); add(p.pos.slice(Math.floor(p.pos.length / 6) * 3)); q.push(p.pos.length); }
  if (Array.isArray(p.pts) && p.pts.length) { add(p.pts[0]); add(p.pts[p.pts.length >> 1]); add(p.pts[p.pts.length - 1]); q.push(p.pts.length); }
  if (typeof p.src === 'string') q.push(p.src.length);
  return q.join(',') + (typeof p.src === 'string' ? p.src : '');
}
const sub = (a: V2, b: V2): V2 => [a[0] - b[0], a[1] - b[1]];
const len = (a: V2) => Math.hypot(a[0], a[1]);

/** the point of a mark a handle holds, in page coordinates */
export function handlePoint(p: any, h: Handle): number[] | null {
  if (!p) return null;
  if (h.kind === 'point') { const q = p[h.field]; return Array.isArray(q) && q.length >= 3 ? q : null; }
  if (h.kind === 'vertex') {
    if (h.field === 'pts') { const q = p.pts?.[h.i]; return Array.isArray(q) ? q : null; }
    const a = p.pos; if (!a || h.i * 3 + 2 >= a.length) return null; return [a[h.i * 3], a[h.i * 3 + 1], a[h.i * 3 + 2]];
  }
  return null;
}
/** the points of a stroke, as polylines (a 'segs' mark is pairs) */
function polylines(p: any): number[][][] {
  if (p.kind === 'line' || p.kind === 'poly') return [p.closed || p.kind === 'poly' ? [...p.pts, p.pts[0]] : p.pts];
  if (p.kind === 'segs') { const out: number[][][] = []; const a = p.pos; for (let i = 0; i + 5 < a.length; i += 6) out.push([[a[i], a[i + 1], a[i + 2]], [a[i + 3], a[i + 4], a[i + 5]]]); return out; }
  if (p.kind === 'arrow') return [[p.a, p.b]];
  return [];
}
/** the on-screen point of a stroke nearest to the screen point m */
export function nearestOnScreen(p: any, m: V2, project: Project): V2 | null {
  let best: V2 | null = null, bd = Infinity;
  for (const pl of polylines(p)) {
    let prev: V2 | null = null;
    for (const q of pl) {
      if (!q || !q.every(isFinite)) { prev = null; continue; }
      const s = project(q);
      if (prev) {
        const dx = s[0] - prev[0], dy = s[1] - prev[1], L2 = dx * dx + dy * dy;
        let t = L2 > 0 ? ((m[0] - prev[0]) * dx + (m[1] - prev[1]) * dy) / L2 : 0; t = Math.max(0, Math.min(1, t));
        const c: V2 = [prev[0] + dx * t, prev[1] + dy * t], d = len(sub(m, c));
        if (d < bd) { bd = d; best = c; }
      }
      prev = s;
    }
  }
  return best;
}

/** solve J Δ ≈ e for the smallest Δ (J is 2 × k, columns are screen pixels per unit of each parameter) */
function solve(J: V2[], e: V2, scale: number[]): number[] | null {
  const k = J.length; if (!k) return null;
  // work in scaled parameters so a number written as 100 and one written as 0.01 count alike
  const A = J.map((c, i) => [c[0] * scale[i], c[1] * scale[i]] as V2);
  let a = 0, b = 0, d = 0;
  for (const c of A) { a += c[0] * c[0]; b += c[0] * c[1]; d += c[1] * c[1]; }
  const lam = 1e-9 * (a + d) + 1e-12;
  a += lam; d += lam;
  const det = a * d - b * b; if (!(Math.abs(det) > 0)) return null;
  const y0 = (d * e[0] - b * e[1]) / det, y1 = (-b * e[0] + a * e[1]) / det;
  return A.map((c, i) => (c[0] * y0 + c[1] * y1) * scale[i]);
}

export class DragSession {
  /** every parameter tried, with its effect on the held point (pixels per unit) */
  /** spread: how many other marks the same nudge moves (fewer is better: it's this mark's own number) */
  cands: { p: Param; col: V2; spread: number }[] = [];
  /** the ones chosen on the first move, and their current values */
  chosen: Param[] | null = null; vals: number[] = []; J: V2[] = [];
  src: string; sliders: Record<string, number> | undefined;
  private last: RunOut = null;
  /** decimals to write each chosen number with (about a pixel's worth) */
  dec: number[] = [];

  constructor(src: string, sliders: Record<string, number> | undefined, public prim: number, public handle: Handle,
    public project: Project, public run: Runner, public lines: number[], public grab: V2) {
    this.src = src; this.sliders = sliders ? { ...sliders } : undefined;
  }

  /** where the held part is on screen for one run */
  private at(out: RunOut, ref: V2): V2 | null {
    const p = out?.prims[this.prim];
    if (!p || (this.kind0 && p.kind !== this.kind0)) return null;
    if (this.handle.kind === 'curve') return nearestOnScreen(p, ref, this.project);
    const q = handlePoint(p, this.handle); return q && q.every(isFinite) ? this.project(q) : null;
  }
  private kind0 = '';

  /** with parameters set to these values */
  private apply(params: Param[], values: number[], dec: number | number[] = 12): { src: string; sliders: Record<string, number> | undefined; params: Param[] } {
    const litIdx = params.map((p, i) => (p.kind === 'lit' ? i : -1)).filter(i => i >= 0);
    let src = this.src; let next = params.slice();
    if (litIdx.length) {
      const w = writeLits(this.src, litIdx.map(i => (params[i] as any).lit), litIdx.map(i => values[i]), Array.isArray(dec) ? litIdx.map(i => dec[i]) : dec);
      src = w.src; litIdx.forEach((i, j) => (next[i] = { ...(params[i] as any), lit: w.lits[j] }));
    }
    let sliders = this.sliders;
    params.forEach((p, i) => {
      if (p.kind !== 'slider') return;
      let v = Math.min(p.max, Math.max(p.min, values[i]));
      if (Array.isArray(dec) && p.step > 0) v = p.min + Math.round((v - p.min) / p.step) * p.step;
      sliders = { ...(sliders ?? {}), [p.name]: v };
      next[i] = { ...p, value: v };
    });
    return { src, sliders, params: next };
  }
  private valueOf(p: Param) { return p.kind === 'lit' ? p.lit.value : p.value; }
  /** a small nudge for finite differences (pointing inward at a slider's top end) */
  private stepFor(p: Param, v = this.valueOf(p)) {
    if (p.kind === 'slider') { const h = Math.max(1e-6, (p.max - p.min) * 1e-3); return v + h > p.max ? -h : h; }
    return Math.max(1e-4, Math.abs(v) * 1e-3);
  }
  /** screen effect of nudging one parameter, measured around the screen point ref */
  private column(p: Param, base: V2, ref: V2): { col: V2; out: RunOut } | null {
    const h = this.stepFor(p);
    const r = this.apply([p], [this.valueOf(p) + h]);
    const out = this.run(r.src, r.sliders);
    const q = this.at(out, ref); if (!q) return null;
    return { col: [(q[0] - base[0]) / h, (q[1] - base[1]) / h], out };
  }

  /** find what moves the held point; false when nothing in the code does */
  start(budgetMs = 600): boolean {
    const t0 = performance.now();
    const base = this.run(this.src, this.sliders);
    const p0 = base?.prims[this.prim]; if (!p0) return false;
    this.kind0 = p0.kind; this.last = base;
    const b = this.at(base, this.grab); if (!b) return false;
    const runMs = Math.max(1, performance.now() - t0);
    const lits = relatedLiterals(this.src, this.lines);
    const ctrls = base!.controls.filter(c => c.kind === 'slider');
    const params: Param[] = [];
    // sliders that a related line sets (k = slider("k", …))
    const relLines = new Set(lits.map(l => l.lit.line));
    for (const c of ctrls) if (relLines.has(c.line) || this.lines.includes(c.line)) params.push({ kind: 'slider', name: c.name, min: c.min, max: c.max, step: c.step, value: c.value, depth: lits.find(l => l.lit.line === c.line)?.depth ?? 0, line: c.line });
    // "a = 1.5" on a line of its own reads as a named constant: the page's knobs, after its sliders
    const named = new Set(tweakables(this.src).map(t => t.line));
    for (const l of lits) params.push({ kind: 'lit', lit: l.lit, depth: l.depth, named: named.has(l.lit.line) && lits.filter(x => x.lit.line === l.lit.line).length === 1 });
    const maxRuns = Math.max(4, Math.floor(budgetMs / runMs));
    const baseSig = base!.prims.map(sig), baseRest = restSig(p0, this.handle);
    const sliderLines = new Set(params.filter(p => p.kind === 'slider').map(p => (p as any).line));
    // a number inside slider("k", 1, 0, 5) only matters until the reader moves the slider: move the slider instead
    const tryList = params.filter(p => !(p.kind === 'lit' && sliderLines.has(p.lit.line)));
    // within the time budget, try the likeliest knobs first: sliders, named constants, then nearest numbers
    const rankOf = (p: Param) => (p.kind === 'slider' ? 0 : p.named ? 1 : 2);
    tryList.sort((a, b) => rankOf(a) - rankOf(b) || a.depth - b.depth);
    for (const p of tryList.slice(0, Math.min(40, maxRuns))) {
      const cr = this.column(p, b, this.grab); if (!cr) continue;
      const col = cr.col;
      if (!col || !isFinite(col[0]) || !isFinite(col[1]) || len(col) < 1e-6) continue;
      // a tiny nudge that makes the mark jump (a range end, a sample count) isn't something to drag
      if (len(col) * Math.abs(this.stepFor(p)) > 12) continue;
      const after = cr.out!.prims;
      let spread = after.length === base!.prims.length ? 0 : 1e6;
      if (!spread) for (let i = 0; i < after.length; i++) if (i !== this.prim && sig(after[i]) !== baseSig[i]) spread++;
      // and the rest of this mark: a number that moves only the held corner is more "this point" than one that moves all of it
      if (restSig(after[this.prim], this.handle) !== baseRest) spread += 0.5;
      this.cands.push({ p, col, spread });
    }
    return this.cands.length > 0;
  }

  /** pick which parameters a drag along d moves (the first move decides; they stay fixed for the drag) */
  private choose(d: V2) {
    const C = this.cands, out: { idx: number[]; res: number; rank2: boolean; rel: number; depth: number; group: boolean; sliders: number; named: number; spread: number }[] = [];
    const scale = (i: number) => { const p = C[i].p; return p.kind === 'slider' ? (p.max - p.min) / 4 : Math.max(0.5, Math.abs(p.lit.value)); };
    const tryOpt = (idx: number[]) => {
      const J = idx.map(i => C[i].col), sc = idx.map(scale);
      const x = solve(J, d, sc); if (!x) return;
      const fit: V2 = [0, 0]; J.forEach((c, i) => { fit[0] += c[0] * x[i]; fit[1] += c[1] * x[i]; });
      const res = len(sub(d, fit));
      // two directions at a real angle: this set can follow the pointer anywhere
      let rank2 = false;
      for (let i = 0; i < J.length && !rank2; i++) for (let j = i + 1; j < J.length; j++) {
        const s = Math.abs(J[i][0] * J[j][1] - J[i][1] * J[j][0]) / (len(J[i]) * len(J[j]));
        if (s > 0.25) { rank2 = true; break; }
      }
      const rel = Math.hypot(...x.map((v, i) => v / sc[i]));
      const g = idx.map(i => C[i].p).map(p => (p.kind === 'lit' ? p.lit.group : -2 - (p as any).line));
      out.push({ idx, res, rank2, rel, depth: Math.max(...idx.map(i => C[i].p.depth)), group: idx.length > 1 && g.every(v => v === g[0]), sliders: idx.filter(i => C[i].p.kind === 'slider').length, named: idx.filter(i => (C[i].p as any).named).length, spread: Math.max(...idx.map(i => C[i].spread)) });
    };
    for (let i = 0; i < C.length; i++) tryOpt([i]);
    if (this.handle.kind !== 'curve') {
      for (let i = 0; i < C.length; i++) for (let j = i + 1; j < C.length; j++) tryOpt([i, j]);
      // the three numbers of one (x, y, z) point move together, so a 3D point slides in the screen plane
      const byGroup = new Map<number, number[]>();
      C.forEach((c, i) => { if (c.p.kind === 'lit' && c.p.lit.group >= 0) (byGroup.get(c.p.lit.group) ?? byGroup.set(c.p.lit.group, []).get(c.p.lit.group)!).push(i); });
      for (const g of byGroup.values()) if (g.length === 3) tryOpt(g);
    }
    if (!out.length) return;
    let pool = out;
    // 1. sliders first: they're the page's own knobs
    const maxS = Math.max(...pool.map(o => o.sliders)); if (maxS > 0) pool = pool.filter(o => o.sliders === maxS);
    // 2. this mark's own numbers: ones that move few other marks (not a whole figure's origin or scale)
    const minSp = Math.min(...pool.map(o => o.spread)); pool = pool.filter(o => o.spread <= 1.25 * minSp + 0.25);
    // 3. a point should follow the pointer anywhere if it can
    if (this.handle.kind !== 'curve' && pool.some(o => o.rank2)) pool = pool.filter(o => o.rank2);
    // 4. fit this drag
    const best = Math.min(...pool.map(o => o.res)), tol = Math.max(1.5, 0.2 * len(d));
    pool = pool.filter(o => o.res <= best + tol);
    // 5. and not one that barely moves it here (a in a·x² at x = 0 would have to jump to huge values)
    const minRel = Math.min(...pool.map(o => o.rel)); pool = pool.filter(o => o.rel <= Math.max(10 * minRel, 0.05));
    // then named constants, the numbers nearest the mark, whole (x, y) points, fewer numbers, smaller changes
    pool.sort((a, b) => b.named - a.named || a.depth - b.depth || (b.group ? 1 : 0) - (a.group ? 1 : 0) || a.idx.length - b.idx.length || a.rel - b.rel);
    // a whole point beats two of its three numbers
    const top = pool[0];
    const tri = pool.find(o => o.group && o.idx.length === 3 && o.depth === top.depth && top.idx.every(i => o.idx.includes(i)));
    const pick = tri ?? top;
    this.chosen = pick.idx.map(i => C[i].p);
    this.J = pick.idx.map(i => C[i].col);
    this.vals = this.chosen.map(p => this.valueOf(p));
    // about one pixel's worth of precision, from how far the point moves per unit
    this.dec = this.J.map(c => Math.max(0, Math.min(6, Math.ceil(-Math.log10(1 / Math.max(1e-9, len(c)))))));
  }

  /** move so the held part sits under the screen point m; returns the new source and slider values (null: no change) */
  move(m: V2): { src: string; sliders: Record<string, number> | undefined; params: Param[] } | null {
    if (!this.chosen) {
      const d = sub(m, this.grab); if (len(d) < 2) return null;
      this.choose(d); if (!this.chosen) return null;
    }
    const params = this.chosen!;
    const scale = params.map(p => (p.kind === 'slider' ? (p.max - p.min) / 4 : Math.max(0.5, Math.abs(this.valueOf(p)))));
    const runAt = (v: number[]) => { const st = this.apply(params, v); const o = this.run(st.src, st.sliders); return { o, c: this.at(o, m) }; };
    let vals = this.vals.slice(), out = this.last, cur = this.at(out, m);
    if (!cur) return null;
    let err = len(sub(m, cur)), refreshJ = false;
    for (let it = 0; it < 4 && err > 0.5; it++) {
      if (refreshJ) {
        // re-measure the effect of each number where it is now (curves bend, so the first measurement drifts)
        const J = params.map((p, i) => {
          const h = this.stepFor(p, vals[i]);
          const v = vals.slice(); v[i] += h; const r = runAt(v);
          return r.c ? [(r.c[0] - cur![0]) / h, (r.c[1] - cur![1]) / h] as V2 : null;
        });
        if (J.every(c => c && len(c) > 1e-9)) this.J = J as V2[];
      }
      const x = solve(this.J, sub(m, cur!), scale);
      if (!x) break;
      let s = 1, improved = false;
      for (let tries = 0; tries < 4; tries++, s /= 2) {
        const nv = vals.map((v, i) => v + x[i] * s);
        const r = runAt(nv);
        if (r.c && len(sub(m, r.c)) < err) { vals = nv; out = r.o; cur = r.c; err = len(sub(m, r.c)); improved = true; break; }
      }
      if (!improved) { if (refreshJ) break; refreshJ = true; } else refreshJ = it >= 1;
    }
    // write the values rounded to about a pixel
    const st = this.apply(params, vals, this.dec);
    const fin = this.run(st.src, st.sliders); if (!fin) return null;
    this.vals = vals; this.last = out;
    return st;
  }

  /** "line 3: a = (1.71, -0.53, 0.81) · k = 2.5" for the status line */
  describe(r: { src: string; params: Param[] } | null): string {
    if (!r) return '';
    const lines = r.src.split('\n'), seen = new Set<number>(), out: string[] = [];
    for (const p of r.params) {
      if (p.kind === 'slider') { out.push(`slider ${p.name} = ${fmtNum(p.value, 4)}`); continue; }
      if (seen.has(p.lit.line)) continue; seen.add(p.lit.line);
      const t = (lines[p.lit.line - 1] ?? '').trim();
      out.push(`line ${p.lit.line}: ${t.length > 70 ? t.slice(0, 67) + '…' : t}`);
    }
    return out.join(' · ');
  }
}

export { numLiterals };
