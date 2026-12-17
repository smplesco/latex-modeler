// Auto-model pages for complex functions w = f(z) (domain colouring, the modulus surface, the Riemann sphere and,
// for multivalued functions, the Riemann surface) and for complex numbers (an Argand diagram).
import { Node, freeSyms, simplify, toCode, toTex, prettyNum, MathError, subst, fn, S } from './sym';
import { ccompile, sheetCount, specialPoints, branchCombos, CFun, Special } from './complex';
import { Cpx, cabs, carg, csub, cadd, cmul, cdiv, cexp, cfinite } from '../lang/cpx';

export interface ComplexSpec { kind: 'cfun' | 'cvalue'; f: Node; name: string; lhsTex: string | null }
interface Result { ok: boolean; kind?: string; title?: string; detected?: string; code?: string; warnings: string[]; error?: string }

const ZV = new Set(['z', 'i', 'z_bar', 'z_overline']);
/** a complex function of z (f(z) = …, w = …, or a bare expression in z), or a constant with i in it; otherwise null */
export function complexSpec(main: Node[]): ComplexSpec | null {
  if (main.length !== 1) return null;
  const s = main[0];
  let L: Node | null = null, R = s;
  if (s.k === 'rel') {
    if (s.ops.length !== 1 || s.ops[0] !== '=') return null;
    [L, R] = s.terms;
  }
  const free = freeSyms(R);
  const usesZ = free.has('z') || free.has('z_bar') || free.has('z_overline');
  if (![...free].every(v => ZV.has(v))) return null;
  let name = 'f', lhsTex: string | null = null;
  if (L) {
    // f(z) = …  or  w = …
    if (L.k === 'mul' && L.a.length === 2 && L.a[0].k === 'sym' && L.a[1].k === 'sym' && L.a[1].n === 'z' && (L.a[1] as any).paren) { name = L.a[0].n; lhsTex = `${L.a[0].tex}(z)`; }
    else if (L.k === 'sym' && !ZV.has(L.n) && !['x', 'y'].includes(L.n)) { name = L.n; lhsTex = L.tex; }
    else return null;
  }
  if (usesZ) return { kind: 'cfun', f: R, name, lhsTex };
  if (free.has('i')) return { kind: 'cvalue', f: R, name, lhsTex };
  return null;
}

const BLUE = '#1f6fd1', RED = '#d64545', GRAY = '#7a828c', ORANGE = '#e08a1e', INK = '#2b3038';
const q = (s: string) => '"' + s.replace(/"/g, "''") + '"';
const nf = (v: number) => (!isFinite(v) ? (v > 0 ? 'inf' : v < 0 ? '-inf' : 'nan') : String(+(+v).toPrecision(6)));
const textEsc = (s: string) => s.replace(/([_%&#$])/g, '\\$1');
const T = (s: string) => `\\text{${textEsc(s)}}`;

/** a complex number as LaTeX, exact-looking where it can be (√2, π/3…) */
export function texC(z: Cpx): string {
  if (!cfinite(z)) return '\\infty';
  const part = (v: number) => { const s = prettyNum(v, false); return /^[\d.]+$|^\\frac|^\\sqrt|^\\pi|^e$/.test(s.replace(/^-/, '')) ? s : String(+v.toPrecision(4)); };
  const re = Math.abs(z.re) < 1e-9 ? 0 : z.re, im = Math.abs(z.im) < 1e-9 ? 0 : z.im;
  if (im === 0) return part(re);
  const a = Math.abs(im); let it = Math.abs(a - 1) < 1e-12 ? 'i' : `${part(a)}i`;
  if (/\\frac/.test(it)) it = `${part(a)}\\,i`;
  if (re === 0) return (im < 0 ? '-' : '') + it;
  return `${part(re)} ${im < 0 ? '-' : '+'} ${it}`;
}
/** group conjugate or opposite pairs as ±: [1, -1] → ±1, [i, -i] → ±i */
function texList(zs: Cpx[]): string[] {
  const used = new Set<number>(); const out: string[] = [];
  zs.forEach((z, k) => {
    if (used.has(k)) return; used.add(k);
    const j = zs.findIndex((w, jj) => !used.has(jj) && Math.abs(w.re + z.re) < 1e-9 && Math.abs(w.im + z.im) < 1e-9 && cabs(z) > 1e-9);
    if (j >= 0) { used.add(j); const t = texC(z.re < 0 || (z.re === 0 && z.im < 0) ? new Cpx(-z.re, -z.im) : z); out.push(/[+-]/.test(t.slice(1)) ? `\\pm(${t})` : `\\pm ${t}`); return; }
    out.push(texC(z));
  });
  return out;
}

/** the residue at p: (1/2πi) ∮ f dz around a small circle */
function residue(f: (z: Cpx) => Cpx, p: Cpx, r: number): Cpx {
  const n = 256; let re = 0, im = 0;
  for (let k = 0; k < n; k++) {
    const a = 2 * Math.PI * k / n; const e = new Cpx(Math.cos(a), Math.sin(a));
    const w = f(cadd(p, new Cpx(r * e.re, r * e.im)));
    const dz = new Cpx(-r * e.im, r * e.re);          // dz/da
    const t = cmul(w, dz); re += t.re; im += t.im;
  }
  // divide by 2πi and by n samples per 2π
  const v = cdiv(new Cpx(re * (2 * Math.PI / n), im * (2 * Math.PI / n)), new Cpx(0, 2 * Math.PI));
  return new Cpx(Math.abs(v.re) < 1e-7 ? 0 : +v.re.toPrecision(7), Math.abs(v.im) < 1e-7 ? 0 : +v.im.toPrecision(7));
}
/** f(z) as |z| → ∞: a finite limit, ∞, or nothing (no limit) */
function atInfinity(f: (z: Cpx) => Cpx): Cpx | 'inf' | null {
  const vals: Cpx[] = []; const R = 1e6;
  for (let k = 0; k < 8; k++) { const a = 2 * Math.PI * (k + 0.37) / 8; vals.push(f(new Cpx(R * Math.cos(a), R * Math.sin(a)))); }
  if (vals.every(w => !cfinite(w) || cabs(w) > 1e5)) return 'inf';
  if (!vals.every(cfinite)) return null;
  const w0 = vals[0];
  if (vals.every(w => cabs(csub(w, w0)) < 1e-3 * (1 + cabs(w0)))) {
    const s = (v: number) => (Math.abs(v - Math.round(v)) < 1e-4 ? Math.round(v) : +v.toPrecision(4));
    return new Cpx(s(w0.re), s(w0.im));
  }
  return null;
}
const ORD = ['', 'simple', 'double', 'triple'];
const ordName = (k: number) => ORD[k] ?? `order ${k}`;

export function complexPage(spec: ComplexSpec, input: string, inputTex: string, warnings: string[]): Result {
  // \bar z → conj(z): the page code and the compiler both use conj
  const f0 = subst(spec.f, { z_bar: fn('conj', S('z')), z_overline: fn('conj', S('z')) });
  return spec.kind === 'cvalue' ? valuePage(f0, spec, input, inputTex, warnings) : functionPage(f0, spec, input, inputTex, warnings);
}

function head(input: string, inputTex: string, title: string, detected: string) {
  const L: string[] = [];
  L.push('// Auto-modelled from LaTeX by LaTeX Modeler — everything below is ordinary, editable code.');
  L.push('// input:    ' + input.replace(/\s+/g, ' ').trim());
  L.push('// detected: ' + detected);
  L.push('page("A4", "paper")', 'duration(6)', '');
  L.push(`tex(${q(`\\textbf{${textEsc(title)}}`)}, (105, 281), {size: 19})`);
  L.push(`tex(${q(inputTex)}, (105, 270), {size: 14, maxw: 172})`);
  L.push(`tex(${q(T(detected))}, (105, 261.5), {size: 8.5, color: "${GRAY}"})`);
  L.push('line((20, 256), (190, 256), {width: 0.3})');
  return L;
}
const footer = ['', 'line((20, 21), (190, 21), {width: 0.2, color: "#b8bec6"})',
  'tex("\\text{generated by LaTeX Modeler auto-model — edit any line of code to change the page}", (105, 16.5), {size: 7.5, color: "#9aa1aa"})'];

const zName = (n: string) => (n === 'z' ? 'z' : n === 'i' ? 'i' : n.replace(/[^A-Za-z0-9_]/g, '_'));

function functionPage(fn0: Node, spec: ComplexSpec, input: string, inputTex: string, warnings: string[]): Result {
  const f = simplify(fn0);
  let cf: CFun;
  try { cf = ccompile(f); } catch (e: any) { return { ok: false, warnings, error: e instanceof MathError ? e.message : String(e.message) }; }
  const F = (z: Cpx) => cf.f(z);
  let sheets = 1;
  try { sheets = sheetCount(cf); } catch (e: any) { warnings.push(e.message); }
  const multi = sheets > 1;
  // a window that shows the zeros, poles and branch points
  const wide = specialPoints(cf, [-6.3, 6.1, -6.2, 6.4]);
  const far = wide.reduce((m, p) => Math.max(m, cabs(p.z)), 0);
  const L = [2, 2.5, 3, 4, 5, 6, 8].find(v => v >= 1.3 * far) ?? 8;
  const box = [-L, L, -L, L];
  const sp: Special[] = specialPoints(cf, box).filter(p => Math.abs(p.z.re) <= L && Math.abs(p.z.im) <= L);
  const zeros = sp.filter(p => p.kind === 'zero'), poles = sp.filter(p => p.kind === 'pole'), bps = sp.filter(p => p.kind === 'branch');
  // heights for the modulus surface: most of the values, not the poles
  const mods: number[] = [];
  for (let j = 0; j <= 40; j++) for (let k = 0; k <= 40; k++) { const w = F(new Cpx(-L + 2 * L * k / 40, -L + 2 * L * j / 40)); if (cfinite(w)) mods.push(cabs(w)); }
  mods.sort((a, b) => a - b);
  const pct = (p: number) => mods.length ? mods[Math.min(mods.length - 1, Math.floor(p * mods.length))] : 1;
  let zTop = Math.max(1, Math.min(pct(0.9) * 1.3, Math.max(4, pct(0.5) * 4)));
  zTop = +(zTop > 10 ? Math.ceil(zTop / 5) * 5 : Math.ceil(zTop * 2) / 2).toPrecision(3);
  const inf = atInfinity(F);

  const C: string[] = [];
  const title = multi ? 'Multivalued complex function' : 'Complex function';
  const detected = multi
    ? `complex function of z with ${sheets} sheets: domain colouring, modulus surface, Riemann sphere and Riemann surface`
    : 'complex function of z: domain colouring, modulus surface and Riemann sphere';
  C.push(...head(input, inputTex, title, detected));
  const fname = spec.name === 'z' || spec.name === 'i' ? 'f' : zName(spec.name);
  const fn = fname === 'z' ? 'f' : fname;
  const lhs = spec.lhsTex ?? (spec.name === 'f' ? 'f(z)' : 'w');
  C.push('', '// ---------------------------------------------- the function (z is a complex number; i is built in)');
  C.push(`${fn}(z) = ${toCode(f, zName)}`);
  C.push(`L = ${nf(L)}`);
  C.push('', '// ---------------------------------------------- domain colouring: the colour is the phase of f(z), dark at zeros, white at poles');
  C.push(`D = frame2d((22, 174), (68, 68), (-L, L), (-L, L), {equal: true, grid: false, xlabel: "\\mathrm{Re}\\,z", ylabel: "\\mathrm{Im}\\,z", labelSize: 6.5})`);
  C.push(`domaincolor(D, ${fn}, {n: 180})`);
  C.push(`tex(${q(T(multi ? 'domain colouring (principal branch)' : 'domain colouring'))}, (57, 161), {size: 8, color: "${INK}"})`);
  const mark = (fr: string, p: Special, sphere: boolean) => {
    const at = sphere ? `${fr}.map(stereo(complex(${nf(p.z.re)}, ${nf(p.z.im)})) * 1.02)` : `${fr}.map((${nf(p.z.re)}, ${nf(p.z.im)}))`;
    const col = p.kind === 'zero' ? '#111111' : p.kind === 'pole' ? '#ffffff' : ORANGE;
    C.push(`dot(${at}, {r: ${sphere ? 0.9 : 1.05}, color: "${p.kind === 'pole' ? '#111111' : col}"})`);
    if (p.kind === 'pole') C.push(`dot(${at}, {r: ${sphere ? 0.6 : 0.7}, color: "#ffffff"})`);
  };
  const labelled = sp.slice(0, 12);
  if (labelled.length) {
    C.push('// zeros (black), poles (white) and branch points (orange)');
    for (const p of labelled) {
      mark('D', p, false);
      const lab = p.kind === 'branch' ? '\\text{branch}' : p.kind === 'zero' ? (p.order > 1 ? `\\text{zero}^{${p.order}}` : '\\text{zero}') : (p.order > 1 ? `\\text{pole}^{${p.order}}` : '\\text{pole}');
      C.push(`tex(${q(lab)}, D.map((${nf(p.z.re)}, ${nf(p.z.im)})) + (0, 2.6), {size: 6, anchor: "s", color: "${INK}"})`);
    }
  }
  C.push('', '// ---------------------------------------------- modulus surface: height |f(z)|, coloured by the phase (orbit it)');
  C.push(`M = frame3d((160, 207), 60, (-L, L), (-L, L), (0, ${nf(zTop)}), {labels: ["\\mathrm{Re}\\,z", "\\mathrm{Im}\\,z", "|${fn}|"], labelSize: 6})`);
  C.push(`csurf(M, ${fn}, {n: 100})`);
  C.push(`tex(${q(T('modulus surface |' + fn + '(z)|'))}, (157, 161), {size: 8, color: "${INK}"})`);

  C.push('', '// ---------------------------------------------- the Riemann sphere: the plane wrapped round a ball, 0 at the bottom and ∞ at the top');
  C.push(`Sph = frame3d((${multi ? 58 : 60}, 112), 62, (-1.15, 1.15), (-1.15, 1.15), (-1.15, 1.15), {style: "none", equal: true})`);
  C.push(`riemannsphere(Sph, ${fn}, {n: 72})`);
  C.push(`tex("0", Sph.map((0, 0, -1.28)), {size: 8, face: "viewer"})`);
  C.push(`tex("\\infty", Sph.map((0, 0, 1.3)), {size: 9, face: "viewer"})`);
  C.push(`tex("1", Sph.map((1.25, 0, 0)), {size: 7, face: "viewer", color: "${GRAY}"})`);
  for (const p of labelled) mark('Sph', p, true);
  C.push(`tex(${q(T('Riemann sphere'))}, (${multi ? 58 : 60}, 74), {size: 8, color: "${INK}"})`);

  if (multi) {
    const src = toTex(f);
    // heights over every sheet, for the frame
    const combos = branchCombos(cf); const hs: number[] = [];
    const logLike = cf.branches.some(b => b.count !== 2 && b.count !== 3 && b.count < 13 && /\((ln|log10|log2|atan|asin|acos) /.test(b.key)) || /\((ln|log10|log2|atan|asin|acos) /.test(cf.branches.map(b => b.key).join(' '));
    const H = (w: Cpx) => (logLike ? w.im : w.re);
    const Rr = L * 0.8;
    for (let j = 1; j <= 12; j++) for (let k = 0; k < 24; k++) {
      const z = new Cpx(Rr * j / 12 * Math.cos(2 * Math.PI * k / 24 + 0.1), Rr * j / 12 * Math.sin(2 * Math.PI * k / 24 + 0.1));
      for (const c of combos) { const w = cf.f(z, c); if (cfinite(w)) hs.push(H(w)); }
    }
    hs.sort((a, b) => a - b);
    let h0 = hs.length ? hs[Math.floor(hs.length * 0.02)] : -2, h1 = hs.length ? hs[Math.ceil(hs.length * 0.98) - 1] : 2;
    if (!(h1 - h0 > 1e-6)) { h0 -= 1; h1 += 1; }
    const pad = (h1 - h0) * 0.06; h0 = +(h0 - pad).toPrecision(3); h1 = +(h1 + pad).toPrecision(3);
    C.push('', `// ---------------------------------------------- the Riemann surface: all ${sheets} sheets of w, height ${logLike ? 'Im' : 'Re'} w, joined where they continue each other`);
    C.push(`RS = frame3d((160, 117), 60, (-L, L), (-L, L), (${nf(h0)}, ${nf(h1)}), {labels: ["\\mathrm{Re}\\,z", "\\mathrm{Im}\\,z", "\\mathrm{${logLike ? 'Im' : 'Re'}}\\,w"], labelSize: 6})`);
    C.push(`riemannsurf(RS, ${q(src)}, {r: ${nf(Rr)}, n: 40})`);
    C.push(`tex(${q(T(`Riemann surface: ${sheets} sheets`))}, (157, 74), {size: 8, color: "${INK}"})`);
  }

  C.push('', '// ---------------------------------------------- a point z goes round a circle; follow it on every picture (press play)');
  C.push(`zt = polar(0.55 * L, 2 * pi * t / 6 + 0.3)`);
  C.push(`wt = ${fn}(zt)`);
  C.push(`dot(D.map((re(zt), im(zt))), {r: 1.1, color: "${BLUE}"})`);
  C.push(`dot(Sph.map(stereo(zt) * 1.02), {r: 1, color: "${BLUE}"})`);
  C.push(`if isnan(wt) == 0 && abs(wt) <= ${nf(zTop)} { dot(M.map((re(zt), im(zt), abs(wt))), {r: 1, color: "${BLUE}"}) }`);
  C.push(`tex("z = " + fmt(zt, 2) + ",\\quad ${fn}(z) = " + fmt(wt, 2), (57, 156), {size: 7.5, color: "${BLUE}"})`);

  // ---- facts
  const left: { head: string; eqs: string[] }[] = [], right: { head: string; eqs: string[] }[] = [];
  const ordGroups = (ps: Special[]) => {
    const by = new Map<number, Cpx[]>(); for (const p of ps) { if (!by.has(p.order)) by.set(p.order, []); by.get(p.order)!.push(p.z); }
    return [...by.entries()].map(([o, zs]) => `z = ${texList(zs).join(',\\; ')}\\;\\; ${T(ordName(o))}`);
  };
  left.push({ head: 'Zeros', eqs: zeros.length ? ordGroups(zeros) : [T(`none with |Re z|, |Im z| ≤ ${L}`)] });
  if (!multi) {
    const pl = poles.slice(0, poles.length > 4 ? 3 : 4).map(p => {
      const r = residue(F, p.z, 1e-3 * L);
      return `z = ${texC(p.z)}\\;\\; ${T(ordName(p.order))},\\; \\operatorname{Res} = ${texC(r)}`;
    });
    if (poles.length > 4) pl.push(`${T('and')}\\; ${poles.length - 3}\\; ${T('more in view')}`);
    left.push({ head: 'Poles', eqs: poles.length ? pl : [T(`none with |Re z|, |Im z| ≤ ${L}`)] });
  } else {
    left.push({ head: 'Branch points', eqs: bps.length ? [`z = ${texList(bps.map(p => p.z)).join(',\\; ')}`] : [T('none in view')] });
    if (poles.length) left.push({ head: 'Poles', eqs: ordGroups(poles) });
  }
  if (inf === 'inf') right.push({ head: 'At infinity', eqs: [`${lhs.replace(/\(z\)$/, '(z)')} \\to \\infty\\;\\; ${T('as')}\\; z \\to \\infty`] });
  else if (inf) right.push({ head: 'At infinity', eqs: [`${lhs} \\to ${texC(inf)}\\;\\; ${T('as')}\\; z \\to \\infty`] });
  if (multi) {
    const endless = cf.branches.some(b => /^\((ln|log10|log2|asin|acos|atan) /.test(b.key)) || cf.branches.some(b => b.count > 12);
    right.push({ head: 'Sheets', eqs: [endless ? `${T('infinitely many;')}\\; ${sheets}\\; ${T('are drawn')}` : `${sheets}\\; ${T('values of w for each z')}`, T('the colouring jumps along the branch cut')] });
  }
  right.push({ head: 'Reading the colours', eqs: [`${T('red: ')}\\arg = 0,\\; ${T('green: ')}\\tfrac{2\\pi}{3},\\; ${T('blue: ')}{-\\tfrac{2\\pi}{3}}`, T('bands: |f| doubles from one to the next')] });

  C.push('', '// ---------------------------------------------- analysis (computed when the page was generated)');
  C.push('head(s, x, y) = tex("\\text{" + s + "}", (x, y), {size: 11, anchor: "w"})');
  C.push('eq(s, x, y) = tex(s, (x + 3, y), {size: 9, anchor: "w", maxw: 82})');
  const col = (facts: typeof left, x: number, y0: number) => {
    let y = y0;
    for (const fct of facts) {
      if (y < 34) break;
      C.push(`head(${q(textEsc(fct.head))}, ${x}, ${nf(y)})`); y -= 6.5;
      for (const e of fct.eqs) { if (y < 26) break; const tall = /\\frac|\\sqrt/.test(e); if (tall) y -= 1; C.push(`eq(${q(e)}, ${x}, ${nf(y)})`); y -= tall ? 8 : 6.2; }
      y -= 2;
    }
  };
  if (multi) { col(left, 20, 66); col(right, 110, 66); }
  else { col(left, 108, 140); col(right, 20, 66); }
  if (!multi) {
    // the colour key: what each colour means, as the domain colouring of w itself
    C.push('', '// colour key: the domain colouring of w itself');
    C.push('K = frame2d((150, 28), (34, 34), (-2, 2), (-2, 2), {equal: true, grid: false, axes: false})');
    C.push('domaincolor(K, (w) => w, {n: 80})');
    C.push(`tex("\\text{colour of } w", (167, 66), {size: 7, color: "${INK}"})`);
    C.push(`tex("0", K.map((0, 0)), {size: 6, color: "#ffffff"})`);
    C.push(`tex("1", K.map((1, 0)), {size: 6})`);
    C.push(`tex("i", K.map((0, 1)), {size: 6})`);
    C.push(`tex("-1", K.map((-1, 0)), {size: 6})`);
    C.push(`tex("-i", K.map((0, -1)), {size: 6})`);
  }
  C.push(...footer);
  void RED; void carg; void cexp;
  return { ok: true, kind: 'complex', title, detected, code: C.join('\n') + '\n', warnings };
}

function valuePage(v0: Node, spec: ComplexSpec, input: string, inputTex: string, warnings: string[]): Result {
  const v = simplify(v0);
  let w: Cpx;
  try { w = ccompile(v).f(new Cpx(0, 0)); } catch (e: any) { return { ok: false, warnings, error: e instanceof MathError ? e.message : String(e.message) }; }
  if (!cfinite(w)) return { ok: false, warnings, error: 'this complex number is undefined (a division by zero?)' };
  const s = (x: number) => (Math.abs(x - Math.round(x)) < 1e-10 ? Math.round(x) : x);
  w = new Cpx(s(w.re), s(w.im));
  const r = cabs(w), th = carg(w);
  const R = Math.max(1, r) * 1.35;
  const nice = [1.5, 2, 3, 4, 5, 6, 8, 10, 15, 20, 30, 50, 100].find(x => x >= R) ?? Math.ceil(R);
  const title = 'Complex number';
  const detected = 'complex number, on the Argand diagram';
  const C = head(input, inputTex, title, detected);
  const name = spec.lhsTex ? spec.name.replace(/[^A-Za-z0-9_]/g, '_') : 'w';
  const nm = name === 'i' || name === 'z' ? 'w' : name;
  C.push('', '// ---------------------------------------------- the number (i is built in)');
  C.push(`${nm} = ${toCode(v, zName)}`);
  C.push('', '// ---------------------------------------------- Argand diagram');
  C.push(`A = frame2d((35, 120), (130, 120), (${nf(-nice)}, ${nf(nice)}), (${nf(-nice)}, ${nf(nice)}), {equal: true, xlabel: "\\mathrm{Re}", ylabel: "\\mathrm{Im}"})`);
  C.push(`circle(A.map((0, 0)), ${nf(r)} * A.size.x / ${nf(2 * nice)}, {color: "#c3cad3", dash: 0.8, width: 0.2})`);
  C.push(`arrow(A.map((0, 0)), A.map((re(${nm}), im(${nm}))), {color: "${BLUE}", width: 0.45})`);
  C.push(`line(A.map((re(${nm}), 0)), A.map((re(${nm}), im(${nm}))), {dash: 0.7, width: 0.22, color: "${GRAY}"})`);
  C.push(`line(A.map((0, im(${nm}))), A.map((re(${nm}), im(${nm}))), {dash: 0.7, width: 0.22, color: "${GRAY}"})`);
  C.push(`dot(A.map((re(${nm}), im(${nm}))), {r: 1.3, color: "${BLUE}"})`);
  C.push(`tex(fmt(${nm}, 3), A.map((re(${nm}), im(${nm}))) + (${w.re >= 0 ? 3 : -3}, ${w.im >= 0 ? 3 : -3}), {size: 10, anchor: "${w.im >= 0 ? 's' : 'n'}${w.re >= 0 ? 'w' : 'e'}", color: "${BLUE}"})`);
  if (r > 1e-9) {
    C.push('// the argument: the angle from the positive real axis, swept as the timeline plays');
    C.push(`sw = arg(${nm}) * min(1, t / 3)`);
    C.push(`curve((s) => A.map((0.3 * ${nf(nice)} * cos(s * sw), 0.3 * ${nf(nice)} * sin(s * sw))), 0, 1, {color: "${ORANGE}", width: 0.35})`);
    C.push(`tex("\\theta", A.map((0.4 * ${nf(nice)} * cos(sw / 2), 0.4 * ${nf(nice)} * sin(sw / 2))), {size: 9, color: "${ORANGE}"})`);
  }
  const facts: string[] = [
    `${T('value')}\\quad {${texC(w)}}`,
    `${T('real part')}\\quad \\mathrm{Re} = ${texC(new Cpx(w.re, 0))},\\quad ${T('imaginary part')}\\quad \\mathrm{Im} = ${texC(new Cpx(w.im, 0))}`,
    `${T('modulus')}\\quad |${nm === 'w' ? 'w' : nm}| = ${prettyNum(r)}`,
  ];
  if (r > 1e-9) {
    facts.push(`${T('argument')}\\quad \\theta = ${prettyNum(th)}${/\\pi/.test(prettyNum(th)) ? '' : `\\;\\text{rad}`} = ${+(th * 180 / Math.PI).toFixed(2)}^\\circ`);
    facts.push(`${T('polar form')}\\quad ${Math.abs(r - 1) < 1e-12 ? '' : prettyNum(r).replace(/^\\approx /, '') + '\\,'} e^{${prettyNum(th).replace(/^\\approx /, '')}\\, i}`);
    facts.push(`${T('conjugate')}\\quad \\bar{${nm}} = ${texC(new Cpx(w.re, -w.im))}`);
  }
  C.push('', '// ---------------------------------------------- facts (computed when the page was generated)');
  let y = 100;
  for (const f of facts) { C.push(`tex(${q(f)}, (30, ${nf(y)}), {size: 10.5, anchor: "w", maxw: 150})`); y -= 10; }
  C.push(...footer);
  void cmul;
  return { ok: true, kind: 'cvalue', title, detected, code: C.join('\n') + '\n', warnings };
}
