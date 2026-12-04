// "Type a law": recognise a physics law in what was typed (in any of its rearranged forms), then write a page
// with sliders for every quantity, the law solved for the one asked about, a scene, a graph, a free-body
// diagram where forces matter, and a lab that tests the law with simulated measurements.
import { parseLatex } from './latex';
import { Node, N, S, mul, simplify, freeSyms, symTex, toCode, subst, compile } from './sym';
import { BUILTIN_NAMES } from '../lang/interp';
import { LAWS, type Law, type LawQ } from './laws';
import { parseUnit, unitFromTex, unitFor, dimName } from '../lang/units';

export interface LawMatch { law: Law; target: string; userTex: Map<string, string>; present: Set<string>; aliases: Map<string, string> }

// ---------------------------------------------------------------- names in the generated code
const RESERVED = new Set([...BUILTIN_NAMES, 't', 'for', 'in', 'if', 'else', 'true', 'false', 'head', 'eq', 'lawg', 'lawm', 'raw', 'data', 'fr', 'GR', 'LB', 'ys', 'gx0', 'gx1', 'gy0', 'gy1', 'lx1', 'ly1', 'ly0', 'sv', 'sm', 'sx', 'got', 'gotd', 'q1', 'q2']);
export const cn = (id: string) => { let c = id.replace(/[^A-Za-z0-9_]/g, '_'); if (/^[0-9]/.test(c)) c = 'v_' + c; if (RESERVED.has(c)) c += '_'; return c; };
const q = (s: string) => '"' + s.replace(/"/g, "''") + '"';
const nf = (v: number) => String(+(+v).toPrecision(6));

/** typed notation the parser would read differently: Δx, KE, ΣF, f′ … */
export function physPrep(latex: string): string {
  return latex
    .replace(/\\Delta\s*(\\[A-Za-z]+|[A-Za-z])(?![A-Za-z_])/g, (_m, v) => `\\Delta_{${v}}`)
    .replace(/(^|[^\\A-Za-z])(KE|E_\{?K\}?)(?![A-Za-z])/g, '$1E_{k}')
    .replace(/(^|[^\\A-Za-z])(GPE|PE)(?![A-Za-z])/g, '$1E_{p}')
    .replace(/(^|[^\\A-Za-z])EPE(?![A-Za-z])/g, '$1E_{el}')
    .replace(/\\(?:Sigma|sum)\s*\\?vec\s*\{?F\}?|\\(?:Sigma|sum)\s*F(?![A-Za-z_])/g, 'F_{net}')
    .replace(/\\mathcal\{E\}|\\text\{emf\}|(^|[^\\A-Za-z])emf(?![A-Za-z])/g, (m0, p1) => (p1 !== undefined ? p1 : '') + '\\varepsilon')
    .replace(/([A-Za-z])'(?!')/g, '$1_{o}')
    .replace(/(^|[^\\A-Za-z])e\s*\\sigma/g, '$1\\epsilon\\sigma')
    .replace(/\\varepsilon/g, '\\epsilon').replace(/\\vartheta/g, '\\theta').replace(/\\varphi/g, '\\phi').replace(/\\varrho/g, '\\rho');
}

const PARSED = new Map<string, Node>();
const parsed = (s: string) => { let n = PARSED.get(s); if (!n) { n = parseLatex(physPrep(s))[0]; PARSED.set(s, n); } return n; };
const sides = (n: Node): [Node, Node] => { if (n.k !== 'rel' || n.ops.length !== 1 || n.ops[0] !== '=') throw new Error('law form must be one equation'); return [n.terms[0], n.terms[1]]; };
/** the law solved for quantity id: [symbol, right-hand side] */
function solved(law: Law, id: string): Node | null {
  for (const f of [...law.forms, ...Object.values(law.solve)]) {
    const [L, R] = sides(parsed(f));
    if (L.k === 'sym' && L.n === id) return R;
  }
  return null;
}
const canOut = (law: Law) => { const [L] = sides(parsed(law.forms[0])); return (L as any).n as string; };
const Q = (law: Law, id: string) => law.q.find(x => x.id === id)!;
/** the value a quantity has when it isn't a slider: a constant, or what a left-out quantity stands for */
const val = (x: LawQ) => (x.fixed ? x.def : (x.omit ?? x.def)) * (x.k ?? 1);

// ---------------------------------------------------------------- recognition
/** user symbol → law quantity, by the quantity's aliases; null if a symbol has no place in this law */
function mapSymbols(law: Law, syms: string[]): Map<string, string> | null {
  const map = new Map<string, string>(); const used = new Set<string>();
  for (const s of syms) {
    const hit = law.q.find(x => !used.has(x.id) && (x.id === s || (x.alias ?? []).includes(s)));
    if (!hit) return null;
    map.set(s, hit.id); used.add(hit.id);
  }
  for (const x of law.q) if (!used.has(x.id) && !x.opt && !x.fixed) return null;
  return map;
}
/** random but repeatable numbers for checking */
function rng(seed: number) { let s = seed >>> 0; return () => { s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0; return ((s >>> 8) + 0.5) / 16777216; }; }

export function recognizeLaw(latex: string): LawMatch | null {
  let stmts: Node[];
  try { stmts = parseLatex(physPrep(latex)); } catch { return null; }
  if (stmts.length !== 1) return null;
  const st = stmts[0]; if (st.k !== 'rel' || st.ops.length !== 1 || st.ops[0] !== '=') return null;
  const syms = [...freeSyms(st)];
  if (syms.length < 2) return null;
  const [UL, UR] = sides(st);
  let uf: (...a: number[]) => number, ul: (...a: number[]) => number;
  try { uf = compile(simplify({ k: 'add', a: [UL, mul(N(-1), UR)] } as Node), syms); ul = compile(simplify({ k: 'add', a: [{ k: 'fn', f: 'abs', a: [UL] } as Node, { k: 'fn', f: 'abs', a: [UR] } as Node] } as Node), syms); } catch { return null; }
  for (const law of LAWS) {
    const map = mapSymbols(law, syms); if (!map) continue;
    const omitted = law.q.some(x => (x.opt || x.fixed) && ![...map.values()].includes(x.id));
    let ok = false;
    for (const form of law.forms) {
      const [L, R] = sides(parsed(form)); const out = (L as any).n as string;
      const ids = law.q.map(x => x.id).filter(id => id !== out);
      let f: (...a: number[]) => number; try { f = compile(R, ids); } catch { continue; }
      const r = rng(7 + law.id.length); let good = 0, bad = 0, tries = 0, flat = 0;
      while (good < 8 && tries < 48) {
        tries++;
        const vals: Record<string, number> = {};
        for (const id of ids) {
          const x = Q(law, id); const present = [...map.values()].includes(id);
          if (!present || x.fixed) { vals[id] = val(x); continue; }
          let v = x.min + (x.max - x.min) * (0.1 + 0.8 * r());
          if (x.neg && r() < 0.3) v = -v;
          vals[id] = v * (x.k ?? 1);
        }
        vals[out] = f(...ids.map(id => vals[id]));
        if (!isFinite(vals[out])) continue;
        const args = syms.map(s => vals[map.get(s)!]);
        const d = uf(...args), sc = ul(...args);
        if (!isFinite(d) || !isFinite(sc)) continue;
        if (sc < 1e-300) { flat++; continue; }
        const tol = omitted ? 1.2e-2 : 1e-7;
        // a rearrangement with arcsin or a square root matches on one branch only, so some misses are expected
        if (Math.abs(d) > tol * sc) { bad++; if (bad > 18) break; } else good++;
      }
      if (good >= 5 && bad <= 1.5 * good && flat < 3) { ok = true; break; }
      // a law solved for a quantity it holds twice (t in x = x₀ + v₀t + ½at²) picks one root: check instead that
      // the typed value always satisfies the law itself
      const lhsSym = UL.k === 'sym' ? (UL as any).n as string : null, lhsId = lhsSym ? map.get(lhsSym) : undefined;
      if (lhsSym && lhsId && lhsId !== out && !omitted) {
        const others = syms.filter(x => x !== lhsSym); let g: (...a: number[]) => number;
        try { g = compile(UR, others); } catch { continue; }
        let good2 = 0, bad2 = 0, tries2 = 0;
        while (good2 < 8 && tries2 < 80) {
          tries2++;
          const vals: Record<string, number> = {};
          for (const x of law.q) { let v = x.min + (x.max - x.min) * (0.1 + 0.8 * r()); if (x.neg && r() < 0.3) v = -v; vals[x.id] = x.fixed ? val(x) : v * (x.k ?? 1); }
          const typed = g(...others.map(x => vals[map.get(x)!])); if (!isFinite(typed)) continue;
          vals[lhsId] = typed;
          const lawOut = f(...ids.map(id => vals[id])); if (!isFinite(lawOut)) continue;
          const sc = Math.abs(lawOut) + Math.abs(vals[out]); if (sc < 1e-300) continue;
          if (Math.abs(lawOut - vals[out]) > 1e-7 * sc) bad2++; else good2++;
        }
        if (good2 >= 6 && bad2 === 0) { ok = true; break; }
      }
    }
    if (!ok) continue;
    // what was asked: a single quantity on the left, if the law can be solved for it
    const lhs = UL.k === 'sym' ? map.get(UL.n) : UR.k === 'sym' ? map.get(UR.n) : undefined;
    let target = lhs && !Q(law, lhs).fixed && solved(law, lhs) ? lhs : canOut(law);
    if (![...map.values()].includes(target)) target = canOut(law);
    const tex = symTex(st); const userTex = new Map<string, string>(); const aliases = new Map<string, string>();
    for (const [s, id] of map) { userTex.set(id, prettyTex(s, tex.get(s) ?? s)); if (s !== id) aliases.set(id, s); }
    return { law, target, userTex, present: new Set(map.values()), aliases };
  }
  return null;
}
/** Δ_{x} → Δx for display */
function prettyTex(sym: string, tex: string) {
  const m = /^\\Delta_\{(.+)\}$/.exec(tex); if (m) return '\\Delta ' + m[1];
  return tex;
}

// ---------------------------------------------------------------- the page
/** law TeX written with the law's own symbols, shown with the symbols that were typed */
function retex(law: Law, s: string, m: LawMatch) {
  let out = s;
  for (const [id, alias] of m.aliases) {
    const lawTex = Q(law, id).tex; const user = m.userTex.get(id) ?? alias;
    const esc = lawTex.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&');
    out = out.replace(new RegExp(`(?<![\\\\A-Za-z])${esc}(?![A-Za-z])`, 'g'), user.replace(/\$/g, '$$$$'));
  }
  return out;
}
/** the expression for quantity `id`, with `vary` replaced by (u_ * its unit factor), divided by id's unit factor, as code */
function fnCode(law: Law, id: string, vary: string): string {
  const R = id === canOut(law) ? sides(parsed(law.forms[0]))[1] : solved(law, id);
  if (!R) throw new Error(`law ${law.id} can't be solved for ${id}`);
  const kv = Q(law, vary).k ?? 1, ko = Q(law, id).k ?? 1;
  const e = subst(R, { [vary]: kv === 1 ? S('u_') : mul(S('u_'), N(kv)) });
  const c = toCode(e, cn);
  return ko === 1 ? c : `(${c}) / ${nf(ko)}`;
}
const unitOf = (x: LawQ) => x.unit;
const labelOf = (x: LawQ, m: LawMatch) => (m.userTex.get(x.id) ?? x.tex) + (x.unit ? `\\ (${x.unit})` : '');

export function lawPage(m: LawMatch, input: string): string {
  const { law, target } = m; const T = Q(law, target);
  const tx = (x: LawQ) => m.userTex.get(x.id) ?? x.tex;
  const L: string[] = []; const l = (s = '') => L.push(s); const sec = (s: string) => L.push('', '// ' + '-'.repeat(46) + ' ' + s);
  const inputTex = input.trim().replace(/^\$+|\$+$/g, '');
  l(`// ${law.name} — recognised from what you typed: drag the sliders and the scene, the graph and the lab all follow.`);
  l('// Auto-modelled from LaTeX by LaTeX Modeler — everything below is ordinary, editable code.');
  l('// input:    ' + input.replace(/\s+/g, ' ').trim());
  l(`// detected: physics law · ${law.name} (${law.topic}) · solved for ${target}`);
  l('page("A4", "paper")');
  l(`duration(${law.dur ?? 8})`); l();
  l(`tex(${q(`\\textbf{${law.name}}`)}, (105, 281), {size: 19})`);
  l(`tex(${q(inputTex)}, (105, 270), {size: 14, maxw: 172})`);
  l(`tex(${q(`\\text{${law.topic}} \\cdot \\text{solved for } ${tx(T)}`)}, (105, 261.5), {size: 8.5, color: "#7a828c"})`);
  l('line((20, 256), (190, 256), {width: 0.3})');
  sec('the quantities: drag the sliders (values in the units shown)');
  const fixedQ: LawQ[] = [];
  for (const x of law.q) {
    if (x.id === target) continue;
    const present = m.present.has(x.id);
    if (x.fixed || (!present && (x.opt))) { fixedQ.push(x); continue; }
    const k = x.k ?? 1;
    l(`${cn(x.id)} = slider(${q(x.id)}, ${nf(x.def)}, ${nf(x.min)}, ${nf(x.max)}, {label: ${q(labelOf(x, m))}${x.step ? `, step: ${nf(x.step)}` : ''}})${k !== 1 ? ' * ' + nf(k) : ''}`);
  }
  if (fixedQ.length) {
    l('// held fixed' + (fixedQ.some(x => x.fixed) ? ' (constants of nature, or quantities your equation left out)' : ' (your equation left these out)'));
    for (const x of fixedQ) l(`${cn(x.id)} = ${nf(val(x))}${x.fixed ? `      // ${x.name}` : ''}`);
  }
  sec(`the law, solved for ${tx(T)}`);
  const R = target === canOut(law) ? sides(parsed(law.forms[0]))[1] : solved(law, target)!;
  l(`${cn(target)} = ${toCode(R, cn)}`);
  l(`if isnan(${cn(target)}) { tex(${q(`\\text{no real value of } ${tx(T)} \\text{ fits these numbers: the page shows } ${tx(T)} = ${nf(T.def)} \\text{ instead}`)}, (105, 251.5), {size: 7.5, color: "#d64545"}) }`);
  l(`${cn(target)} = isnan(${cn(target)}) ? ${nf(T.def * (T.k ?? 1))} : ${cn(target)}`);
  sec('the scene');
  l('rect((15, 160), (85, 90), {stroke: "#d7dce3", width: 0.25})');
  for (const s of law.scene.trim().split('\n')) l(s.replace(/^\s{2,}/, ''));
  // graph: the target against one of the others
  const gx = law.graph && law.graph !== target ? Q(law, law.graph) : law.q.find(x => x.id !== target && !x.fixed && (m.present.has(x.id) || !x.opt))!;
  if (gx) {
    sec(`${tx(T)} against ${tx(gx)}, everything else held at the sliders`);
    l(`lawg(u_) = ${fnCode(law, target, gx.id)}`);
    l(`gx0 = ${nf(gx.min)}`); l(`gx1 = ${nf(gx.max)}`);
    l('ys = map(linspace(gx0, gx1, 60), u => lawg(u))');
    l('gy1 = max(map(ys, y => isnan(y) ? 0 : y))'); l('gy0 = min(0, min(map(ys, y => isnan(y) ? 0 : y)))');
    l('gy1 = gy1 > gy0 ? gy1 * 1.12 : gy0 + 1');
    l(`GR = frame2d((122, 174), (66, 66), (gx0, gx1), (gy0, gy1), {xlabel: ${q(tx(gx))}, ylabel: ${q(tx(T))}, labelSize: 7})`);
    l('fplot(GR, lawg)');
    l(`got = ${cn(target)} / ${nf(T.k ?? 1)}`);
    l(`sx = ${cn(gx.id)} / ${nf(gx.k ?? 1)}`);
    l('if !isnan(got) && got >= gy0 && got <= gy1 { dot(GR.map((sx, got)), {r: 1.1, color: "#d64545"}) }');
  }
  // free-body diagram
  if (law.fbd) {
    sec('free-body diagram');
    for (const s of law.fbd.trim().split('\n')) l(s.replace(/^\s{2,}/, ''));
  }
  // facts: every rearrangement, and the numbers right now
  sec('the law solved for each quantity, and the numbers right now');
  l('head(s, x, y) = tex("\\text{" + s + "}", (x, y), {size: 11.5, anchor: "w"})');
  // with a free-body diagram on the left, the two lists share the right; otherwise each gets a side
  const fx = law.fbd ? 88 : 20, rx = law.fbd ? 146 : 110, wmax = law.fbd ? 54 : 82;
  l(`eq(s, x, y) = tex(s, (x + 3, y), {size: 9.5, anchor: "w", maxw: ${wmax}})`);
  let y = 150;
  l(`head("Solve for any quantity", ${fx}, ${y})`); y -= 8;
  const forms = [law.forms[0], ...Object.entries(law.solve).filter(([id]) => !Q(law, id).fixed).map(([, s]) => s)];
  for (const f of forms.slice(0, 5)) { const tall = /\\frac|\\sqrt/.test(f); if (tall) y -= 1.2; l(`eq(${q(retex(law, f, m))}, ${fx}, ${nf(y)})`); y -= tall ? 9.5 : 7; }
  y = 150; l(`head("Right now", ${rx}, ${y})`); y -= 8;
  const shown = [T, ...law.q.filter(x => x.id !== target && !x.fixed && (m.present.has(x.id) || !x.opt))].slice(0, 5);
  const unitSp = (u: string) => (!u ? '' : /^\^/.test(u) ? u : '\\,' + u);
  for (const x of shown) { l(`eq(${q(tx(x) + ' = ')} + sci(${cn(x.id)} / ${nf(x.k ?? 1)}, 3) + ${q(unitSp(unitOf(x)))}, ${rx}, ${nf(y)})`); y -= 7; }
  if (law.note) { y -= 1; l(`tex(${q(`\\text{${law.note}}`)}, (${rx + 3}, ${nf(y)}), {size: 7.5, anchor: "w", color: "#6b7280", maxw: 42})`); }
  // the lab
  if (law.lab) {
    const lb = law.lab; const vq = Q(law, lb.vary), mq = Q(law, lb.meas);
    sec(`lab: ${lb.title}`);
    l(`head(${q('Lab: ' + lb.title)}, 20, 92)`);
    l(`lawm(u_) = ${fnCode(law, lb.meas, lb.vary)}`);
    l(`raw = filter(measure(lawm, ${lb.xs}, {dy: ${lb.dy}${lb.rel ? ', rel: ' + lb.rel : ''}, seed: 3}), p => !isnan(p.y))`);
    l(`data = filter(map(raw, p => (${lb.X.replace(/\bx\b/g, 'p.x')}, ${lb.Y.replace(/\by\b/g, 'p.y')}, 0, ${lb.dY.replace(/\by\b/g, 'p.y').replace(/\be\b/g, 'p[3]')})), p => !isnan(p.x) && !isnan(p.y) && !isnan(p[3]))`);
    l('if len(data) < 3 { tex("\\text{these settings give no sensible readings: move the sliders}", (22, 60), {size: 8, anchor: "w", color: "#d64545"}) }');
    l('if len(data) >= 3 {');
    const plainY = lb.Y.trim() === 'y';
    const cells = `[sci(p.x, 3), sci(p.y, 3)${plainY ? '' : `, sci(${lb.Y.replace(/\by\b/g, 'p.y')}, 3)`}]`;
    const heads = [q(tx(vq) + (vq.unit ? `\\ (${vq.unit})` : '')), q(tx(mq) + (mq.unit ? `\\ (${mq.unit})` : ''))].concat(plainY ? [] : [q(lb.yl)]);
    l(`table((22, 87), map(raw, p => ${cells}), {head: [${heads.join(', ')}], w: [${plainY ? '30, 30' : '22, 22, 24'}], h: 4.6, size: 7.5})`);
    l(`tex(${q(`\\text{each reading } \\pm\\, ${lb.dyTex}`)}, (22, 44), {size: 7, anchor: "w", color: "#6b7280"})`);
    l('lx1 = max(map(data, p => p.x)) * 1.12');
    l('ly0 = min(0, min(map(data, p => p.y - p[3])))');
    l('ly1 = max(map(data, p => p.y + p[3]))');
    l('ly1 = ly1 > ly0 ? ly1 * 1.15 : ly0 + 1');
    l(`LB = frame2d((114, 30), (70, 50), (0, lx1), (ly0, ly1), {xlabel: ${q(lb.xl)}, ylabel: ${q(lb.yl)}, labelSize: 7})`);
    l('fr = labplot(LB, data, {label: false})');
    l(`sm(s) = ${lb.from}`);
    l('sv = sm(fr.m)'); l('gotd = abs(sm(fr.mmax) - sm(fr.mmin)) / 2');
    const fq = Q(law, lb.find);
    l(`tex(${q(`\\text{gradient} = ${lb.slope} = `)} + pm(fr.m, fr.dm), (22, 37), {size: 8.5, anchor: "w"})`);
    l(`tex(${q(`\\Rightarrow\\; ${tx(fq)} = `)} + pm(sv / ${nf(fq.k ?? 1)}, gotd / ${nf(fq.k ?? 1)}, ${q(fq.unit)}), (22, 29), {size: 9.5, anchor: "w", color: "#1f6fd1"})`);
    l(`tex(${q(`\\text{(the page used } ${tx(fq)} = `)} + sci(${cn(fq.id)} / ${nf(fq.k ?? 1)}, 3) + ${q(`\\text{)}`)}, (100, 29), {size: 7.5, anchor: "e", color: "#6b7280"})`);
    l('}');
  }
  l();
  l('line((20, 21), (190, 21), {width: 0.2, color: "#b8bec6"})');
  l('tex("\\text{type a physics law into the model box to get a page like this} \\cdot \\text{every line of code can be changed}", (105, 16.5), {size: 7.5, color: "#9aa1aa"})');
  return L.join('\n') + '\n';
}

/** laws to try, grouped for the start screen */
export const LAW_CHIPS: { topic: string; label: string; tex: string }[] = LAWS.filter(x => x.chip).map(x => ({ topic: x.topic, label: x.chip!, tex: x.forms[0] }));

// ---------------------------------------------------------------- units
const DNONE = [0, 0, 0, 0, 0, 0, 0];
/** the dimension of an expression, given each symbol's; throws when a sum or a function's argument doesn't fit */
function dimsOf(n: Node, d: Map<string, number[]>): number[] {
  const eqD = (a: number[], b: number[]) => a.every((x, i) => Math.abs(x - b[i]) < 1e-9);
  switch (n.k) {
    case 'num': return DNONE;
    case 'sym': return d.get(n.n) ?? DNONE;
    case 'add': { const ds = n.a.map(x => dimsOf(x, d)); for (const x of ds) if (!eqD(x, ds[0])) throw new Error(`a sum of ${unitFor(ds[0])} and ${unitFor(x)}`); return ds[0]; }
    case 'mul': return n.a.map(x => dimsOf(x, d)).reduce((p, q) => p.map((v, i) => v + q[i]), DNONE);
    case 'pow': {
      const b = dimsOf(n.b, d), e = dimsOf(n.e, d); if (!eqD(e, DNONE)) throw new Error('a power with units');
      if (eqD(b, DNONE)) return DNONE;
      let ev: number; try { ev = compile(n.e, [])(); } catch { throw new Error('a power that depends on a quantity with units'); }
      return b.map(v => v * ev);
    }
    case 'fn': {
      if (n.f === 'abs') return dimsOf(n.a[0], d);
      for (const a of n.a) if (!eqD(dimsOf(a, d), DNONE)) throw new Error(`${n.f} of something with units (${unitFor(dimsOf(a, d))})`);
      return DNONE;
    }
    default: return DNONE;
  }
}
const lawDimMap = (law: Law) => new Map(law.q.map(x => { const u = parseUnit(unitFromTex(x.unit)); return [x.id, u ? u[1] : DNONE] as [string, number[]]; }));
/** problems with a law's units: every form and rearrangement must balance (used by the tests) */
export function lawUnitProblems(law: Law): string[] {
  const out: string[] = []; const d = lawDimMap(law);
  for (const x of law.q) if (x.unit && !parseUnit(unitFromTex(x.unit))) out.push(`${x.id}: unit "${x.unit}" not understood`);
  for (const f of [...law.forms, ...Object.values(law.solve)]) {
    try { const [L, R] = sides(parsed(f)); const a = dimsOf(L, d), b = dimsOf(R, d); if (!a.every((v, i) => Math.abs(v - b[i]) < 1e-9)) out.push(`${f}: ${unitFor(a)} on the left, ${unitFor(b)} on the right`); }
    catch (e: any) { out.push(`${f}: ${e.message}`); }
  }
  return out;
}
/** "T = 2\pi\sqrt{L/g}, L = 0.8\,\mathrm{m}": the given values after the law, in the law's slider units */
export function lawGivens(m: LawMatch, parts: string[]): { values: Map<string, number>; warnings: string[] } | null {
  const values = new Map<string, number>(), warnings: string[] = [];
  for (const part of parts) {
    const g = /^\s*(.+?)\s*=\s*(-?\d+(?:\.\d+)?)(?:\s*(?:\\times|\\cdot)\s*10\^\{?(-?\d+)\}?)?\s*(?:\\[,;: ]|~)?\s*(.*?)\s*$/.exec(part);
    if (!g) return null;
    let sym: Node; try { sym = parseLatex(physPrep(g[1]))[0]; } catch { return null; }
    if (sym.k !== 'sym') return null;
    const id = [...m.present].find(x => (m.aliases.get(x) ?? x) === (sym as any).n); if (!id) return null;
    const q = Q(m.law, id); const v = +g[2] * (g[3] ? 10 ** +g[3] : 1);
    if (id === m.target) { warnings.push(`${g[1]} is what the page works out, so the given value was left out`); continue; }
    const ut = g[4] ? unitFromTex(g[4]) : '';
    if (!ut) { values.set(id, v); continue; }
    const pu = parseUnit(ut); if (!pu) { warnings.push(`"${g[4]}" isn't a unit I know: ${g[1]} was left at its usual value`); continue; }
    const want = parseUnit(unitFromTex(q.unit)) ?? [1, DNONE];
    if (!pu[1].every((x, i) => Math.abs(x - want[1][i]) < 1e-9)) { warnings.push(`${g[1]} should be ${dimName(want[1])} (${unitFor(want[1])}), but ${g[2]} ${ut} is ${dimName(pu[1])}: it was left at its usual value`); continue; }
    values.set(id, v * pu[0] / (q.k ?? want[0]));
  }
  return { values, warnings };
}
/** set the sliders of a law page to the given values, widening a slider's range if a value lies outside it */
export function applyGivens(code: string, m: LawMatch, values: Map<string, number>): string {
  for (const [id, v] of values) {
    const name = cn(id);
    code = code.replace(new RegExp(`(\\b${name} = slider\\("${name}", )([^,]+), ([^,]+), ([^,]+),`), (_, pre, _d, lo, hi) => {
      const a = Math.min(+lo, v), b = Math.max(+hi, v);
      return `${pre}${+v.toPrecision(6)}, ${+a.toPrecision(6)}, ${+b.toPrecision(6)},`;
    });
  }
  return code;
}
