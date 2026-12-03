// The physics laws "type a law" recognises. Each law lists its quantities (with the other symbols people
// write for them), the forms it is typed in, how to solve it for each quantity, and the .lmdl code for its
// scene, free-body diagram and lab. Values are in the units shown on the sliders; k converts them to SI.
// Scenes draw inside the box (15, 160)–(100, 250); free-body diagrams sit around (57.5, 128).
const raw = String.raw;

export interface LawQ {
  id: string; tex: string; name: string; unit: string;
  def: number; min: number; max: number; step?: number;
  /** other symbols people write for it */
  alias?: string[];
  /** SI value of one slider unit (e.g. 1e-6 for µC) */
  k?: number;
  /** a constant of nature: never a slider */
  fixed?: boolean;
  /** may be left out of the typed equation; it then takes `omit` (or def) */
  opt?: boolean; omit?: number;
  /** can be negative (checked with both signs) */
  neg?: boolean;
}
export interface LawLab {
  title: string; vary: string; meas: string;
  /** x values to measure at (code), the uncertainty of each reading (code, in the measured quantity's units) and how it is written */
  xs: string; dy: string; dyTex: string;
  /** what is plotted, from x (varied) and y (measured); dY from y and its uncertainty e */
  X: string; Y: string; dY: string; xl: string; yl: string;
  /** what the gradient equals, the quantity it gives, and how (code using the gradient s), in SI */
  slope: string; find: string; from: string;
  /** a relative uncertainty for each reading (code), on top of dy */
  rel?: string;
}
export interface Law {
  id: string; name: string; topic: string;
  q: LawQ[];
  /** typed forms, each solved for its left-hand side; the first is the main one */
  forms: string[];
  /** the law solved for the other quantities */
  solve: Record<string, string>;
  graph?: string;
  scene: string; fbd?: string; lab?: LawLab;
  note?: string; dur?: number;
  /** a short label for the start screen's "type a law" chips */
  chip?: string;
}

const Q = (id: string, tex: string, name: string, unit: string, def: number, min: number, max: number, more: Partial<LawQ> = {}): LawQ => ({ id, tex, name, unit, def, min, max, ...more });
const deg = Math.PI / 180;
const g = (): LawQ => Q('g', 'g', 'gravitational field strength', '\\mathrm{m/s^2}', 9.81, 1.6, 25, { step: 0.01, opt: true });
const C = {
  G: Q('G', 'G', 'gravitational constant', '\\mathrm{N\\,m^2/kg^2}', 6.674e-11, 6.674e-11, 6.674e-11, { fixed: true }),
  ke: Q('k', 'k', 'Coulomb constant', '\\mathrm{N\\,m^2/C^2}', 8.988e9, 8.988e9, 8.988e9, { fixed: true }),
  h: Q('h', 'h', 'Planck constant', '\\mathrm{J\\,s}', 6.626e-34, 6.626e-34, 6.626e-34, { fixed: true }),
  c: Q('c', 'c', 'speed of light', '\\mathrm{m/s}', 2.998e8, 2.998e8, 2.998e8, { fixed: true }),
  R: Q('R', 'R', 'gas constant', '\\mathrm{J/(mol\\,K)}', 8.314, 8.314, 8.314, { fixed: true }),
  sigma: Q('sigma', '\\sigma', 'Stefan–Boltzmann constant', '\\mathrm{W/(m^2 K^4)}', 5.670e-8, 5.670e-8, 5.670e-8, { fixed: true }),
  b: Q('b', 'b', 'Wien constant', '\\mathrm{m\\,K}', 2.898e-3, 2.898e-3, 2.898e-3, { fixed: true }),
  mu0: Q('mu_0', '\\mu_0', 'permeability of free space', '\\mathrm{T\\,m/A}', 1.2566e-6, 1.2566e-6, 1.2566e-6, { fixed: true }),
};

// ---------------------------------------------------------------- scene pieces
const timeTag = raw`tex("t = " + fmt(t, 2) + "\,\mathrm{s}", (18, 164), {size: 8, anchor: "w", color: "#6b7280"})`;
const floor = (y: number) => raw`line((18, ${y}), (97, ${y}), {width: 0.4})
for k in 20 { line((19 + k * 4, ${y}), (17 + k * 4, ${y - 2.5}), {width: 0.15, color: "#9aa1aa"}) }`;
/** a cart at page x = X on the floor at y, with a velocity arrow of length vl (mm) */
const cart = (y: number) => raw`rect((X - 7, ${y + 1.6}), (14, 7), {fill: "#2b6cb0", stroke: "#1d4f86"})
dot((X - 4, ${y + 1.6}), {r: 1.5, color: "#333"})
dot((X + 4, ${y + 1.6}), {r: 1.5, color: "#333"})`;
const circuitBox = raw`line((28, 182), (28, 232), (88, 232), (88, 182), (28, 182), {width: 0.45})
line((24, 205), (32, 205), {width: 0.6})
line((26, 201), (30, 201), {width: 0.6})
rect((24, 200), (8, 8), {fill: "#ffffff"})
line((23, 208), (33, 208), {width: 0.6})
line((25.5, 202), (30.5, 202), {width: 0.6})
tex("+", (35, 209), {size: 7})`;
/** current dots running round the loop at a speed set by I */
const flow = raw`for k in 0..16 {
  u = (k / 16 + 0.08 * t * min(I, 6)) % 1
  per = 2 * (50 + 60)
  s = u * per
  pt = s < 60 ? (28 + s, 232) : s < 110 ? (88, 232 - (s - 60)) : s < 170 ? (88 - (s - 110), 182) : (28, 182 + (s - 170))
  dot(pt, {r: 0.7, color: "#e08a1e"})
}`;

const kinScene = (x0: string) => raw`tt = min(t, t_)
xs(s) = ${x0} + v_0 * s + a * s^2 / 2
xsamp = map(linspace(0, t_, 24), s => xs(s))
xa = min(min(xsamp), 0)
xb = max(max(xsamp), xa + 1)
px(xv) = 24 + 66 * (xv - xa) / (xb - xa)
${floor(190)}
X = px(xs(tt))
${cart(190)}
vel = v_0 + a * tt
vm = max(abs(v_0), abs(v_0 + a * t_), 0.5)
if abs(vel) > 0.01 { arrow((X, 205), (X + 18 * vel / vm, 205), {color: "#2e9e5b", width: 0.4}) }
tex("v = " + fmt(vel, 1) + "\,\mathrm{m/s}", (X, 211), {size: 8, color: "#2e9e5b"})
tex("t = " + fmt(tt, 2) + "\,\mathrm{s}", (18, 164), {size: 8, anchor: "w", color: "#6b7280"})
tex("\text{press play: the motion replays up to } t", (97, 164), {size: 6.5, anchor: "e", color: "#6b7280"})`;
const photonScene = raw`lam = 2.998e8 / f * 1e9
col = lam < 380 ? "#7a3fd0" : lam > 750 ? "#8a1010" : hsl(clamp(270 - (lam - 380) * 0.73, 0, 270), 90, 50)
wl = clamp(lam / 40, 2, 30)
env(s) = exp(-((s - 37) / 16)^2)
curve(s => (20 + s, 205 + 14 * env(s) * sin(2 * pi * (s / wl - t))), 0, 74, {n: 500, width: 0.45, color: col})
tex("\lambda = " + sci(lam, 3) + "\,\mathrm{nm}", (57.5, 228), {size: 8.5})
tex(lam < 380 ? "\text{ultraviolet}" : lam > 750 ? "\text{infrared}" : "\text{visible light}", (57.5, 236), {size: 7.5, color: "#6b7280"})
tex("\text{higher frequency: shorter wavelength, more energy per photon}", (57.5, 166), {size: 6.3, color: "#6b7280"})`;

export const LAWS: Law[] = [
  // ============================================================ oscillations
  {
    id: 'pendulum', name: 'Simple pendulum', topic: 'Oscillations', chip: 'pendulum period',
    q: [Q('T', 'T', 'period', '\\mathrm{s}', 2, 0.4, 4, { step: 0.01, alias: ['T_p'] }), Q('L', 'L', 'length', '\\mathrm{m}', 1, 0.1, 3, { step: 0.01, alias: ['l', 'ell'] }), g()],
    forms: [raw`T = 2\pi\sqrt{\frac{L}{g}}`], solve: { L: raw`L = \frac{g T^2}{4\pi^2}`, g: raw`g = \frac{4\pi^2 L}{T^2}` }, graph: 'L',
    scene: raw`piv = (57.5, 240)
Lp = min(68, 12 + 19 * L)
th = 0.3 * cos(2 * pi * t / T)
bob = piv + Lp * (sin(th), -cos(th))
line((42, 240), (73, 240), {width: 0.6})
for k in 8 { line((43 + k * 4, 240), (41 + k * 4, 243.5), {width: 0.2}) }
line(piv, piv + (0, -Lp - 5), {dash: 0.8, width: 0.15, color: "#9aa1aa"})
arc(piv, 9, -pi / 2, -pi / 2 + th, {color: "#d64545", width: 0.25})
line(piv, bob, {width: 0.35})
dot(bob, {r: 2.6, color: "#2b6cb0"})
tex("L", piv + 0.5 * Lp * (sin(th), -cos(th)) + (3, 0), {size: 9, anchor: "w"})
${timeTag}
tex("\text{small swings: } T \text{ doesn't depend on the mass}", (97, 164), {size: 6.5, anchor: "e", color: "#6b7280"})`,
    fbd: raw`th0 = 0.3
fbd((45, 133), [{F: (0, -g), label: "\vec F_g"}, {F: g * cos(th0) * (-sin(th0), cos(th0)), label: "\vec F_T"}], {net: true, len: 18, title: "\text{the bob at the end of a swing, 1 kg}"})`,
    lab: { title: 'measure g with a pendulum', vary: 'L', meas: 'T', xs: 'linspace(0.2, 1.2, 6)', dy: '0.02', dyTex: raw`0.02\,\mathrm{s}`, X: 'x', Y: 'y^2', dY: '2 * y * e', xl: raw`L\ (\mathrm{m})`, yl: raw`T^2\ (\mathrm{s^2})`, slope: raw`\frac{4\pi^2}{g}`, find: 'g', from: '4 * pi^2 / s' },
  },
  {
    id: 'spring-period', name: 'Mass on a spring', topic: 'Oscillations', chip: 'spring period',
    q: [Q('T', 'T', 'period', '\\mathrm{s}', 1.4, 0.2, 5, { step: 0.01 }), Q('m', 'm', 'mass', '\\mathrm{kg}', 1, 0.1, 5, { step: 0.01 }), Q('k', 'k', 'spring constant', '\\mathrm{N/m}', 20, 1, 100, { step: 0.5 })],
    forms: [raw`T = 2\pi\sqrt{\frac{m}{k}}`], solve: { m: raw`m = \frac{k T^2}{4\pi^2}`, k: raw`k = \frac{4\pi^2 m}{T^2}` }, graph: 'm',
    scene: raw`X = 62 + 14 * cos(2 * pi * t / T)
rect((18, 186), (3, 34), {fill: "#cfd5dc"})
line((21, 186), (97, 186), {width: 0.4})
spring((21, 193), (X - 7, 193), {coils: 10, r: 2.6, width: 0.3})
rect((X - 7, 186), (14, 14), {fill: "#2b6cb0", stroke: "#1d4f86"})
tex("m", (X, 193), {size: 10, color: "#ffffff"})
line((62, 182), (62, 206), {dash: 0.8, width: 0.15, color: "#9aa1aa"})
tex("\text{equilibrium}", (62, 208), {size: 6.5, color: "#6b7280"})
arrow((62, 214), (X, 214), {color: "#d64545", width: 0.3})
tex("x", ((62 + X) / 2, 217.5), {size: 8, color: "#d64545"})
${timeTag}`,
    fbd: raw`fbd((45, 133), [{F: (-k * 0.1, 0), label: "\vec F_s"}, {F: (0, -9.81 * m), label: "\vec F_g"}, {F: (0, 9.81 * m), label: "\vec F_N"}], {box: 8, net: true, len: 18, title: "\text{the block pulled out } 0.1\,\mathrm{m}"})`,
    lab: { title: 'find a spring constant from the period', vary: 'm', meas: 'T', xs: 'linspace(0.2, 1.2, 6)', dy: '0.02', dyTex: raw`0.02\,\mathrm{s}`, X: 'x', Y: 'y^2', dY: '2 * y * e', xl: raw`m\ (\mathrm{kg})`, yl: raw`T^2\ (\mathrm{s^2})`, slope: raw`\frac{4\pi^2}{k}`, find: 'k', from: '4 * pi^2 / s' },
  },
  // ============================================================ forces
  {
    id: 'hooke', name: "Hooke's law", topic: 'Forces', chip: "Hooke's law",
    q: [Q('F', 'F', 'force', '\\mathrm{N}', 6, 0.1, 50, { step: 0.1, alias: ['F_s', 'F_sp'] }), Q('k', 'k', 'spring constant', '\\mathrm{N/m}', 40, 1, 200, { step: 0.5 }), Q('x', 'x', 'extension', '\\mathrm{m}', 0.15, 0.005, 0.5, { step: 0.005, alias: ['Delta_x', 'Delta_l', 'Delta_L', 'e'] })],
    forms: [raw`F = kx`], solve: { k: raw`k = \frac{F}{x}`, x: raw`x = \frac{F}{k}` }, graph: 'x',
    scene: hookeScene(1),
    fbd: raw`fbd((45, 133), [{F: (-k * x, 0), label: "\vec F_{\text{spring}}"}, {F: (k * x, 0), label: "\vec F_{\text{hand}}"}, {F: (0, -9.81), label: "\vec F_g"}, {F: (0, 9.81), label: "\vec F_N"}], {box: 8, net: true, len: 18, title: "\text{the end block, held still (1 kg)}"})`,
    lab: { title: 'stretch a spring and find k', vary: 'x', meas: 'F', xs: 'linspace(0.05, 0.3, 6)', dy: '0.2', dyTex: raw`0.2\,\mathrm{N}`, X: 'x', Y: 'y', dY: 'e', xl: raw`x\ (\mathrm{m})`, yl: raw`F\ (\mathrm{N})`, slope: 'k', find: 'k', from: 's' },
  },
  {
    id: 'hooke-signed', name: "Hooke's law (restoring force)", topic: 'Forces',
    q: [Q('F', 'F', 'spring force', '\\mathrm{N}', -6, -50, 50, { step: 0.1, neg: true, alias: ['F_s', 'F_sp'] }), Q('k', 'k', 'spring constant', '\\mathrm{N/m}', 40, 1, 200, { step: 0.5 }), Q('x', 'x', 'displacement', '\\mathrm{m}', 0.15, -0.5, 0.5, { step: 0.005, neg: true, alias: ['Delta_x'] })],
    forms: [raw`F = -kx`], solve: { k: raw`k = -\frac{F}{x}`, x: raw`x = -\frac{F}{k}` }, graph: 'x',
    scene: hookeScene(-1),
    fbd: raw`fbd((45, 133), [{F: (F, 0), label: "\vec F_{\text{spring}}"}, {F: (0, -9.81), label: "\vec F_g"}, {F: (0, 9.81), label: "\vec F_N"}], {box: 8, net: true, len: 18, title: "\text{the block, let go (1 kg)}"})`,
    lab: { title: 'stretch a spring and find k', vary: 'x', meas: 'F', xs: 'linspace(0.05, 0.3, 6)', dy: '0.2', dyTex: raw`0.2\,\mathrm{N}`, X: 'x', Y: '-y', dY: 'e', xl: raw`x\ (\mathrm{m})`, yl: raw`-F\ (\mathrm{N})`, slope: 'k', find: 'k', from: 's' },
  },
  {
    id: 'newton2', name: "Newton's second law", topic: 'Forces', chip: 'F = ma',
    q: [Q('F', 'F', 'net force', '\\mathrm{N}', 6, 0.1, 40, { step: 0.1, alias: ['F_net', 'Sigma_F', 'F_{net}'] }), Q('m', 'm', 'mass', '\\mathrm{kg}', 2, 0.1, 20, { step: 0.1 }), Q('a', 'a', 'acceleration', '\\mathrm{m/s^2}', 3, 0.1, 20, { step: 0.05, alias: ['a_net'] })],
    forms: [raw`F = ma`], solve: { m: raw`m = \frac{F}{a}`, a: raw`a = \frac{F}{m}` }, graph: 'm',
    scene: raw`${floor(186)}
tt = t % 4
X = 26 + 62 * (tt / 4)^2
s = 6 + 5 * (m / 20)^(1 / 3)
rect((X - s, 186), (2 * s, 2 * s), {fill: "#2b6cb0", stroke: "#1d4f86"})
tex("m", (X, 186 + s), {size: 9, color: "#ffffff"})
arrow((X + s, 186 + s), (X + s + 4 + 18 * F / 40, 186 + s), {color: "#d64545", width: 0.45})
tex("F", (X + s + 6 + 18 * F / 40, 186 + s), {size: 9, color: "#d64545", anchor: "w"})
tex("a = " + sci(a, 3) + "\,\mathrm{m/s^2}", (57.5, 220), {size: 9})
tex("\text{starts from rest; the floor has no friction}", (57.5, 213), {size: 6.5, color: "#6b7280"})
${timeTag}`,
    fbd: raw`fbd((45, 133), [{F: (0, -9.81 * m), label: "\vec F_g"}, {F: (0, 9.81 * m), label: "\vec F_N"}, {F: (F, 0), label: "\vec F"}], {box: 8, net: true, len: 18, title: "\text{the block}"})`,
    lab: { title: 'find a mass from force and acceleration', vary: 'F', meas: 'a', xs: 'linspace(2, 12, 6)', dy: '0.1', dyTex: raw`0.1\,\mathrm{m/s^2}`, X: 'x', Y: 'y', dY: 'e', xl: raw`F\ (\mathrm{N})`, yl: raw`a\ (\mathrm{m/s^2})`, slope: raw`\frac{1}{m}`, find: 'm', from: '1 / s' },
  },
  {
    id: 'friction', name: 'Friction', topic: 'Forces', chip: 'friction',
    q: [Q('f', 'f', 'friction force', '\\mathrm{N}', 6, 0, 60, { step: 0.1, alias: ['F_f', 'f_k', 'f_s', 'F_fr', 'F_friction'] }), Q('mu', '\\mu', 'coefficient of friction', '', 0.3, 0.02, 1.2, { step: 0.01, alias: ['mu_k', 'mu_s'] }), Q('N', 'N', 'normal force', '\\mathrm{N}', 20, 1, 100, { step: 0.5, alias: ['F_N', 'F_n', 'R'] })],
    forms: [raw`f = \mu N`], solve: { mu: raw`\mu = \frac{f}{N}`, N: raw`N = \frac{f}{\mu}` }, graph: 'N',
    scene: raw`${floor(190)}
X = 30 + 50 * ((t / 6) % 1)
rect((X - 8, 190), (16, 11), {fill: "#2b6cb0", stroke: "#1d4f86"})
line((X + 8, 195.5), (X + 22, 195.5), {width: 0.3, color: "#555"})
arrow((X + 8, 200), (X + 8 + 16 * f / 60 + 3, 200), {color: "#d64545", width: 0.4})
arrow((X - 8, 191.5), (X - 8 - 16 * f / 60 - 3, 191.5), {color: "#e08a1e", width: 0.4})
tex("f", (X - 12 - 16 * f / 60, 194.5), {size: 8.5, color: "#e08a1e"})
tex("\text{pulled at a steady speed: the pull equals } f", (57.5, 220), {size: 7, color: "#6b7280"})
${timeTag}`,
    fbd: raw`fbd((45, 133), [{F: (0, -N), label: "\vec F_g"}, {F: (0, N), label: "\vec F_N"}, {F: (f, 0), label: "\vec F_{\text{pull}}"}, {F: (-f, 0), label: "\vec f"}], {box: 8, net: true, len: 18, title: "\text{steady speed: the forces balance}"})`,
    lab: { title: 'find the coefficient of friction', vary: 'N', meas: 'f', xs: 'linspace(5, 30, 6)', dy: '0.3', dyTex: raw`0.3\,\mathrm{N}`, X: 'x', Y: 'y', dY: 'e', xl: raw`N\ (\mathrm{N})`, yl: raw`f\ (\mathrm{N})`, slope: raw`\mu`, find: 'mu', from: 's' },
  },
  {
    id: 'centripetal-a', name: 'Centripetal acceleration', topic: 'Forces', chip: 'centripetal',
    q: [Q('a_c', 'a_c', 'centripetal acceleration', '\\mathrm{m/s^2}', 8, 0.1, 100, { step: 0.1, alias: ['a', 'a_r'] }), Q('v', 'v', 'speed', '\\mathrm{m/s}', 4, 0.2, 20, { step: 0.05 }), Q('r', 'r', 'radius', '\\mathrm{m}', 2, 0.1, 10, { step: 0.05, alias: ['R'] })],
    forms: [raw`a_c = \frac{v^2}{r}`], solve: { v: raw`v = \sqrt{a_c r}`, r: raw`r = \frac{v^2}{a_c}` }, graph: 'v',
    scene: circleScene('\\vec a_c'),
    lab: { title: 'speed squared against acceleration', vary: 'v', meas: 'a_c', xs: 'linspace(1, 6, 6)', dy: '0.3', dyTex: raw`0.3\,\mathrm{m/s^2}`, X: 'x^2', Y: 'y', dY: 'e', xl: raw`v^2\ (\mathrm{m^2/s^2})`, yl: raw`a_c\ (\mathrm{m/s^2})`, slope: raw`\frac{1}{r}`, find: 'r', from: '1 / s' },
  },
  {
    id: 'centripetal-f', name: 'Centripetal force', topic: 'Forces',
    q: [Q('F_c', 'F_c', 'centripetal force', '\\mathrm{N}', 16, 0.1, 200, { step: 0.1, alias: ['F', 'F_net', 'F_T', 'T'] }), Q('m', 'm', 'mass', '\\mathrm{kg}', 2, 0.1, 10, { step: 0.05 }), Q('v', 'v', 'speed', '\\mathrm{m/s}', 4, 0.2, 20, { step: 0.05 }), Q('r', 'r', 'radius', '\\mathrm{m}', 2, 0.1, 10, { step: 0.05, alias: ['R'] })],
    forms: [raw`F_c = \frac{m v^2}{r}`], solve: { m: raw`m = \frac{F_c r}{v^2}`, v: raw`v = \sqrt{\frac{F_c r}{m}}`, r: raw`r = \frac{m v^2}{F_c}` }, graph: 'v',
    scene: circleScene('\\vec F_T'),
    fbd: raw`fbd((45, 133), [{F: (-F_c, 0), label: "\vec F_T"}], {net: true, len: 18, title: "\text{seen from above: the string's pull is the net force}"})`,
    lab: { title: 'find the mass from the string tension', vary: 'v', meas: 'F_c', xs: 'linspace(1, 6, 6)', dy: '0.5', dyTex: raw`0.5\,\mathrm{N}`, X: 'x^2', Y: 'y', dY: 'e', xl: raw`v^2\ (\mathrm{m^2/s^2})`, yl: raw`F_c\ (\mathrm{N})`, slope: raw`\frac{m}{r}`, find: 'm', from: 's * r' },
  },
  {
    id: 'gravitation', name: "Newton's law of gravitation", topic: 'Fields', chip: 'gravitation',
    q: [Q('F', 'F', 'gravitational force', '\\mathrm{N}', 8000, 1, 1e6, { alias: ['F_g', 'F_G'] }), C.G, Q('m_1', 'M', 'planet mass', '10^{24}\\,\\mathrm{kg}', 5.97, 0.1, 20, { step: 0.01, k: 1e24, alias: ['M', 'M_E'] }), Q('m_2', 'm', 'satellite mass', '\\mathrm{kg}', 1000, 10, 5000, { step: 10, alias: ['m'] }), Q('r', 'r', 'distance between centres', '\\mathrm{km}', 7000, 6400, 50000, { step: 50, k: 1000, alias: ['d', 'R'] })],
    forms: [raw`F = \frac{G m_1 m_2}{r^2}`], solve: { m_1: raw`m_1 = \frac{F r^2}{G m_2}`, m_2: raw`m_2 = \frac{F r^2}{G m_1}`, r: raw`r = \sqrt{\frac{G m_1 m_2}{F}}` }, graph: 'r',
    scene: raw`pc = (32, 205)
R0 = 6 + 6 * (m_1 / 2e25)^(1 / 3)
X = min(94, pc.x + R0 + 6 + 52 * (r / 1000 - 6400) / 43600)
circle(pc, R0, {fill: "#7fb3e6", stroke: "#2b6cb0"})
dot((X, 205), {r: 1.8, color: "#444"})
line(pc, (X, 205), {dash: 0.8, width: 0.15, color: "#9aa1aa"})
Fa = 6 + 12 * min(1, F / 20000)
arrow((X, 205), (X - Fa, 205), {color: "#d64545", width: 0.4})
arrow((pc.x + R0, 209), (pc.x + R0 + Fa, 209), {color: "#d64545", width: 0.4})
tex("r", ((pc.x + X) / 2, 200), {size: 9})
tex("\text{equal and opposite forces: each pulls the other}", (57.5, 230), {size: 7, color: "#6b7280"})`,
  },
  {
    id: 'orbit', name: 'Orbital speed', topic: 'Fields', chip: 'orbital speed',
    q: [Q('v', 'v', 'orbital speed', '\\mathrm{km/s}', 7.5, 0.5, 12, { step: 0.01, k: 1000 }), C.G, Q('M', 'M', 'planet mass', '10^{24}\\,\\mathrm{kg}', 5.97, 0.1, 20, { step: 0.01, k: 1e24 }), Q('r', 'r', 'orbit radius', '\\mathrm{km}', 7000, 6400, 50000, { step: 50, k: 1000, alias: ['R'] })],
    forms: [raw`v = \sqrt{\frac{GM}{r}}`], solve: { M: raw`M = \frac{v^2 r}{G}`, r: raw`r = \frac{GM}{v^2}` }, graph: 'r', dur: 10,
    scene: raw`pc = (57.5, 205)
Rp = 9
ro = Rp + 30 * (r / 1000 - 6400) / 43600 + 3
circle(pc, Rp, {fill: "#7fb3e6", stroke: "#2b6cb0"})
circle(pc, ro, {dash: 0.8, width: 0.15, color: "#9aa1aa"})
Tp = 2 * pi * r / v
an = 2 * pi * t / 10
P = pc + ro * (cos(an), sin(an))
dot(P, {r: 1.5, color: "#444"})
arrow(P, P + 10 * (-sin(an), cos(an)), {color: "#2e9e5b", width: 0.35})
arrow(P, P - 7 * (cos(an), sin(an)), {color: "#d64545", width: 0.35})
tex("\text{one orbit takes } " + sci(Tp / 3600, 3) + "\,\mathrm{h}", (57.5, 167), {size: 8})
tex("\text{gravity supplies the centripetal force}", (57.5, 245), {size: 6.5, color: "#6b7280"})`,
  },
  // ============================================================ motion
  {
    id: 'suvat-v', name: 'Velocity with constant acceleration', topic: 'Motion', chip: 'v = u + at',
    q: [Q('v', 'v', 'final velocity', '\\mathrm{m/s}', 10, -20, 40, { step: 0.1, neg: true, alias: ['v_f'] }), Q('v_0', 'v_0', 'initial velocity', '\\mathrm{m/s}', 2, -10, 20, { step: 0.1, opt: true, omit: 0, neg: true, alias: ['u', 'v_i', 'v_1'] }), Q('a', 'a', 'acceleration', '\\mathrm{m/s^2}', 2, -10, 10, { step: 0.05, neg: true }), Q('t', 't', 'time', '\\mathrm{s}', 4, 0.1, 10, { step: 0.05 })],
    forms: [raw`v = v_0 + at`], solve: { v_0: raw`v_0 = v - at`, a: raw`a = \frac{v - v_0}{t}`, t: raw`t = \frac{v - v_0}{a}` }, graph: 't', dur: 10,
    scene: kinScene('0'),
    lab: { title: 'velocity at timed gates', vary: 't', meas: 'v', xs: 'linspace(0.5, 3, 6)', dy: '0.1', dyTex: raw`0.1\,\mathrm{m/s}`, X: 'x', Y: 'y', dY: 'e', xl: raw`t\ (\mathrm{s})`, yl: raw`v\ (\mathrm{m/s})`, slope: 'a', find: 'a', from: 's' },
  },
  {
    id: 'suvat-x', name: 'Position with constant acceleration', topic: 'Motion', chip: 'x = x₀ + v₀t + ½at²',
    q: [Q('x', 'x', 'position', '\\mathrm{m}', 20, -50, 200, { step: 0.1, neg: true, alias: ['s', 'd', 'h', 'Delta_x', 'y'] }), Q('x_0', 'x_0', 'starting position', '\\mathrm{m}', 0, -20, 20, { step: 0.1, opt: true, omit: 0, neg: true, alias: ['s_0', 'y_0', 'x_i'] }), Q('v_0', 'v_0', 'initial velocity', '\\mathrm{m/s}', 2, -10, 20, { step: 0.1, opt: true, omit: 0, neg: true, alias: ['u', 'v_i'] }), Q('a', 'a', 'acceleration', '\\mathrm{m/s^2}', 2, -10, 10, { step: 0.05, neg: true, alias: ['g'] }), Q('t', 't', 'time', '\\mathrm{s}', 4, 0.1, 10, { step: 0.05 })],
    forms: [raw`x = x_0 + v_0 t + \frac{1}{2}at^2`], solve: { x_0: raw`x_0 = x - v_0 t - \frac{1}{2}at^2`, v_0: raw`v_0 = \frac{x - x_0}{t} - \frac{1}{2}at`, a: raw`a = \frac{2(x - x_0 - v_0 t)}{t^2}`, t: raw`t = \frac{\sqrt{v_0^2 + 2a(x - x_0)} - v_0}{a}` }, graph: 't', dur: 10,
    scene: kinScene('x_0'),
    lab: { title: 'linearise the motion', vary: 't', meas: 'x', xs: 'linspace(0.5, 3, 6)', dy: '0.1', dyTex: raw`0.1\,\mathrm{m}`, X: 'x', Y: '(y - x_0) / x', dY: 'e / x', xl: raw`t\ (\mathrm{s})`, yl: raw`\frac{x - x_0}{t}\ (\mathrm{m/s})`, slope: raw`\tfrac{1}{2}a`, find: 'a', from: '2 * s' },
  },
  {
    id: 'suvat-v2', name: 'Speed after a distance', topic: 'Motion', chip: 'v² = u² + 2aΔx',
    q: [Q('v', 'v', 'final speed', '\\mathrm{m/s}', 10, 0, 40, { step: 0.1, alias: ['v_f'] }), Q('v_0', 'v_0', 'initial speed', '\\mathrm{m/s}', 2, 0, 20, { step: 0.1, opt: true, omit: 0, alias: ['u', 'v_i'] }), Q('a', 'a', 'acceleration', '\\mathrm{m/s^2}', 2, 0.05, 10, { step: 0.05, alias: ['g'] }), Q('Delta_x', '\\Delta x', 'distance', '\\mathrm{m}', 24, 0.5, 100, { step: 0.1, alias: ['s', 'd', 'x', 'h', 'Delta_s', 'Delta_y'] })],
    forms: [raw`v = \sqrt{v_0^2 + 2a\Delta x}`], solve: { v_0: raw`v_0 = \sqrt{v^2 - 2a\Delta x}`, a: raw`a = \frac{v^2 - v_0^2}{2\Delta x}`, Delta_x: raw`\Delta x = \frac{v^2 - v_0^2}{2a}` }, graph: 'Delta_x',
    scene: raw`${floor(190)}
xa = 24
xb = 92
line((xa, 190), (xa, 206), {dash: 0.6, width: 0.2, color: "#9aa1aa"})
line((xb, 190), (xb, 206), {dash: 0.6, width: 0.2, color: "#9aa1aa"})
arrow((xa, 210), (xb, 210), {both: true, width: 0.2})
tex("\Delta x", ((xa + xb) / 2, 214), {size: 8.5})
u = (t / 4) % 1
X = xa + (xb - xa) * u
sp = sqrt(max(0, v_0^2 + 2 * a * Delta_x * u))
${cart(190)}
vm = max(abs(v), abs(v_0), 0.5)
arrow((X, 200), (X + 16 * sp / vm, 200), {color: "#2e9e5b", width: 0.35})
tex("v = " + fmt(sp, 1) + "\,\mathrm{m/s}", (X, 225), {size: 8, color: "#2e9e5b"})
tex("v_0", (xa, 186), {size: 8, anchor: "n"})
tex("v", (xb, 186), {size: 8, anchor: "n"})`,
    lab: { title: 'speed after different distances', vary: 'Delta_x', meas: 'v', xs: 'linspace(5, 30, 6)', dy: '0.1', dyTex: raw`0.1\,\mathrm{m/s}`, X: 'x', Y: 'y^2', dY: '2 * y * e', xl: raw`\Delta x\ (\mathrm{m})`, yl: raw`v^2\ (\mathrm{m^2/s^2})`, slope: '2a', find: 'a', from: 's / 2' },
  },
  {
    id: 'range', name: 'Range of a projectile', topic: 'Motion', chip: 'projectile range',
    q: [Q('R', 'R', 'range', '\\mathrm{m}', 20, 0.5, 80, { step: 0.1, alias: ['d', 'x', 'D', 'x_max'] }), Q('v_0', 'v_0', 'launch speed', '\\mathrm{m/s}', 15, 1, 30, { step: 0.1, alias: ['v', 'u', 'v_i'] }), Q('theta', '\\theta', 'launch angle', '^\\circ', 45, 5, 85, { step: 0.5, k: deg, alias: ['alpha', 'theta_0'] }), g()],
    forms: [raw`R = \frac{v_0^2 \sin(2\theta)}{g}`], solve: { v_0: raw`v_0 = \sqrt{\frac{R g}{\sin(2\theta)}}`, theta: raw`\theta = \frac{1}{2}\arcsin\left(\frac{R g}{v_0^2}\right)`, g: raw`g = \frac{v_0^2 \sin(2\theta)}{R}` }, graph: 'theta',
    scene: raw`th = isnan(theta) ? rad(45) : theta
Tf = 2 * v_0 * sin(th) / g
Rr = v_0^2 * sin(2 * th) / g
H = (v_0 * sin(th))^2 / (2 * g)
sc = min(70 / max(Rr, 0.01), 60 / max(H, 0.01))
o = (22, 176)
line((18, 176), (97, 176), {width: 0.4})
pos(s) = (v_0 * cos(th) * s, v_0 * sin(th) * s - g * s^2 / 2)
curve(s => o + sc * pos(s), 0, Tf, {dash: 0.8, color: "#9aa1aa", width: 0.25})
P = o + sc * pos((t % 4) / 4 * Tf)
dot(P, {r: 1.6, color: "#2b6cb0"})
arrow(o, o + 14 * (cos(th), sin(th)), {color: "#2e9e5b", width: 0.35})
tex("v_0", o + 16.5 * (cos(th), sin(th)), {size: 8, color: "#2e9e5b", anchor: "w"})
arc(o, 6, 0, th, {width: 0.2})
arrow(o + (0, -5), o + (sc * Rr, -5), {both: true, width: 0.2})
tex("R", o + (sc * Rr / 2, -8.5), {size: 8.5})
if isnan(theta) { tex("\text{out of reach at this speed}", (57.5, 240), {size: 8, color: "#d64545"}) }`,
    lab: { title: 'range against launch angle', vary: 'theta', meas: 'R', xs: 'linspace(15, 75, 7)', dy: '0.3', dyTex: raw`0.3\,\mathrm{m}`, X: 'sin(rad(2 * x))', Y: 'y', dY: 'e', xl: raw`\sin 2\theta`, yl: raw`R\ (\mathrm{m})`, slope: raw`\frac{v_0^2}{g}`, find: 'g', from: 'v_0^2 / s' },
  },
  // ============================================================ energy
  {
    id: 'kinetic', name: 'Kinetic energy', topic: 'Energy', chip: 'kinetic energy',
    q: [Q('K', 'K', 'kinetic energy', '\\mathrm{J}', 36, 0.1, 2000, { step: 0.5, alias: ['E_k', 'E_K', 'KE', 'K_E', 'E_kin'] }), Q('m', 'm', 'mass', '\\mathrm{kg}', 2, 0.1, 20, { step: 0.1 }), Q('v', 'v', 'speed', '\\mathrm{m/s}', 6, 0, 20, { step: 0.1 })],
    forms: [raw`K = \frac{1}{2}mv^2`], solve: { m: raw`m = \frac{2K}{v^2}`, v: raw`v = \sqrt{\frac{2K}{m}}` }, graph: 'v',
    scene: raw`${floor(190)}
X = 24 + 66 * ((t * max(0.05, v) / 20) % 1)
${cart(190)}
arrow((X + 8, 194), (X + 8 + 18 * v / 20, 194), {color: "#2e9e5b", width: 0.35})
tex("v", (X + 10 + 18 * v / 20, 194), {size: 8.5, color: "#2e9e5b", anchor: "w"})
energybars((70, 207), [{name: "K", value: K}], {size: (14, 30), max: 2000, values: false})
tex("K = " + sci(K, 3) + "\,\mathrm{J}", (60, 222), {size: 8.5, anchor: "e"})
tex("\text{double the speed, four times the energy}", (57.5, 245), {size: 6.5, color: "#6b7280"})`,
    lab: { title: 'energy against speed squared', vary: 'v', meas: 'K', xs: 'linspace(1, 6, 6)', dy: '1', dyTex: raw`1\,\mathrm{J}`, X: 'x^2', Y: 'y', dY: 'e', xl: raw`v^2\ (\mathrm{m^2/s^2})`, yl: raw`K\ (\mathrm{J})`, slope: raw`\tfrac{1}{2}m`, find: 'm', from: '2 * s' },
  },
  {
    id: 'potential', name: 'Gravitational potential energy', topic: 'Energy', chip: 'U = mgh',
    q: [Q('U', 'U', 'potential energy', '\\mathrm{J}', 98, 0.1, 3000, { step: 0.5, alias: ['U_g', 'E_p', 'E_g', 'PE', 'GPE', 'E_P', 'Delta_U', 'E_pot'] }), Q('m', 'm', 'mass', '\\mathrm{kg}', 2, 0.1, 20, { step: 0.1 }), g(), Q('h', 'h', 'height', '\\mathrm{m}', 5, 0.05, 15, { step: 0.05, alias: ['Delta_h', 'y', 'H'] })],
    forms: [raw`U = mgh`], solve: { m: raw`m = \frac{U}{gh}`, h: raw`h = \frac{U}{mg}`, g: raw`g = \frac{U}{mh}` }, graph: 'h',
    scene: raw`${floor(172)}
Tf = sqrt(2 * max(h, 0.001) / g)
tt = min((t % 4) / 4 * 1.3 * Tf, Tf)
y = max(0, h - g * tt^2 / 2)
sc = 58 / 15
dot((40, 175 + sc * y), {r: 2.6, color: "#2b6cb0"})
line((28, 172), (28, 172 + sc * h), {width: 0.2})
line((26, 172 + sc * h), (30, 172 + sc * h), {width: 0.2})
tex("h", (25, 172 + sc * h / 2), {size: 8.5, anchor: "e"})
energybars((62, 196), [{name: "U", value: m * g * y}, {name: "K", value: m * g * (h - y)}], {size: (28, 36), max: max(m * g * h, 1), values: false, total: true})
tex("\text{as it falls, } U \text{ turns into } K", (57.5, 246), {size: 6.5, color: "#6b7280"})`,
    lab: { title: 'energy against height', vary: 'h', meas: 'U', xs: 'linspace(1, 10, 6)', dy: '2', dyTex: raw`2\,\mathrm{J}`, X: 'x', Y: 'y', dY: 'e', xl: raw`h\ (\mathrm{m})`, yl: raw`U\ (\mathrm{J})`, slope: 'mg', find: 'm', from: 's / g' },
  },
  {
    id: 'elastic', name: 'Elastic potential energy', topic: 'Energy', chip: 'spring energy',
    q: [Q('U', 'U', 'elastic energy', '\\mathrm{J}', 0.45, 0.01, 30, { step: 0.01, alias: ['U_s', 'U_el', 'E_el', 'E_p', 'EPE', 'E_s'] }), Q('k', 'k', 'spring constant', '\\mathrm{N/m}', 40, 1, 400, { step: 1 }), Q('x', 'x', 'compression', '\\mathrm{m}', 0.15, 0.005, 0.4, { step: 0.005, alias: ['Delta_x', 'e'] })],
    forms: [raw`U = \frac{1}{2}kx^2`], solve: { k: raw`k = \frac{2U}{x^2}`, x: raw`x = \sqrt{\frac{2U}{k}}` }, graph: 'x',
    scene: raw`rect((18, 190), (3, 28), {fill: "#cfd5dc"})
line((21, 190), (97, 190), {width: 0.4})
L0 = 42
X = 21 + L0 - 80 * x
spring((21, 197), (X, 197), {coils: 10, r: 2.6, width: 0.3})
rect((X, 190), (12, 12), {fill: "#2b6cb0", stroke: "#1d4f86"})
line((21 + L0, 186), (21 + L0, 206), {dash: 0.8, width: 0.15, color: "#9aa1aa"})
arrow((21 + L0, 210), (X, 210), {color: "#d64545", width: 0.3})
tex("x", ((21 + L0 + X) / 2, 213.5), {size: 8, color: "#d64545"})
energybars((78, 207), [{name: "U", value: U}], {size: (12, 30), max: 30, values: false})
tex("U = " + sci(U, 3) + "\,\mathrm{J}", (75, 230), {size: 8.5, anchor: "e"})`,
    lab: { title: 'energy against compression squared', vary: 'x', meas: 'U', xs: 'linspace(0.05, 0.3, 6)', dy: '0.05', dyTex: raw`0.05\,\mathrm{J}`, X: 'x^2', Y: 'y', dY: 'e', xl: raw`x^2\ (\mathrm{m^2})`, yl: raw`U\ (\mathrm{J})`, slope: raw`\tfrac{1}{2}k`, find: 'k', from: '2 * s' },
  },
  {
    id: 'work', name: 'Work done by a force', topic: 'Energy', chip: 'work',
    q: [Q('W', 'W', 'work', '\\mathrm{J}', 69, 0.1, 2000, { step: 0.5, alias: ['W_F'] }), Q('F', 'F', 'force', '\\mathrm{N}', 20, 0.5, 100, { step: 0.5 }), Q('d', 'd', 'distance', '\\mathrm{m}', 4, 0.1, 20, { step: 0.05, alias: ['s', 'x', 'Delta_x', 'Delta_s'] }), Q('theta', '\\theta', 'angle to the motion', '^\\circ', 30, 0, 89, { step: 0.5, k: deg, opt: true, omit: 0, alias: ['alpha'] })],
    forms: [raw`W = Fd\cos(\theta)`], solve: { F: raw`F = \frac{W}{d\cos(\theta)}`, d: raw`d = \frac{W}{F\cos(\theta)}`, theta: raw`\theta = \arccos\left(\frac{W}{Fd}\right)` }, graph: 'd',
    scene: raw`${floor(186)}
u = (t / 5) % 1
X = 26 + 50 * u
rect((X - 7, 186), (14, 10), {fill: "#2b6cb0", stroke: "#1d4f86"})
th = isnan(theta) ? 0 : theta
Fl = 6 + 16 * F / 100
arrow((X, 191), (X, 191) + Fl * (cos(th), sin(th)), {color: "#d64545", width: 0.45})
arrow((X, 191), (X + Fl * cos(th), 191), {color: "#d64545", width: 0.25, dash: 0.7})
tex("F", (X, 191) + (Fl + 2.5) * (cos(th), sin(th)), {size: 8.5, color: "#d64545"})
arc((X, 191), 5, 0, th, {width: 0.2})
arrow((26, 178), (26 + 50 * u, 178), {width: 0.25})
tex("d", (26 + 25 * u, 174.5), {size: 8})
tex("\text{only the part of } F \text{ along the motion does work}", (57.5, 232), {size: 6.5, color: "#6b7280"})`,
    fbd: raw`fbd((45, 133), [{F: (0, -19.62), label: "\vec F_g"}, {F: (0, max(0, 19.62 - F * sin(theta))), label: "\vec F_N"}, {F: F * (cos(theta), sin(theta)), label: "\vec F"}], {box: 8, net: true, len: 18, title: "\text{a 2 kg block on a smooth floor}"})`,
    lab: { title: 'work against distance', vary: 'd', meas: 'W', xs: 'linspace(1, 8, 6)', dy: '2', dyTex: raw`2\,\mathrm{J}`, X: 'x', Y: 'y', dY: 'e', xl: raw`d\ (\mathrm{m})`, yl: raw`W\ (\mathrm{J})`, slope: raw`F\cos\theta`, find: 'F', from: 's / cos(theta)' },
  },
  {
    id: 'power', name: 'Power', topic: 'Energy', chip: 'P = Fv',
    q: [Q('P', 'P', 'power', '\\mathrm{W}', 120, 0, 5000, { step: 1 }), Q('F', 'F', 'force', '\\mathrm{N}', 40, 1, 500, { step: 1 }), Q('v', 'v', 'speed', '\\mathrm{m/s}', 3, 0.1, 20, { step: 0.05 })],
    forms: [raw`P = Fv`], solve: { F: raw`F = \frac{P}{v}`, v: raw`v = \frac{P}{F}` }, graph: 'v',
    scene: raw`${floor(186)}
X = 24 + 66 * ((t * v / 20) % 1)
${cart(186)}
arrow((X + 7, 190), (X + 7 + 6 + 14 * F / 500, 190), {color: "#d64545", width: 0.4})
tex("F", (X + 15 + 14 * F / 500, 190), {size: 8.5, color: "#d64545", anchor: "w"})
tex("P = Fv = " + sci(P, 3) + "\,\mathrm{W}", (57.5, 220), {size: 9})
tex("\text{energy delivered each second}", (57.5, 213), {size: 6.5, color: "#6b7280"})`,
    lab: { title: 'power against speed', vary: 'v', meas: 'P', xs: 'linspace(1, 6, 6)', dy: '5', dyTex: raw`5\,\mathrm{W}`, X: 'x', Y: 'y', dY: 'e', xl: raw`v\ (\mathrm{m/s})`, yl: raw`P\ (\mathrm{W})`, slope: 'F', find: 'F', from: 's' },
  },
  // ============================================================ momentum
  {
    id: 'momentum', name: 'Momentum', topic: 'Momentum', chip: 'p = mv',
    q: [Q('p', 'p', 'momentum', '\\mathrm{kg\\,m/s}', 12, -200, 200, { step: 0.5, neg: true, alias: ['P'] }), Q('m', 'm', 'mass', '\\mathrm{kg}', 2, 0.1, 20, { step: 0.1 }), Q('v', 'v', 'velocity', '\\mathrm{m/s}', 6, -20, 20, { step: 0.1, neg: true })],
    forms: [raw`p = mv`], solve: { m: raw`m = \frac{p}{v}`, v: raw`v = \frac{p}{m}` }, graph: 'v',
    scene: raw`${floor(190)}
u = (t * abs(v) / 20) % 1
X = v >= 0 ? 24 + 66 * u : 90 - 66 * u
${cart(190)}
arrow((X, 204), (X + 20 * p / 200, 204), {color: "#8a4fd6", width: 0.5})
tex("\vec p", (X + 20 * p / 200 + (p >= 0 ? 2.5 : -2.5), 204), {size: 9, color: "#8a4fd6"})
tex("p = " + sci(p, 3) + "\,\mathrm{kg\,m/s}", (57.5, 222), {size: 9})
tex("\text{momentum points the same way as the velocity}", (57.5, 244), {size: 6.5, color: "#6b7280"})`,
    lab: { title: 'momentum against velocity', vary: 'v', meas: 'p', xs: 'linspace(1, 6, 6)', dy: '0.3', dyTex: raw`0.3\,\mathrm{kg\,m/s}`, X: 'x', Y: 'y', dY: 'e', xl: raw`v\ (\mathrm{m/s})`, yl: raw`p\ (\mathrm{kg\,m/s})`, slope: 'm', find: 'm', from: 's' },
  },
  {
    id: 'impulse', name: 'Impulse', topic: 'Momentum', chip: 'impulse',
    q: [Q('J', 'J', 'impulse', '\\mathrm{N\\,s}', 6, 0, 100, { step: 0.1, alias: ['I', 'Delta_p'] }), Q('F', 'F', 'average force', '\\mathrm{N}', 300, 1, 2000, { step: 1 }), Q('Delta_t', '\\Delta t', 'contact time', '\\mathrm{ms}', 20, 1, 200, { step: 1, k: 1e-3, alias: ['t'] })],
    forms: [raw`J = F\Delta t`], solve: { F: raw`F = \frac{J}{\Delta t}`, Delta_t: raw`\Delta t = \frac{J}{F}` }, graph: 'Delta_t',
    scene: raw`F0 = frame2d((24, 178), (66, 48), (0, 220), (0, 2200), {xlabel: "t\ (\mathrm{ms})", ylabel: "F\ (\mathrm{N})", labelSize: 6})
dt = Delta_t * 1000
bump(s) = s < 0 || s > dt ? 0 : F * pi / 2 * sin(pi * s / dt)
region(F0, (x, y) => y <= bump(x - 10) && y >= 0, {fill: "#8a4fd6", opacity: 0.25})
fplot(F0, s => bump(s - 10), {color: "#8a4fd6", n: 800})
tex("\text{area} = J", F0.map((max(30, 10 + dt / 2), F * 0.8 + 200)), {size: 8, color: "#8a4fd6", anchor: "w"})
tex("\text{a longer contact time means a smaller force}", (57.5, 245), {size: 6.5, color: "#6b7280"})`,
  },
  // ============================================================ rotation
  {
    id: 'torque', name: 'Torque', topic: 'Rotation', chip: 'torque',
    q: [Q('tau', '\\tau', 'torque', '\\mathrm{N\\,m}', 10, 0, 200, { step: 0.1, alias: ['M', 'Gamma'] }), Q('r', 'r', 'distance from the pivot', '\\mathrm{m}', 0.4, 0.05, 1, { step: 0.01, alias: ['d', 'l', 'L'] }), Q('F', 'F', 'force', '\\mathrm{N}', 30, 1, 200, { step: 0.5 }), Q('theta', '\\theta', 'angle between r and F', '^\\circ', 60, 1, 179, { step: 0.5, k: deg, opt: true, omit: 90, alias: ['phi', 'alpha'] })],
    forms: [raw`\tau = rF\sin(\theta)`], solve: { r: raw`r = \frac{\tau}{F\sin(\theta)}`, F: raw`F = \frac{\tau}{r\sin(\theta)}`, theta: raw`\theta = \arcsin\left(\frac{\tau}{rF}\right)` }, graph: 'theta',
    scene: raw`piv = (26, 200)
Lr = 10 + 55 * r
th = isnan(theta) ? rad(90) : theta
tip = piv + (Lr, 0)
rect((piv.x, 198), (Lr + 3, 4), {fill: "#cfd5dc", stroke: "#666"})
circle(piv, 2.2, {fill: "#ffffff", stroke: "#333"})
dot(piv, {r: 0.6})
Fl = 8 + 14 * F / 200
arrow(tip, tip + Fl * (cos(th), sin(th)), {color: "#d64545", width: 0.45})
tex("\vec F", tip + (Fl + 3) * (cos(th), sin(th)), {size: 8.5, color: "#d64545"})
arrow(tip, tip + (0, Fl * sin(th)), {color: "#d64545", width: 0.25, dash: 0.7})
arc(tip, 5, 0, th, {width: 0.2})
tex("\theta", tip + 7.5 * (cos(th / 2), sin(th / 2)), {size: 7.5})
arrow(piv + (0, -6), tip + (0, -6), {both: true, width: 0.2})
tex("r", piv + (Lr / 2, -9.5), {size: 8.5})
arc(piv, 9, rad(20), rad(150), {color: "#8a4fd6", width: 0.35})
arrow(piv + 9 * (cos(rad(150)), sin(rad(150))), piv + 9 * (cos(rad(160)), sin(rad(160))), {color: "#8a4fd6", width: 0.35})
tex("\tau", piv + (-4, 12), {size: 8.5, color: "#8a4fd6"})`,
    fbd: raw`line((30, 133), (66, 133), {width: 0.8, color: "#9aa1aa"})
fbd((30, 133), [{F: F * (cos(theta), sin(theta)), label: "\vec F", at: (36, 0)}, {F: -F * (cos(theta), sin(theta)), label: "\vec F_{\text{pivot}}"}], {len: 14, title: "\text{force diagram: forces where they act}"})`,
    lab: { title: 'torque against lever arm', vary: 'r', meas: 'tau', xs: 'linspace(0.1, 0.6, 6)', dy: '0.3', dyTex: raw`0.3\,\mathrm{N\,m}`, X: 'x', Y: 'y', dY: 'e', xl: raw`r\ (\mathrm{m})`, yl: raw`\tau\ (\mathrm{N\,m})`, slope: raw`F\sin\theta`, find: 'F', from: 's / sin(theta)' },
  },
  {
    id: 'angular-momentum', name: 'Angular momentum', topic: 'Rotation', chip: 'L = Iω',
    q: [Q('L', 'L', 'angular momentum', '\\mathrm{kg\\,m^2/s}', 6, 0.1, 100, { step: 0.1 }), Q('I', 'I', 'moment of inertia', '\\mathrm{kg\\,m^2}', 1.5, 0.05, 10, { step: 0.05 }), Q('omega', '\\omega', 'angular speed', '\\mathrm{rad/s}', 4, 0.05, 20, { step: 0.05, alias: ['w'] })],
    forms: [raw`L = I\omega`], solve: { I: raw`I = \frac{L}{\omega}`, omega: raw`\omega = \frac{L}{I}` }, graph: 'omega',
    scene: raw`pr = onpage(axo(rad(30), rad(25)), (57.5, 198), 22)
ang = omega * t * 0.4
curve(s => pr((cos(s), sin(s), 0)), 0, 2 * pi, {n: 90, width: 0.4})
poly(map(linspace(0, 2 * pi, 60), s => pr((cos(s), sin(s), 0))), {fill: "#7fb3e6", opacity: 0.45})
for k in 0..4 { line(pr((0, 0, 0)), pr((cos(ang + k * pi / 2), sin(ang + k * pi / 2), 0)), {width: 0.25, color: "#1d4f86"}) }
dot(pr((cos(ang), sin(ang), 0)), {r: 1.3, color: "#d64545"})
Ll = 0.4 + 1.2 * L / 100
arrow(pr((0, 0, 0)), pr((0, 0, Ll)), {color: "#8a4fd6", width: 0.5})
tex("\vec L", pr((0.15, 0, Ll + 0.15)), {size: 9, color: "#8a4fd6", face: "viewer"})
tex("\text{orbit the view: } \vec L \text{ points along the axle}", (57.5, 166), {size: 6.5, color: "#6b7280"})`,
    lab: { title: 'angular momentum against angular speed', vary: 'omega', meas: 'L', xs: 'linspace(1, 6, 6)', dy: '0.2', dyTex: raw`0.2\,\mathrm{kg\,m^2/s}`, X: 'x', Y: 'y', dY: 'e', xl: raw`\omega\ (\mathrm{rad/s})`, yl: raw`L\ (\mathrm{kg\,m^2/s})`, slope: 'I', find: 'I', from: 's' },
  },
  // ============================================================ waves
  {
    id: 'wave', name: 'Wave speed', topic: 'Waves', chip: 'v = fλ',
    q: [Q('v', 'v', 'wave speed', '\\mathrm{m/s}', 4, 0.1, 400, { step: 0.1, alias: ['c'] }), Q('f', 'f', 'frequency', '\\mathrm{Hz}', 2, 0.2, 50, { step: 0.05, alias: ['nu'] }), Q('lambda', '\\lambda', 'wavelength', '\\mathrm{m}', 2, 0.1, 8, { step: 0.05 })],
    forms: [raw`v = f\lambda`], solve: { f: raw`f = \frac{v}{\lambda}`, lambda: raw`\lambda = \frac{v}{f}` }, graph: 'f',
    scene: raw`ls = 8
sc = 74 / ls
lv = min(lambda, ls)
y(s) = 205 + 12 * sin(2 * pi * (s / lv - t / 2))
curve(s => (20 + sc * s, y(s)), 0, ls, {n: 600, width: 0.4, color: "#2b6cb0"})
line((20, 205), (94, 205), {dash: 0.6, width: 0.15, color: "#9aa1aa"})
xc = lv * (0.25 + (t / 2) % 1)
arrow((20 + sc * xc, 222), (20 + sc * (xc + lv), 222), {both: true, width: 0.2})
tex("\lambda", (20 + sc * (xc + lv / 2), 225.5), {size: 9})
tex("\text{the string is } 8\,\mathrm{m} \text{ long; shown slowed down}", (57.5, 167), {size: 6.5, color: "#6b7280"})`,
    lab: { title: 'wavelength at different frequencies', vary: 'f', meas: 'lambda', xs: 'linspace(1, 6, 6)', dy: '0.03', dyTex: raw`0.03\,\mathrm{m}`, X: '1 / x', Y: 'y', dY: 'e', xl: raw`1/f\ (\mathrm{s})`, yl: raw`\lambda\ (\mathrm{m})`, slope: 'v', find: 'v', from: 's' },
  },
  {
    id: 'doppler', name: 'Doppler effect (moving source)', topic: 'Waves', chip: 'Doppler',
    q: [Q('f_o', "f'", 'observed frequency', '\\mathrm{Hz}', 500, 1, 5000, { step: 1, alias: ['f_obs', 'f_r', 'f_L', 'f_prime'] }), Q('f_s', 'f', 'source frequency', '\\mathrm{Hz}', 440, 50, 2000, { step: 1, alias: ['f', 'f_0'] }), Q('v', 'v', 'speed of sound', '\\mathrm{m/s}', 343, 200, 1500, { step: 1, opt: true, alias: ['c'] }), Q('v_s', 'v_s', 'source speed (towards you)', '\\mathrm{m/s}', 40, -300, 300, { step: 1, neg: true, alias: ['u', 'u_s'] })],
    forms: [raw`f_o = f_s \frac{v}{v - v_s}`], solve: { f_s: raw`f_s = f_o \frac{v - v_s}{v}`, v_s: raw`v_s = v\left(1 - \frac{f_s}{f_o}\right)` }, graph: 'v_s',
    scene: raw`mach = v_s / v
xs(s) = 57.5 - 18 + 20 * mach * s
now = t % 2
for k in 0..8 {
  te = 0.25 * k
  if te <= now && now - te > 0.01 { circle((xs(te), 205), 20 * (now - te), {width: 0.25, color: "#2b6cb0"}) }
}
dot((xs(now), 205), {r: 1.8, color: "#d64545"})
tex("\text{source}", (xs(now), 199), {size: 6.5, color: "#d64545"})
dot((94, 205), {r: 1.5, color: "#2e9e5b"})
tex("\text{you}", (94, 199), {size: 6.5, color: "#2e9e5b"})
tex("\text{waves bunch up ahead of a source moving towards you}", (57.5, 245), {size: 6.5, color: "#6b7280"})`,
  },
  {
    id: 'snell', name: "Snell's law", topic: 'Waves', chip: "Snell's law",
    q: [Q('theta_2', '\\theta_2', 'angle of refraction', '^\\circ', 25, 0.5, 89.5, { step: 0.5, k: deg }), Q('n_1', 'n_1', 'first refractive index', '', 1, 1, 2.5, { step: 0.01 }), Q('theta_1', '\\theta_1', 'angle of incidence', '^\\circ', 40, 0.5, 89.5, { step: 0.5, k: deg }), Q('n_2', 'n_2', 'second refractive index', '', 1.5, 1, 2.5, { step: 0.01 })],
    forms: [raw`\theta_2 = \arcsin\left(\frac{n_1 \sin(\theta_1)}{n_2}\right)`], solve: { theta_1: raw`\theta_1 = \arcsin\left(\frac{n_2 \sin(\theta_2)}{n_1}\right)`, n_1: raw`n_1 = \frac{n_2 \sin(\theta_2)}{\sin(\theta_1)}`, n_2: raw`n_2 = \frac{n_1 \sin(\theta_1)}{\sin(\theta_2)}` }, graph: 'theta_1',
    scene: raw`O = (57.5, 205)
rect((16, 161), (83, 44), {fill: "#7fb3e6", opacity: min(0.6, 0.12 + 0.3 * (n_2 - 1))})
rect((16, 205), (83, 44), {fill: "#7fb3e6", opacity: min(0.6, 0.12 + 0.3 * (n_1 - 1))})
line((16, 205), (99, 205), {width: 0.3})
line((57.5, 165), (57.5, 245), {dash: 0.7, width: 0.15, color: "#555"})
a1 = isnan(theta_1) ? rad(45) : theta_1
arrow(O + 34 * (-sin(a1), cos(a1)), O, {color: "#d64545", width: 0.4})
if isnan(theta_2) {
  arrow(O, O + 34 * (sin(a1), cos(a1)), {color: "#d64545", width: 0.4})
  tex("\text{total internal reflection}", (57.5, 182), {size: 8, color: "#d64545"})
} else {
  arrow(O, O + 34 * (sin(theta_2), -cos(theta_2)), {color: "#d64545", width: 0.4})
  arc(O, 8, -pi / 2, -pi / 2 + theta_2, {width: 0.2})
  tex("\theta_2", O + 11 * (sin(theta_2 / 2), -cos(theta_2 / 2)), {size: 7.5})
}
arc(O, 8, pi / 2, pi / 2 + a1, {width: 0.2})
tex("\theta_1", O + 11 * (-sin(a1 / 2), cos(a1 / 2)), {size: 7.5})
tex("n_1", (20, 245), {size: 8, anchor: "w"})
tex("n_2", (20, 165), {size: 8, anchor: "w"})`,
    lab: { title: 'sines of the angles', vary: 'theta_1', meas: 'theta_2', xs: 'linspace(10, 60, 6)', dy: '0.5', dyTex: raw`0.5^\circ`, X: 'sin(rad(x))', Y: 'sin(rad(y))', dY: 'cos(rad(y)) * rad(e)', xl: raw`\sin\theta_1`, yl: raw`\sin\theta_2`, slope: raw`\frac{n_1}{n_2}`, find: 'n_2', from: 'n_1 / s' },
  },
  // ============================================================ fluids
  {
    id: 'pressure-depth', name: 'Pressure in a fluid', topic: 'Fluids', chip: 'P = P₀ + ρgh',
    q: [Q('P', 'P', 'pressure', '\\mathrm{kPa}', 150, 1, 1500, { step: 0.5, k: 1000, alias: ['p'] }), Q('P_0', 'P_0', 'pressure at the surface', '\\mathrm{kPa}', 101.3, 0, 200, { step: 0.1, k: 1000, opt: true, omit: 0, alias: ['p_0', 'P_atm', 'P_a'] }), Q('rho', '\\rho', 'fluid density', '\\mathrm{kg/m^3}', 1000, 500, 13600, { step: 10 }), g(), Q('h', 'h', 'depth', '\\mathrm{m}', 5, 0.05, 30, { step: 0.05, alias: ['d', 'y'] })],
    forms: [raw`P = P_0 + \rho g h`], solve: { P_0: raw`P_0 = P - \rho g h`, rho: raw`\rho = \frac{P - P_0}{g h}`, h: raw`h = \frac{P - P_0}{\rho g}` }, graph: 'h',
    scene: raw`rect((22, 168), (56, 70), {fill: "#7fb3e6", opacity: 0.35})
line((22, 238), (22, 168), (78, 168), (78, 238), {width: 0.4})
dep = 66 * min(h, 30) / 30
c0 = (50, 236 - dep)
rect(c0 - (3, 3), (6, 6), {fill: "#ffffff", stroke: "#333"})
pl = 3 + 7 * min(1, P / 1500000)
for k in 0..4 { a = k * pi / 2
  arrow(c0 + (4 + pl) * (cos(a), sin(a)), c0 + 3.4 * (cos(a), sin(a)), {color: "#d64545", width: 0.35}) }
arrow((84, 238), (84, 236 - dep), {both: true, width: 0.2})
tex("h", (86, 237 - dep / 2), {size: 8.5, anchor: "w"})
tex("\text{pressure pushes equally in every direction}", (57.5, 163), {size: 6.5, color: "#6b7280"})`,
    lab: { title: 'pressure against depth', vary: 'h', meas: 'P', xs: 'linspace(1, 10, 6)', dy: '2', dyTex: raw`2\,\mathrm{kPa}`, X: 'x', Y: 'y', dY: 'e', xl: raw`h\ (\mathrm{m})`, yl: raw`P\ (\mathrm{kPa})`, slope: raw`\rho g`, find: 'rho', from: 's * 1000 / g' },
  },
  {
    id: 'buoyancy', name: "Archimedes' principle", topic: 'Fluids', chip: 'buoyancy',
    q: [Q('F_B', 'F_B', 'buoyant force', '\\mathrm{N}', 19.6, 0, 1500, { step: 0.1, alias: ['F_b', 'B', 'F_buoy', 'U'] }), Q('rho', '\\rho', 'fluid density', '\\mathrm{kg/m^3}', 1000, 500, 13600, { step: 10, alias: ['rho_f', 'rho_fluid', 'rho_w'] }), Q('V', 'V', 'volume under the surface', '\\mathrm{L}', 2, 0.1, 10, { step: 0.05, k: 1e-3, alias: ['V_d', 'V_sub'] }), g()],
    forms: [raw`F_B = \rho V g`], solve: { rho: raw`\rho = \frac{F_B}{V g}`, V: raw`V = \frac{F_B}{\rho g}`, g: raw`g = \frac{F_B}{\rho V}` }, graph: 'V',
    scene: raw`rect((22, 168), (56, 50), {fill: "#7fb3e6", opacity: 0.35})
line((22, 238), (22, 168), (78, 168), (78, 238), {width: 0.4})
sd = 6 + 8 * (V / 10)^(1 / 3)
rect((50 - sd, 190 - sd), (2 * sd, 2 * sd), {fill: "#8a7f6a", stroke: "#333"})
line((50, 190 + sd), (50, 238), {width: 0.25})
rect((44, 238), (12, 7), {fill: "#cfd5dc", stroke: "#333"})
Wt = 2.5 * 1000 * V * g
tex("\text{scale reads } " + sci(Wt - F_B, 3) + "\,\mathrm{N}", (57.5, 248), {size: 7})
arrow((50, 190), (50, 190 + 4 + 14 * F_B / max(Wt, 1)), {color: "#2e9e5b", width: 0.45})
tex("F_B", (52, 194 + 14 * F_B / max(Wt, 1)), {size: 8, color: "#2e9e5b", anchor: "w"})`,
    fbd: raw`Wt = 2.5 * 1000 * V * g
fbd((45, 133), [{F: (0, -Wt), label: "\vec F_g"}, {F: (0, F_B), label: "\vec F_B", at: (-1.4, 0)}, {F: (0, max(0, Wt - F_B)), label: "\vec F_T", at: (1.4, 0)}], {box: 8, net: true, len: 18, title: "\text{a stone block (2.5 g/cm}^3\text{) on a string}"})`,
    lab: { title: 'buoyant force against volume', vary: 'V', meas: 'F_B', xs: 'linspace(0.5, 3, 6)', dy: '0.3', dyTex: raw`0.3\,\mathrm{N}`, X: 'x', Y: 'y', dY: 'e', xl: raw`V\ (\mathrm{L})`, yl: raw`F_B\ (\mathrm{N})`, slope: raw`\rho g \times 10^{-3}`, find: 'rho', from: 's * 1000 / g' },
  },
  {
    id: 'continuity', name: 'Continuity equation', topic: 'Fluids', chip: 'A₁v₁ = A₂v₂',
    q: [Q('v_2', 'v_2', 'speed in the narrow part', '\\mathrm{m/s}', 4, 0.01, 50, { step: 0.05 }), Q('A_1', 'A_1', 'wide area', '\\mathrm{cm^2}', 20, 1, 50, { step: 0.5, k: 1e-4 }), Q('v_1', 'v_1', 'speed in the wide part', '\\mathrm{m/s}', 1, 0.1, 5, { step: 0.05 }), Q('A_2', 'A_2', 'narrow area', '\\mathrm{cm^2}', 5, 1, 50, { step: 0.5, k: 1e-4 })],
    forms: [raw`v_2 = \frac{A_1 v_1}{A_2}`], solve: { A_1: raw`A_1 = \frac{A_2 v_2}{v_1}`, v_1: raw`v_1 = \frac{A_2 v_2}{A_1}`, A_2: raw`A_2 = \frac{A_1 v_1}{v_2}` }, graph: 'A_2',
    scene: raw`h1 = 5 + 12 * sqrt(A_1 / 5e-3)
h2 = 5 + 12 * sqrt(A_2 / 5e-3)
yc = 205
line((18, yc + h1 / 2), (48, yc + h1 / 2), (60, yc + h2 / 2), (97, yc + h2 / 2), {width: 0.4})
line((18, yc - h1 / 2), (48, yc - h1 / 2), (60, yc - h2 / 2), (97, yc - h2 / 2), {width: 0.4})
for k in 0..14 {
  s1 = (k / 14 + 0.12 * t * v_1) % 1
  dot((18 + 30 * s1, yc + (rand(k) - 0.5) * h1 * 0.8), {r: 0.7, color: "#2b6cb0"})
  s2 = (k / 14 + 0.12 * t * min(v_2, 12) / 1.2) % 1
  dot((60 + 37 * s2, yc + (rand(k + 40) - 0.5) * h2 * 0.8), {r: 0.7, color: "#2b6cb0"})
}
tex("v_1", (33, yc + h1 / 2 + 4), {size: 8.5})
tex("v_2", (78, yc + h2 / 2 + 4), {size: 8.5})
tex("\text{the same volume passes every point each second}", (57.5, 245), {size: 6.5, color: "#6b7280"})`,
  },
  // ============================================================ thermal physics
  {
    id: 'ideal-gas', name: 'Ideal gas law', topic: 'Thermal physics', chip: 'PV = nRT',
    q: [Q('P', 'P', 'pressure', '\\mathrm{kPa}', 101.3, 1, 1000, { step: 0.5, k: 1000, alias: ['p'] }), Q('V', 'V', 'volume', '\\mathrm{L}', 24, 1, 100, { step: 0.5, k: 1e-3 }), Q('n', 'n', 'amount', '\\mathrm{mol}', 1, 0.05, 5, { step: 0.05 }), C.R, Q('T', 'T', 'temperature', '\\mathrm{K}', 293, 50, 1000, { step: 1 })],
    forms: [raw`P = \frac{nRT}{V}`], solve: { V: raw`V = \frac{nRT}{P}`, n: raw`n = \frac{PV}{RT}`, T: raw`T = \frac{PV}{nR}` }, graph: 'V',
    scene: raw`ht = 14 + 56 * V / 0.1
line((30, 236), (30, 168), (85, 168), (85, 236), {width: 0.4})
rect((30, 168 + ht), (55, 3), {fill: "#555"})
line((57.5, 171 + ht), (57.5, 246), {width: 0.8, color: "#555"})
tri(u) = abs(u % 2 - 1)
sp = 0.25 * sqrt(T / 293)
for k in 0..min(60, round(12 * n)) {
  px = 31.5 + 52 * tri(rand(k) * 2 + sp * t * (0.6 + rand(k + 7)))
  py = 169.5 + (ht - 3) * tri(rand(k + 3) * 2 + sp * t * (0.6 + rand(k + 11)))
  dot((px, py), {r: 0.8, color: hsl(clamp(240 - (T - 50) / 4, 0, 240), 75, 50)})
}
tex("\text{hotter gas: faster particles, harder hits on the piston}", (57.5, 163), {size: 6.5, color: "#6b7280"})`,
    lab: { title: 'pressure against temperature at fixed volume', vary: 'T', meas: 'P', xs: 'linspace(250, 400, 6)', dy: '1', dyTex: raw`1\,\mathrm{kPa}`, X: 'x', Y: 'y', dY: 'e', xl: raw`T\ (\mathrm{K})`, yl: raw`P\ (\mathrm{kPa})`, slope: raw`\frac{nR}{V}`, find: 'n', from: 's * 1000 * V / R' },
  },
  {
    id: 'specific-heat', name: 'Specific heat capacity', topic: 'Thermal physics', chip: 'Q = mcΔT',
    q: [Q('Q', 'Q', 'energy supplied', '\\mathrm{kJ}', 84, 0.1, 2000, { step: 0.5, k: 1000, alias: ['E', 'Delta_Q', 'Delta_E'] }), Q('m', 'm', 'mass', '\\mathrm{kg}', 1, 0.05, 10, { step: 0.05 }), Q('c', 'c', 'specific heat capacity', '\\mathrm{J/(kg\\,K)}', 4186, 100, 5000, { step: 10 }), Q('Delta_T', '\\Delta T', 'temperature rise', '\\mathrm{K}', 20, 0.1, 100, { step: 0.1, alias: ['Delta_theta', 'Delta_t'] })],
    forms: [raw`Q = mc\Delta T`], solve: { m: raw`m = \frac{Q}{c\Delta T}`, c: raw`c = \frac{Q}{m\Delta T}`, Delta_T: raw`\Delta T = \frac{Q}{mc}` }, graph: 'Delta_T',
    scene: raw`u = min(1, (t % 6) / 5)
line((34, 225), (34, 180), (70, 180), (70, 225), {width: 0.4})
rect((34, 180), (36, 30), {fill: "#7fb3e6", opacity: 0.4})
for k in 0..5 { line((40 + k * 6, 176), (42 + k * 6, 170), {color: "#e08a1e", width: 0.5}) }
rect((34, 172), (36, 3), {fill: "#555"})
rect((80, 182), (4, 50), {stroke: "#555"})
Tn = 20 + Delta_T * u
rect((80.8, 183), (2.4, 2 + 46 * min(1, Tn / 120)), {fill: "#d64545"})
tex(fmt(Tn, 1) + "^\circ\mathrm{C}", (86, 183 + 46 * min(1, Tn / 120)), {size: 8, anchor: "w"})
tex("Q = " + sci(Q * u / 1000, 3) + "\,\mathrm{kJ}", (52, 235), {size: 8.5})`,
    lab: { title: 'temperature rise against energy supplied', vary: 'Q', meas: 'Delta_T', xs: 'linspace(10, 60, 6)', dy: '0.5', dyTex: raw`0.5\,\mathrm{K}`, X: 'x', Y: 'y', dY: 'e', xl: raw`Q\ (\mathrm{kJ})`, yl: raw`\Delta T\ (\mathrm{K})`, slope: raw`\frac{1000}{mc}`, find: 'c', from: '1000 / (m * s)' },
  },
  {
    id: 'stefan', name: 'Stefan–Boltzmann law', topic: 'Thermal physics', chip: 'P = εσAT⁴',
    q: [Q('P', 'P', 'radiated power', '\\mathrm{kW}', 50, 0, 1e6, { k: 1000, alias: ['L'] }), Q('epsilon', '\\varepsilon', 'emissivity', '', 1, 0.05, 1, { step: 0.01, opt: true, omit: 1, alias: ['e'] }), C.sigma, Q('A', 'A', 'surface area', '\\mathrm{m^2}', 1, 0.01, 10, { step: 0.01 }), Q('T', 'T', 'temperature', '\\mathrm{K}', 1000, 300, 6000, { step: 5 })],
    forms: [raw`P = \epsilon\sigma A T^4`], solve: { A: raw`A = \frac{P}{\epsilon\sigma T^4}`, T: raw`T = \sqrt[4]{\frac{P}{\epsilon\sigma A}}`, epsilon: raw`\epsilon = \frac{P}{\sigma A T^4}` }, graph: 'T',
    scene: raw`hue = clamp((T - 800) / 60, 0, 55)
lum = clamp(20 + (T - 500) / 70, 15, 92)
circle((57.5, 205), 10 + 6 * sqrt(A / 10), {fill: hsl(hue, 100, lum), stroke: "#333"})
for k in 0..12 { a = k * pi / 6
  arrow((57.5, 205) + 19 * (cos(a), sin(a)), (57.5, 205) + (21 + 12 * min(1, P / 1e8)) * (cos(a), sin(a)), {color: "#e08a1e", width: 0.3}) }
tex("\text{twice as hot: } 16 \text{ times the power}", (57.5, 168), {size: 6.5, color: "#6b7280"})`,
    lab: { title: 'power against T to the fourth', vary: 'T', meas: 'P', xs: 'linspace(400, 900, 6)', dy: '0.5', dyTex: raw`0.5\,\mathrm{kW}`, X: '(x / 1000)^4', Y: 'y', dY: 'e', xl: raw`(T/1000\,\mathrm{K})^4`, yl: raw`P\ (\mathrm{kW})`, slope: raw`\varepsilon\sigma A \times 10^{9}`, find: 'A', from: 's / (epsilon * sigma * 1e9)' },
  },
  {
    id: 'wien', name: "Wien's displacement law", topic: 'Thermal physics', chip: 'Wien',
    q: [Q('lambda_max', '\\lambda_{\\max}', 'peak wavelength', '\\mathrm{nm}', 500, 50, 10000, { step: 1, k: 1e-9, alias: ['lambda_peak', 'lambda_p', 'lambda_m', 'lambda'] }), C.b, Q('T', 'T', 'temperature', '\\mathrm{K}', 5800, 300, 20000, { step: 10 })],
    forms: [raw`\lambda_{max} = \frac{b}{T}`], solve: { T: raw`T = \frac{b}{\lambda_{max}}` }, graph: 'T',
    scene: raw`Bf(l, T0) = 1 / (l^5 * (exp(1.4388e7 / (l * T0)) - 1))
lp = 2.898e6 / T
Fr = frame2d((22, 172), (70, 62), (0, 3000), (0, 1.15), {xlabel: "\lambda\ (\mathrm{nm})", ylabel: "I", labelSize: 6, ticks: false})
for k in 0..6 { region(Fr, (x, y) => x >= 400 + k * 50 && x < 450 + k * 50, {fill: hsl(270 - k * 45, 80, 60), opacity: 0.25}) }
fplot(Fr, l => Bf(l, T) / Bf(lp, T), {color: "#d64545"})
line(Fr.map((lp, 0)), Fr.map((lp, 1)), {dash: 0.7, width: 0.2})
tex("\lambda_{\max}", Fr.map((lp, 1.08)), {size: 8})`,
    lab: { title: 'peak wavelength against 1/T', vary: 'T', meas: 'lambda_max', xs: 'linspace(3000, 8000, 6)', dy: '10', dyTex: raw`10\,\mathrm{nm}`, X: '1000 / x', Y: 'y', dY: 'e', xl: raw`1000/T\ (\mathrm{K^{-1}})`, yl: raw`\lambda_{\max}\ (\mathrm{nm})`, slope: raw`b \times 10^{6}`, find: 'b', from: 's * 1e-6' },
  },
  // ============================================================ circuits
  {
    id: 'ohm', name: "Ohm's law", topic: 'Circuits', chip: 'V = IR',
    q: [Q('V', 'V', 'potential difference', '\\mathrm{V}', 12, 0.1, 24, { step: 0.1, alias: ['U', 'Delta_V', 'epsilon'] }), Q('I', 'I', 'current', '\\mathrm{A}', 2, 0.01, 10, { step: 0.01, alias: ['i'] }), Q('R', 'R', 'resistance', '\\Omega', 6, 0.5, 100, { step: 0.1, alias: ['r'] })],
    forms: [raw`V = IR`], solve: { I: raw`I = \frac{V}{R}`, R: raw`R = \frac{V}{I}` }, graph: 'R',
    scene: raw`${circuitBox}
rect((80, 197), (16, 16), {fill: "#ffffff"})
line((84, 199), (92, 201), (84, 203), (92, 205), (84, 207), (92, 209), (88, 211), {width: 0.35})
${flow}
tex("V", (18, 205), {size: 9})
tex("R", (97, 214), {size: 9, anchor: "w"})
tex("I = " + sci(I, 3) + "\,\mathrm{A}", (58, 238), {size: 8.5})
tex("\text{dots show the current: faster means more amps}", (57.5, 170), {size: 6.5, color: "#6b7280"})`,
    lab: { title: 'current against potential difference', vary: 'V', meas: 'I', xs: 'linspace(2, 12, 6)', dy: '0.02', dyTex: raw`0.02\,\mathrm{A}`, X: 'x', Y: 'y', dY: 'e', xl: raw`V\ (\mathrm{V})`, yl: raw`I\ (\mathrm{A})`, slope: raw`\frac{1}{R}`, find: 'R', from: '1 / s' },
  },
  {
    id: 'elec-power', name: 'Electrical power', topic: 'Circuits', chip: 'P = IV',
    q: [Q('P', 'P', 'power', '\\mathrm{W}', 24, 0.1, 1000, { step: 0.1 }), Q('I', 'I', 'current', '\\mathrm{A}', 2, 0.01, 10, { step: 0.01 }), Q('V', 'V', 'potential difference', '\\mathrm{V}', 12, 0.1, 240, { step: 0.1, alias: ['U', 'Delta_V'] })],
    forms: [raw`P = IV`], solve: { I: raw`I = \frac{P}{V}`, V: raw`V = \frac{P}{I}` }, graph: 'I',
    scene: raw`${circuitBox}
glow = clamp(P / 100, 0, 1)
circle((88, 207), 5, {fill: hsl(48, 100, 95 - 45 * glow), stroke: "#333"})
line((86, 205), (88, 209), (90, 205), {width: 0.25})
for k in 0..8 { a = k * pi / 4
  line((88, 207) + 6.5 * (cos(a), sin(a)), (88, 207) + (7 + 6 * glow) * (cos(a), sin(a)), {color: "#e08a1e", width: 0.3}) }
${flow}
tex("P = " + sci(P, 3) + "\,\mathrm{W}", (58, 238), {size: 8.5})`,
    lab: { title: 'power against current', vary: 'I', meas: 'P', xs: 'linspace(0.5, 3, 6)', dy: '0.5', dyTex: raw`0.5\,\mathrm{W}`, X: 'x', Y: 'y', dY: 'e', xl: raw`I\ (\mathrm{A})`, yl: raw`P\ (\mathrm{W})`, slope: 'V', find: 'V', from: 's' },
  },
  // ============================================================ fields
  {
    id: 'coulomb', name: "Coulomb's law", topic: 'Fields', chip: "Coulomb's law",
    q: [Q('F', 'F', 'force (negative: attraction)', '\\mathrm{N}', -5.4, -500, 500, { step: 0.1, neg: true, alias: ['F_e', 'F_E'] }), C.ke, Q('q_1', 'q_1', 'first charge', '\\mu\\mathrm{C}', 3, -10, 10, { step: 0.1, k: 1e-6, neg: true, alias: ['Q'] }), Q('q_2', 'q_2', 'second charge', '\\mu\\mathrm{C}', -2, -10, 10, { step: 0.1, k: 1e-6, neg: true, alias: ['q'] }), Q('r', 'r', 'distance', '\\mathrm{cm}', 10, 1, 50, { step: 0.1, k: 0.01, alias: ['d'] })],
    forms: [raw`F = \frac{k q_1 q_2}{r^2}`], solve: { q_1: raw`q_1 = \frac{F r^2}{k q_2}`, q_2: raw`q_2 = \frac{F r^2}{k q_1}`, r: raw`r = \sqrt{\frac{k q_1 q_2}{F}}` }, graph: 'r',
    scene: raw`d0 = 16 + 50 * (r / 0.5)
a = (57.5 - d0 / 2, 205)
b = (57.5 + d0 / 2, 205)
chg(p, qv) = {
  circle(p, 4, {fill: qv >= 0 ? "#f3b0b0" : "#b0c8f3", stroke: qv >= 0 ? "#d64545" : "#1f6fd1"})
  tex(qv >= 0 ? "+" : "-", p, {size: 10, color: qv >= 0 ? "#d64545" : "#1f6fd1"})
}
chg(a, q_1)
chg(b, q_2)
Fl = (F >= 0 ? 1 : -1) * (4 + 14 * min(1, abs(F) / 50))
arrow(a - (4, 0), a - (4 + Fl, 0) + (F < 0 ? (8, 0) : (0, 0)), {color: "#d64545", width: 0.4})
arrow(b + (4, 0), b + (4 + Fl, 0) - (F < 0 ? (8, 0) : (0, 0)), {color: "#d64545", width: 0.4})
arrow((a.x, 196), (b.x, 196), {both: true, width: 0.2})
tex("r", (57.5, 192.5), {size: 8.5})
tex(F >= 0 ? "\text{like charges repel}" : "\text{opposite charges attract}", (57.5, 228), {size: 8})`,
    lab: { title: 'force against 1/r²', vary: 'r', meas: 'F', xs: 'linspace(4, 12, 6)', dy: '0.3', dyTex: raw`0.3\,\mathrm{N}`, X: '100 / x^2', Y: 'abs(y)', dY: 'e', xl: raw`100/r^2\ (\mathrm{cm^{-2}})`, yl: raw`|F|\ (\mathrm{N})`, slope: raw`k|q_1 q_2| \times 100`, find: 'q_1', from: '0.01 * s / (k * abs(q_2))' },
  },
  {
    id: 'point-field', name: 'Field of a point charge', topic: 'Fields', chip: 'E = kq/r²',
    q: [Q('E', 'E', 'field strength', '\\mathrm{kN/C}', 2700, 0, 1e5, { k: 1000 }), C.ke, Q('q', 'q', 'charge', '\\mu\\mathrm{C}', 3, 0.1, 10, { step: 0.1, k: 1e-6, alias: ['Q'] }), Q('r', 'r', 'distance', '\\mathrm{cm}', 10, 1, 50, { step: 0.1, k: 0.01, alias: ['d'] })],
    forms: [raw`E = \frac{kq}{r^2}`], solve: { q: raw`q = \frac{E r^2}{k}`, r: raw`r = \sqrt{\frac{kq}{E}}` }, graph: 'r',
    scene: raw`c0 = (57.5, 205)
for k in 0..12 { a = k * pi / 6
  arrow(c0 + 6 * (cos(a), sin(a)), c0 + 36 * (cos(a), sin(a)), {width: 0.2, color: "#9aa1aa"}) }
circle(c0, 4, {fill: "#f3b0b0", stroke: "#d64545"})
tex("+", c0, {size: 10, color: "#d64545"})
P = c0 + (8 + 30 * r / 0.5) * (cos(rad(30)), sin(rad(30)))
dot(P, {r: 0.9})
arrow(P, P + (4 + 12 * min(1, E / 1e7)) * (cos(rad(30)), sin(rad(30))), {color: "#d64545", width: 0.45})
tex("\vec E", P + (6 + 12 * min(1, E / 1e7)) * (cos(rad(30)), sin(rad(30))) + (0, 3), {size: 8.5, color: "#d64545"})
tex("\text{the field points away from a positive charge}", (57.5, 245), {size: 6.5, color: "#6b7280"})`,
    lab: { title: 'field against 1/r²', vary: 'r', meas: 'E', xs: 'linspace(4, 12, 6)', dy: '50', dyTex: raw`50\,\mathrm{kN/C}`, X: '100 / x^2', Y: 'y', dY: 'e', xl: raw`100/r^2\ (\mathrm{cm^{-2}})`, yl: raw`E\ (\mathrm{kN/C})`, slope: raw`kq \times 10^{-1}`, find: 'q', from: '10 * s / k' },
  },
  {
    id: 'magnetic-force', name: 'Force on a moving charge', topic: 'Magnetism', chip: 'F = qvB',
    q: [Q('F', 'F', 'magnetic force', '\\mathrm{fN}', 80, 0.1, 5000, { k: 1e-15, alias: ['F_B', 'F_m'] }), Q('q', 'q', 'charge', 'e', 1, 0.5, 4, { step: 0.5, k: 1.602e-19, alias: ['e', 'Q'] }), Q('v', 'v', 'speed', '10^6\\,\\mathrm{m/s}', 1, 0.1, 10, { step: 0.05, k: 1e6 }), Q('B', 'B', 'magnetic field', '\\mathrm{T}', 0.5, 0.01, 2, { step: 0.01 }), Q('theta', '\\theta', 'angle between v and B', '^\\circ', 90, 1, 179, { step: 0.5, k: deg, opt: true, omit: 90 })],
    forms: [raw`F = qvB\sin(\theta)`], solve: { q: raw`q = \frac{F}{vB\sin(\theta)}`, v: raw`v = \frac{F}{qB\sin(\theta)}`, B: raw`B = \frac{F}{qv\sin(\theta)}` }, graph: 'B',
    scene: raw`for i in 0..7 { for j in 0..7 { circle((22 + i * 11, 168 + j * 11.5), 0.9, {width: 0.15, color: "#9aa1aa"}); dot((22 + i * 11, 168 + j * 11.5), {r: 0.25, color: "#9aa1aa"}) } }
mp = 1.673e-27 * 2 * q / 1.602e-19
rr = mp * v / max(q * B, 1e-40)
rd = min(34, 6 + 28 * rr / 0.2)
c0 = (57.5, 205)
circle(c0, rd, {dash: 0.8, width: 0.2, color: "#2b6cb0"})
an = t * 2
P = c0 + rd * (cos(an), sin(an))
dot(P, {r: 1.6, color: "#d64545"})
arrow(P, P + 9 * (-sin(an), cos(an)), {color: "#2e9e5b", width: 0.35})
arrow(P, P - 7 * (cos(an), sin(an)), {color: "#d64545", width: 0.35})
tex("\text{field out of the page; the force bends the path into a circle}", (57.5, 163.5), {size: 6, color: "#6b7280"})
tex("r = " + sci(rr * 100, 3) + "\,\mathrm{cm}", (90, 246), {size: 7.5, anchor: "e"})`,
    lab: { title: 'force against speed', vary: 'v', meas: 'F', xs: 'linspace(1, 6, 6)', dy: '5', dyTex: raw`5\,\mathrm{fN}`, X: 'x', Y: 'y', dY: 'e', xl: raw`v\ (10^6\,\mathrm{m/s})`, yl: raw`F\ (\mathrm{fN})`, slope: raw`qB\sin\theta \times 10^{21}`, find: 'B', from: 's * 1e-21 / (q * sin(theta))' },
  },
  {
    id: 'wire-field', name: 'Field of a long straight wire', topic: 'Magnetism', chip: 'B = μ₀I/2πr',
    q: [Q('B', 'B', 'magnetic field', '\\mu\\mathrm{T}', 40, 0, 2000, { k: 1e-6 }), C.mu0, Q('I', 'I', 'current', '\\mathrm{A}', 10, 0.1, 50, { step: 0.1 }), Q('r', 'r', 'distance', '\\mathrm{cm}', 5, 0.5, 30, { step: 0.1, k: 0.01, alias: ['d'] })],
    forms: [raw`B = \frac{\mu_0 I}{2\pi r}`], solve: { I: raw`I = \frac{2\pi r B}{\mu_0}`, r: raw`r = \frac{\mu_0 I}{2\pi B}` }, graph: 'r',
    scene: raw`c0 = (57.5, 205)
for k in 1..5 { circle(c0, 7 * k, {width: 0.2, color: "#9aa1aa"})
  arrow(c0 + (7 * k, -0.01), c0 + (7 * k, 1.5), {width: 0.25, color: "#9aa1aa"}) }
circle(c0, 2.6, {fill: "#ffffff", stroke: "#333"})
dot(c0, {r: 0.7})
P = c0 + (4 + 32 * r / 0.3) * (cos(rad(-35)), sin(rad(-35)))
dot(P, {r: 0.9})
arrow(P, P + (3 + 12 * min(1, B / 4e-4)) * (cos(rad(55)), sin(rad(55))), {color: "#1f6fd1", width: 0.45})
tex("\vec B", P + (5 + 12 * min(1, B / 4e-4)) * (cos(rad(55)), sin(rad(55))), {size: 8.5, color: "#1f6fd1"})
tex("\text{current out of the page; the field circles it}", (57.5, 245), {size: 6.5, color: "#6b7280"})`,
    lab: { title: 'measure the permeability of free space', vary: 'r', meas: 'B', xs: 'linspace(1, 6, 6)', dy: '3', dyTex: raw`3\,\mu\mathrm{T}`, X: '1 / x', Y: 'y', dY: 'e', xl: raw`1/r\ (\mathrm{cm^{-1}})`, yl: raw`B\ (\mu\mathrm{T})`, slope: raw`\frac{\mu_0 I}{2\pi} \times 10^{8}`, find: 'mu_0', from: 's * 1e-8 * 2 * pi / I' },
  },
  {
    id: 'motional-emf', name: 'Motional emf', topic: 'Magnetism', chip: 'ε = BLv',
    q: [Q('epsilon', '\\varepsilon', 'induced emf', '\\mathrm{V}', 0.6, 0, 50, { step: 0.01, alias: ['V', 'E', 'emf'] }), Q('B', 'B', 'magnetic field', '\\mathrm{T}', 0.5, 0.01, 2, { step: 0.01 }), Q('L', 'L', 'rod length', '\\mathrm{m}', 0.3, 0.05, 2, { step: 0.01, alias: ['l', 'ell'] }), Q('v', 'v', 'speed', '\\mathrm{m/s}', 4, 0.1, 20, { step: 0.05 })],
    forms: [raw`\epsilon = BLv`], solve: { B: raw`B = \frac{\epsilon}{Lv}`, L: raw`L = \frac{\epsilon}{Bv}`, v: raw`v = \frac{\epsilon}{BL}` }, graph: 'v',
    scene: raw`hgt = 18 + 30 * L / 2
line((20, 205 - hgt / 2), (95, 205 - hgt / 2), {width: 0.4})
line((20, 205 + hgt / 2), (95, 205 + hgt / 2), {width: 0.4})
line((20, 205 - hgt / 2), (20, 205 + hgt / 2), {width: 0.4})
for i in 0..7 { for j in 0..5 { dot((26 + i * 10, 172 + j * 16), {r: 0.3, color: "#9aa1aa"}) } }
X = 34 + 54 * ((t * v / 20) % 1)
line((X, 205 - hgt / 2 - 3), (X, 205 + hgt / 2 + 3), {width: 1.2, color: "#8a7f6a"})
arrow((X, 205 + hgt / 2 + 6), (X + 10, 205 + hgt / 2 + 6), {color: "#2e9e5b", width: 0.35})
tex("v", (X + 12, 205 + hgt / 2 + 6), {size: 8.5, color: "#2e9e5b", anchor: "w"})
tex("L", (X + 3, 205), {size: 8.5, anchor: "w"})
tex("\varepsilon = " + sci(epsilon, 3) + "\,\mathrm{V}", (57.5, 168), {size: 8.5})`,
    lab: { title: 'emf against speed', vary: 'v', meas: 'epsilon', xs: 'linspace(1, 6, 6)', dy: '0.02', dyTex: raw`0.02\,\mathrm{V}`, X: 'x', Y: 'y', dY: 'e', xl: raw`v\ (\mathrm{m/s})`, yl: raw`\varepsilon\ (\mathrm{V})`, slope: 'BL', find: 'B', from: 's / L' },
  },
  // ============================================================ quantum and nuclear
  {
    id: 'photon', name: 'Photon energy', topic: 'Quantum and nuclear', chip: 'E = hf',
    q: [Q('E', 'E', 'photon energy', '\\mathrm{eV}', 2.3, 0, 10, { k: 1.602e-19, alias: ['E_ph', 'E_photon'] }), C.h, Q('f', 'f', 'frequency', '10^{14}\\,\\mathrm{Hz}', 5.6, 1, 20, { step: 0.05, k: 1e14, alias: ['nu'] })],
    forms: [raw`E = hf`], solve: { f: raw`f = \frac{E}{h}` }, graph: 'f',
    scene: photonScene,
  },
  {
    id: 'photon-lambda', name: 'Photon energy from wavelength', topic: 'Quantum and nuclear',
    q: [Q('E', 'E', 'photon energy', '\\mathrm{eV}', 2.3, 0, 20, { k: 1.602e-19, alias: ['E_ph'] }), C.h, C.c, Q('lambda', '\\lambda', 'wavelength', '\\mathrm{nm}', 540, 100, 1500, { step: 1, k: 1e-9 })],
    forms: [raw`E = \frac{hc}{\lambda}`], solve: { lambda: raw`\lambda = \frac{hc}{E}` }, graph: 'lambda',
    scene: raw`f = c / lambda
${photonScene}`,
  },
  {
    id: 'photoelectric', name: 'Photoelectric effect', topic: 'Quantum and nuclear', chip: 'photoelectric',
    q: [Q('E_k', 'E_k', 'maximum kinetic energy', '\\mathrm{eV}', 1.4, -5, 10, { k: 1.602e-19, neg: true, alias: ['K', 'K_max', 'E_kmax', 'E_max', 'KE'] }), C.h, Q('f', 'f', 'frequency', '10^{14}\\,\\mathrm{Hz}', 9, 1, 20, { step: 0.05, k: 1e14, alias: ['nu'] }), Q('phi', '\\phi', 'work function', '\\mathrm{eV}', 2.3, 1, 6, { step: 0.05, k: 1.602e-19, alias: ['W', 'Phi', 'W_0', 'phi_0'] })],
    forms: [raw`E_k = hf - \phi`], solve: { f: raw`f = \frac{E_k + \phi}{h}`, phi: raw`\phi = hf - E_k` }, graph: 'f',
    scene: raw`rect((20, 175), (6, 60), {fill: "#b8bec6", stroke: "#555"})
tex("\text{metal}", (23, 171), {size: 7})
lam = 2.998e8 / f * 1e9
col = lam < 380 ? "#7a3fd0" : lam > 750 ? "#8a1010" : hsl(clamp(270 - (lam - 380) * 0.73, 0, 270), 90, 50)
for k in 0..4 { y0 = 182 + k * 14
  curve(s => (90 - s, y0 + 2 * sin(s * 1.2 - t * 6)), 0, 62, {n: 160, width: 0.3, color: col}) }
if E_k > 0 {
  for k in 0..5 { u = ((t * 0.6 + k * 0.2) % 1)
    P = (27 + 50 * u * sqrt(E_k / 5), 180 + k * 12 + 6 * u)
    dot(P, {r: 0.9, color: "#1f6fd1"}) }
  tex("\text{electrons escape}", (60, 242), {size: 7.5, color: "#1f6fd1"})
} else {
  tex("\text{below the threshold: no electrons, however bright}", (57.5, 242), {size: 7, color: "#d64545"})
}`,
    lab: { title: 'measure the Planck constant', vary: 'f', meas: 'E_k', xs: 'linspace(6, 11, 6)', dy: '0.05', dyTex: raw`0.05\,\mathrm{eV}`, X: 'x', Y: 'y', dY: 'e', xl: raw`f\ (10^{14}\,\mathrm{Hz})`, yl: raw`E_k\ (\mathrm{eV})`, slope: raw`h`, find: 'h', from: 's * 1.602e-19 / 1e14' },
  },
  {
    id: 'decay', name: 'Radioactive decay', topic: 'Quantum and nuclear', chip: 'decay law',
    q: [Q('N', 'N', 'nuclei left', '', 300, 1, 10000, { step: 1, alias: ['A'] }), Q('N_0', 'N_0', 'nuclei at the start', '', 1000, 100, 10000, { step: 10, alias: ['A_0'] }), Q('lambda', '\\lambda', 'decay constant', '\\mathrm{s^{-1}}', 0.1, 0.01, 1, { step: 0.005, alias: ['k'] }), Q('t', 't', 'time', '\\mathrm{s}', 12, 0, 100, { step: 0.1 })],
    forms: [raw`N = N_0 e^{-\lambda t}`], solve: { N_0: raw`N_0 = N e^{\lambda t}`, lambda: raw`\lambda = \frac{1}{t}\ln\left(\frac{N_0}{N}\right)`, t: raw`t = \frac{1}{\lambda}\ln\left(\frac{N_0}{N}\right)` }, graph: 't', dur: 8,
    scene: raw`tn = t_ * min(1, t / 7)
gone = 0
for i in 0..10 { for j in 0..10 {
  k = i * 10 + j
  td = -log(1 - rand(k, 5)) / lambda
  live = td > tn
  if !live { gone = gone + 1 }
  dot((26 + i * 7, 176 + j * 6.4), {r: 1.7, color: live ? "#e08a1e" : "#cfd5dc"})
} }
tex("t = " + fmt(tn, 1) + "\,\mathrm{s}: \; " + str(100 - gone) + " \text{ of } 100 \text{ left}", (57.5, 243), {size: 8})
tex("T_{1/2} = \frac{\ln 2}{\lambda} = " + sci(log(2) / lambda, 3) + "\,\mathrm{s}", (57.5, 166), {size: 7.5, color: "#6b7280"})`,
    lab: { title: 'log of the count against time', vary: 't', meas: 'N', xs: 'map(linspace(0.2, 2, 7), s => s / max(lambda, 0.01))', dy: '0', rel: '0.03', dyTex: raw`3\%`, X: 'x', Y: 'log(y)', dY: 'e / y', xl: raw`t\ (\mathrm{s})`, yl: raw`\ln N`, slope: raw`-\lambda`, find: 'lambda', from: '-s' },
  },
  {
    id: 'mass-energy', name: 'Mass–energy equivalence', topic: 'Relativity', chip: 'E = mc²',
    q: [Q('E', 'E', 'energy', '\\mathrm{TJ}', 90, 0, 1e5, { k: 1e12, alias: ['E_0', 'Delta_E'] }), Q('m', 'm', 'mass', '\\mathrm{g}', 1, 0.001, 100, { step: 0.001, k: 1e-3, alias: ['Delta_m', 'm_0'] }), C.c],
    forms: [raw`E = mc^2`], solve: { m: raw`m = \frac{E}{c^2}` }, graph: 'm',
    scene: raw`s = 4 + 10 * (m / 0.1)^(1 / 3)
rect((40 - s / 2, 200 - s / 2), (s, s), {fill: "#8a7f6a", stroke: "#333"})
tex("m", (40, 200), {size: 8, color: "#ffffff"})
arrow((52, 200), (62, 200), {width: 0.35})
energybars((68, 186), [{name: "E", value: E}], {size: (14, 30), max: 9e15, values: false})
tex("\approx " + sci(E / 4.184e12, 3) + " \text{ kilotonnes of TNT}", (57.5, 175), {size: 8})
tex("\text{a tiny mass stores an enormous energy}", (57.5, 245), {size: 6.5, color: "#6b7280"})`,
  },
  {
    id: 'lorentz', name: 'Lorentz factor', topic: 'Relativity', chip: 'Lorentz factor',
    q: [Q('gamma', '\\gamma', 'Lorentz factor', '', 1.25, 1, 50, { step: 0.01 }), Q('v', 'v', 'speed', 'c', 0.6, 0, 0.999, { step: 0.001, k: 2.998e8, alias: ['u'] }), C.c],
    forms: [raw`\gamma = \frac{1}{\sqrt{1 - \frac{v^2}{c^2}}}`], solve: { v: raw`v = c\sqrt{1 - \frac{1}{\gamma^2}}` }, graph: 'v',
    scene: raw`b = v / c
X = 30 + 56 * ((t / 6) % 1)
ph = (t * 1.2) % 1
yb = 182
yt = 228
yy = ph < 0.5 ? yb + (yt - yb) * ph * 2 : yt - (yt - yb) * (ph - 0.5) * 2
dd = min(14, 46 * b / sqrt(max(1e-6, 1 - b^2)))
line((X - 2 * dd, yb), (X - dd, yt), (X, yb), {width: 0.2, color: "#e08a1e", dash: 0.6})
line((X - 6, yb), (X + 6, yb), {width: 0.6})
line((X - 6, yt), (X + 6, yt), {width: 0.6})
dot((X - dd * (ph < 0.5 ? 1 - 2 * ph : 2 * ph - 1), yy), {r: 1, color: "#e08a1e"})
tex("\text{a light clock moving at } " + fmt(b, 3) + "c \text{ ticks } " + sci(gamma_, 3) + "\times \text{ slower}", (57.5, 243), {size: 7.5})
tex("\text{seen from outside, the light zig-zags a longer path}", (57.5, 166), {size: 6.5, color: "#6b7280"})`,
  },
];

function hookeScene(sign: number) {
  const fx = sign > 0 ? 'F' : '-F';
  return raw`rect((18, 186), (3, 30), {fill: "#cfd5dc"})
L0 = 40
X = 21 + L0 + 80 * x
spring((21, 199), (X, 199), {coils: 10, r: 2.6, width: 0.3})
rect((X, 193), (10, 12), {fill: "#2b6cb0", stroke: "#1d4f86"})
line((21 + L0, 186), (21 + L0, 214), {dash: 0.8, width: 0.15, color: "#9aa1aa"})
tex("\text{natural length}", (21 + L0, 216), {size: 6.5, color: "#6b7280"})
arrow((21 + L0, 182), (X, 182), {color: "#d64545", width: 0.3})
tex("x", ((21 + L0 + X) / 2, 178.5), {size: 8, color: "#d64545"})
Fh = ${fx}
arrow((X + 10, 199), (X + 10 + (Fh >= 0 ? 1 : -1) * (3 + 14 * min(1, abs(Fh) / 50)), 199), {color: "#2e9e5b", width: 0.4})
tex("F", (X + 12 + (Fh >= 0 ? 1 : -1) * (5 + 14 * min(1, abs(Fh) / 50)), 199), {size: 8.5, color: "#2e9e5b"})
tex("\text{twice the stretch needs twice the force}", (57.5, 240), {size: 6.5, color: "#6b7280"})`;
}
function circleScene(arrowLabel: string) {
  return raw`c0 = (57.5, 205)
rd = 26
circle(c0, rd, {dash: 0.8, width: 0.2, color: "#9aa1aa"})
dot(c0, {r: 0.8})
om = v / r
an = om * t * min(1, 2 / max(om, 0.01))
P = c0 + rd * (cos(an), sin(an))
line(c0, P, {width: 0.2, color: "#555"})
dot(P, {r: 2, color: "#2b6cb0"})
arrow(P, P + (5 + 12 * v / 20) * (-sin(an), cos(an)), {color: "#2e9e5b", width: 0.4})
tex("\vec v", P + (8 + 12 * v / 20) * (-sin(an), cos(an)), {size: 8.5, color: "#2e9e5b"})
arrow(P, P - 10 * (cos(an), sin(an)), {color: "#d64545", width: 0.4})
tex("${arrowLabel}", P - 13.5 * (cos(an), sin(an)), {size: 8.5, color: "#d64545"})
tex("\text{the pull points to the centre; the velocity is along the path}", (57.5, 166), {size: 6.3, color: "#6b7280"})`;
}
