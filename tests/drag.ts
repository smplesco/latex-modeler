// Drag-to-edit: grab a mark, move the pointer, and check the code (or slider) changed so the mark followed.
import { runProgram } from '../src/lang/interp';
import { DragSession, handlePoint, type Handle } from '../src/lang/dragsolve';
import { numLiterals, writeLits, relatedLiterals } from '../src/lang/literals';

let fail = 0, n = 0;
const ok = (c: boolean, msg: string) => { n++; if (!c) { fail++; console.log('✗ DRAG   ' + msg); } };

const run = (src: string, vals?: Record<string, number>) => { try { const c = runProgram(src, 0, { sliders: vals }); return { prims: c.prims, controls: c.controls }; } catch { return null; } };
// a plain front view: 3 px per mm, y down; a tilted view for 3D points
const front = (p: number[]): [number, number] => [p[0] * 3, -p[1] * 3];
const tilted = (p: number[]): [number, number] => [3 * (p[0] + 0.3 * p[2]), -3 * (p[1] + 0.5 * p[2])];

function drag(src: string, prim: number, handle: Handle, by: [number, number], o: { project?: typeof front; vals?: Record<string, number>; grab?: [number, number] } = {}) {
  const project = o.project ?? front;
  const base = run(src, o.vals)!;
  const p = base.prims[prim];
  const g = o.grab ?? project(handlePoint(p, handle)!);
  const s = new DragSession(src, o.vals, prim, handle, project, run, [p.line, p.inner], g);
  if (!s.start()) return null;
  let r = null; const steps = 6;
  for (let k = 1; k <= steps; k++) r = s.move([g[0] + by[0] * k / steps, g[1] + by[1] * k / steps]) ?? r;
  return r ? { ...r, session: s, target: [g[0] + by[0], g[1] + by[1]] as [number, number] } : null;
}
const near = (a: number[], b: number[], tol = 1.5) => Math.hypot(a[0] - b[0], a[1] - b[1]) <= tol;

// literals: reading and rewriting in place
{
  const src = 'a = 2\nb = a - 3\ndot((1.5, -2), {r: 1})\ny = x^2 + 4\n';
  const L = numLiterals(src);
  ok(L.map(l => l.value).join() === '2,-3,1.5,-2,1,2,4', 'literal values ' + L.map(l => l.value));
  const w = writeLits(src, [L[1], L[3], L[5]], [1, 0.5, -1]);
  ok(w.src === 'a = 2\nb = a + 1\ndot((1.5, 0.5), {r: 1})\ny = x^(-1) + 4\n', 'rewrite in place:\n' + w.src);
  ok(relatedLiterals(src + 'dot((b, 0))\n', [5]).map(x => `${x.lit.value}@${x.depth}`).join() === '0@0,-3@1,2@2', 'related literals follow names');
}

// a dot written as numbers: both numbers move
{
  const src = 'page("A5")\ndot((50, 60))\n';
  const r = drag(src, 0, { kind: 'point', field: 'p' }, [30, -45]);
  ok(!!r && /dot\(\(60, 75\)\)/.test(r.src), 'dot((50, 60)) dragged by 10, 15 mm → ' + r?.src.split('\n')[1]);
}
// through a variable and arithmetic
{
  const src = 'page("A5")\np = (20, 30)\ndot(2 * p)\n';
  const r = drag(src, 0, { kind: 'point', field: 'p' }, [-30, 12]);
  ok(!!r && /p = \(15, 28\)/.test(r.src), 'variable point → ' + r?.src.split('\n')[1]);
}
// a slider moves instead of its default
{
  const src = 'page("A5")\nk = slider("k", 1, 0, 5)\ndot((10 * k, 20))\n';
  const r = drag(src, 0, { kind: 'point', field: 'p' }, [30, 0]);
  ok(!!r && /dot\(\(10 \* k, 20\)\)/.test(r.src) && Math.abs((r.sliders?.k ?? 0) - 2) < 0.05, 'slider follows the drag → ' + JSON.stringify(r?.sliders));
}
// a curve: solve for the parameter that puts the curve under the pointer
{
  const src = 'page("A5")\nF = frame2d((10, 10), (100, 100), (-2, 2), (0, 8))\na = 1\nfplot(F, x => a * x^2)\n';
  const base = run(src)!; const i = base.prims.findIndex(p => p.kind === 'line' && p.line === 4);
  const at1 = front([10 + 100 * (3 / 4), 10 + 100 * (2 / 8), 0]);   // the curve at x = 1 (y = a = 2 → 2/8 up the frame)
  const g = front([10 + 100 * (3 / 4), 10 + 100 * (1 / 8), 0]);
  const r = drag(src, i, { kind: 'curve' }, [at1[0] - g[0], at1[1] - g[1]], { grab: g });
  const a = r ? +(/a = ([-0-9.]+)/.exec(r.src)?.[1] ?? NaN) : NaN;
  ok(Math.abs(a - 2) < 0.05, 'curve drag solves a → ' + a);
}
// grabbing a curve where a parameter has no effect picks the one that does
{
  const src = 'page("A5")\nF = frame2d((10, 10), (100, 100), (-2, 2), (0, 8))\na = 1\nfplot(F, x => a * x^2 + 1)\n';
  const base = run(src)!; const i = base.prims.findIndex(p => p.kind === 'line' && p.line === 4);
  const g = front([60, 10 + 100 / 8, 0]);   // the bottom of the parabola, x = 0
  const r = drag(src, i, { kind: 'curve' }, [0, -3 * 25], { grab: g });
  ok(!!r && /a = 1\n/.test(r.src) && /x\^2 \+ 3\)/.test(r.src), 'curve bottom moves the + 1 → ' + r?.src.split('\n').slice(2, 4).join(' | '));
}
// a 3D arrow tip from a tuple: the whole (x, y, z) point slides in the screen plane
{
  const src = 'page("A5")\npr = onpage(axo(rad(35), rad(20)), (70, 100), 34)\nv = (1.6, 0, 0)\narrow(pr((0, 0, 0)), pr(v))\n';
  const base = run(src)!; const i = base.prims.findIndex(p => p.kind === 'arrow');
  const r = drag(src, i, { kind: 'point', field: 'b' }, [12, -9], { project: tilted });
  const after = r && run(r.src)!.prims[i];
  ok(!!after && near(tilted(after.b), r!.target, 2), '3D tip follows the pointer → ' + r?.src.split('\n')[2]);
  ok(!!r && r.src.split('\n')[1] === src.split('\n')[1] && r.src.split('\n')[2] !== src.split('\n')[2], 'the tip moves v, not the whole figure → ' + r?.src.split('\n').slice(1, 3).join(' | '));
}
// a mark nothing in the code moves
{
  const src = 'page("A5")\ndot((t * 0 + pi, 2))\n';
  const base = run(src)!; const p = base.prims[0];
  const s = new DragSession(src, undefined, 0, { kind: 'point', field: 'p' }, front, run, [p.line], front(p.p));
  ok(s.start() && s.cands.length === 1, 'only the literal 2 moves it');
}
export function dragResult() { return { fail, n }; }
if (import.meta.url === `file://${process.argv[1]}`) { console.log(`drag: ${n - fail}/${n} passed`); if (fail) process.exit(1); }
