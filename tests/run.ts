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
import { dragResult } from './drag';
import { LAWS } from '../src/model/laws';
import { lawUnitProblems } from '../src/model/lawpage';
import { tracesOf } from '../src/ui/audio';
import { recognizeLaw, lawPage } from '../src/model/lawpage';
import * as THREE from 'three';
import { oneHand, twoHands, padFacing, onPad, fromPad } from '../src/render/vrmath';
import { redactAnswers } from '../src/class/redact';
import { sameExpr, checkAnswer } from '../src/class/check';
import { classCSV } from '../src/class/net';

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
for (const input of ['\\int_0^1 x^2', '\\iint_D x\\,dA', '\\lim x', 'y = ', '\\frac{1}{', 'y = \\foo x', "y'' = -y"]) {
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
// the physics engine agrees with the textbook
{
  const check = (name: string, src: string, want: number, tol: number) => {
    n++; let got = NaN;
    try { got = Number(runProgram(src, 0, { measure: () => 10 }).out[0].text); } catch (e: any) { console.log('  ' + e.message); }
    if (!(Math.abs(got - want) <= tol)) { fail++; console.log(`✗ engine    ${name}: got ${got}, expected ${want}`); } else console.log(`✓ engine    ${name}`);
  };
  const slope = (fr: number, body: string) => `W = world({until: 3})\nth = rad(30)\nW.track([(0, 0), (10 * cos(th), -10 * sin(th))], {friction: ${fr}})\n${body}`;
  check('sliding with friction: a = g(sin θ − μ cos θ)', slope(0.2, 'b = W.box((0.15 * sin(th) + 0.5 * cos(th), 0.15 * cos(th) - 0.5 * sin(th) + 0.001), (0.4, 0.3), {angle: -th, mass: 2, friction: 0.2})\nprint(norm(W.at(2).vel(b)) - norm(W.at(1).vel(b)))'), 9.81 * (0.5 - 0.2 * Math.cos(Math.PI / 6)), 0.01);
  check('kinetic friction force = μN', slope(0.2, 'b = W.box((0.15 * sin(th) + 0.5 * cos(th), 0.15 * cos(th) - 0.5 * sin(th) + 0.001), (0.4, 0.3), {angle: -th, mass: 2, friction: 0.2})\nprint(W.at(1.5).force(b, "friction"))'), 0.2 * 2 * 9.81 * Math.cos(Math.PI / 6), 0.02);
  for (const [k, c] of [['solid', 0.4], ['disc', 0.5], ['hoop', 1]] as const)
    check(`rolling ${k}: a = g sin θ / (1 + ${c})`, slope(1, `b = W.ball((0.2 * sin(th) + 0.3, 0.2 * cos(th) - 0.3 * tan(th)), 0.2, {kind: "${k}"})\nprint(norm(W.at(2).vel(b)) - norm(W.at(1).vel(b)))`), 9.81 * 0.5 / (1 + c), 0.01);
  check('Atwood: a = (m₂ − m₁)g/(m₁ + m₂)', 'W = world({until: 2})\na1 = W.box((-0.3, 0), (0.2, 0.2), {mass: 2})\na2 = W.box((0.3, 0), (0.2, 0.2), {mass: 3})\nW.pulley(a1, a2, (0, 2), {r: 0.3})\nprint((W.at(1).vel(a2).y - W.at(0.5).vel(a2).y) / 0.5)', -9.81 / 5, 0.01);
  check('Atwood: tension', 'W = world({until: 2})\na1 = W.box((-0.3, 0), (0.2, 0.2), {mass: 2})\na2 = W.box((0.3, 0), (0.2, 0.2), {mass: 3})\nW.pulley(a1, a2, (0, 2), {r: 0.3})\nprint(W.at(1).force(a1, "tension"))', 2 * 2 * 3 * 9.81 / 5, 0.05);
  check('elastic collision of equal masses swaps velocities', 'W = world({until: 3})\nW.ground(0, {friction: 0})\np = W.box((0, 0.15), (0.3, 0.3), {v: (2, 0), bounce: 1, friction: 0})\nq = W.box((1, 0.15), (0.3, 0.3), {bounce: 1, friction: 0})\nprint(W.at(2).vel(q).x)', 2, 0.01);
  check('a stack of six boxes rests: normal force on the bottom = 6mg', 'W = world({until: 4})\nW.ground(0)\nbs = map(range(6), i => W.box((0, 0.1 + 0.2 * i), (0.4, 0.2), {mass: 1}))\nprint(W.at(4).force(bs[0], "normal"))', 6 * 9.81, 0.1);
  check('spring period 2π√(m/k)', 'W = world({until: 4})\nW.ground(0, {friction: 0})\nb = W.box((1.2, 0.1), (0.2, 0.2), {mass: 0.5, friction: 0})\nW.spring((0, 0.1), b, {k: 20, rest: 1})\nprint(W.reach(b, 0.2) * 2)', Math.PI * Math.sqrt(0.5 / 20), 0.02);
}
// units in the language, in typed laws, and in every built-in law
{
  const check = (name: string, ok: boolean) => { n++; if (!ok) { fail++; console.log('✗ units     ' + name); } else console.log('✓ units     ' + name); };
  const out = (src: string) => { try { return runProgram(src, 0, { measure: () => 10 }).out.map((o: any) => o.text).join(' | '); } catch (e: any) { return 'ERROR ' + e.message; } };
  check('quantities multiply into named units', out('print(2 kg * 9.81 m/s^2)') === '19.62 N');
  check('conversion: 90 km/h is 25 m/s', out('v = 90 km/h\nprint(to(v, "m/s"), value(v, "m/s"))') === '25 m/s 25');
  check('adding a length to a time is an error', /can't add 3 m \(a length\) and 2 s \(a time\)/.test(out('print(3 m + 2 s)')));
  check('a ratio of the same units is a plain number', out('print(3 m / 50 cm)') === '6');
  check('sqrt halves the units: 2π√(L/g) is a time', /^1\.79428 s$/.test(out('print(2 * pi * sqrt(0.8 m / (9.81 m/s^2)))')));
  check('degrees are an angle: sin(30 deg)', out('print(sin(30 deg))') === '0.5');
  check('prefixes: 5 mA × 2 kohm = 10 V', out('print(5 mA * 2 kohm)') === '10 V');
  check('drawing needs plain numbers, with a hint', /value\(x\)/.test(out('x = 3 m\ndot((x, 1))')));
  check('names that are units still work as variables', out('m = 2\ng = 9.81\ns = m * g\nprint(s)') === '19.62');
  const bad = LAWS.map(l => [l.id, lawUnitProblems(l)] as const).filter(([, p]) => p.length);
  check(`every built-in law balances its units (${LAWS.length} laws)`, bad.length === 0);
  for (const [id, p] of bad) console.log(`    ${id}: ${p.join('; ')}`);
  const g1: any = autoModel('T = 2\\pi\\sqrt{L/g}, L = 80\\,\\mathrm{cm}');
  check('a typed law takes given values with units (80 cm → 0.8 m)', g1.ok && g1.kind === 'law' && /L = slider\("L", 0\.8,/.test(g1.code));
  const g2: any = autoModel('T = 2\\pi\\sqrt{L/g}, L = 3\\,\\mathrm{s}');
  check('a given value in the wrong units is caught', g2.ok && g2.warnings.some((w: string) => /should be a length/.test(w)));
}
// worked solutions that move
{
  const check = (name: string, ok: boolean) => { n++; if (!ok) { fail++; console.log('✗ steps     ' + name); } else console.log('✓ steps     ' + name); };
  const kinds = ['3x + 5 = 2x - 7', 'x^2 - 5x + 6 = 0', '2x^2 + 3x - 4 = 0', '\\frac{d}{dx} x^2 \\sin x'].map(s => autoModel(s) as any);
  check('linear, quadratic and derivative inputs get step-by-step pages', kinds.every(r => r.ok && r.kind === 'steps'));
  check('the linear steps end at the solution', /x = -12/.test(kinds[0].code));
  check('the quadratic is factorised when its roots are whole', /factorise/.test(kinds[1].code) && /x = 2 \\quad\\text\{or\}\\quad x = 3/.test(kinds[1].code));
  check('the product rule is named', /product rule/.test(kinds[3].code));
  for (const r of kinds) try { for (const t of [0, 3.3, 99]) runProgram(r.code, t, { measure: () => 10 }); } catch (e: any) { check('step page runs: ' + e.message, false); }
  const idx = (t: number) => runProgram('k = steps(["a", "b", "c"], (100, 100), {each: 2})\nprint(k)', t, { measure: () => 10 }).out[0].text;
  check('steps(): holds, moves, then holds the last step', idx(0.5) === '0' && idx(1.5) === '1' && idx(2.5) === '1' && idx(9) === '2');
  const y: any = autoModel('y = \\frac{d}{dx} x^3');
  check('\\frac{d}{dx} inside an equation is worked out first', y.ok && y.kind === 'graph' && /3 \* x \^ 2|3 \* x\^2|x \^ 2 \* 3/.test(y.code));
}
// audio trace: the points of interest it offers
{
  const check = (name: string, ok: boolean) => { n++; if (!ok) { fail++; console.log('✗ audio     ' + name); } else console.log('✓ audio     ' + name); };
  const surf: any = autoModel('z = x e^{-x^2-y^2}');
  const ts = tracesOf(runProgram(surf.code, 0, { measure: () => 10 }));
  check('a surface is found and its maximum and minimum are located', ts.length === 1 && ts[0].kind === 'surface' && ts[0].stops.some(s => s.what === 'local maximum' && Math.abs(s.x - Math.SQRT1_2) < 0.01) && ts[0].stops.some(s => s.what === 'local minimum'));
  const gr: any = autoModel('y = x^3 - 3x');
  const tg = tracesOf(runProgram(gr.code, 0, { measure: () => 10 }));
  check('a graph is found with its roots and turning points', tg.length >= 1 && tg[0].stops.filter(s => s.what === 'crosses zero').length === 3 && tg[0].stops.some(s => s.what === 'local maximum' && Math.abs(s.x + 1) < 1e-4));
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
  check('fbd: forces start at the object', fb.prims.filter((p: any) => p.kind === 'arrow').slice(0, 3).every((p: any) => p.a[0] === 50 && p.a[1] === 50));
  check('fbd: a net force lying along another force is drawn beside it', (() => { const ar = fb.prims.filter((p: any) => p.kind === 'arrow'); return Math.hypot(ar[3].a[0] - 50, ar[3].a[1] - 50) > 1; })());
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
// complex numbers and complex functions
{
  const check = (name: string, ok: boolean, info = '') => { n++; if (!ok) { fail++; console.log('✗ complex   ' + name + (info ? ': ' + info : '')); } else console.log('✓ complex   ' + name); };
  const run = (src: string) => runProgram(src, 0, { measure: () => 10 });
  const out = (expr: string) => run(`print(${expr})`).out[0]?.text;
  check('arithmetic', out('(1 + 2*i) * (3 - i)') === '5 + 5i' && out('(1 + 2*i) / (1 - i)') === '-0.5 + 1.5i', out('(1 + 2*i) * (3 - i)'));
  check('Euler: e^(iπ) = −1', out('exp(i * pi)') === '-1');
  check('principal square root and log', out('sqrt(-4 + 0*i)') === '2i' && out('log(-1 + 0*i)') === '3.1416i' && out('(-8 + 0*i) ^ (1/3)') === '1 + 1.7321i');
  check('plain numbers stay real', out('isnan(sqrt(-1))') === '1' && out('sqrt(4)') === '2' && out('iscomplex(sqrt(4))') === '0');
  check('parts, modulus and argument', out('[re(3 + 4*i), im(3 + 4*i), abs(3 + 4*i), arg(i), conj(2 + i)]') === '[3, 4, 5, 1.5708, 2 - i]');
  check('Γ(½) = √π for a complex argument', out('abs(gamma(complex(0.5, 0)) - sqrt(pi)) < 1e-9') === '1');
  check('sin of an imaginary number', out('sin(i)') === '1.1752i');
  check('i can still be a loop variable', out('sum(map(range(3), (i) => i))') === '3');
  for (const [tex, k] of [['\\sqrt{z}', 2], ['z^{1/3}', 3], ['\\sqrt{z^2-1}', 2], ['\\sqrt{z}+\\sqrt{z-1}', 4], ['\\frac{z^2-1}{z^2+1}', 1]] as [string, number][])
    check(`${tex} has ${k} sheet${k > 1 ? 's' : ''}`, +out(`sheets("${tex}")`) === k, out(`sheets("${tex}")`));
  // the two sheets of √z continue into each other: walking once round 0 on one sheet lands on the other
  check('√z: crossing the cut moves to the other sheet', out('[abs(branchval("\\sqrt{z}", -4 + 0.001*i, 0) - branchval("\\sqrt{z}", -4 - 0.001*i, 1)) < 0.01, abs(branchval("\\sqrt{z}", -4 + 0.001*i, 0) - branchval("\\sqrt{z}", -4 - 0.001*i, 0)) > 3]') === '[1, 1]');
  // the Riemann surface of √z: one connected surface with no torn triangles
  {
    const ctx = run('R = frame3d((105, 150), 80, (-2, 2), (-2, 2), (-1.6, 1.6))\nriemannsurf(R, "\\sqrt{z}", {wire: 0})');
    const mesh = ctx.prims.find((p: any) => p.kind === 'trimesh');
    let worst = 0;
    if (mesh) for (let t = 0; t < mesh.idx.length; t += 3) { const zs = [0, 1, 2].map(j => mesh.pos[3 * mesh.idx[t + j] + 2]); worst = Math.max(worst, Math.max(...zs) - Math.min(...zs)); }
    check('Riemann surface of √z is drawn without tears', !!mesh && mesh.idx.length > 3 * 3000 && worst < 8, mesh ? `${mesh.idx.length / 3} triangles, worst step ${worst.toFixed(2)} mm` : 'no mesh');
  }
  // auto-model: pages for complex functions state the right zeros, poles and branch points
  const facts = (tex: string) => { const r = autoModel(tex); if (!r.ok) return 'ERROR ' + r.error; try { run(r.code!); } catch (e: any) { return 'RUN ' + e.message; } return r.kind + ' ' + r.code!.split('\n').filter(l => l.startsWith('eq(')).join(' '); };
  const want: [string, string, RegExp[]][] = [
    ['f(z) = \\frac{z^2-1}{z^2+1}', 'complex', [/z = \\pm 1\\;\\; \\text\{simple\}/, /z = -i\\;\\; \\text\{simple\},\\; \\operatorname\{Res\} = -i/, /f\(z\) \\to 1/]],
    ['f(z) = \\frac{1}{z^2(z-1)}', 'complex', [/z = 0\\;\\; \\text\{double\},\\; \\operatorname\{Res\} = -1/, /z = 1\\;\\; \\text\{simple\},\\; \\operatorname\{Res\} = 1/]],
    ['w = \\sin z', 'complex', [/z = 0,\\; \\pm \\pi\\;\\; \\text\{simple\}/]],
    ['f(z) = e^{1/z}', 'complex', [/Zeros.*none|none/]],
    ['w = \\sqrt{z^2-1}', 'complex', [/z = \\pm 1/, /2\\; \\text\{values of w/]],
    ['w = \\log z', 'complex', [/z = 1\\;\\; \\text\{simple\}/, /infinitely many/]],
    ['w = \\Gamma(z)', 'complex', [/z = -2\\;\\; \\text\{simple\},\\; \\operatorname\{Res\} = \\frac\{1\}\{2\}/]],
    ['w = \\bar{z}', 'complex', []],
    ['e^{i\\pi}', 'cvalue', []],
    ['(1+2i)(3-i)', 'cvalue', []],
  ];
  for (const [tex, kind, res] of want) {
    const f = facts(tex);
    check(`auto-model ${tex}`, f.startsWith(kind + ' ') && res.every(r => r.test(f)), f.slice(0, 300));
  }
  check('e^{iπ} is −1 on its page', /value\}\\quad \{-1\}"/.test(autoModel('e^{i\\pi}').code!));
  check('z = x^2 + y^2 is still a surface', autoModel('z = x^2 + y^2').kind === 'surface');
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
{ const d = dragResult(); n += d.n; fail += d.fail; console.log(`✓ drag      ${d.n - d.fail}/${d.n} drag-to-edit checks`); }
// VR: grabbing with one or two hands, and the air-writing pad
{
  const check = (name: string, ok: boolean, info = '') => { n++; if (!ok) { fail++; console.log('✗ vr        ' + name + (info ? ': ' + info : '')); } else console.log('✓ vr        ' + name); };
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const near = (a: THREE.Vector3, b: THREE.Vector3) => a.distanceTo(b) < 1e-9;
  const start = { pos: V(0, 1, -0.6), quat: new THREE.Quaternion(), scale: 0.002 };
  const q0 = new THREE.Quaternion();
  // a point on the model, in world space, for a model transform
  const world = (x: { pos: THREE.Vector3; quat: THREE.Quaternion; scale: number }, local: THREE.Vector3) => local.clone().multiplyScalar(x.scale).applyQuaternion(x.quat).add(x.pos);
  const still = oneHand(start, { pos: V(0.1, 1, -0.4), quat: q0 }, { pos: V(0.1, 1, -0.4), quat: q0 });
  check('a hand that does not move leaves the page where it is', near(still.pos, start.pos) && still.quat.angleTo(start.quat) < 1e-9);
  const moved = oneHand(start, { pos: V(0.1, 1, -0.4), quat: q0 }, { pos: V(0.3, 1.2, -0.4), quat: q0 });
  check('one hand moves the page with it', near(moved.pos, V(0.2, 1.2, -0.6)) && moved.scale === start.scale);
  const turn = new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), Math.PI / 2);
  const h = V(0, 1, -0.6), turned = oneHand(start, { pos: h, quat: q0 }, { pos: h, quat: turn });
  const tip = world(turned, V(100, 0, 0));
  check('turning the hand turns the page about the hand', near(turned.pos, start.pos) && near(tip, V(0, 1, -0.6 - 0.2)), tip.toArray().join());
  const a0 = V(-0.1, 1, -0.5), b0 = V(0.1, 1, -0.5), grabbed = V(0, 1, -0.5);
  const local = world({ pos: V(0, 0, 0), quat: q0, scale: 1 }, grabbed.clone().sub(start.pos).divideScalar(start.scale));
  const big = twoHands(start, a0, b0, V(-0.2, 1, -0.5), V(0.2, 1, -0.5));
  check('pulling the hands apart doubles the size', Math.abs(big.scale - 2 * start.scale) < 1e-12);
  check('the point between the hands stays put on the page', near(world(big, local), grabbed));
  const spun = twoHands(start, a0, b0, V(0, 1, -0.6), V(0, 1, -0.4));
  check('turning both hands turns the page', Math.abs(spun.quat.angleTo(start.quat) - Math.PI / 2) < 1e-9 && near(world(spun, local), grabbed));
  check('size stays within limits', twoHands(start, a0, b0, V(0, 1, -0.5), V(1e-3, 1, -0.5), 1e-3, 1).scale === 1e-3);
  const pad = padFacing(V(0, 1.6, 0), V(0, -0.3, -1));
  check('the writing pad is in front of you and upright', near(pad.origin, V(0, 1.48, -0.55)) && near(pad.up, V(0, 1, 0)) && near(pad.right, V(1, 0, 0)));
  const p = onPad(pad, V(0.05, 1.48 - 0.02, -0.55 + 0.03));
  check('a point in the air lands on the pad in millimetres, y down', Math.abs(p[0] - 50) < 1e-9 && Math.abs(p[1] - 20) < 1e-9);
  check('and comes back on the pad surface', Math.abs(onPad(pad, fromPad(pad, p))[0] - 50) < 1e-9 && Math.abs(fromPad(pad, p, 0).z + 0.55) < 1e-9);
  const side = padFacing(V(1, 1.6, 2), V(1, 0, 0));
  check('a pad to your right faces you', near(side.origin, V(1.55, 1.48, 2)) && near(side.right, V(0, 0, 1)));
}
// classroom mode: ask() questions, answer checking, and the copy students get (no answers)
{
  const check = (name: string, ok: boolean, info = '') => { n++; if (!ok) { fail++; console.log('✗ class     ' + name + (info ? ': ' + info : '')); } else console.log('✓ class     ' + name); };
  const src = 'page("A4")\na = slider("a", 1, -3, 3)\nask("q", {answer: "2x"})\nslide("S")\nask("pick", {choices: ["A", "B"], answer: "B", id: "p"})\nask("drag", {slider: "a", answer: 2, tol: 0.1})\nask("draw", {type: "ink"})\nask("n", {answer: 0.5})\nask(\n  "multi", {\n    answer: "x^2 // not a comment", tol: 1\n  }\n)\n';
  const ctx = runProgram(src, 0, { measure: () => 10 });
  check('ask() collects questions with types and slides', JSON.stringify(ctx.asks.map(a => [a.id, a.type, a.slide])) === '[["q1","expr",-1],["p","choice",0],["q3","slider",0],["q4","ink",0],["q5","number",0],["q6","expr",0]]', JSON.stringify(ctx.asks.map(a => [a.id, a.type, a.slide])));
  const red = redactAnswers(src);
  check('the student copy keeps its line count', red.split('\n').length === src.split('\n').length);
  check('the student copy has no answers', !/2x|"B"\}|: 2,|0\.5|x\^2/.test(red), red);
  const rctx = runProgram(red, 0, { measure: () => 10 });
  check('the student copy still runs, with the same questions', rctx.asks.length === 6 && rctx.asks.every(a => a.answer === undefined));
  check('redaction skips strings, comments and other functions', redactAnswers('t = "ask(1, {answer: 2})" // ask("x", {answer: 3})\nmyask("x", {answer: 4})') === 't = "ask(1, {answer: 2})" // ask("x", {answer: 3})\nmyask("x", {answer: 4})');
  for (const [a, b, want] of [['x^2*sin(x)', 'x^2\\sin x', true], ['2x\\sin x + x^2\\cos x', 'x(2sin(x)+x cos(x))', true], ['2x', '3x', false], ['y = 2x', '4x - 2y = 0', true], ['y = 2x', 'y = 3x', false], ['\\frac{1}{x}', 'x^{-1}', true], ['sqrt(x^2)', '|x|', true], ['e^{2x}', '(e^x)^2', true], ['x', 'y', false]] as [string, string, boolean][])
    check(`${a} ${want ? '≡' : '≢'} ${b}`, sameExpr(a, b) === want);
  const q = (o: any) => ({ id: 'q', text: '', slide: -1, line: 1, ...o });
  check('number answers accept fractions', checkAnswer(q({ type: 'number', answer: 0.5 }), '1/2') === true && checkAnswer(q({ type: 'number', answer: 0.5 }), '0.51') === false);
  check('slider answers use the tolerance', checkAnswer(q({ type: 'slider', answer: 2, tol: 0.1 }), 2.05) === true && checkAnswer(q({ type: 'slider', answer: 2, tol: 0.1 }), 2.2) === false);
  check('choice, text, ink and unanswered questions', checkAnswer(q({ type: 'choice', answer: 'B' }), 'B') === true && checkAnswer(q({ type: 'text', answer: 'Newton' }), ' newton ') === true && checkAnswer(q({ type: 'ink' }), null) === null && checkAnswer(q({ type: 'expr' }), 'x') === null);
  const students: any[] = [{ cid: 'a', name: '=HYPERLINK("x")', online: true, slide: 0, answers: { q1: { v: '2x', ok: true, at: 0 } } }];
  const csv = classCSV(students, ctx.asks);
  check('CSV escapes formulas and quotes', csv.split('\r\n')[1].startsWith('"\'=HYPERLINK(""x"")",2x,yes'), csv);
}
console.log('\nkinds:', kinds);
console.log(`${n - fail}/${n} passed`);
if (fail) process.exit(1);
