// world(): the physics engine as a built-in. A page builds a world in metres (bodies, tracks, ropes,
// pulleys, springs, pushes), asks it for the state at time t, draws it, and reads off the forces on any
// body ready for fbd(). The motion is simulated once per setup (engine.ts caches it), so scrubbing is free.
import { Vec, isObj, typeName } from './values';
import { num, vec } from './builtins';
import { runFor, type WorldDef, type BodyDef, type JointDef, type ForceRec, type Run } from './engine';

const BODY_COLORS = ['#2b6cb0', '#e08a1e', '#2e9e5b', '#8a4fd6', '#d64545', '#0f8b8d'];
const FORCE_STYLE: Record<ForceRec['kind'], [string, string]> = {
  gravity: ['\\vec F_g', '#d64545'], normal: ['\\vec F_N', '#1f6fd1'], friction: ['\\vec f', '#e08a1e'], tension: ['\\vec T', '#2e9e5b'],
  spring: ['\\vec F_s', '#8a4fd6'], push: ['\\vec F_a', '#0f8b8d'], pin: ['\\vec F_{\\text{pin}}', '#b5475e'],
};
const ORDER: ForceRec['kind'][] = ['gravity', 'normal', 'friction', 'tension', 'spring', 'push', 'pin'];

export function mechanicsBuiltins(ctx: any, add: (p: any, fig?: number) => any, ink: (o: any) => string, W: (o: any) => number, B: any): Record<string, any> {
  const m = Math;
  const V = (a: number[]) => new Vec(a);
  const opt = (o: any, what: string) => { if (o === undefined || o === null) return {}; if (!isObj(o)) throw new Error(`${what}: options go last, like {mass: 2}`); return o; };
  const p2 = (v: any, what: string): [number, number] => { const [x, y] = vec(v, what).v3(); return [x, y]; };
  const optNum = (v: any, what: string) => (v === undefined || v === null ? undefined : num(v, what));

  const world = (o0: any = {}) => {
    const o = opt(o0, 'world');
    const def: WorldDef = { g: o.g !== undefined ? num(o.g, 'world g') : 9.81, until: m.min(60, m.max(0.1, o.until !== undefined ? num(o.until, 'world until') : ctx.duration ?? 10)),
      dt: m.min(0.02, m.max(1 / 2000, o.dt !== undefined ? num(o.dt, 'world dt') : 1 / 240)), iters: m.max(1, m.min(60, m.round(o.iters ?? 16))), bodies: [], tracks: [], joints: [] };
    const origin = o.origin !== undefined ? p2(o.origin, 'world origin') : [20, 20];
    const scale = o.scale !== undefined ? num(o.scale, 'world scale') : 20;
    const fills: { pts: [number, number][]; fill: boolean; depth: number; color?: string }[] = [];
    const looks: { color: string; label: string; kind: string; size: [number, number] }[] = [];
    const jlooks: { coils?: number; color?: string; r?: number }[] = [];
    const mapP = (x: number, y: number) => V([origin[0] + scale * x, origin[1] + scale * y]);
    let run: Run | null = null; let runKey = '';
    const sim = () => { const k = JSON.stringify(def); if (!run || k !== runKey) { run = runFor(def); runKey = k; } return run; };
    const bodyIndex = (b: any, what: string): number => {
      if (isObj(b) && b.kind === 'body' && typeof b.i === 'number' && b.i >= 0 && b.i < def.bodies.length) return b.i;
      throw new Error(`${what} must be a body made by this world's box() or ball(), got ${typeName(b)}`);
    };
    // an end of a rope or spring: a body (with an optional local anchor) or a fixed point
    const end = (v: any, at: any, what: string): [number, [number, number]] => {
      if (v instanceof Vec) return [-1, p2(v, what)];
      return [bodyIndex(v, what), at !== undefined ? p2(at, what + ' anchor') : [0, 0]];
    };
    const handle = (i: number) => ({ kind: 'body', i, mass: def.bodies[i].m, label: def.bodies[i].label ?? '' });
    const addBody = (bd: BodyDef, o: any, size: [number, number]) => {
      if (def.bodies.length >= 300) throw new Error('world: at most 300 bodies');
      def.bodies.push(bd);
      looks.push({ color: typeof o.color === 'string' ? o.color : BODY_COLORS[(def.bodies.length - 1) % BODY_COLORS.length], label: typeof o.label === 'string' ? o.label : '', kind: bd.kind, size });
      return handle(def.bodies.length - 1);
    };
    const motion = (o: any) => {
      const v = o.v !== undefined ? p2(o.v, 'velocity v') : [0, 0];
      return { vx: v[0], vy: v[1], w: o.spin !== undefined ? num(o.spin, 'spin') : 0 };
    };
    const track = (pts: [number, number][], o: any, fill: boolean) => {
      def.tracks.push({ pts, mu: optNum(o.friction, 'friction'), e: optNum(o.bounce, 'bounce') });
      fills.push({ pts, fill: o.fill !== undefined ? !!o.fill && o.fill !== 0 : fill, depth: o.depth !== undefined ? num(o.depth, 'depth') : 0.25, color: typeof o.color === 'string' ? o.color : undefined });
      return def.tracks.length - 1;
    };

    const W0: any = {
      kind: 'world', g: def.g,
      /** a page point for a point in the world (metres) */
      map: (p: any) => { const [x, y] = p2(p, 'map'); return mapP(x, y); },
      ground: (y: any = 0, o0: any = {}) => { const o = opt(o0, 'ground'); const yy = num(y, 'ground height');
        return track([[o.from !== undefined ? num(o.from, 'from') : -10, yy], [o.to !== undefined ? num(o.to, 'to') : 10, yy]], o, true); },
      track: (pts: any, o0: any = {}) => {
        if (!Array.isArray(pts) || pts.length < 2) throw new Error('track needs a list of at least two points, like [(0, 2), (3, 0), (8, 0)]');
        return track(pts.map((p: any, i: number) => p2(p, `track point ${i + 1}`)), opt(o0, 'track'), true);
      },
      wall: (x: any, o0: any = {}) => { const o = opt(o0, 'wall'); const xx = num(x, 'wall x');
        return track([[xx, o.from !== undefined ? num(o.from, 'from') : 0], [xx, o.to !== undefined ? num(o.to, 'to') : 10]], o, false); },
      box: (p: any, size: any, o0: any = {}) => {
        const o = opt(o0, 'box'); const [x, y] = p2(p, 'box centre'); const [w, h] = p2(size, 'box size');
        if (!(w > 0 && h > 0)) throw new Error('box size must be positive, like (0.5, 0.3)');
        const fixed = o.fixed !== undefined && o.fixed !== 0 && o.fixed !== false;
        const mass = fixed ? 0 : o.mass !== undefined ? num(o.mass, 'mass') : 1;
        if (!fixed && !(mass > 0)) throw new Error('box mass must be positive');
        return addBody({ shape: { kind: 'poly', verts: [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]] }, x, y, a: o.angle !== undefined ? num(o.angle, 'angle') : 0, ...motion(o),
          m: mass, I: fixed ? 0 : mass * (w * w + h * h) / 12, mu: optNum(o.friction, 'friction'), e: optNum(o.bounce, 'bounce'), label: o.label, kind: 'box' }, o, [w, h]);
      },
      ball: (p: any, r: any, o0: any = {}) => {
        const o = opt(o0, 'ball'); const [x, y] = p2(p, 'ball centre'); const rr = num(r, 'ball radius'); if (!(rr > 0)) throw new Error('ball radius must be positive');
        const kind = typeof o.kind === 'string' ? o.kind : 'solid';
        const k = ({ solid: 0.4, ball: 0.4, disc: 0.5, cylinder: 0.5, hoop: 1, ring: 1, shell: 2 / 3 } as Record<string, number>)[kind];
        if (k === undefined) throw new Error(`ball kind must be "solid", "disc", "hoop" or "shell", got "${kind}"`);
        const fixed = o.fixed !== undefined && o.fixed !== 0 && o.fixed !== false;
        const mass = fixed ? 0 : o.mass !== undefined ? num(o.mass, 'mass') : 1;
        return addBody({ shape: { kind: 'circle', r: rr }, x, y, a: o.angle !== undefined ? num(o.angle, 'angle') : 0, ...motion(o), m: mass, I: fixed ? 0 : k * mass * rr * rr,
          mu: optNum(o.friction, 'friction'), e: optNum(o.bounce, 'bounce'), label: o.label, kind }, o, [rr, rr]);
      },
      rope: (a: any, b: any, o0: any = {}) => link('rope', a, b, opt(o0, 'rope')),
      rod: (a: any, b: any, o0: any = {}) => link('rod', a, b, opt(o0, 'rod')),
      spring: (a: any, b: any, o0: any = {}) => {
        const o = opt(o0, 'spring'); const [ia, la] = end(a, o.at, 'spring start'), [ib, lb] = end(b, o.at2, 'spring end');
        const L0 = dist(ia, la, ib, lb);
        def.joints.push({ kind: 'spring', a: ia, b: ib, la, lb, k: o.k !== undefined ? num(o.k, 'spring k') : 50, rest: o.rest !== undefined ? num(o.rest, 'spring rest length') : L0, c: o.damping !== undefined ? num(o.damping, 'spring damping') : 0, label: o.label });
        jlooks[def.joints.length - 1] = { coils: o.coils, color: o.color, r: o.r }; return def.joints.length - 1;
      },
      pin: (b: any, at: any, o0: any = {}) => {
        const o = opt(o0, 'pin'); const i = bodyIndex(b, 'pin'); const pt = p2(at, 'pin point'); const bd = def.bodies[i];
        // the anchor on the body is wherever the pin point is now
        const c = m.cos(bd.a), s = m.sin(bd.a), dx = pt[0] - bd.x, dy = pt[1] - bd.y;
        def.joints.push({ kind: 'pin', a: i, la: [c * dx + s * dy, -s * dx + c * dy], at: pt, label: o.label }); return def.joints.length - 1;
      },
      pulley: (a: any, b: any, at: any, o0: any = {}) => {
        const o = opt(o0, 'pulley'); const ia = bodyIndex(a, 'pulley first body'), ib = bodyIndex(b, 'pulley second body');
        const [px, py] = p2(at, 'pulley centre'); const r = o.r !== undefined ? num(o.r, 'pulley radius') : 0.1;
        const A = def.bodies[ia], Bb = def.bodies[ib];
        const ga: [number, number] = A.x <= Bb.x ? [px - r, py] : [px + r, py], gb: [number, number] = A.x <= Bb.x ? [px + r, py] : [px - r, py];
        const la = o.at !== undefined ? p2(o.at, 'pulley anchor') : topOf(ia), lb = o.at2 !== undefined ? p2(o.at2, 'pulley anchor') : topOf(ib);
        const len = o.len !== undefined ? num(o.len, 'rope length') : dist(-1, ga, ia, la) + dist(-1, gb, ib, lb);
        def.joints.push({ kind: 'pulley', a: ia, b: ib, la, lb, ga, gb, len, label: o.label });
        jlooks[def.joints.length - 1] = { r }; return def.joints.length - 1;
      },
      push: (b: any, F: any, o0: any = {}) => {
        const o = opt(o0, 'push'); const i = bodyIndex(b, 'push');
        def.joints.push({ kind: 'push', a: i, F: p2(F, 'push force'), from: o.from !== undefined ? num(o.from, 'from') : 0, to: o.to !== undefined ? num(o.to, 'to') : 1e9, label: o.label });
        return def.joints.length - 1;
      },
      at: (t: any) => snapshot(num(t, 'time')),
      /** the first time a body is a distance d (m) from where it started; nan if it never gets there */
      reach: (b: any, d: any) => {
        const i = bodyIndex(b, 'reach'); const dd = num(d, 'distance'); const r = sim(); const step = r.dt * r.stride;
        const x0 = r.frames[0].s[i * 6], y0 = r.frames[0].s[i * 6 + 1]; let prev = 0;
        for (let k = 1; k < r.frames.length; k++) {
          const s = r.frames[k].s, dk = m.hypot(s[i * 6] - x0, s[i * 6 + 1] - y0);
          if (dk >= dd) return (k - 1 + (dd - prev) / ((dk - prev) || 1)) * step;
          prev = dk;
        }
        return NaN;
      },
      draw: (t: any, o0: any = {}) => drawAt(t instanceof Object && t.kind === 'state' ? t : snapshot(num(t, 'time')), opt(o0, 'draw')),
    };
    function topOf(i: number): [number, number] { const b = def.bodies[i]; return b.shape.kind === 'circle' ? [0, 0] : [0, looks[i].size[1] / 2]; }
    function dist(ia: number, la: [number, number], ib: number, lb: [number, number]) {
      const at = (i: number, l: [number, number]) => { if (i < 0) return l; const b = def.bodies[i], c = m.cos(b.a), s = m.sin(b.a); return [b.x + c * l[0] - s * l[1], b.y + s * l[0] + c * l[1]]; };
      const p = at(ia, la), q = at(ib, lb); return m.hypot(q[0] - p[0], q[1] - p[1]);
    }
    function link(kind: 'rope' | 'rod', a: any, b: any, o: any) {
      const [ia, la] = end(a, o.at, kind + ' start'), [ib, lb] = end(b, o.at2, kind + ' end');
      if (ia < 0 && ib < 0) throw new Error(`${kind}: at least one end must be a body`);
      def.joints.push({ kind, a: ia, b: ib, la, lb, len: o.len !== undefined ? num(o.len, kind + ' length') : dist(ia, la, ib, lb), label: o.label });
      jlooks[def.joints.length - 1] = { color: o.color }; return def.joints.length - 1;
    }

    // ---- the state at time t
    function snapshot(t: number) {
      const r = sim(); const step = r.dt * r.stride; const tt = m.max(0, m.min(def.until, t));
      const fi = m.min(r.frames.length - 1, tt / step); const i0 = m.floor(fi), i1 = m.min(r.frames.length - 1, i0 + 1), u = fi - i0;
      const s0 = r.frames[i0].s, s1 = r.frames[i1].s;
      const val = (bi: number, k: number) => s0[bi * 6 + k] * (1 - u) + s1[bi * 6 + k] * u;
      const idx = (b: any) => bodyIndex(b, 'the body');
      const anchorAt = (bi: number, l: [number, number]) => { if (bi < 0) return l; const x = val(bi, 0), y = val(bi, 1), a = val(bi, 2), c = m.cos(a), s = m.sin(a); return [x + c * l[0] - s * l[1], y + s * l[0] + c * l[1]] as [number, number]; };
      // forces: averaged over a few recorded steps either side, so resting contacts read steadily
      const forcesOf = (bi: number) => {
        const lo = m.max(1, m.round(fi) - 3), hi = m.min(r.frames.length - 1, m.round(fi) + 3);
        const sum = new Map<string, { kind: ForceRec['kind']; other: number; label?: string; F: [number, number] }>();
        let n = 0;
        for (let k = lo; k <= hi; k++) { n++; for (const f of r.frames[k].f[bi]) {
          const key = f.kind + ':' + f.other + ':' + (f.label ?? ''); const e = sum.get(key) ?? { kind: f.kind, other: f.other, label: f.label, F: [0, 0] };
          e.F[0] += f.F[0]; e.F[1] += f.F[1]; sum.set(key, e);
        } }
        if (t <= 0 || hi < lo) return r.frames[0].f[bi].map(f => ({ ...f }));
        return [...sum.values()].map(e => ({ ...e, F: [e.F[0] / n, e.F[1] / n] as [number, number] }));
      };
      const weight = (bi: number) => def.bodies[bi].m * def.g || 1;
      const S: any = {
        kind: 'state', t: tt,
        pos: (b: any) => { const i = idx(b); return V([val(i, 0), val(i, 1)]); },
        page: (b: any) => { const i = idx(b); return mapP(val(i, 0), val(i, 1)); },
        vel: (b: any) => { const i = idx(b); return V([val(i, 3), val(i, 4)]); },
        speed: (b: any) => { const i = idx(b); return m.hypot(val(i, 3), val(i, 4)); },
        angle: (b: any) => val(idx(b), 2),
        spin: (b: any) => val(idx(b), 5),
        /** the forces on a body as a list for fbd(): [{F, label, color}, …] */
        forces: (b: any) => {
          const i = idx(b); const list = forcesOf(i).filter(f => m.hypot(f.F[0], f.F[1]) > 1e-4 * weight(i));
          list.sort((p, q) => ORDER.indexOf(p.kind) - ORDER.indexOf(q.kind));
          const seen: Record<string, number> = {};
          return list.map(f => {
            const [lab, color] = FORCE_STYLE[f.kind]; const n = (seen[f.kind] = (seen[f.kind] ?? 0) + 1);
            const base = f.label ?? lab;
            return { F: V(f.F), label: n === 1 || f.label ? base : numbered(base, n), color, kind: f.kind };
          });
        },
        /** the size of one kind of force on a body, e.g. S.force(b, "normal") */
        force: (b: any, kind: any, other?: any) => {
          const i = idx(b); if (typeof kind !== 'string' || !(kind in FORCE_STYLE)) throw new Error('force(body, kind): kind is "gravity", "normal", "friction", "tension", "spring", "push" or "pin"');
          const oi = other === undefined ? undefined : other instanceof Vec ? -1 : idx(other);
          // the biggest single force of that kind (from one other body, if given)
          let best = 0; for (const f of forcesOf(i)) if (f.kind === kind && (oi === undefined || f.other === oi || (oi === -1 && f.other < 0))) best = m.max(best, m.hypot(f.F[0], f.F[1]));
          return best;
        },
        K: (b?: any) => sumOver(b, i => { const bd = def.bodies[i]; const vx = val(i, 3), vy = val(i, 4), w = val(i, 5); return 0.5 * bd.m * (vx * vx + vy * vy) + 0.5 * bd.I * w * w; }),
        U: (b?: any) => sumOver(b, i => def.bodies[i].m * def.g * val(i, 1)),
        Us: () => def.joints.reduce((s, J) => { if (J.kind !== 'spring') return s; const p = anchorAt(J.a, J.la), q = anchorAt(J.b, J.lb); const L = m.hypot(q[0] - p[0], q[1] - p[1]); return s + 0.5 * J.k * (L - J.rest) ** 2; }, 0),
        _anchor: anchorAt, _val: val,
      };
      S.E = S.K() + S.U() + S.Us();
      return S;
      function sumOver(b: any, f: (i: number) => number) { if (b !== undefined && b !== null) return f(idx(b)); let s = 0; for (let i = 0; i < def.bodies.length; i++) if (def.bodies[i].m > 0) s += f(i); return s; }
    }

    // ---- drawing
    function drawAt(S: any, o: any) {
      const grey = '#8a929c', solid = '#e6e9ee';
      fills.forEach(f => {
        const pts = f.pts.map(([x, y]) => mapP(x, y));
        if (f.fill) {
          const lowY = m.min(...f.pts.map(p => p[1])) - f.depth;
          const poly = [...f.pts.map(([x, y]) => mapP(x, y)), mapP(f.pts[f.pts.length - 1][0], lowY), mapP(f.pts[0][0], lowY)];
          B.poly(poly, { fill: f.color ?? solid });
        }
        B.line(pts, { color: grey, width: 0.35 });
      });
      const page = (bi: number, l: [number, number]) => { const q = S._anchor(bi, l); return mapP(q[0], q[1]); };
      def.joints.forEach((J, ji) => {
        const look = jlooks[ji] ?? {};
        if (J.kind === 'rope' || J.kind === 'rod') B.line([page(J.a, J.la), page(J.b, J.lb)], { color: look.color ?? (J.kind === 'rod' ? '#555' : '#7a6a58'), width: J.kind === 'rod' ? 0.6 : 0.3 });
        else if (J.kind === 'pulley') {
          B.line([page(J.a, J.la), mapP(J.ga[0], J.ga[1])], { color: '#7a6a58', width: 0.3 });
          B.line([page(J.b, J.lb), mapP(J.gb[0], J.gb[1])], { color: '#7a6a58', width: 0.3 });
          const c = [(J.ga[0] + J.gb[0]) / 2, J.ga[1]]; const r = scale * (look.r ?? 0.1);
          B.arc(mapP(c[0], c[1]), r, 0, m.PI, { color: '#7a6a58', width: 0.3 });
          B.circle(mapP(c[0], c[1]), r, { fill: '#cfd5dc', stroke: '#555', width: 0.3 });
          B.dot(mapP(c[0], c[1]), { r: 0.6, color: '#333' });
        } else if (J.kind === 'spring') B.spring(page(J.a, J.la), page(J.b, J.lb), { coils: look.coils ?? 10, r: look.r ?? 1.6, width: 0.3, color: look.color ?? '#555' });
        else if (J.kind === 'pin') B.dot(mapP(J.at[0], J.at[1]), { r: 0.8, color: '#333' });
      });
      def.bodies.forEach((bd, i) => {
        if (o.hide && Array.isArray(o.hide) && o.hide.some((h: any) => isObj(h) && h.i === i)) return;
        const L = looks[i]; const x = S._val(i, 0), y = S._val(i, 1), a = S._val(i, 2);
        if (bd.shape.kind === 'poly') {
          const c = m.cos(a), s = m.sin(a);
          const pts = bd.shape.verts.map(([u, v]) => mapP(x + c * u - s * v, y + s * u + c * v));
          B.poly(pts, { fill: L.color, stroke: shade(L.color), width: 0.25 });
        } else {
          const rr = bd.shape.r * scale, ctr = mapP(x, y);
          if (L.kind === 'hoop' || L.kind === 'ring') B.circle(ctr, rr * 0.9, { stroke: L.color, width: m.max(0.3, rr * 0.2) });
          else B.circle(ctr, rr, { fill: L.color, stroke: shade(L.color), width: 0.25 });
          // a spoke, so you can see it turn
          B.line([ctr, V([ctr.x + rr * m.cos(a + m.PI / 2), ctr.y + rr * m.sin(a + m.PI / 2)])], { color: L.kind === 'hoop' ? L.color : '#ffffff', width: m.max(0.2, rr * 0.12) });
        }
        if (L.label && o.labels !== false && o.labels !== 0) B.tex(L.label, mapP(x, y), { size: o.labelSize ?? m.min(9, m.max(5, scale * (bd.shape.kind === 'circle' ? bd.shape.r : m.min(...L.size)) * 0.9)), color: L.kind === 'hoop' ? '#333' : '#ffffff' });
      });
      return null;
    }
    return W0;
  };
  // "\vec F_N" → "\vec F_{N,2}", "\vec f" → "\vec f_{2}"
  const numbered = (s: string, n: number) => {
    const b = /_\{([^}]*)\}$/.exec(s); if (b) return s.slice(0, b.index) + `_{${b[1]},${n}}`;
    const c = /_([A-Za-z0-9])$/.exec(s); if (c) return s.slice(0, c.index) + `_{${c[1]},${n}}`;
    return s + `_{${n}}`;
  };
  const shade = (hex: string) => {
    const mm = /^#([0-9a-f]{6})$/i.exec(hex); if (!mm) return '#333';
    const n = parseInt(mm[1], 16); const f = (v: number) => m.round(v * 0.7).toString(16).padStart(2, '0');
    return '#' + f(n >> 16) + f((n >> 8) & 255) + f(n & 255);
  };
  return { world };
}
