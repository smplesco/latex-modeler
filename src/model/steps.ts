// Worked solutions that move: the steps for solving a linear or quadratic equation, or for differentiating
// with the sum, product, quotient, power and chain rules, and a page that animates them with steps().
import { Node, N, S, add, mul, pow, fn, neg, simplify, diff, toTex, compile, freeSyms, rational, isNum, depends, key } from './sym';

export interface Step { tex: string; why: string }
const RED = '#d64545';
const hl = (s: string) => `\\textcolor{${RED}}{${s}}`;

// ---------------------------------------------------------------- numbers as fractions
function frac(v: number): string {
  const r = rational(v, 60);
  if (!r) return String(+v.toPrecision(6));
  const [p, q] = r; if (q === 1) return String(p);
  return (p < 0 ? '-' : '') + `\\frac{${Math.abs(p)}}{${q}}`;
}
/** a·x as TeX ("3x", "-x", "\frac{1}{2}x"), empty for a = 0 */
function termTex(a: number, x: string): string {
  if (Math.abs(a) < 1e-12) return '';
  if (Math.abs(a - 1) < 1e-12) return x;
  if (Math.abs(a + 1) < 1e-12) return '-' + x;
  return frac(a) + x;
}
/** a x + b with tidy signs */
function linTex(a: number, b: number, x: string): string {
  const t = termTex(a, x);
  if (!t) return frac(b);
  if (Math.abs(b) < 1e-12) return t;
  return t + (b < 0 ? ' - ' + frac(-b) : ' + ' + frac(b));
}
function quadTex(a: number, b: number, c: number, x: string): string {
  let s = termTex(a, x + '^2');
  const bt = termTex(b, x);
  if (bt) s += s ? (b < 0 ? ' - ' + termTex(-b, x) : ' + ' + bt) : bt;
  if (Math.abs(c) > 1e-12) s += s ? (c < 0 ? ' - ' + frac(-c) : ' + ' + frac(c)) : frac(c);
  return s || '0';
}
const signed = (v: number, s: string) => (v < 0 ? ' - ' : ' + ') + s;

// ---------------------------------------------------------------- equations
export interface EqPlan { kind: 'linear' | 'quadratic'; x: string; xtex: string; steps: Step[]; L: Node; R: Node; roots: number[]; a: number; b: number; c: number }
/** a polynomial equation of degree 1 or 2 in one letter, with numbers for coefficients */
export function planEquation(L: Node, R: Node, input: string): EqPlan | null {
  const vars = [...new Set([...freeSyms(L), ...freeSyms(R)])];
  if (vars.length !== 1) return null;
  const x = vars[0];
  let f: (v: number) => number;
  try { const g = compile(add(L, neg(R)), [x]); f = (v: number) => g(v); } catch { return null; }
  const c = f(0), f1 = f(1), fm = f(-1);
  const a = (f1 + fm) / 2 - c, b = (f1 - fm) / 2;
  if (![a, b, c].every(isFinite)) return null;
  // must really be a polynomial of degree ≤ 2
  for (const t of [2, -3, 0.5, 7]) if (Math.abs(f(t) - (a * t * t + b * t + c)) > 1e-7 * Math.max(1, Math.abs(f(t)))) return null;
  const xtex = texOfVar(L, R, x);
  if (Math.abs(a) < 1e-12) {
    if (Math.abs(b) < 1e-12) return null;
    return { kind: 'linear', x, xtex, steps: linearSteps(L, R, x, xtex, input), L, R, roots: [-c / b], a: 0, b, c };
  }
  const D = b * b - 4 * a * c;
  const roots = D < 0 ? [] : D === 0 ? [-b / (2 * a)] : [(-b - Math.sqrt(D)) / (2 * a), (-b + Math.sqrt(D)) / (2 * a)].sort((p, q) => p - q);
  return { kind: 'quadratic', x, xtex, steps: quadSteps(L, R, a, b, c, xtex, input), L, R, roots, a, b, c };
}
function texOfVar(L: Node, R: Node, x: string): string {
  let t = x; const find = (n: Node) => { if (n.k === 'sym' && n.n === x) t = n.tex; for (const k of Object.values(n)) if (k && typeof k === 'object') { if (Array.isArray(k)) k.forEach(c => c && typeof c === 'object' && 'k' in c && find(c)); else if ('k' in k) find(k as Node); } };
  find(L); find(R); return t;
}
function coeffs(n: Node, x: string): [number, number] {
  const g = compile(n, [x]); const b = g(0); return [g(1) - b, b];
}

function linearSteps(L: Node, R: Node, x: string, xt: string, input: string): Step[] {
  const [a1, b1] = coeffs(L, x), [a2, b2] = coeffs(R, x);
  const out: Step[] = [{ tex: input, why: 'the equation' }];
  const tidy = `${linTex(a1, b1, xt)} = ${linTex(a2, b2, xt)}`;
  if (norm(tidy) !== norm(input)) out.push({ tex: tidy, why: 'expand the brackets and collect like terms' });
  let A = a1, Bc = b1, C = b2;
  if (Math.abs(a2) > 1e-12) {
    const op = a2 > 0 ? `- ${termTex(a2, xt)}` : `+ ${termTex(-a2, xt)}`;
    out.push({ tex: `${linTex(a1, b1, xt)} ${hl(op)} = ${linTex(a2, b2, xt)} ${hl(op)}`, why: `${a2 > 0 ? 'subtract' : 'add'} $${termTex(Math.abs(a2), xt)}$ ${a2 > 0 ? 'from' : 'to'} both sides` });
    A = a1 - a2;
    if (Math.abs(A) < 1e-12) { out.push({ tex: `${frac(b1)} = ${frac(b2)}`, why: Math.abs(b1 - b2) < 1e-12 ? 'true for every value: infinitely many solutions' : 'never true: no solution' }); return out; }
    out.push({ tex: `${linTex(A, b1, xt)} = ${frac(b2)}`, why: 'simplify' });
  }
  if (Math.abs(Bc) > 1e-12) {
    const op = Bc > 0 ? `- ${frac(Bc)}` : `+ ${frac(-Bc)}`;
    out.push({ tex: `${linTex(A, Bc, xt)} ${hl(op)} = ${frac(C)} ${hl(op)}`, why: `${Bc > 0 ? 'subtract' : 'add'} $${frac(Math.abs(Bc))}$ ${Bc > 0 ? 'from' : 'to'} both sides` });
    C = C - Bc; Bc = 0;
    out.push({ tex: `${termTex(A, xt)} = ${frac(C)}`, why: 'simplify' });
  }
  if (Math.abs(A - 1) > 1e-12) {
    out.push({ tex: `\\frac{${termTex(A, xt)}}{${hl(frac(A))}} = \\frac{${frac(C)}}{${hl(frac(A))}}`, why: `divide both sides by $${frac(A)}$` });
    out.push({ tex: `${xt} = ${frac(C / A)}`, why: 'the solution' });
  }
  return dedupe(out);
}
const norm = (s: string) => s.replace(/\s+|\\left|\\right|\\,|\\cdot/g, '');
const dedupe = (s: Step[]) => s.filter((st, i) => i === 0 || norm(st.tex) !== norm(s[i - 1].tex));

function quadSteps(L: Node, R: Node, a: number, b: number, c: number, xt: string, input: string): Step[] {
  const out: Step[] = [{ tex: input, why: 'the equation' }];
  const std = `${quadTex(a, b, c, xt)} = 0`;
  if (norm(std) !== norm(input)) out.push({ tex: std, why: 'bring everything to one side' });
  const D = b * b - 4 * a * c;
  const r1 = (-b - Math.sqrt(Math.max(D, 0))) / (2 * a), r2 = (-b + Math.sqrt(Math.max(D, 0))) / (2 * a);
  const nice = D >= 0 && rational(r1, 12) && rational(r2, 12);
  if (nice) {
    // factorise: a(x − r1)(x − r2), written with whole numbers where the roots are fractions
    const fac = (r: number) => { const [p, q] = rational(r, 12)!; return { q, t: q === 1 ? linTex(1, -p, xt) : linTex(q, -p, xt) }; };
    const f1 = fac(r1), f2 = fac(r2); const lead = a / (f1.q * f2.q);
    const leadTex = Math.abs(lead - 1) < 1e-12 ? '' : Math.abs(lead + 1) < 1e-12 ? '-' : frac(lead);
    const prod = Math.abs(r1 - r2) < 1e-12 ? `${leadTex}\\left(${f1.t}\\right)^2` : `${leadTex}\\left(${f1.t}\\right)\\left(${f2.t}\\right)`;
    out.push({ tex: `${prod} = 0`, why: 'factorise' });
    if (Math.abs(r1 - r2) < 1e-12) { out.push({ tex: `${f1.t} = 0`, why: 'a square is zero only when its base is' }); out.push({ tex: `${xt} = ${frac(r1)}`, why: 'one repeated root' }); }
    else {
      out.push({ tex: `${f1.t} = 0 \\quad\\text{or}\\quad ${f2.t} = 0`, why: 'a product is zero when one of its factors is' });
      out.push({ tex: `${xt} = ${frac(r1)} \\quad\\text{or}\\quad ${xt} = ${frac(r2)}`, why: 'the two solutions' });
    }
    return dedupe(out);
  }
  // complete the square
  let p = b, q = c;
  if (Math.abs(a - 1) > 1e-12) { p = b / a; q = c / a; out.push({ tex: `${quadTex(1, p, q, xt)} = 0`, why: `divide by $${frac(a)}$` }); }
  out.push({ tex: `${quadTex(1, p, 0, xt)} = ${frac(-q)}`, why: 'move the constant across' });
  const h = p / 2, k = h * h;
  if (Math.abs(h) < 1e-12) {
    if (-q < 0) { out.push({ tex: `${xt}^2 = ${frac(-q)} < 0`, why: 'a square is never negative: no real solutions' }); return dedupe(out); }
    out.push({ tex: `${xt} = \\pm ${surd(-q)}`, why: 'take the square root of both sides' });
    out.push({ tex: `${xt} \\approx \\pm ${+Math.sqrt(-q).toFixed(3)}`, why: 'the two solutions' });
    return dedupe(out);
  }
  out.push({ tex: `${quadTex(1, p, 0, xt)} ${hl('+ ' + sq(h))} = ${frac(-q)} ${hl('+ ' + sq(h))}`, why: `add $\\left(\\tfrac{${frac(p)}}{2}\\right)^2$ to both sides` });
  const Dq = k - q, sh = Math.abs(h) < 1e-12 ? xt : `\\left(${linTex(1, h, xt)}\\right)`;
  out.push({ tex: `${sh}^2 = ${frac(Dq)}`, why: 'the left side is now a perfect square' });
  if (Dq < -1e-12) { out.push({ tex: `${sh}^2 = ${frac(Dq)} < 0`, why: 'a square is never negative: no real solutions' }); return dedupe(out); }
  const root = surd(Dq);
  out.push({ tex: `${linTex(1, h, xt)} = \\pm ${root}`, why: 'take the square root of both sides' });
  out.push({ tex: `${xt} = ${frac(-h)} \\pm ${root}`, why: `${h > 0 ? 'subtract' : 'add'} $${frac(Math.abs(h))}$` });
  out.push({ tex: `${xt} \\approx ${+(-h - Math.sqrt(Dq)).toFixed(3)} \\quad\\text{or}\\quad ${xt} \\approx ${+(-h + Math.sqrt(Dq)).toFixed(3)}`, why: 'the two solutions' });
  return dedupe(out);
}
const sq = (h: number) => { const t = frac(Math.abs(h)); return /frac/.test(t) || h < 0 ? `\\left(${frac(h)}\\right)^2` : `${t}^2`; };
/** √(p/q) as tidy TeX: square factors pulled out and the denominator made rational (√(41/16) → √41/4) */
function surd(v: number): string {
  const r = Math.sqrt(v); if (rational(r, 24)) return frac(r);
  const fr = rational(v, 60); if (!fr) return `\\sqrt{${+v.toPrecision(6)}}`;
  const [p, q] = fr; let m = p * q, k = 1;
  for (let d = 2; d * d <= m; d++) while (m % (d * d) === 0) { m /= d * d; k *= d; }
  const c = rational(k / q, 1000) ?? [k, q]; const [a, b] = c;
  const top = a === 1 ? `\\sqrt{${m}}` : `${a}\\sqrt{${m}}`;
  return b === 1 ? top : `\\frac{${top}}{${b}}`;
}

// ---------------------------------------------------------------- derivatives
const D_TAG = '__dd';
const dmark = (e: Node, x: string): Node => fn(D_TAG, e, S(x));
const isD = (n: Node): n is Extract<Node, { k: 'fn' }> => n.k === 'fn' && n.f === D_TAG;
function mapNode(n: Node, f: (n: Node) => Node): Node {
  const r = f(n); if (r !== n) return r;
  switch (n.k) {
    case 'add': case 'mul': case 'tuple': case 'alt': case 'stmts': return { ...n, a: n.a.map(c => mapNode(c, f)) } as Node;
    case 'fn': return { ...n, a: n.a.map(c => mapNode(c, f)) };
    case 'pow': return { ...n, b: mapNode(n.b, f), e: mapNode(n.e, f) };
    case 'rel': return { ...n, terms: n.terms.map(c => mapNode(c, f)) };
    default: return n;
  }
}
/** replace every \frac{d}{dx}(…) the parser found by the derivative itself */
export function evalDerivOps(n: Node): Node {
  return mapNode(n, m => (m.k === 'fn' && m.f === 'dd' ? simplify(diff(evalDerivOps(m.a[0]), (m.a[1] as any).n)) : m));
}
export const hasDerivOp = (n: Node): boolean => (n.k === 'fn' && n.f === 'dd') || Object.values(n).some(v => Array.isArray(v) ? v.some(c => c && typeof c === 'object' && 'k' in c && hasDerivOp(c)) : v && typeof v === 'object' && 'k' in v && hasDerivOp(v as Node));

const OUTER: Record<string, (g: Node) => Node> = {
  sin: g => fn('cos', g), cos: g => neg(fn('sin', g)), tan: g => pow(fn('cos', g), -2), exp: g => fn('exp', g), ln: g => pow(g, -1),
  sinh: g => fn('cosh', g), cosh: g => fn('sinh', g), asin: g => pow(add(N(1), neg(pow(g, 2))), -0.5), acos: g => neg(pow(add(N(1), neg(pow(g, 2))), -0.5)),
  atan: g => pow(add(N(1), pow(g, 2)), -1), sec: g => mul(fn('sec', g), fn('tan', g)), csc: g => neg(mul(fn('csc', g), fn('cot', g))), cot: g => neg(pow(fn('sin', g), -2)),
};
/** one rule applied to d/dx(e): the result (which may hold more d/dx marks) and the rule's name */
function rule(e: Node, x: string): [Node, string] {
  if (!depends(e, x)) return [N(0), 'the derivative of a constant is 0'];
  if (e.k === 'sym') return [N(1), ''];
  if (e.k === 'add') return [add(...e.a.map(t => dmark(t, x))), 'sum rule'];
  if (e.k === 'mul') {
    const cs = e.a.filter(f => !depends(f, x)), vs = e.a.filter(f => depends(f, x));
    if (cs.length) return [mul(...cs, dmark(vs.length === 1 ? vs[0] : mul(...vs), x)), 'constant multiple'];
    const den = vs.filter(f => f.k === 'pow' && f.e.k === 'num' && f.e.v < 0), numr = vs.filter(f => !den.includes(f));
    if (den.length && numr.length) {
      const u = numr.length === 1 ? numr[0] : mul(...numr), v = den.length === 1 ? pow((den[0] as any).b, -(den[0] as any).e.v) : mul(...den.map(d => pow((d as any).b, -(d as any).e.v)));
      return [mul(add(mul(dmark(u, x), v), neg(mul(u, dmark(v, x)))), pow(v, -2)), 'quotient rule'];
    }
    const u = vs[0], v = vs.length === 2 ? vs[1] : mul(...vs.slice(1));
    return [add(mul(dmark(u, x), v), mul(u, dmark(v, x))), 'product rule'];
  }
  if (e.k === 'pow') {
    if (!depends(e.e, x)) {
      const n = e.e; const base = e.b;
      const out = mul(n, pow(base, isNum(n) ? N((n as any).v - 1) : add(n, N(-1))));
      if (base.k === 'sym') return [out, 'power rule'];
      return [mul(out, dmark(base, x)), 'power rule and chain rule'];
    }
    if (!depends(e.b, x)) {
      const lnb = e.b.k === 'sym' && (e.b as any).n === 'e' ? null : fn('ln', e.b);
      const out = lnb ? mul(e, lnb) : e;
      return [e.e.k === 'sym' ? out : mul(out, dmark(e.e, x)), e.e.k === 'sym' ? 'exponential rule' : 'exponential rule and chain rule'];
    }
    return [diff(e, x), 'logarithmic differentiation'];
  }
  if (e.k === 'fn' && OUTER[e.f] && e.a.length === 1) {
    const g = e.a[0]; const outer = OUTER[e.f](g);
    if (g.k === 'sym') return [outer, `derivative of $${toTex(fn(e.f, S('u', '\\square')))}$`.replace(/\\square/, 'x')];
    return [mul(outer, dmark(g, x)), 'chain rule'];
  }
  return [diff(e, x), 'differentiate'];
}
/** light tidying between steps: no ×1, no +0, nothing times 0 — leaves the shape of the expression alone */
function tidy(n: Node): Node {
  return mapNode(n, m => {
    if (m.k === 'mul') {
      const a = m.a.map(tidy).flatMap(f => (f.k === 'mul' ? f.a : [f])); if (a.some(f => isNum(f, 0))) return N(0);
      // numbers first and multiplied together: 2 · x · 3 → 6x
      const c = a.filter(f => f.k === 'num').reduce((p, f) => p * (f as any).v, 1);
      // x · x → x², x² · x → x³
      const rest: Node[] = []; const seen = new Map<string, number>();
      for (const f of a) {
        if (f.k === 'num') continue;
        const base = f.k === 'pow' && f.e.k === 'num' ? f.b : f, e = f.k === 'pow' && f.e.k === 'num' ? f.e.v : 1, kk = key(base);
        const at = seen.get(kk);
        if (at === undefined) { seen.set(kk, rest.length); rest.push(f); continue; }
        const g = rest[at]; const e0 = g.k === 'pow' && g.e.k === 'num' ? g.e.v : 1; const ne = e0 + e;
        rest[at] = Math.abs(ne) < 1e-12 ? N(1) : Math.abs(ne - 1) < 1e-12 ? base : pow(base, ne);
      }
      const r2 = rest.filter(f => !isNum(f, 1)); const b = Math.abs(c - 1) < 1e-12 ? r2 : [N(c), ...r2];
      return b.length === 0 ? N(1) : b.length === 1 ? b[0] : { ...m, a: b };
    }
    if (m.k === 'add') { const a = m.a.map(tidy).flatMap(t => (t.k === 'add' ? t.a : [t])).filter(t => !isNum(t, 0)); return a.length === 0 ? N(0) : a.length === 1 ? a[0] : { ...m, a }; }
    if (m.k === 'pow') { const b = tidy(m.b), e = tidy(m.e); if (isNum(e, 1)) return b; if (isNum(e, 0)) return N(1); return { ...m, b, e }; }
    return m;
  });
}
function dTex(n: Node, x: string, xt: string): string {
  // TeX with each remaining d/dx(…) written out
  let i = 0; const marks: string[] = [];
  const swapped = mapNode(n, m => { if (!isD(m)) return m; const t = `\\frac{d}{d${xt}}\\left(${dTex(m.a[0], x, xt)}\\right)`; marks.push(t); return S(`__m${i++}`, t); });
  return toTex(swapped);
}
export function derivSteps(f: Node, x: string, xt: string, name = "f'"): Step[] {
  const lhs = `${name}(${xt}) = `;
  const out: Step[] = [{ tex: lhs + dTex(dmark(f, x), x, xt), why: 'differentiate' }];
  let cur: Node = dmark(f, x);
  for (let guard = 0; guard < 12; guard++) {
    const used: string[] = [];
    let changed = false;
    cur = tidy(mapNode(cur, m => { if (!isD(m)) return m; changed = true; const [r, why] = rule(m.a[0], x); if (why && !used.includes(why)) used.push(why); return r; }));
    if (!changed) break;
    out.push({ tex: lhs + dTex(cur, x, xt), why: used.length ? used.join(', ') : 'simplify' });
  }
  // the tidiest of: the worked result simplified, and the derivative taken in one go
  const cands = [simplify(cur), simplify(diff(f, x))].map(n => toTex(n)).sort((p, q) => p.length - q.length);
  out.push({ tex: lhs + cands[0], why: 'simplify' });
  return dedupe(out);
}
export { key, D_TAG };

// ---------------------------------------------------------------- the page
const q = (s: string) => s.replace(/"/g, "'");
const list = (st: Step[]) => '[\n' + st.map(s => `  {tex: "${q(s.tex)}", why: "${q(s.why)}"}`).join(',\n') + '\n]';
export function stepsPageCode(o: { title: string; input: string; steps: Step[]; detected: string; figure: string; each?: number }): string {
  const each = o.each ?? 2.2, n = o.steps.length;
  return `// ${o.title} — the working, step by step: each line turns into the next as the timeline plays.
// Auto-modelled from LaTeX by LaTeX Modeler — everything below is ordinary, editable code.
// input:    ${o.input}
// detected: ${o.detected}
page("A4", "paper")
duration(${(n * each + 1).toFixed(1)})

tex("\\textbf{${o.title}}", (105, 281), {size: 19})
tex("\\text{press play: each step turns into the next}", (105, 271), {size: 8.5, color: "#7a828c"})
line((20, 266), (190, 266), {width: 0.3})

// ---------------------------------------------- the working: change a step's TeX or reason and the animation follows
work = ${list(o.steps)}
k = steps(work, (105, 244), {size: 17, each: ${each}, hold: 0.45})

// ---------------------------------------------- the figure
${o.figure}

// ---------------------------------------------- every step at once (the one on screen in blue)
tex("\\text{All the steps}", (20, 116), {size: 11.5, anchor: "w"})
for i in 0..len(work) {
  y = 108 - i * 7.4
  tex(work[i].tex, (24, y), {size: 9, anchor: "w", color: i == k ? "#1f6fd1" : "#444", maxw: 112})
  if i > 0 { tex("\\text{" + work[i].why + "}", (186, y), {size: 7, anchor: "e", color: i == k ? "#1f6fd1" : "#8a9099"}) }
}
line((20, 21), (190, 21), {width: 0.2, color: "#b8bec6"})
tex("\\text{type an equation or a derivative into the model box to get a page like this} \\cdot \\text{every line of code can be changed}", (105, 16.5), {size: 7.5, color: "#9aa1aa"})
`;
}
