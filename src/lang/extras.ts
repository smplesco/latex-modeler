// Interactive and presentation built-ins: sliders and toggles the reader can drag, slides with speaker notes,
// and simulation helpers (ODE solving, springs, seeded random numbers).
import { Vec, binop, isObj, typeName } from './values';
import { morphCode } from './morphcode';
import { num, vec } from './builtins';

export interface Control { name: string; label: string; kind: 'slider' | 'toggle'; min: number; max: number; step: number; value: number; def: number; line: number }
export interface Slide { title: string; notes: string; line: number }
/** a question for students in classroom mode: ask("Drag a until …", {type: "slider", slider: "a", answer: 2}) */
export type AskType = 'expr' | 'number' | 'choice' | 'slider' | 'ink' | 'text';
export interface Ask { id: string; text: string; type: AskType; answer?: string | number; slider?: string; tol?: number; choices?: string[]; /** the slide it's on (-1: every slide) */ slide: number; line: number }
const ASK_TYPES: AskType[] = ['expr', 'number', 'choice', 'slider', 'ink', 'text'];

export function extraBuiltins(ctx: any, add: (p: any, fig?: number) => any, ink: (o: any) => string, W: (o: any) => number, B: any): Record<string, any> {
  const m = Math;
  const line = () => (ctx.sites && ctx.sites.length ? ctx.sites[0] : ctx.line);
  const control = (c: Control) => {
    if (ctx.controls.some((x: Control) => x.name === c.name)) throw new Error(`there is already a control called "${c.name}"`);
    if (ctx.controls.length >= 40) throw new Error('a page can have at most 40 sliders and toggles');
    const want = ctx.controlValues?.[c.name];
    let v = c.def;
    if (typeof want === 'number' && isFinite(want)) v = c.kind === 'toggle' ? (want ? 1 : 0) : m.min(c.max, m.max(c.min, want));
    c.value = v; ctx.controls.push(c); return v;
  };

  // ---- numbers you can drag: slider("k", 1, 0, 5) is 1 until the reader moves it
  const slider = (name: any, def: any, min: any = 0, max: any = 1, o: any = {}) => {
    if (typeof name !== 'string' || !name.trim()) throw new Error('slider needs a name first, e.g. slider("k", 1, 0, 5)');
    if (isObj(min)) { o = min; min = 0; max = 1; } else if (isObj(max)) { o = max; max = 1; }
    num(def, 'slider value'); num(min, 'slider minimum'); num(max, 'slider maximum');
    if (!(max > min)) throw new Error(`slider "${name}": the maximum (${max}) must be larger than the minimum (${min})`);
    const step = o.step !== undefined ? m.abs(num(o.step, 'slider step')) : 0;
    return control({ name: name.slice(0, 40), label: typeof o.label === 'string' ? o.label.slice(0, 120) : name.slice(0, 40), kind: 'slider', min, max, step, def: m.min(max, m.max(min, def)), value: def, line: line() });
  };
  const toggle = (name: any, def: any = 0, o: any = {}) => {
    if (typeof name !== 'string' || !name.trim()) throw new Error('toggle needs a name first, e.g. toggle("grid", 1)');
    if (isObj(def)) { o = def; def = 0; }
    return control({ name: name.slice(0, 40), label: typeof o.label === 'string' ? o.label.slice(0, 120) : name.slice(0, 40), kind: 'toggle', min: 0, max: 1, step: 1, def: def ? 1 : 0, value: 0, line: line() });
  };

  // ---- slides: everything after slide(...) belongs to that slide, everything before the first one is on every slide
  const slide = (title: any = '', o: any = {}) => {
    if (isObj(title)) { o = title; title = ''; }
    if (ctx.slides.length >= 200) throw new Error('a deck can have at most 200 slides');
    ctx.slides.push({ title: String(title).slice(0, 200), notes: typeof o.notes === 'string' ? o.notes.slice(0, 5000) : '', line: line() });
    ctx.slideNo = ctx.slides.length - 1;
    return ctx.slideNo;
  };
  const notes = (s: any) => {
    if (!ctx.slides.length) throw new Error('notes() belongs to a slide: call slide("Title") first');
    const cur: Slide = ctx.slides[ctx.slides.length - 1];
    cur.notes = (cur.notes ? cur.notes + '\n' : '') + String(s).slice(0, 5000); return null;
  };

  // ---- classroom mode: questions students answer (nothing is drawn; the class panel shows them)
  const ask = (text: any, o: any = {}) => {
    if (typeof text !== 'string' || !text.trim()) throw new Error('ask needs a question first, e.g. ask("What is the slope?", {answer: 2})');
    if (!isObj(o)) throw new Error('ask: the options go in braces, e.g. ask("…", {type: "expr", answer: "2x"})');
    const asks: Ask[] = ctx.asks ??= [];
    if (asks.length >= 100) throw new Error('a page can have at most 100 questions');
    const ans = o.answer === '' ? undefined : o.answer;   // "": no answer (students' copies of a class page have answer: "")
    if (ans !== undefined && ans !== null && typeof ans !== 'string' && typeof ans !== 'number') throw new Error('ask: the answer must be a number or a string');
    let type: AskType = o.type ?? (o.slider !== undefined ? 'slider' : Array.isArray(o.choices) ? 'choice' : typeof ans === 'number' ? 'number' : typeof ans === 'string' ? 'expr' : 'text');
    if (!ASK_TYPES.includes(type)) throw new Error(`ask: type must be one of ${ASK_TYPES.map(t => '"' + t + '"').join(', ')}`);
    const a: Ask = { id: '', text: text.slice(0, 500), type, slide: ctx.slides.length ? ctx.slides.length - 1 : -1, line: line() };
    if (o.id !== undefined) { if (typeof o.id !== 'string' || !/^[A-Za-z0-9_-]{1,40}$/.test(o.id)) throw new Error('ask: id must be a short name like "q1"'); a.id = o.id; }
    else a.id = 'q' + (asks.length + 1);
    if (asks.some(x => x.id === a.id)) throw new Error(`there is already a question with id "${a.id}"`);
    if (ans !== undefined && ans !== null) a.answer = typeof ans === 'string' ? ans.slice(0, 500) : ans;
    if (o.tol !== undefined) a.tol = m.abs(num(o.tol, 'ask tolerance'));
    if (type === 'slider') {
      if (typeof o.slider !== 'string') throw new Error('ask: a slider question names its slider, e.g. {type: "slider", slider: "a", answer: 2}');
      a.slider = o.slider.slice(0, 40);
      if (a.answer !== undefined && typeof a.answer !== 'number') throw new Error('ask: a slider answer must be a number');
    }
    if (type === 'choice') {
      if (!Array.isArray(o.choices) || o.choices.length < 2 || o.choices.length > 12) throw new Error('ask: a choice question needs 2 to 12 choices, e.g. {choices: ["A", "B"], answer: "A"}');
      a.choices = o.choices.map((c: any) => String(c).slice(0, 200));
      if (a.answer !== undefined && !a.choices!.includes(String(a.answer))) throw new Error(`ask: the answer "${a.answer}" isn't one of the choices`);
      if (a.answer !== undefined) a.answer = String(a.answer);
    }
    asks.push(a); return null;
  };

  // ---- simulation
  /** y' = f(t, y) by classic Runge–Kutta; y can be a number or a vector like (x, v) */
  const rk4 = (f: any, y: any, t0: number, t1: number, n: number) => {
    const h = (t1 - t0) / n; const out = [y]; let t = t0;
    const add2 = (a: any, b: any, s: number) => binop('+', a, binop('*', b, s));
    const check = (d: any) => { if (typeof d !== 'number' && !(d instanceof Vec)) throw new Error(`ode: the function must return a number or a vector, got ${typeName(d)}`); return d; };
    for (let i = 0; i < n; i++) {
      if (++ctx.steps > 8e6) throw new Error('execution limit reached (simulation too long?)');
      const k1 = check(ctx.call(f, [t, y]));
      const k2 = check(ctx.call(f, [t + h / 2, add2(y, k1, h / 2)]));
      const k3 = check(ctx.call(f, [t + h / 2, add2(y, k2, h / 2)]));
      const k4 = check(ctx.call(f, [t + h, add2(y, k3, h)]));
      y = add2(y, binop('+', binop('+', k1, binop('*', k2, 2)), binop('+', binop('*', k3, 2), k4)), h / 6);
      t += h; out.push(y);
    }
    return out;
  };
  const initial = (y0: any) => { if (typeof y0 !== 'number' && !(y0 instanceof Vec)) throw new Error('ode: the starting value must be a number or a vector like (x, v)'); return y0; };
  /** ode(f, y0, t1, {t0, n}) → list of n+1 states from t0 to t1 */
  const ode = (f: any, y0: any, t1: any, o: any = {}) => {
    const t0 = num(o.t0 ?? 0, 'ode start time'); num(t1, 'ode end time');
    const n = m.max(1, m.min(20000, m.round(num(o.n ?? 400, 'ode steps'))));
    return rk4(f, initial(y0), t0, t1, n);
  };
  /** odeat(f, y0, t) → the state at time t (handy with the timeline: odeat(f, y0, t)) */
  const odeat = (f: any, y0: any, t: any, o: any = {}) => {
    const t0 = num(o.t0 ?? 0, 'ode start time'); num(t, 'time');
    if (t === t0) return initial(y0);
    const dt = num(o.dt ?? 0.01, 'ode step'); const n = m.max(1, m.min(20000, m.ceil(m.abs(t - t0) / m.max(1e-6, dt))));
    const ys = rk4(f, initial(y0), t0, t, n); return ys[ys.length - 1];
  };
  /** a zig-zag spring between two points */
  const spring = (a: any, b: any, o: any = {}) => {
    const A = vec(a, 'spring start').v3(), Bp = vec(b, 'spring end').v3();
    const coils = m.max(1, m.min(60, m.round(o.coils ?? 8))), wid = o.r ?? 2.2;
    const d = [Bp[0] - A[0], Bp[1] - A[1], Bp[2] - A[2]], L = m.hypot(...d) || 1e-9;
    const u = d.map(x => x / L); const nrm = m.abs(u[2]) > 0.9 ? [1, 0, 0] : [-u[1], u[0], 0]; const nl = m.hypot(...nrm) || 1; const p = nrm.map(x => x / nl);
    const lead = m.min(L * 0.15, o.lead ?? 2.5), pts: number[][] = [A];
    const at = (s: number, off: number) => [0, 1, 2].map(k => A[k] + u[k] * s + p[k] * off);
    pts.push(at(lead, 0));
    const body = L - 2 * lead, nz = coils * 2;
    for (let i = 1; i <= nz; i++) pts.push(at(lead + body * (i - 0.5) / nz, (i % 2 ? 1 : -1) * wid));
    pts.push(at(L - lead, 0), Bp);
    return add({ kind: 'line', pts, color: ink(o), width: W(o), opacity: o.opacity ?? 1 }, a.fig || b.fig);
  };
  /** seeded random number in [0, 1): rand(i) is always the same for the same i (and seed) */
  const rand = (i: any = 0, seed: any = 0) => {
    let x = (m.imul(num(i, 'rand index') * 1000003 | 0, 0x9e3779b1) ^ m.imul(num(seed, 'rand seed') | 0, 0x85ebca6b)) >>> 0;
    x ^= x >>> 16; x = m.imul(x, 0x7feb352d) >>> 0; x ^= x >>> 15; x = m.imul(x, 0x846ca68b) >>> 0; x ^= x >>> 16;
    return (x >>> 0) / 4294967296;
  };
  /** steps(["2x + 3 = 7", {tex: "2x = 4", why: "subtract 3"}, "x = 2"], p, {each, at, hold, size, why}): the equation moves from
   *  one step to the next along the timeline (matching glyphs slide, the rest shrink away or grow in); returns the step shown */
  const steps = (list: any, p: any, o: any = {}) => {
    if (!Array.isArray(list) || !list.length) throw new Error('steps needs a list of TeX strings, like ["2x + 3 = 7", "2x = 4", "x = 2"]');
    const items = list.map((it: any, i: number) => {
      if (typeof it === 'string') return { tex: it, why: '' };
      if (it && typeof it === 'object' && typeof it.tex === 'string') return { tex: it.tex as string, why: typeof it.why === 'string' ? it.why : '' };
      throw new Error(`steps: item ${i + 1} must be a TeX string or {tex: "…", why: "…"}`);
    });
    const each = o.each !== undefined ? m.max(0.2, num(o.each, 'steps each')) : 2;
    const at = o.at !== undefined ? num(o.at, 'steps at') : 0;
    const hold = o.hold !== undefined ? m.max(0, m.min(0.95, num(o.hold, 'steps hold'))) : 0.45;
    ctx.usesT = true;                       // it moves with the timeline
    const tt = (ctx.time ?? 0) - at, n = items.length;
    let k = m.max(0, m.floor(tt / each)), u = tt / each - k, s = 0;
    if (tt < 0) { k = 0; u = 0; }
    if (k >= n - 1) { k = n - 1; s = 0; } else if (u > hold) s = (u - hold) / (1 - hold);
    const shown = s > 0 ? k + 1 : k;
    const size = o.size !== undefined ? num(o.size, 'steps size') : 14;
    const src = s > 0 ? morphCode(items[k].tex, items[k + 1].tex, s) : items[k].tex;
    B.tex(src, p, { size, anchor: o.anchor ?? 'c', color: o.color, display: o.display, face: o.face });
    const why = items[shown].why;
    if (why && o.why !== false && o.why !== 0) {
      const [x, y, z] = vec(p, 'steps position').v3();
      const ws = o.whySize !== undefined ? num(o.whySize, 'whySize') : m.max(6.5, size * 0.55);
      B.tex(/^\\/.test(why) ? why : '\\text{' + why + '}', new Vec([x, y - (o.whyGap !== undefined ? num(o.whyGap, 'whyGap') : size * 0.62 + 2), z], p.fig), { size: ws, anchor: o.anchor ?? 'c', color: o.whyColor ?? '#6b7280', opacity: s > 0 ? m.min(1, s * 2) : 1 });
    }
    return shown;
  };
  return { slider, toggle, slide, notes, ask, ode, odeat, spring, rand, steps };
}
