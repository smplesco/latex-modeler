// The numbers written in a page's code, where they sit, and how to rewrite one in place.
// Drag-to-edit uses this: it nudges each number that could have made a mark, sees which ones move it,
// and then writes new values back into the code without touching anything else on the line.
import { lex, Parser, type Tok } from './parser';

/** one number literal in the source */
export interface Lit {
  /** the text from..to is what gets rewritten (it can include a unary minus, or the + / - before the number) */
  from: number; to: number;
  /** the number as it acts in place: -2 for "(-2, 3)" and also -3 for "a - 3" (read as a + (-3)) */
  value: number;
  line: number;
  /** plain: write the value as is ("-2" is fine here); op: the text starts with a binary + or -, which carries
   *  the sign ("a - 3" is the value -3); wrap: a negative value needs brackets ("x^(-2)") */
  mode: 'plain' | 'op' | 'wrap';
  op?: '+' | '-';
  /** the opening bracket the number sits directly inside, so "(1, 2, 3)" can be moved as one point */
  group: number;
  /** the source text of the number itself (for status messages) */
  text: string;
}

const PLAIN_AFTER = new Set(['(', ',', '=', '[', '{', ':', '=>', '?', '==', '!=', '<', '>', '<=', '>=', '&&', '||', ';']);
const CLOSERS = new Set([')', ']', '}']);

/** every number literal in the source, in order */
export function numLiterals(src: string): Lit[] {
  let toks: Tok[];
  try { toks = lex(src); } catch { return []; }
  const out: Lit[] = [];
  const opens: number[] = [];
  for (let k = 0; k < toks.length; k++) {
    const tk = toks[k];
    if (tk.type === 'op' && (tk.value === '(' || tk.value === '[' || tk.value === '{')) { opens.push(tk.at!); continue; }
    if (tk.type === 'op' && CLOSERS.has(tk.value)) { opens.pop(); continue; }
    if (tk.type !== 'num' || tk.end === undefined) continue;
    const group = opens.length ? opens[opens.length - 1] : -1;
    const text = src.slice(tk.at!, tk.end);
    const p1 = toks[k - 1], p2 = toks[k - 2];
    const isOp = (t: Tok | undefined, v: string) => !!t && t.type === 'op' && t.value === v;
    const unaryCtx = (t: Tok | undefined) => !t || t.type === 'nl' || t.type === 'kw' || (t.type === 'op' && !CLOSERS.has(t.value));
    if (isOp(p1, '-') && unaryCtx(p2)) {
      // "-2" written as a negative number: rewrite the minus too
      out.push({ from: p1.at!, to: tk.end, value: -tk.value, line: tk.line, mode: 'plain', group, text: src.slice(p1.at!, tk.end) });
    } else if ((isOp(p1, '+') || isOp(p1, '-')) && !unaryCtx(p2)) {
      out.push({ from: p1.at!, to: tk.end, value: p1.value === '-' ? -tk.value : tk.value, line: tk.line, mode: 'op', op: p1.value, group, text });
    } else {
      const plain = !p1 || p1.type === 'nl' || p1.type === 'kw' || (p1.type === 'op' && PLAIN_AFTER.has(p1.value));
      out.push({ from: tk.at!, to: tk.end, value: tk.value, line: tk.line, mode: plain ? 'plain' : 'wrap', group, text });
    }
  }
  return out;
}

/** a number as code: at most `dec` decimals, no trailing zeros, no "-0" */
export function fmtNum(v: number, dec = 6): string {
  if (!isFinite(v)) return '0';
  const d = Math.max(0, Math.min(10, Math.round(dec)));
  let s = Math.abs(v) >= 1e15 ? String(v) : v.toFixed(d);
  if (s.includes('.') && !/e/i.test(s)) s = s.replace(/0+$/, '').replace(/\.$/, '');
  if (/^-0(\.0*)?$/.test(s)) s = '0';
  return s;
}

/** the text that replaces lit.from..lit.to for a new value (keeps the spaces after a binary + or -) */
export function litText(lit: Lit, v: number, dec = 6, orig = ''): string {
  const s = fmtNum(v, dec);
  const neg = s.startsWith('-');
  if (lit.mode === 'plain') return s;
  if (lit.mode === 'op') {
    const ws = /^[+-](\s*)/.exec(orig)?.[1] ?? ' ';
    return (neg ? '-' : '+') + ws + (neg ? s.slice(1) : s);
  }
  return neg ? `(${s})` : s;
}

/** write new values into several literals at once; returns the new source and the literals as they read there now */
export function writeLits(src: string, lits: Lit[], values: number[], dec: number | number[] = 6): { src: string; lits: Lit[] } {
  const idx = lits.map((_, i) => i).sort((a, b) => lits[b].from - lits[a].from);
  const texts: string[] = [];
  let out = src;
  for (const i of idx) {
    const l = lits[i];
    texts[i] = litText(l, values[i], Array.isArray(dec) ? dec[i] : dec, src.slice(l.from, l.to));
    out = out.slice(0, l.from) + texts[i] + out.slice(l.to);
  }
  const all = numLiterals(out);
  const next = lits.map((l, i) => {
    let from = l.from;
    for (let j = 0; j < lits.length; j++) if (lits[j].from < l.from) from += texts[j].length - (lits[j].to - lits[j].from);
    // "x^2" written as "x^(-1)": the number now starts just inside the bracket
    return all.find(x => x.from >= from && x.from <= from + 1 && x.to <= from + texts[i].length) ?? { ...l, from, to: from + texts[i].length, value: values[i] };
  });
  return { src: out, lits: next };
}

/** where a literal sits now, re-read from the source (null if it's gone) */
export function litAt(src: string, from: number): Lit | null { return numLiterals(src).find(l => l.from === from) ?? null; }

/** statement line ranges per name: where each variable and function is defined (at any depth) */
function definitions(src: string): Map<string, [number, number][]> {
  const defs = new Map<string, [number, number][]>();
  let ast: any;
  try { ast = new Parser(lex(src)).program(); } catch { return defs; }
  const lastLine = (n: any): number => {
    let m = typeof n?.line === 'number' ? n.line : 0;
    if (n && typeof n === 'object') for (const k in n) {
      const v = n[k];
      if (Array.isArray(v)) { for (const x of v) if (x && typeof x === 'object') m = Math.max(m, lastLine(Array.isArray(x) ? { a: x } : x)); }
      else if (v && typeof v === 'object' && k !== 'env') m = Math.max(m, lastLine(v));
    }
    return m;
  };
  const walk = (n: any) => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) { n.forEach(walk); return; }
    if ((n.type === 'Assign' || n.type === 'FnDef') && typeof n.name === 'string') {
      const r: [number, number] = [n.line, Math.max(n.line, lastLine(n))];
      (defs.get(n.name) ?? defs.set(n.name, []).get(n.name)!).push(r);
    }
    for (const k in n) if (k !== 'line' && k !== 'type') walk(n[k]);
  };
  walk(ast);
  return defs;
}

/** The literals that could have made a mark drawn from `lines`: the numbers on those lines, then the numbers in the
 *  definitions of every name used there, and so on, up to `maxDepth` steps away. Nearest first. */
export function relatedLiterals(src: string, lines: number[], maxDepth = 3): { lit: Lit; depth: number }[] {
  let toks: Tok[];
  try { toks = lex(src); } catch { return []; }
  const defs = definitions(src);
  const idsOn = new Map<number, Set<string>>();
  for (const t of toks) if (t.type === 'id') (idsOn.get(t.line) ?? idsOn.set(t.line, new Set()).get(t.line)!).add(t.value);
  const depthOf = new Map<number, number>();
  let frontier = [...new Set(lines.filter(l => l > 0))];
  frontier.forEach(l => depthOf.set(l, 0));
  for (let d = 1; d <= maxDepth && frontier.length; d++) {
    const nextF: number[] = [];
    for (const l of frontier) for (const id of idsOn.get(l) ?? []) for (const [a, b] of defs.get(id) ?? []) for (let x = a; x <= b; x++)
      if (!depthOf.has(x)) { depthOf.set(x, d); nextF.push(x); }
    frontier = nextF;
  }
  const out: { lit: Lit; depth: number }[] = [];
  for (const lit of numLiterals(src)) { const d = depthOf.get(lit.line); if (d !== undefined) out.push({ lit, depth: d }); }
  return out.sort((a, b) => a.depth - b.depth || a.lit.from - b.lit.from);
}
