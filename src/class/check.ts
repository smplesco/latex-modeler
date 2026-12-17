// Checking a student's answer against an ask() question, in the teacher's browser.
// Expressions are compared numerically: both sides are evaluated at random points, so "2x\sin x + x^2\cos x"
// and "x(2\sin x + x\cos x)" are the same answer. Students may type plain math ("x^2*sin(x)") or LaTeX.
import type { Ask } from '../lang/extras';
import { parseLatex } from '../model/latex';
import { compile, freeSyms, evalConst, type Node } from '../model/sym';

/** a student's answer: text for expr / number / text / choice, a number for slider, nothing for ink (the strokes travel beside it) */
export type AnswerValue = string | number | null;

const FN_WORDS = ['arcsin', 'arccos', 'arctan', 'sinh', 'cosh', 'tanh', 'sin', 'cos', 'tan', 'sec', 'csc', 'cot', 'ln', 'log', 'exp', 'sqrt', 'pi', 'theta', 'alpha', 'beta', 'phi', 'omega', 'lambda', 'mu', 'sigma', 'tau'];
const FN_RE = new RegExp(`(?<![\\\\A-Za-z])(${FN_WORDS.join('|')})(?![A-Za-z])`, 'g');

/** plain-text math → LaTeX the parser understands: sin(x) → \sin(x), ** → ^, × and · → * */
export function normalizeMath(s: string): string {
  return s.trim().replace(/\*\*/g, '^').replace(/[×·]/g, '*').replace(/−/g, '-').replace(/π/g, '\\pi ').replace(/θ/g, '\\theta ').replace(FN_RE, '\\$1');
}

/** one expression (an equation becomes lhs − rhs), or null if it doesn't parse */
function parseOne(s: string): { node: Node; eq: boolean } | null {
  try {
    const out = parseLatex(normalizeMath(s));
    if (out.length !== 1) return null;
    const n: any = out[0];
    if (n.k === 'rel') {
      if (n.ops.length !== 1 || n.ops[0] !== '=') return null;
      return { node: { k: 'add', a: [n.terms[0], { k: 'mul', a: [{ k: 'num', v: -1 }, n.terms[1]] }] } as Node, eq: true };
    }
    return { node: n, eq: false };
  } catch { return null; }
}

/** a number typed as text: "0.5", "1/2", "\frac{\pi}{2}", "sqrt(2)" */
export function numberOf(s: string): number | null {
  const p = parseOne(s); if (!p || p.eq || freeSyms(p.node).size) return null;
  try { const v = evalConst(p.node); return Number.isFinite(v) ? v : null; } catch { return null; }
}

/** do two expressions agree? (equations: up to a constant factor, so y = 2x matches 2x - y = 0) */
export function sameExpr(a: string, b: string): boolean {
  const A = parseOne(a), B = parseOne(b);
  if (!A || !B || A.eq !== B.eq) return false;
  const vars = [...new Set([...freeSyms(A.node), ...freeSyms(B.node)])].sort();
  const fa = compile(A.node, vars), fb = compile(B.node, vars);
  // a fixed pseudo-random sequence, so the same answer always gets the same verdict
  let seed = 12345; const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  let good = 0, ratio: number | null = null;
  for (let k = 0; k < 60 && good < 10; k++) {
    const pt = vars.map(() => -2.7 + 5.4 * rnd());
    const x = fa(...pt), y = fb(...pt);
    if (!Number.isFinite(x) || !Number.isFinite(y)) { if (Number.isFinite(x) !== Number.isFinite(y) && Math.abs(Number.isFinite(x) ? x : y) < 1e6) return false; continue; }
    if (A.eq) {
      // equations: lhs − rhs must be proportional
      if (Math.abs(x) < 1e-12 && Math.abs(y) < 1e-12) { good++; continue; }
      if (Math.abs(y) < 1e-12) return false;
      const r = x / y; if (ratio === null) ratio = r; else if (Math.abs(r - ratio) > 1e-6 * Math.max(1, Math.abs(ratio))) return false;
      if (ratio === 0) return false;
    } else if (Math.abs(x - y) > 1e-6 * Math.max(1, Math.abs(x), Math.abs(y))) return false;
    good++;
  }
  return good >= 3;
}

/** right (true), wrong (false), or not checked automatically (null: no answer given, ink or free text) */
export function checkAnswer(q: Ask, v: AnswerValue): boolean | null {
  if (q.answer === undefined || q.answer === null) return null;
  switch (q.type) {
    case 'ink': return null;
    case 'text': return typeof v === 'string' ? v.trim().toLowerCase() === String(q.answer).trim().toLowerCase() : false;
    case 'choice': return typeof v === 'string' && v === String(q.answer);
    case 'slider': case 'number': {
      const got = typeof v === 'number' ? v : typeof v === 'string' ? numberOf(v) : null;
      const want = typeof q.answer === 'number' ? q.answer : numberOf(q.answer);
      if (got === null || want === null) return false;
      const tol = q.tol ?? (q.type === 'slider' ? 0.02 * Math.max(1, Math.abs(want)) : 1e-6 * Math.max(1, Math.abs(want)));
      return Math.abs(got - want) <= tol + 1e-12;
    }
    case 'expr': return typeof v === 'string' && sameExpr(v, String(q.answer));
  }
  return null;
}
