// npm test — runs the auto-modeller over a corpus of LaTeX inputs and executes every generated page.
import { autoModel, MODEL_EXAMPLES } from '../src/model/generate';
import { antiderivative } from '../src/model/antideriv';
import { parseLatex } from '../src/model/latex';
import { compile, tryDiff, freeSyms } from '../src/model/sym';
import { runProgram, BUILTIN_NAMES } from '../src/lang/interp';
import { readFileSync, readdirSync } from 'node:fs';
import { joinInk, splitInk } from '../src/inkfile';
import { importTikZ } from '../src/import/tikz';
import { runHandTests } from './hand';
import { LAWS } from '../src/model/laws';
import { recognizeLaw, lawPage } from '../src/model/lawpage';

const EXTRA = [
  'y = x^2', 'y = \\tan x', 'y = \\ln x', 'y = \\sqrt{x}', 'y = e^x', 'y = \\frac{1}{x}', 'y = |x - 1| + |x + 1|', 'y = \\lfloor x \\rfloor',
  'f(x) = \\frac{x^2 - 1}{x^2 + 1}', 'y = \\sin^2 x + \\cos 2x', 'y = 2^{-x} \\cos(3x)', 'y = \\arctan x', 'y = x!',
  'z = x^2 + y^2', 'z = \\sin x \\cos y', 'f(x, y) = \\frac{xy}{x^2 + y^2 + 1}', 'z = \\ln(x^2 + y^2)',
  'x^2 - y^2 = 1', 'y^2 = x^3 - x', 'x^2 + xy + y^2 = 3', 'x^4 + y^4 = 1', '\\sin x = \\cos y', 'xy = 1',
  'x^2 + y^2 + z^2 = 4', 'z = x^2 + y^2', 'x^2 + y^2 = z^2', 'x^2 + y^2 = 1', 'x^4 + y^4 + z^4 = 1',
  'r = \\theta', 'r = 2\\sin\\theta', 'r^2 = \\cos 2\\theta', 'r = e^{0.1\\theta}',
  'x = \\cos 3t, \\; y = \\sin 2t', '\\gamma(s) = (s, s^2, s^3)', '(\\cos t, \\sin t)', 'x = t^2, y = t^3',
  '\\mathbf{r}(u, v) = (u \\cos v, u \\sin v, u)', '\\mathbf{r}(u,v) = (\\cos u \\sin v, \\sin u \\sin v, \\cos v)',
  '\\vec F(x, y, z) = (-y, x, z)', '(y, -x)', '\\mathbf{v} = (3, 4)', '\\mathbf{v} = (1, 2, 2)',
  '\\dot x = -x', '\\frac{dy}{dt} = -ty', "y' = \\sin(x y)",
  'R = \\begin{pmatrix} \\cos\\theta & -\\sin\\theta \\\\ \\sin\\theta & \\cos\\theta \\end{pmatrix}', '\\begin{vmatrix} 1 & 2 \\\\ 3 & 4 \\end{vmatrix}',
  'y > x^2', '|x| + |y| < 2', '1 \\le x^2 + y^2 \\le 4',
  '\\frac{22}{7} - \\pi', '\\sqrt{2}', 'E = mc^2', 'A = P\\left(1 + \\frac{r}{n}\\right)^{nt}', 'V = \\frac{4}{3}\\pi r^3',
  'y = a x^2 + b x + c', 'y = \\sin x, \\; x \\in [0, 4\\pi]', 'z = x^2 - y^2, \\; -1 \\le x \\le 1',
  'f(x, y, z) = x^2 + y^2 - z', 'y = \\sum_{k=0}^{6} \\frac{x^k}{k!}', 'y = \\binom{6}{2} x', '\\cos x = x',
  'x^2 + y^2 = 4, \\; x + y = 1, \\; y = 0.5 x^2', 'y = 45^\\circ', 'y = x^{2/3}', 'y = \\sqrt[3]{x}', 'y = \\operatorname{sinc}(x)',
];

let fail = 0, n = 0;
const kinds: Record<string, number> = {};
for (const input of [...MODEL_EXAMPLES.map(e => e.tex), ...EXTRA]) {
  n++;
  const r = autoModel(input);
  if (!r.ok) { console.log(`✗ MODEL  ${input}\n    ${r.error}`); fail++; continue; }
  kinds[r.kind!] = (kinds[r.kind!] || 0) + 1;
  try {
    const t0 = performance.now();
    const ctx = runProgram(r.code!, 2.5, { measure: () => 10 });
    const ms = performance.now() - t0;
    console.log(`✓ ${r.kind!.padEnd(9)} ${String(ctx.prims.length).padStart(5)} marks ${ms.toFixed(0).padStart(5)}ms  ${input}${r.warnings.length ? '   ⚠ ' + r.warnings.join('; ') : ''}`);
  } catch (e: any) {
    fail++;
    console.log(`✗ RUN    ${input}\n    line ${e.line}: ${e.message}`);
    const lines = r.code!.split('\n'); console.log('    > ' + (lines[(e.line || 1) - 1] ?? ''));
  }
}
// inputs that must fail gracefully with a readable message
for (const input of ['e^{i\\pi}', '\\int_0^1 x^2', '\\iint_D x\\,dA', '\\lim x', 'y = ', '\\frac{1}{', 'y = \\foo x', "y'' = -y"]) {
  n++;
  const r = autoModel(input);
  if (r.ok) { fail++; console.log(`✗ expected an error for ${input}`); }
  else console.log(`✓ error     ${input.padEnd(28)} → ${r.error}`);
}
// calculus answers: the page must state the right value (exact form where one is recognised)
const CALC: [string, string, string][] = [
  ['\\int_0^1 x^2\\,dx', 'integral', '\\frac{1}{3}'], ['\\int_0^{\\pi} \\sin x\\,dx', 'integral', '= 2'], ['\\int_{-\\infty}^{\\infty} e^{-x^2}\\,dx', 'integral', '\\sqrt{\\pi}'],
  ['\\int_0^1 \\frac{dx}{\\sqrt{x}}', 'integral', '= 2'], ['\\int_1^{\\infty} \\frac{1}{x}\\,dx', 'integral', 'diverges'], ['\\int_{-\\infty}^{\\infty} \\frac{1}{1+x^2}\\,dx', 'integral', '\\pi'],
  ['F(x) = \\int_0^x \\cos(t^2)\\,dt', 'accum', "F'(x) = f(x)"], ['\\int x e^{-x}\\,dx', 'accum', '-x e^{-x} - e^{-x} + C'], ['\\int_0^1 x e^x\\,dx', 'integral', '= 1'], ['\\int_{-1}^{1} \\frac{1}{x^2}\\,dx', 'integral', 'is wrong here'], ['F(x) = \\int_1^x \\frac{1}{t}\\,dt', 'accum', '= \\ln \\left|x\\right|'], ['\\int_0^1 \\frac{1}{1+x^2}\\,dx', 'integral', 'F(x) = \\arctan x'],
  ['\\lim_{x \\to 0} \\frac{\\sin x}{x}', 'limit', '= 1'], ['\\lim_{n \\to \\infty} \\left(1 + \\frac{1}{n}\\right)^n', 'limit', '= e'], ['\\lim_{x \\to 0^+} x \\ln x', 'limit', '= 0'],
  ['\\lim_{x \\to 0} \\frac{|x|}{x}', 'limit', 'does not exist'], ['\\lim_{x \\to \\infty} \\frac{3x^2+1}{x^2-5}', 'limit', '= 3'], ['\\lim_{x \\to 0} \\frac{1}{x^2}', 'limit', '\\infty'],
  ['\\lim_{x \\to 0} \\frac{1 - \\cos x}{x^2}', 'limit', '\\frac{1}{2}'],
  ['\\lim_{x \\to \\infty} \\frac{x^2}{e^x}', 'limit', '\\frac{2}{e^{x}}'], ['\\lim_{x \\to \\infty} \\frac{\\ln x}{x}', 'limit', 'differentiate top and bottom'],
  ['\\prod_{n=1}^{\\infty} \\frac{4n^2}{4n^2-1}', 'product', '\\frac{\\pi}{2}'], ['\\prod_{n=2}^{\\infty} \\left(1 - \\frac{1}{n^2}\\right)', 'product', '= \\frac{1}{2}'], ['\\prod_{n=1}^{\\infty} \\left(1 + \\frac{1}{n}\\right)', 'product', 'grow without bound'],
  ['\\sum_{n=1}^{\\infty} \\left(\\frac{1}{n} - \\frac{1}{n+1}\\right)', 'series', 'inconclusive'], ['\\int_0^{\\pi/2} \\sin^2 x\\,dx', 'integral', 'F(x) = \\frac{x}{2} - \\frac{\\sin 2 x}{4}'], ['\\lim_{x \\to 0} \\frac{\\sin x - x}{x^3}', 'limit', '-\\frac{1}{6}'], ['\\lim_{x \\to 0} \\sin\\frac{1}{x}', 'limit', 'does not exist'],
  ['\\sum_{n=1}^{\\infty} \\frac{1}{n^2}', 'series', '\\frac{\\pi^2}{6}'], ['\\sum_{n=1}^{\\infty} \\frac{1}{n}', 'series', 'diverges'], ['\\sum_{n=0}^{\\infty} \\frac{(-1)^n}{2n+1}', 'series', '\\frac{\\pi}{4}'],
  ['\\sum_{n=1}^{\\infty} \\frac{1}{n^4}', 'series', '\\frac{\\pi^4}{90}'], ['\\sum_{n=0}^{\\infty} \\frac{x^n}{n!}', 'series', 'R = \\infty'], ['\\sum_{n=1}^{\\infty} \\frac{x^n}{n}', 'series', 'R = 1'],
];
for (const [input, kind, want] of CALC) {
  n++;
  const r = autoModel(input);
  if (!r.ok) { fail++; console.log(`✗ calculus  ${input}: ${r.error}`); continue; }
  try { for (const t of [0, 2.5, 7.9]) runProgram(r.code!, t, { measure: () => 10 }); } catch (e: any) { fail++; console.log(`✗ calculus  ${input}: line ${e.line}: ${e.message}`); continue; }
  if (r.kind !== kind || !r.code!.includes(want)) { fail++; console.log(`✗ calculus  ${input}: kind ${r.kind}, expected "${want}" on the page`); }
  else console.log(`✓ calculus  ${kind.padEnd(9)} ${input.padEnd(44)} ${want}`);
}
// symbolic integration: every antiderivative must differentiate back to the integrand
const ANTI = ['x^2', '3x^2 - 2x + 5', '\\frac{1}{x}', '\\sqrt{x}', 'x^{-3/2}', 'e^{2x+1}', '2^x', '\\cos(3x)', '\\tan x', '\\sec^2 x', '\\frac{1}{1+x^2}', '\\frac{1}{\\sqrt{1-x^2}}',
  '\\ln x', 'x^5 e^x', 'x^2 \\cos x', 'x \\ln x', 'e^x \\sin x', 'e^{2x}\\cos(3x)', '\\arctan x', '2x\\cos(x^2)', 'x e^{x^2}', '\\frac{x}{x^2+1}', '\\frac{\\ln x}{x}', '\\sin^2 x', '\\sin^3 x',
  '\\sin^2 x \\cos^2 x', '\\cos^4 x', '\\frac{1}{x^2-1}', '\\frac{x+1}{x^2+2x+5}', '\\frac{1}{x^3+1}', '\\frac{x^3}{x^2+1}', '\\sqrt{1-x^2}', '\\sqrt{x^2+1}', '\\frac{1}{\\sqrt{x^2+4}}',
  'x(x^2+1)^3', '\\frac{e^x}{1+e^x}', '\\tan^2 x', 'x\\cosh x', '\\frac{1}{x \\ln x}', 'a x^2 + b'];
for (const src of ANTI) {
  n++;
  const f = parseLatex(src)[0]; const F = antiderivative(f, 'x');
  if (!F) { fail++; console.log(`✗ integral  ${src}: no antiderivative found`); continue; }
  const dF = tryDiff(F, 'x')!; const ps = Object.fromEntries([...freeSyms(f)].filter(v => v !== 'x').map((v, i) => [v, 1.5 + i]));
  const g = compile(f, ['x'], ps), h = compile(dF, ['x'], ps);
  const bad = [0.4, 1.3, 2.2].some(t => isFinite(g(t)) && Math.abs(g(t) - h(t)) > 1e-7 * Math.max(1, Math.abs(g(t))));
  if (bad) { fail++; console.log(`✗ integral  ${src}: derivative does not match`); } else console.log(`✓ integral  ${src}`);
}
for (const src of ['e^{-x^2}', '\\frac{\\sin x}{x}', '\\cos(x^2)']) { n++; if (antiderivative(parseLatex(src)[0], 'x')) { fail++; console.log(`✗ integral  ${src}: claimed an elementary antiderivative`); } else console.log(`✓ no elementary antiderivative: ${src}`); }
// the hand-written examples and templates must run too, at several times
const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(d + '/' + e.name) : e.name.endsWith('.lmdl') ? [d + '/' + e.name] : []);
for (const f of [...walk('src/examples'), ...walk('src/templates')]) {
  n++;
  try {
    const src = readFileSync(f, 'utf8'); let marks = 0;
    for (const t of [0, 1, 3.7]) marks = runProgram(src, t, { measure: () => 10 }).prims.length;
    if (!/^\/\/ .+ — .+/.test(src.split('\n')[0])) throw Object.assign(new Error('first line must be "// Title — description"'), { line: 1 });
    console.log(`✓ example   ${String(marks).padStart(5)} marks  ${f.replace('src/', '')}`);
  }
  catch (e: any) { fail++; console.log(`✗ example ${f}: line ${e.line}: ${e.message}`); }
}
// pages with sliders and toggles must also run with every one of them at its minimum and at its maximum
for (const f of walk('src/examples')) {
  const src = readFileSync(f, 'utf8');
  let ctls: any[] = [];
  try { ctls = runProgram(src, 0, { measure: () => 10 }).controls ?? []; } catch { continue; }   // reported above
  if (!ctls.length) continue;
  n++;
  try {
    for (const which of ['min', 'max'] as const) {
      const sliders = Object.fromEntries(ctls.map((c: any) => [c.name, c[which]]));
      for (const t of [0, 2.5, 7.5]) runProgram(src, t, { measure: () => 10, sliders });
    }
    console.log(`✓ extremes  ${ctls.length} controls  ${f.replace('src/', '')}`);
  } catch (e: any) { fail++; console.log(`✗ extremes ${f}: line ${e.line}: ${e.message}`); }
}
// every example folder has a place on the start screen
{
  const lib = readFileSync('src/library.ts', 'utf8');
  const known = new Set([...lib.matchAll(/\{ id: '([a-z-]+)', label:/g)].map(m => m[1]));
  for (const f of walk('src/examples')) {
    const folder = f.split('/').slice(-2)[0]; n++;
    if (!known.has(folder)) { fail++; console.log(`✗ library   ${f}: folder "${folder}" is not listed in FOLDER_INFO`); }
  }
  const moved = [...lib.matchAll(/'(examples\/[^']+)': '(examples\/[^']+)'/g)];
  for (const [, , to] of moved) { n++; if (!walk('src/examples').includes('src/' + to)) { fail++; console.log(`✗ library   moved key points at a missing file: ${to}`); } }
  console.log(`✓ library   ${known.size} folders, ${moved.length} moved keys`);
}
// sliders, slides and the simulation helpers
{
  const check = (name: string, ok: boolean) => { n++; if (!ok) { fail++; console.log('✗ lang      ' + name); } else console.log('✓ lang      ' + name); };
  const M = { measure: () => 10 };
  const sl = 'a = slider("a", 2, 0, 5)\nb = toggle("b", 1)\ndot((a, b))';
  check('slider default', runProgram(sl, 0, M).prims[0].p[0] === 2);
  check('slider value from the reader', runProgram(sl, 0, { ...M, sliders: { a: 4.5, b: 0 } }).prims[0].p.slice(0, 2).join() === '4.5,0');
  check('slider value is clamped', runProgram(sl, 0, { ...M, sliders: { a: 99 } }).prims[0].p[0] === 5);
  check('controls are listed', runProgram(sl, 0, M).controls.map(c => c.kind).join() === 'slider,toggle');
  let threw = false; try { runProgram('a = slider("a", 1, 2, 1)', 0, M); } catch { threw = true; } check('slider with max < min is an error', threw);
  const deck = readFileSync('src/templates/deck.lmdl', 'utf8');
  const counts = [0, 1, 2, 3].map(k => runProgram(deck, 1, { ...M, slide: k }));
  check('deck has 4 slides with titles', counts[0].slides.map(s => s.title).join('|') === 'Title|The idea|A picture|Thank you');
  check('each slide draws its own marks', new Set(counts.map(c => c.prims.filter(p => p.kind === 'tex').map(p => p.src).join('|'))).size === 4);
  check('the shared footer is on every slide', counts.every(c => c.prims.some(p => p.kind === 'tex' && /Your talk/.test(p.src))));
  check('only the shown slide sets the camera', !counts[0].cam && !!counts[2].cam);
  check('notes are kept', /Orbit/.test(counts[0].slides[2].notes));
  check('figures on other slides are hidden from the explorer', counts[0].frames.length === 0 && counts[2].frames.length === 1);
  check('a slide past the end shows the last one', runProgram(deck, 0, { ...M, slide: 99 }).prims.some(p => p.kind === 'tex' && /Thank/.test(p.src)));
  const decay = runProgram('ys = ode((s, y) => -y, 1, 1, {n: 50})\ndot((ys[50], 0))', 0, M).prims[0].p[0];
  check('ode: exponential decay is accurate', Math.abs(decay - Math.exp(-1)) < 1e-6);
  const osc = runProgram('s = odeat((u, y) => (y.y, -y.x), (1, 0), pi)\ndot((s.x, s.y))', 0, M).prims[0].p;
  check('odeat: half a period of an oscillator', Math.abs(osc[0] + 1) < 1e-4 && Math.abs(osc[1]) < 1e-4);
  const r = runProgram('dot((rand(3), rand(3)))\ndot((rand(4), rand(3, 7)))', 0, M).prims;
  check('rand is repeatable and in [0, 1)', r[0].p[0] === r[0].p[1] && r[0].p[0] !== r[1].p[0] && r.every((p: any) => p.p[0] >= 0 && p.p[0] < 1));
  // physics: free-body diagrams, energy bars and the lab tools
  const fb = runProgram('r = fbd((50, 50), [{F: (0, -10), label: "F_g"}, {F: (0, 10), label: "F_N"}, {F: (3, 0), label: "F_a"}], {net: true, box: 8})\nprint(r.x, r.y)', 0, M);
  check('fbd: the net force is the vector sum', fb.out[0].text === '3 0');
  check('fbd: one arrow per force plus the net force', fb.prims.filter((p: any) => p.kind === 'arrow').length === 4);
  check('fbd: forces start at the object', fb.prims.filter((p: any) => p.kind === 'arrow').every((p: any) => p.a[0] === 50 && p.a[1] === 50));
  const tilt = runProgram('r = fbd((0, 0), [{F: (0, -10)}], {axes: rad(30)})\nprint(fmt(r.along, 3), fmt(r.perp, 3))', 0, M);
  check('fbd: components along tilted axes', tilt.out[0].text === '-5.000 -8.660');
  let bad = ''; try { runProgram('fbd((0, 0), [{label: "F"}])', 0, M); } catch (e: any) { bad = e.message; } check('fbd: a force without F is a readable error', /force 1/.test(bad));
  const eb = runProgram('r = energybars((10, 10), [{name: "K", value: 6}, {name: "U", value: 4}], {total: true})\nprint(r.total)', 0, M);
  check('energybars: bars and total', eb.out[0].text === '10' && eb.prims.filter((p: any) => p.kind === 'poly').length === 2);
  const lf = runProgram('d = [(1, 2, 0.3), (2, 4.1, 0.3), (3, 5.8, 0.3), (4, 8.2, 0.3)]\nf = fit(d)\nprint(fmt(f.m, 3), fmt(f.mmax, 3), fmt(f.mmin, 3), f.method)', 0, M);
  check('fit: least squares and the extreme lines', lf.out[0].text === '2.030 2.200 1.867 extreme lines');
  const lo = runProgram('f = fit([(1, 2), (2, 4), (3, 6)], {origin: true})\nprint(fmt(f.m, 6), f.b)', 0, M);
  check('fit: through the origin', lo.out[0].text === '2.000000 0');
  const ff = runProgram('f = fit([(1, 2, 0.01), (2, 5, 0.01), (3, 5.5, 0.01)])\nprint(f.method)', 0, M);
  check('fit: falls back to the first and last points when no line fits every bar', ff.out[0].text === 'first and last points');
  const ms = runProgram('d = measure(x => 2 * x, [1, 2, 3], {dy: 0.1, seed: 4})\nprint(len(d), d[0][3])\nd2 = measure(x => 2 * x, [1, 2, 3], {dy: 0.1, seed: 4})\nprint(d == d2)', 0, M);
  check('measure: repeatable readings with uncertainties', ms.out[0].text === '3 0.1');
  const lp = runProgram('F = frame2d((10, 10), (80, 60), (0, 4), (0, 10))\nf = labplot(F, [(1, 2, 0.3), (2, 4.1, 0.3), (3, 5.8, 0.3)])\nprint(fmt(f.m, 2))', 0, M);
  check('labplot: draws error bars and returns the fit', lp.out[0].text === '1.90' && lp.prims.some((p: any) => p.kind === 'segs'));
  const cv = runProgram('d = csv("t,x\n0,1\n0.5,2.5\nnot a row\n1,4")\nprint(len(d), d[2].y)\nd2 = csv("a;b;c\n1,5;2;3", {cols: [0, 2]})\nprint(d2[0])', 0, M);
  check('csv: headers skipped, columns picked, decimal commas', cv.out[0].text === '3 4' && cv.out[1].text === '(1.5, 3)');
  const st = runProgram('print(mean([2, 4, 6]), stdev([2, 4, 6]), pm(9.8123, 0.0412, "m/s^2"))', 0, M);
  check('mean, stdev and pm', st.out[0].text === '4 2 (9.81 \\pm 0.04)\\,\\mathrm{m/s^2}');
  const tb = runProgram('y = table((10, 100), [(1, 2), (3, 4)], {head: ["x", "y"]})\nprint(y)', 0, M);
  check('table: rows go down from the top-left corner', tb.prims.filter((p: any) => p.kind === 'tex').length === 6);
  check('spring draws a zig-zag', runProgram('spring((0, 0), (40, 0), {coils: 5})', 0, M).prims[0].pts.length === 14);   // ends, two lead-ins and 2 × 5 zig-zag corners
}
// type a law: every law is recognised in its main form and its rearrangements, and its page runs with the sliders anywhere
for (const law of LAWS) {
  n++;
  try {
    for (const inp of [law.forms[0], ...Object.values(law.solve)]) {
      const m = recognizeLaw(inp);
      if (!m) { if (inp === law.forms[0]) throw new Error('not recognised: ' + inp); continue; }
      if (m.law.id !== law.id) throw new Error(`${inp} was read as ${m.law.id}`);
      const code = lawPage(m, inp);
      const sl = law.q.filter(q => !q.fixed && q.id !== m.target);
      for (const sliders of [{}, Object.fromEntries(sl.map(q => [q.id, q.min])), Object.fromEntries(sl.map(q => [q.id, q.max]))])
        for (const t of [0, 2.2]) runProgram(code, t, { measure: () => 10, sliders });
    }
    console.log(`✓ law       ${law.id}`);
  } catch (e: any) { fail++; console.log(`✗ law ${law.id}: ${e.line ? 'line ' + e.line + ': ' : ''}${e.message}`); }
}
{
  const check = (name: string, ok: boolean) => { n++; if (!ok) { fail++; console.log('✗ law       ' + name); } else console.log('✓ law       ' + name); };
  const read = (s: string) => { const m = recognizeLaw(s); return m ? m.law.id + '/' + m.target : ''; };
  check('typed forms: ℓ, Δx, KE, ΣF, f′, e for emissivity', read('T = 2\\pi\\sqrt{\\ell/g}') === 'pendulum/T' && read('v^2 = u^2 + 2a\\Delta x') === 'suvat-v2/v' && read('KE = \\frac12 mv^2') === 'kinetic/K'
    && read('\\Sigma F = ma') === 'newton2/F' && read("f' = f\\frac{v}{v - v_s}") === 'doppler/f_o' && read('P = e\\sigma AT^4') === 'stefan/P');
  check('the quantity on the left is the one solved for', read('g = \\frac{4\\pi^2 L}{T^2}') === 'pendulum/g' && read('I = \\frac{V}{R}') === 'ohm/I');
  check('left-out quantities: W = Fd, P = ρgh, s = ut + ½at²', read('W = Fd') === 'work/W' && read('P = \\rho gh') === 'pressure-depth/P' && read('s = ut + \\frac{1}{2}at^2') === 'suvat-x/x');
  check('maths is not mistaken for physics', ['y = x^2', 'y = mx + b', 'V = \\frac{4}{3}\\pi r^3', 'x^2 + y^2 = 4', 'y = a x^2 + b x + c'].every(s => read(s) === ''));
  const am = autoModel('PV = nRT');
  check('auto-model writes a law page', am.ok && am.kind === 'law' && /slider\("n"/.test(am.code!) && /labplot/.test(am.code!));
}
// TikZ / pgfplots import: every sample converts and the page it makes runs
for (const f of readdirSync('tests/tikz').filter(f => f.endsWith('.tex'))) {
  n++;
  try {
    const r = importTikZ(readFileSync('tests/tikz/' + f, 'utf8'));
    const marks = runProgram(r.code, 0, { measure: () => 10 }).prims.length;
    if (marks < 3) throw new Error('only ' + marks + ' marks');
    if (/\\\\[a-zA-Z]/.test(r.code)) throw new Error('a doubled backslash in the code: page strings are raw');
    console.log(`✓ tikz      ${String(marks).padStart(5)} marks  ${f}${r.warnings.length ? '  (notes: ' + r.warnings.join('; ') + ')' : ''}`);
  } catch (e: any) { fail++; console.log(`✗ tikz ${f}: ${e.line ? 'line ' + e.line + ': ' : ''}${e.message}`); }
}
// handwriting → LaTeX
runHandTests((name, ok, info) => { n++; if (!ok) { fail++; console.log(`✗ hand      ${name}: ${info}`); } else console.log(`✓ hand      ${name}  (${info})`); });
// ink rides along as a trailing comment line: the page still runs, and it comes back exactly
{
  const check = (name: string, ok: boolean) => { n++; if (!ok) { fail++; console.log('✗ ink       ' + name); } else console.log('✓ ink       ' + name); };
  const code = 'page("A4")\ntex("x^2", (105, 200))\n';
  const ink = [{ tool: 'pen' as const, color: '#e5484d', w: 0.6, pts: [10, 20, NaN, 30.125, 40, 5] }, { tool: 'hl' as const, color: '#ffd400', w: 4.5, pts: [1, 2, NaN] }];
  const file = joinInk(code, ink), back = splitInk(file);
  check('round trip keeps the code', back.code === code);
  check('round trip keeps the strokes', back.ink?.length === 2 && Number.isNaN(back.ink[0].pts[2]) && back.ink[0].pts[3] === 30.13 && back.ink[1].tool === 'hl');
  check('a file with ink still runs', runProgram(file, 0, { measure: () => 10 }).prims.length === runProgram(code, 0, { measure: () => 10 }).prims.length);
  check('no ink: the file is just the code', joinInk(code, []) === code && splitInk(code).code === code && !splitInk(code).ink);
  check('code without a trailing newline', splitInk(joinInk('page("A4")', ink)).code === 'page("A4")\n');
  check('an ink line in the middle is just a comment', splitInk('//@ink []\npage("A4")\n').code === '//@ink []\npage("A4")\n');
  check('broken ink is left as code', splitInk(code + '//@ink [{oops\n').code === code + '//@ink [{oops\n');
  check('bad strokes are dropped', !splitInk(code + '//@ink [{"tool":"pen","color":"red;x","w":1,"pts":[1,2,3]},{"tool":"pen","color":"#000","w":1,"pts":[1,2]}]\n').ink);
}
// the file format spec (public/lmdl/index.html): its examples run, its ink sample reads back, and it names every built-in
{
  const check = (name: string, ok: boolean, info = '') => { n++; if (!ok) { fail++; console.log('✗ spec      ' + name + (info ? ': ' + info : '')); } else console.log('✓ spec      ' + name); };
  const html = readFileSync('public/lmdl/index.html', 'utf8');
  const unhtml = (s: string) => s.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
  const blocks = [...html.matchAll(/<pre><code>([\s\S]*?)<\/code><\/pre>/g)].map(m => unhtml(m[1]));
  const pages = blocks.filter(b => /^page\(|\npage\(/.test(b));
  check('it has example pages', pages.length >= 2);
  pages.forEach((src, i) => {
    try { const ctx = runProgram(src, 1, { measure: () => 10 }); check(`example ${i + 1} runs and draws`, ctx.prims.length > 3, ctx.prims.length + ' marks'); }
    catch (e: any) { check(`example ${i + 1} runs and draws`, false, `line ${e.line}: ${e.message}`); }
  });
  const inkLine = blocks.find(b => b.startsWith('//@ink '));
  const read = inkLine ? splitInk('page("A4")\n' + inkLine.trim() + '\n') : null;
  check('the ink sample reads back as one stroke', read?.ink?.length === 1 && read.ink[0].pts.length === 6);
  // names written in code in the built-in tables (so an ordinary English word elsewhere on the page doesn't count)
  const section = html.slice(html.indexOf('id="builtins"'), html.indexOf('id="ink"'));
  const named = new Set([...section.matchAll(/<code>([\s\S]*?)<\/code>/g)].flatMap(m => unhtml(m[1]).match(/[A-Za-z_][A-Za-z0-9_]*/g) || []));
  const missing = [...BUILTIN_NAMES].filter(k => !named.has(k));
  check('every built-in name is documented', missing.length === 0, missing.join(', '));
}
console.log('\nkinds:', kinds);
console.log(`${n - fail}/${n} passed`);
if (fail) process.exit(1);
