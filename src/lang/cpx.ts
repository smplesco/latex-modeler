// Complex numbers: the value type of the page language, the principal-branch functions on it,
// and the colour wheel used for domain colouring.

export class Cpx {
  constructor(public re: number, public im: number) {}
  toString() { return showCpx(this); }
}
export const C = (re: number, im = 0) => new Cpx(re, im);
export const I = new Cpx(0, 1);
/** a plain number or a complex number as a complex number (anything else gives null) */
export const asCpx = (v: any): Cpx | null => (v instanceof Cpx ? v : typeof v === 'number' ? new Cpx(v, 0) : null);

const fmt = (x: number) => (!isFinite(x) ? String(x) : Math.abs(x - Math.round(x)) < 1e-9 ? String(Math.round(x)) : String(+x.toFixed(4)));
export function showCpx(z: Cpx): string {
  const { re, im } = z;
  if (Number.isNaN(re) || Number.isNaN(im)) return 'nan';
  if (Math.abs(im) < 1e-12 * Math.max(1, Math.abs(re))) return fmt(re);
  const ims = Math.abs(im - 1) < 1e-12 ? 'i' : Math.abs(im + 1) < 1e-12 ? '-i' : fmt(im) + 'i';
  if (Math.abs(re) < 1e-12 * Math.max(1, Math.abs(im))) return ims;
  return `${fmt(re)} ${im < 0 ? '-' : '+'} ${ims.replace(/^-/, '')}`;
}
/** LaTeX for a complex number, rounded to `d` decimals */
export function texCpx(z: Cpx, d = 3): string {
  const r = (x: number) => { const s = (+x.toFixed(d)).toString(); return s === '-0' ? '0' : s; };
  const re = +z.re.toFixed(d), im = +z.im.toFixed(d);
  if (!isFinite(z.re) || !isFinite(z.im)) return '\\infty';
  if (im === 0) return r(re);
  const ims = Math.abs(im) === 1 ? 'i' : r(Math.abs(im)) + 'i';
  if (re === 0) return (im < 0 ? '-' : '') + ims;
  return `${r(re)} ${im < 0 ? '-' : '+'} ${ims}`;
}

// ---------------------------------------------------------------- arithmetic
export const cadd = (a: Cpx, b: Cpx) => new Cpx(a.re + b.re, a.im + b.im);
export const csub = (a: Cpx, b: Cpx) => new Cpx(a.re - b.re, a.im - b.im);
export const cmul = (a: Cpx, b: Cpx) => new Cpx(a.re * b.re - a.im * b.im, a.re * b.im + a.im * b.re);
export function cdiv(a: Cpx, b: Cpx): Cpx {
  // Smith's method: no overflow for large b
  if (b.re === 0 && b.im === 0) return (a.re === 0 && a.im === 0) ? new Cpx(NaN, NaN) : new Cpx(Infinity, Infinity);
  if (Math.abs(b.re) >= Math.abs(b.im)) { const r = b.im / b.re, d = b.re + b.im * r; return new Cpx((a.re + a.im * r) / d, (a.im - a.re * r) / d); }
  const r = b.re / b.im, d = b.re * r + b.im; return new Cpx((a.re * r + a.im) / d, (a.im * r - a.re) / d);
}
export const cneg = (a: Cpx) => new Cpx(-a.re, -a.im);
export const cconj = (a: Cpx) => new Cpx(a.re, -a.im);
export const cabs = (a: Cpx) => Math.hypot(a.re, a.im);
export const carg = (a: Cpx) => Math.atan2(a.im, a.re);
export const cscale = (a: Cpx, s: number) => new Cpx(a.re * s, a.im * s);
export const cfinite = (a: Cpx) => isFinite(a.re) && isFinite(a.im);

export const cexp = (a: Cpx) => { const r = Math.exp(a.re); return a.im === 0 ? new Cpx(r, 0) : new Cpx(r * Math.cos(a.im), r * Math.sin(a.im)); };
/** principal logarithm (imaginary part in (−π, π]); log 0 is −∞ */
export const clog = (a: Cpx) => new Cpx(Math.log(cabs(a)), carg(a));
/** principal square root */
export function csqrt(a: Cpx): Cpx {
  const r = cabs(a); if (r === 0) return new Cpx(0, 0);
  const re = Math.sqrt((r + Math.abs(a.re)) / 2);
  if (a.re >= 0) return new Cpx(re, a.im / (2 * re));
  return new Cpx(Math.abs(a.im) / (2 * re), (a.im < 0 || (a.im === 0 && Object.is(a.im, -0))) ? -re : re);
}
export function cipow(a: Cpx, n: number): Cpx {
  // whole powers by repeated squaring: exact for small integers and fine at 0
  if (n < 0) return cdiv(new Cpx(1, 0), cipow(a, -n));
  let r = new Cpx(1, 0), b = a;
  while (n > 0) { if (n & 1) r = cmul(r, b); b = cmul(b, b); n = Math.floor(n / 2); }
  return r;
}
/** principal power a^b = exp(b log a) (whole real exponents are exact) */
export function cpow(a: Cpx, b: Cpx): Cpx {
  if (b.im === 0 && Number.isInteger(b.re) && Math.abs(b.re) <= 1024) return cipow(a, b.re);
  if (a.re === 0 && a.im === 0) return b.re > 0 ? new Cpx(0, 0) : new Cpx(Infinity, Infinity);
  if (b.im === 0 && b.re === 0.5) return csqrt(a);
  return cexp(cmul(b, clog(a)));
}
export const csin = (a: Cpx) => new Cpx(Math.sin(a.re) * Math.cosh(a.im), Math.cos(a.re) * Math.sinh(a.im));
export const ccos = (a: Cpx) => new Cpx(Math.cos(a.re) * Math.cosh(a.im), -Math.sin(a.re) * Math.sinh(a.im));
export const ctan = (a: Cpx) => cdiv(csin(a), ccos(a));
export const csinh = (a: Cpx) => new Cpx(Math.sinh(a.re) * Math.cos(a.im), Math.cosh(a.re) * Math.sin(a.im));
export const ccosh = (a: Cpx) => new Cpx(Math.cosh(a.re) * Math.cos(a.im), Math.sinh(a.re) * Math.sin(a.im));
export const ctanh = (a: Cpx) => cdiv(csinh(a), ccosh(a));
const ONE = new Cpx(1, 0);
// principal inverse functions, written through log and sqrt
export const casin = (a: Cpx) => cmul(new Cpx(0, -1), clog(cadd(cmul(I, a), csqrt(csub(ONE, cmul(a, a))))));
export const cacos = (a: Cpx) => csub(new Cpx(Math.PI / 2, 0), casin(a));
export const catan = (a: Cpx) => cmul(new Cpx(0, 0.5), csub(clog(csub(ONE, cmul(I, a))), clog(cadd(ONE, cmul(I, a)))));
export const casinh = (a: Cpx) => clog(cadd(a, csqrt(cadd(cmul(a, a), ONE))));
export const cacosh = (a: Cpx) => clog(cadd(a, cmul(csqrt(cadd(a, ONE)), csqrt(csub(a, ONE)))));
export const catanh = (a: Cpx) => cscale(csub(clog(cadd(ONE, a)), clog(csub(ONE, a))), 0.5);

const LG = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
/** Γ(z) by the Lanczos approximation, with the reflection formula for Re z < ½ */
export function cgamma(z: Cpx): Cpx {
  if (z.re < 0.5) return cdiv(new Cpx(Math.PI, 0), cmul(csin(cscale(z, Math.PI)), cgamma(csub(ONE, z))));
  const x = new Cpx(z.re - 1, z.im); let a = new Cpx(LG[0], 0);
  for (let k = 1; k < 9; k++) a = cadd(a, cdiv(new Cpx(LG[k], 0), new Cpx(x.re + k, x.im)));
  const t = new Cpx(x.re + 7.5, x.im);
  return cmul(cmul(new Cpx(Math.sqrt(2 * Math.PI), 0), cpow(t, new Cpx(x.re + 0.5, x.im))), cmul(cexp(cneg(t)), a));
}

/** one-argument functions that accept complex input, by their page-language name */
export const CFUNCS: Record<string, (a: Cpx) => Cpx> = {
  sin: csin, cos: ccos, tan: ctan, sinh: csinh, cosh: ccosh, tanh: ctanh,
  sec: a => cdiv(ONE, ccos(a)), csc: a => cdiv(ONE, csin(a)), cot: a => cdiv(ccos(a), csin(a)),
  sech: a => cdiv(ONE, ccosh(a)), csch: a => cdiv(ONE, csinh(a)), coth: a => cdiv(ccosh(a), csinh(a)),
  asin: casin, acos: cacos, atan: catan, asinh: casinh, acosh: cacosh, atanh: catanh,
  exp: cexp, log: clog, ln: clog, sqrt: csqrt, cbrt: a => cpow(a, new Cpx(1 / 3, 0)),
  log10: a => cscale(clog(a), 1 / Math.LN10), log2: a => cscale(clog(a), 1 / Math.LN2),
  gamma: cgamma, conj: cconj, fact: a => cgamma(cadd(a, ONE)),
  sinc: a => (a.re === 0 && a.im === 0 ? ONE : cdiv(csin(a), a)),
};

// ---------------------------------------------------------------- domain colouring
function hsl(h: number, s: number, l: number): [number, number, number] {
  h = ((h % 1) + 1) % 1;
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  const f = (t: number) => { t = ((t % 1) + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
  return [f(h + 1 / 3), f(h), f(h - 1 / 3)];
}
/** The colour of a value w in a domain-coloured plot: the hue is the phase (red at arg 0, then yellow, green, cyan,
 *  blue, magenta going anticlockwise), zeros are black and poles white, and with `rings` the brightness steps every
 *  time |w| doubles, so the contour lines of |w| show. */
export function phaseColor(w: Cpx, rings = true): [number, number, number] {
  const r = cabs(w);
  if (Number.isNaN(r)) return [0.5, 0.5, 0.5];
  if (!isFinite(r)) return [1, 1, 1];
  const t = (2 / Math.PI) * Math.atan(Math.pow(r, 0.6));            // 0 at a zero, ½ at |w| = 1, → 1 at a pole
  let l = 0.06 + 0.88 * t;
  if (rings && r > 0) { const fr = Math.log2(r) - Math.floor(Math.log2(r)); l *= 0.8 + 0.2 * fr; }
  return hsl(carg(w) / (2 * Math.PI), 0.92, l);
}
