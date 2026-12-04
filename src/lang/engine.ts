// A small deterministic 2D rigid-body engine for mechanics pages: boxes and balls, fixed tracks
// (ground, ramps, walls) as chains of edges, Coulomb friction and bounce, and ropes, rods, pins,
// pulleys, springs and pushes. Sequential impulses with warm starting (after Box2D-lite).
// Metres, kilograms, seconds; y points up. The same setup always gives the same motion, so a page can
// scrub its timeline: each run is simulated once and cached.

export type Shape = { kind: 'circle'; r: number } | { kind: 'poly'; verts: [number, number][] };
export interface BodyDef {
  shape: Shape; x: number; y: number; a: number; vx: number; vy: number; w: number;
  m: number; I: number; mu?: number; e?: number; label?: string; color?: string; kind: string;
}
export interface TrackDef { pts: [number, number][]; mu?: number; e?: number }
export type JointDef =
  | { kind: 'rope' | 'rod'; a: number; b: number; la: [number, number]; lb: [number, number]; len: number; label?: string }
  | { kind: 'pin'; a: number; la: [number, number]; at: [number, number]; label?: string }
  | { kind: 'pulley'; a: number; b: number; la: [number, number]; lb: [number, number]; ga: [number, number]; gb: [number, number]; len: number; label?: string }
  | { kind: 'spring'; a: number; b: number; la: [number, number]; lb: [number, number]; k: number; rest: number; c: number; label?: string }
  | { kind: 'push'; a: number; F: [number, number]; from: number; to: number; label?: string };
/** b = -1 means "the world": a fixed point */
export interface WorldDef { g: number; until: number; dt: number; iters: number; bodies: BodyDef[]; tracks: TrackDef[]; joints: JointDef[] }

/** a force on one body at one moment, for free-body diagrams */
export interface ForceRec { kind: 'gravity' | 'normal' | 'friction' | 'tension' | 'pin' | 'spring' | 'push'; F: [number, number]; other: number; label?: string }
export interface Frame { s: Float64Array; f: ForceRec[][] }
export interface Run { def: WorldDef; frames: Frame[]; dt: number; stride: number }

type V2 = [number, number];
const cross = (ax: number, ay: number, bx: number, by: number) => ax * by - ay * bx;

interface Body {
  shape: Shape; x: number; y: number; a: number; vx: number; vy: number; w: number;
  im: number; iI: number; m: number; mu?: number; e?: number; fx: number; fy: number; tq: number;
  wv: V2[]; wn: V2[];         // world vertices and face normals (polygons)
}
interface Contact { x: number; y: number; sep: number; id: string; Pn: number; Pt: number; mn: number; mt: number; bias: number; rax: number; ray: number; rbx: number; rby: number }
interface Arbiter { a: number; b: number; nx: number; ny: number; c: Contact[]; mu: number; e: number }   // a = -1 - i for track edge i

const LINEAR_SLOP = 0.004, BAUM = 0.2, MARGIN = 0.008, BOUNCE_V = 0.4;

function polyProps(verts: V2[]): V2[] {
  // make counter-clockwise
  let area = 0; for (let i = 0; i < verts.length; i++) { const [x0, y0] = verts[i], [x1, y1] = verts[(i + 1) % verts.length]; area += x0 * y1 - x1 * y0; }
  return area < 0 ? [...verts].reverse() : verts;
}

export function simulate(def: WorldDef): Run {
  const dt = def.dt, nSteps = Math.min(30000, Math.ceil(def.until / dt));
  const bodies: Body[] = def.bodies.map(b => {
    const shape: Shape = b.shape.kind === 'poly' ? { kind: 'poly', verts: polyProps(b.shape.verts) } : b.shape;
    return { shape, x: b.x, y: b.y, a: b.a, vx: b.vx, vy: b.vy, w: b.w, m: b.m, im: b.m > 0 ? 1 / b.m : 0, iI: b.I > 0 ? 1 / b.I : 0, mu: b.mu, e: b.e, fx: 0, fy: 0, tq: 0, wv: [], wn: [] };
  });
  // track edges: two-sided segments
  const edges: { x1: number; y1: number; x2: number; y2: number; nx: number; ny: number; tx: number; ty: number; L: number; mu?: number; e?: number }[] = [];
  for (const t of def.tracks) for (let i = 0; i + 1 < t.pts.length; i++) {
    const [x1, y1] = t.pts[i], [x2, y2] = t.pts[i + 1]; const L = Math.hypot(x2 - x1, y2 - y1); if (L < 1e-9) continue;
    const tx = (x2 - x1) / L, ty = (y2 - y1) / L; edges.push({ x1, y1, x2, y2, tx, ty, nx: -ty, ny: tx, L, mu: t.mu, e: t.e });
  }
  const place = (b: Body) => {
    if (b.shape.kind !== 'poly') return;
    const c = Math.cos(b.a), s = Math.sin(b.a), v = b.shape.verts;
    b.wv = v.map(([x, y]) => [b.x + c * x - s * y, b.y + s * x + c * y]);
    b.wn = b.wv.map((p, i) => { const q = b.wv[(i + 1) % b.wv.length]; const dx = q[0] - p[0], dy = q[1] - p[1], L = Math.hypot(dx, dy) || 1; return [dy / L, -dx / L]; });
  };
  const anchor = (bi: number, l: V2): V2 => {
    if (bi < 0) return l;
    const b = bodies[bi], c = Math.cos(b.a), s = Math.sin(b.a); return [b.x + c * l[0] - s * l[1], b.y + s * l[0] + c * l[1]];
  };
  const mix = (p?: number, q?: number, dflt = 0.5) => (p === undefined && q === undefined ? dflt : p === undefined ? q! : q === undefined ? p : Math.sqrt(p * q));
  const mixE = (p?: number, q?: number) => Math.max(p ?? 0, q ?? 0);

  // ---------------------------------------------------------------- narrow phase: manifolds with normal from a to b
  const contacts = (ai: number, bi: number): { nx: number; ny: number; pts: { x: number; y: number; sep: number; id: string }[] } | null => {
    const A = bodies[ai], Bb = bodies[bi];
    if (A.shape.kind === 'circle' && Bb.shape.kind === 'circle') {
      const dx = Bb.x - A.x, dy = Bb.y - A.y, d = Math.hypot(dx, dy), sep = d - A.shape.r - Bb.shape.r;
      if (sep > MARGIN) return null;
      const nx = d > 1e-9 ? dx / d : 0, ny = d > 1e-9 ? dy / d : 1;
      return { nx, ny, pts: [{ x: A.x + nx * (A.shape.r + sep / 2), y: A.y + ny * (A.shape.r + sep / 2), sep, id: 'cc' }] };
    }
    if (A.shape.kind === 'circle' || Bb.shape.kind === 'circle') {
      const flip = A.shape.kind === 'circle'; const P = flip ? Bb : A, C = flip ? A : Bb; const r = (C.shape as any).r as number;
      const m = circlePoly(P, C.x, C.y, r); if (!m) return null;
      return flip ? { nx: -m.nx, ny: -m.ny, pts: m.pts } : m;
    }
    return polyPoly(A, Bb);
  };
  const circlePoly = (P: Body, cx: number, cy: number, r: number) => {
    let best = -Infinity, bi = 0; const n = P.wv.length;
    for (let i = 0; i < n; i++) { const s = P.wn[i][0] * (cx - P.wv[i][0]) + P.wn[i][1] * (cy - P.wv[i][1]); if (s > best) { best = s; bi = i; } }
    if (best > r + MARGIN) return null;
    const v1 = P.wv[bi], v2 = P.wv[(bi + 1) % n];
    let nx = P.wn[bi][0], ny = P.wn[bi][1], sep = best - r;
    const u1 = (cx - v1[0]) * (v2[0] - v1[0]) + (cy - v1[1]) * (v2[1] - v1[1]);
    const u2 = (cx - v2[0]) * (v1[0] - v2[0]) + (cy - v2[1]) * (v1[1] - v2[1]);
    if (best > 0 && (u1 <= 0 || u2 <= 0)) {
      const v = u1 <= 0 ? v1 : v2; const dx = cx - v[0], dy = cy - v[1], d = Math.hypot(dx, dy);
      if (d - r > MARGIN) return null; nx = dx / (d || 1); ny = dy / (d || 1); sep = d - r;
    }
    return { nx, ny, pts: [{ x: cx - nx * (r + sep / 2), y: cy - ny * (r + sep / 2), sep, id: 'cp' + bi }] };
  };
  const maxSep = (A: Body, Bb: Body) => {
    let best = -Infinity, bi = 0;
    for (let i = 0; i < A.wv.length; i++) {
      let mn = Infinity; const [nx, ny] = A.wn[i], [vx, vy] = A.wv[i];
      for (const p of Bb.wv) { const s = nx * (p[0] - vx) + ny * (p[1] - vy); if (s < mn) mn = s; }
      if (mn > best) { best = mn; bi = i; }
    }
    return { sep: best, i: bi };
  };
  const polyPoly = (A: Body, Bb: Body) => {
    const sa = maxSep(A, Bb); if (sa.sep > MARGIN) return null;
    const sb = maxSep(Bb, A); if (sb.sep > MARGIN) return null;
    const flip = sb.sep > sa.sep + 0.1 * LINEAR_SLOP;
    const R = flip ? Bb : A, I = flip ? A : Bb, e = flip ? sb.i : sa.i;
    const v1 = R.wv[e], v2 = R.wv[(e + 1) % R.wv.length], [nx, ny] = R.wn[e];
    let j = 0, mn = Infinity;
    for (let k = 0; k < I.wn.length; k++) { const d = I.wn[k][0] * nx + I.wn[k][1] * ny; if (d < mn) { mn = d; j = k; } }
    let seg: V2[] = [I.wv[j], I.wv[(j + 1) % I.wv.length]];
    const tx = v2[0] - v1[0], ty = v2[1] - v1[1], tl = Math.hypot(tx, ty) || 1, ux = tx / tl, uy = ty / tl;
    const clip = (pts: V2[], cx: number, cy: number, off: number): V2[] => {
      const out: V2[] = []; const d0 = cx * pts[0][0] + cy * pts[0][1] - off, d1 = cx * pts[1][0] + cy * pts[1][1] - off;
      if (d0 <= 0) out.push(pts[0]); if (d1 <= 0) out.push(pts[1]);
      if (d0 * d1 < 0) { const s = d0 / (d0 - d1); out.push([pts[0][0] + s * (pts[1][0] - pts[0][0]), pts[0][1] + s * (pts[1][1] - pts[0][1])]); }
      return out;
    };
    seg = clip(seg, -ux, -uy, -(ux * v1[0] + uy * v1[1])); if (seg.length < 2) return null;
    seg = clip(seg, ux, uy, ux * v2[0] + uy * v2[1]); if (seg.length < 2) return null;
    const pts: { x: number; y: number; sep: number; id: string }[] = [];
    seg.forEach((p, k) => {
      const sep = nx * (p[0] - v1[0]) + ny * (p[1] - v1[1]);
      if (sep <= MARGIN) pts.push({ x: p[0] - nx * sep / 2, y: p[1] - ny * sep / 2, sep, id: `${flip ? 1 : 0}:${e}:${j}:${k}` });
    });
    if (!pts.length) return null;
    return flip ? { nx: -nx, ny: -ny, pts } : { nx, ny, pts };
  };
  // a body against one fixed edge; normal from the edge to the body
  const edgeContacts = (E: typeof edges[0], B: Body) => {
    const side = Math.sign(E.nx * (B.x - E.x1) + E.ny * (B.y - E.y1)) || 1, nx = E.nx * side, ny = E.ny * side;
    const pts: { x: number; y: number; sep: number; id: string }[] = [];
    if (B.shape.kind === 'circle') {
      const r = B.shape.r; let u = (B.x - E.x1) * E.tx + (B.y - E.y1) * E.ty; u = Math.max(0, Math.min(E.L, u));
      const qx = E.x1 + E.tx * u, qy = E.y1 + E.ty * u, dx = B.x - qx, dy = B.y - qy, d = Math.hypot(dx, dy);
      if (d - r > MARGIN) return null;
      const cnx = u > 0 && u < E.L ? nx : dx / (d || 1), cny = u > 0 && u < E.L ? ny : dy / (d || 1);
      return { nx: cnx, ny: cny, pts: [{ x: qx, y: qy, sep: d - r, id: 'ec' }] };
    }
    const ext = 0.002;
    B.wv.forEach((p, k) => {
      const s = nx * (p[0] - E.x1) + ny * (p[1] - E.y1), u = E.tx * (p[0] - E.x1) + E.ty * (p[1] - E.y1);
      if (s <= MARGIN && s > -0.25 && u >= -ext && u <= E.L + ext) pts.push({ x: p[0] - nx * s / 2, y: p[1] - ny * s / 2, sep: s, id: 'ev' + k });
    });
    // an end of the edge poking into a face of the body (a crest)
    for (const [qx, qy, tag] of [[E.x1, E.y1, 'q1'], [E.x2, E.y2, 'q2']] as [number, number, string][]) {
      let best = -Infinity, bi = 0;
      for (let i = 0; i < B.wv.length; i++) { const s = B.wn[i][0] * (qx - B.wv[i][0]) + B.wn[i][1] * (qy - B.wv[i][1]); if (s > best) { best = s; bi = i; } }
      if (best < MARGIN && -(B.wn[bi][0] * nx + B.wn[bi][1] * ny) > 0.7) pts.push({ x: qx, y: qy, sep: best, id: tag });
    }
    return pts.length ? { nx, ny, pts } : null;
  };

  // ---------------------------------------------------------------- the loop
  let arbiters = new Map<string, Arbiter>();
  const jl: number[] = def.joints.map(() => 0);           // accumulated joint impulses (scalar joints)
  const jp: V2[] = def.joints.map(() => [0, 0]);           // accumulated pin impulses
  const stride = Math.max(1, Math.round(1 / 240 / dt));   // record at about 240 Hz
  const frames: Frame[] = [];
  const record = (forces: ForceRec[][]) => {
    const s = new Float64Array(bodies.length * 6);
    bodies.forEach((b, i) => { s.set([b.x, b.y, b.a, b.vx, b.vy, b.w], i * 6); });
    frames.push({ s, f: forces });
  };
  bodies.forEach(place);
  const rad = bodies.map(b => b.shape.kind === 'circle' ? b.shape.r : Math.max(...b.shape.verts.map(v => Math.hypot(v[0], v[1]))));
  record(bodies.map((b, i) => [{ kind: 'gravity', F: [0, -def.g * b.m], other: -1 }]));
  const applyImp = (b: Body | null, px: number, py: number, rx: number, ry: number) => {
    if (!b) return; b.vx += b.im * px; b.vy += b.im * py; b.w += b.iI * cross(rx, ry, px, py);
  };
  for (let step = 1; step <= nSteps; step++) {
    const t = step * dt;
    // collide
    const next = new Map<string, Arbiter>();
    const addArb = (key: string, a: number, b: number, m: { nx: number; ny: number; pts: { x: number; y: number; sep: number; id: string }[] }, mu: number, e: number) => {
      const old = arbiters.get(key);
      const c: Contact[] = m.pts.map(p => {
        const o = old?.c.find(q => q.id === p.id);
        return { x: p.x, y: p.y, sep: p.sep, id: p.id, Pn: o ? o.Pn : 0, Pt: o ? o.Pt : 0, mn: 0, mt: 0, bias: 0, rax: 0, ray: 0, rbx: 0, rby: 0 };
      });
      next.set(key, { a, b, nx: m.nx, ny: m.ny, c, mu, e });
    };
    for (let i = 0; i < bodies.length; i++) {
      const Bi = bodies[i]; const rI = rad[i];
      for (let j = i + 1; j < bodies.length; j++) {
        const Bj = bodies[j]; if (Bi.im === 0 && Bj.im === 0) continue;
        const rJ = rad[j];
        if (Math.hypot(Bi.x - Bj.x, Bi.y - Bj.y) > rI + rJ + MARGIN) continue;
        const m = contacts(i, j); if (m) addArb(i + ',' + j, i, j, m, mix(Bi.mu, Bj.mu), mixE(Bi.e, Bj.e));
      }
      if (Bi.im === 0) continue;
      edges.forEach((E, k) => {
        // quick reject: distance from the segment
        let u = (Bi.x - E.x1) * E.tx + (Bi.y - E.y1) * E.ty; u = Math.max(0, Math.min(E.L, u));
        if (Math.hypot(Bi.x - E.x1 - E.tx * u, Bi.y - E.y1 - E.ty * u) > rI + MARGIN) return;
        const m = edgeContacts(E, Bi); if (m) addArb('e' + k + ',' + i, -1 - k, i, m, mix(Bi.mu, E.mu), mixE(Bi.e, E.e));
      });
    }
    arbiters = next;
    // forces → velocities
    for (const b of bodies) { b.fx = 0; b.fy = 0; b.tq = 0; }
    const springF: { j: number; F: number; ux: number; uy: number }[] = [];
    def.joints.forEach((J, ji) => {
      if (J.kind === 'push') { if (t >= J.from && t <= J.to) { const b = bodies[J.a]; b.fx += J.F[0]; b.fy += J.F[1]; } return; }
      if (J.kind !== 'spring') return;
      const pa = anchor(J.a, J.la), pb = anchor(J.b, J.lb); const dx = pb[0] - pa[0], dy = pb[1] - pa[1], L = Math.hypot(dx, dy) || 1e-9, ux = dx / L, uy = dy / L;
      const va = J.a >= 0 ? bodies[J.a] : null, vb = J.b >= 0 ? bodies[J.b] : null;
      const vrel = ((vb ? vb.vx - vb.w * (pb[1] - vb.y) : 0) - (va ? va.vx - va.w * (pa[1] - va.y) : 0)) * ux + ((vb ? vb.vy + vb.w * (pb[0] - vb.x) : 0) - (va ? va.vy + va.w * (pa[0] - va.x) : 0)) * uy;
      const F = J.k * (L - J.rest) + J.c * vrel;            // > 0: pulls the ends together
      if (va) { va.fx += F * ux; va.fy += F * uy; va.tq += cross(pa[0] - va.x, pa[1] - va.y, F * ux, F * uy); }
      if (vb) { vb.fx -= F * ux; vb.fy -= F * uy; vb.tq += cross(pb[0] - vb.x, pb[1] - vb.y, -F * ux, -F * uy); }
      springF.push({ j: ji, F, ux, uy });
    });
    for (const b of bodies) if (b.im > 0) { b.vx += dt * b.im * b.fx; b.vy += dt * (b.im * b.fy - def.g); b.w += dt * b.iI * b.tq; }
    // prestep contacts
    for (const A of arbiters.values()) {
      const a = A.a >= 0 ? bodies[A.a] : null, b = bodies[A.b], tx = A.ny, ty = -A.nx;
      for (const c of A.c) {
        c.rax = a ? c.x - a.x : 0; c.ray = a ? c.y - a.y : 0; c.rbx = c.x - b.x; c.rby = c.y - b.y;
        const ima = a ? a.im : 0, iIa = a ? a.iI : 0;
        const rna = cross(c.rax, c.ray, A.nx, A.ny), rnb = cross(c.rbx, c.rby, A.nx, A.ny);
        c.mn = 1 / (ima + b.im + iIa * rna * rna + b.iI * rnb * rnb);
        const rta = cross(c.rax, c.ray, tx, ty), rtb = cross(c.rbx, c.rby, tx, ty);
        c.mt = 1 / (ima + b.im + iIa * rta * rta + b.iI * rtb * rtb);
        const dvx = b.vx - b.w * c.rby - (a ? a.vx - a.w * c.ray : 0), dvy = b.vy + b.w * c.rbx - (a ? a.vy + a.w * c.rax : 0);
        const vn = dvx * A.nx + dvy * A.ny;
        c.bias = Math.max(-BAUM / dt * Math.min(0, c.sep + LINEAR_SLOP), vn < -BOUNCE_V ? -A.e * vn : 0);
        // warm start
        const px = c.Pn * A.nx + c.Pt * tx, py = c.Pn * A.ny + c.Pt * ty;
        applyImp(a, -px, -py, c.rax, c.ray); applyImp(b, px, py, c.rbx, c.rby);
      }
    }
    // prestep joints
    const jw = def.joints.map((J, ji) => {
      if (J.kind === 'push' || J.kind === 'spring') return null;
      if (J.kind === 'pin') {
        const b = bodies[J.a], p = anchor(J.a, J.la); const rx = p[0] - b.x, ry = p[1] - b.y;
        const k11 = b.im + b.iI * ry * ry, k12 = -b.iI * rx * ry, k22 = b.im + b.iI * rx * rx, det = k11 * k22 - k12 * k12 || 1e-12;
        const w = { rx, ry, i11: k22 / det, i12: -k12 / det, i22: k11 / det, cx: p[0] - J.at[0], cy: p[1] - J.at[1] };
        applyImp(b, jp[ji][0], jp[ji][1], rx, ry); return w;
      }
      if (J.kind === 'pulley') {
        const A = bodies[J.a], Bb = bodies[J.b], pa = anchor(J.a, J.la), pb = anchor(J.b, J.lb);
        let uax = pa[0] - J.ga[0], uay = pa[1] - J.ga[1]; const la = Math.hypot(uax, uay) || 1e-9; uax /= la; uay /= la;
        let ubx = pb[0] - J.gb[0], uby = pb[1] - J.gb[1]; const lb = Math.hypot(ubx, uby) || 1e-9; ubx /= lb; uby /= lb;
        const rax = pa[0] - A.x, ray = pa[1] - A.y, rbx = pb[0] - Bb.x, rby = pb[1] - Bb.y;
        const ca = cross(rax, ray, uax, uay), cb = cross(rbx, rby, ubx, uby);
        const k = A.im + A.iI * ca * ca + Bb.im + Bb.iI * cb * cb;
        const C = la + lb - J.len;
        const w = { uax, uay, ubx, uby, rax, ray, rbx, rby, mass: 1 / (k || 1e-12), bias: C > 0 ? BAUM / dt * C : C / dt };
        applyImp(A, -jl[ji] * uax, -jl[ji] * uay, rax, ray); applyImp(Bb, -jl[ji] * ubx, -jl[ji] * uby, rbx, rby);
        return w;
      }
      // rope / rod between two bodies (or a body and a fixed point)
      const A = J.a >= 0 ? bodies[J.a] : null, Bb = J.b >= 0 ? bodies[J.b] : null;
      const pa = anchor(J.a, J.la), pb = anchor(J.b, J.lb); let ux = pb[0] - pa[0], uy = pb[1] - pa[1]; const L = Math.hypot(ux, uy) || 1e-9; ux /= L; uy /= L;
      const rax = A ? pa[0] - A.x : 0, ray = A ? pa[1] - A.y : 0, rbx = Bb ? pb[0] - Bb.x : 0, rby = Bb ? pb[1] - Bb.y : 0;
      const ca = cross(rax, ray, ux, uy), cb = cross(rbx, rby, ux, uy);
      const k = (A ? A.im + A.iI * ca * ca : 0) + (Bb ? Bb.im + Bb.iI * cb * cb : 0);
      const C = L - J.len;
      const bias = J.kind === 'rod' ? BAUM / dt * C : C > 0 ? BAUM / dt * C : C / dt;
      applyImp(A, jl[ji] * ux, jl[ji] * uy, rax, ray); applyImp(Bb, -jl[ji] * ux, -jl[ji] * uy, rbx, rby);
      return { ux, uy, rax, ray, rbx, rby, mass: 1 / (k || 1e-12), bias, A, Bb };
    });
    // iterate
    for (let it = 0; it < def.iters; it++) {
      for (const A of arbiters.values()) {
        const a = A.a >= 0 ? bodies[A.a] : null, b = bodies[A.b], tx = A.ny, ty = -A.nx;
        for (const c of A.c) {
          let dvx = b.vx - b.w * c.rby - (a ? a.vx - a.w * c.ray : 0), dvy = b.vy + b.w * c.rbx - (a ? a.vy + a.w * c.rax : 0);
          const vn = dvx * A.nx + dvy * A.ny;
          let dPn = c.mn * (-vn + c.bias); const P0 = c.Pn; c.Pn = Math.max(P0 + dPn, 0); dPn = c.Pn - P0;
          applyImp(a, -dPn * A.nx, -dPn * A.ny, c.rax, c.ray); applyImp(b, dPn * A.nx, dPn * A.ny, c.rbx, c.rby);
          dvx = b.vx - b.w * c.rby - (a ? a.vx - a.w * c.ray : 0); dvy = b.vy + b.w * c.rbx - (a ? a.vy + a.w * c.rax : 0);
          const vt = dvx * tx + dvy * ty; let dPt = -c.mt * vt; const maxF = A.mu * c.Pn; const T0 = c.Pt;
          c.Pt = Math.max(-maxF, Math.min(maxF, T0 + dPt)); dPt = c.Pt - T0;
          applyImp(a, -dPt * tx, -dPt * ty, c.rax, c.ray); applyImp(b, dPt * tx, dPt * ty, c.rbx, c.rby);
        }
      }
      def.joints.forEach((J, ji) => {
        const w: any = jw[ji]; if (!w) return;
        if (J.kind === 'pin') {
          const b = bodies[J.a]; const cvx = b.vx - b.w * w.ry, cvy = b.vy + b.w * w.rx;
          const bx = cvx + BAUM / dt * w.cx, by = cvy + BAUM / dt * w.cy;
          const ix = -(w.i11 * bx + w.i12 * by), iy = -(w.i12 * bx + w.i22 * by);
          jp[ji][0] += ix; jp[ji][1] += iy; applyImp(b, ix, iy, w.rx, w.ry); return;
        }
        if (J.kind === 'pulley') {
          const A = bodies[J.a], Bb = bodies[J.b];
          const Ld = (A.vx - A.w * w.ray) * w.uax + (A.vy + A.w * w.rax) * w.uay + (Bb.vx - Bb.w * w.rby) * w.ubx + (Bb.vy + Bb.w * w.rbx) * w.uby;
          let d = w.mass * (Ld + w.bias); const l0 = jl[ji]; jl[ji] = Math.max(0, l0 + d); d = jl[ji] - l0;
          applyImp(A, -d * w.uax, -d * w.uay, w.rax, w.ray); applyImp(Bb, -d * w.ubx, -d * w.uby, w.rbx, w.rby); return;
        }
        const A = w.A as Body | null, Bb = w.Bb as Body | null;
        const vpa = A ? [A.vx - A.w * w.ray, A.vy + A.w * w.rax] : [0, 0], vpb = Bb ? [Bb.vx - Bb.w * w.rby, Bb.vy + Bb.w * w.rbx] : [0, 0];
        const Cd = (vpb[0] - vpa[0]) * w.ux + (vpb[1] - vpa[1]) * w.uy;
        let d = w.mass * (Cd + w.bias); const l0 = jl[ji];
        jl[ji] = J.kind === 'rope' ? Math.max(0, l0 + d) : l0 + d; d = jl[ji] - l0;
        applyImp(A, d * w.ux, d * w.uy, w.rax, w.ray); applyImp(Bb, -d * w.ux, -d * w.uy, w.rbx, w.rby);
      });
    }
    // positions
    for (const b of bodies) if (b.im > 0 || b.iI > 0) { b.x += dt * b.vx; b.y += dt * b.vy; b.a += dt * b.w; place(b); }
    // record forces (the impulses of this step divided by dt)
    if (step % stride === 0 || step === nSteps) {
      const F: ForceRec[][] = bodies.map(b => [{ kind: 'gravity', F: [0, -def.g * b.m], other: -1 }]);
      for (const A of arbiters.values()) {
        let nx = 0, ny = 0, fx = 0, fy = 0; const tx = A.ny, ty = -A.nx;
        for (const c of A.c) { nx += c.Pn * A.nx / dt; ny += c.Pn * A.ny / dt; fx += c.Pt * tx / dt; fy += c.Pt * ty / dt; }
        if (Math.hypot(nx, ny) < 1e-9) continue;
        F[A.b].push({ kind: 'normal', F: [nx, ny], other: A.a }); if (Math.hypot(fx, fy) > 1e-6) F[A.b].push({ kind: 'friction', F: [fx, fy], other: A.a });
        if (A.a >= 0) { F[A.a].push({ kind: 'normal', F: [-nx, -ny], other: A.b }); if (Math.hypot(fx, fy) > 1e-6) F[A.a].push({ kind: 'friction', F: [-fx, -fy], other: A.b }); }
      }
      def.joints.forEach((J, ji) => {
        const w: any = jw[ji];
        if (J.kind === 'push') { if (t >= J.from && t <= J.to) F[J.a].push({ kind: 'push', F: [J.F[0], J.F[1]], other: -1, label: J.label }); return; }
        if (J.kind === 'spring') { const s = springF.find(q => q.j === ji)!; if (J.a >= 0) F[J.a].push({ kind: 'spring', F: [s.F * s.ux, s.F * s.uy], other: J.b, label: J.label }); if (J.b >= 0) F[J.b].push({ kind: 'spring', F: [-s.F * s.ux, -s.F * s.uy], other: J.a, label: J.label }); return; }
        if (J.kind === 'pin') { F[J.a].push({ kind: 'pin', F: [jp[ji][0] / dt, jp[ji][1] / dt], other: -1, label: J.label }); return; }
        const T = jl[ji] / dt; if (Math.abs(T) < 1e-9) return;
        if (J.kind === 'pulley') { F[J.a].push({ kind: 'tension', F: [-T * w.uax, -T * w.uay], other: J.b, label: J.label }); F[J.b].push({ kind: 'tension', F: [-T * w.ubx, -T * w.uby], other: J.a, label: J.label }); return; }
        if (J.a >= 0) F[J.a].push({ kind: 'tension', F: [T * w.ux, T * w.uy], other: J.b, label: J.label });
        if (J.b >= 0) F[J.b].push({ kind: 'tension', F: [-T * w.ux, -T * w.uy], other: J.a, label: J.label });
      });
      record(F);
    }
  }
  return { def, frames, dt, stride };
}

// one run per setup, kept while the page is open: scrubbing and every slider value reuse it
const cache = new Map<string, Run>();
export function runFor(def: WorldDef): Run {
  const key = JSON.stringify(def);
  let r = cache.get(key);
  if (r) { cache.delete(key); cache.set(key, r); return r; }
  r = simulate(def); cache.set(key, r);
  while (cache.size > 12) cache.delete(cache.keys().next().value!);
  return r;
}
