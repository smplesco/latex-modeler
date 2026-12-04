// Audio trace: hear a graph or a 3D surface. Pitch follows the height, left–right stereo follows x, the arrow
// keys move the point, Tab jumps between the interesting points (maxima, minima, saddles, roots), H and V
// play the whole row or column as a sweep, and every move is announced for screen readers.
import type { RunCtx } from '../lang/interp';

interface Trace { kind: 'surface' | 'graph'; f: (x: number, y: number) => number; x0: number; x1: number; y0: number; y1: number; line: number; lo: number; hi: number; stops: Stop[] }
interface Stop { x: number; y: number; what: string }

const fmt = (v: number) => (!isFinite(v) ? 'undefined' : Math.abs(v) < 5e-4 ? '0' : String(+v.toFixed(Math.abs(v) >= 100 ? 0 : 2)));
const CSS = `
.atrace{position:absolute;left:12px;bottom:12px;z-index:23;width:min(340px,calc(100% - 24px));background:rgba(24,25,29,.94);border:1px solid #3d5c78;border-radius:10px;box-shadow:0 8px 24px rgba(0,0,0,.4);color:#dde3ea;font:12.5px/1.45 Inter,system-ui,'Segoe UI',sans-serif;padding:10px 12px;outline:none}
.atrace:focus-visible{box-shadow:0 0 0 2px #36b4ff,0 8px 24px rgba(0,0,0,.4)}
.atrace h5{margin:0 0 4px;font-size:13px;color:#fff;display:flex;gap:8px;align-items:center}
.atrace h5 button{margin-left:auto;background:none;border:1px solid #4a4d55;color:#cfd5dc;border-radius:5px;font:inherit;font-size:11.5px;padding:1px 8px;cursor:pointer}
.atrace .now{font:12px ui-monospace,Consolas,monospace;color:#9fd8ff;margin:2px 0 6px}
.atrace .keys{color:#9aa3ad;font-size:11.5px}
.atrace kbd{font:10.5px ui-monospace,Consolas,monospace;border:1px solid #4a4d55;border-bottom-width:2px;border-radius:4px;padding:0 3px;color:#e7eaee}
.atrace .sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
`;
let styled = false;

/** the graphs and surfaces a page drew with fplot() and splot() */
export function tracesOf(ctx: RunCtx): Trace[] {
  const out: Trace[] = [];
  const call = (f: any, a: number[]) => { try { const r = (ctx as any).call(f, a); return typeof r === 'number' ? r : NaN; } catch { return NaN; } };
  for (const h of (ctx as any).hooks ?? []) {
    if (h.name !== 'splot' && h.name !== 'fplot') continue;
    const fr = (ctx as any).frames?.find((q: any) => q.id === h.frame)?.F; if (!fr) continue;
    const f0 = h.args[0];
    if (h.name === 'splot') out.push(finish({ kind: 'surface', f: (x, y) => call(f0, [x, y]), x0: fr.x0, x1: fr.x1, y0: fr.y0, y1: fr.y1, line: h.line, lo: 0, hi: 1, stops: [] }));
    else out.push(finish({ kind: 'graph', f: x => call(f0, [x]), x0: fr.x0, x1: fr.x1, y0: 0, y1: 0, line: h.line, lo: fr.y0, hi: fr.y1, stops: [] }));
  }
  return out;
}
function finish(t: Trace): Trace {
  const N = t.kind === 'surface' ? 48 : 400, vals: number[] = [];
  if (t.kind === 'surface') {
    const Z: number[][] = [];
    for (let j = 0; j <= N; j++) { Z.push([]); for (let i = 0; i <= N; i++) { const z = t.f(t.x0 + (t.x1 - t.x0) * i / N, t.y0 + (t.y1 - t.y0) * j / N); Z[j].push(z); if (isFinite(z)) vals.push(z); } }
    vals.sort((a, b) => a - b); t.lo = vals[Math.floor(vals.length * 0.02)] ?? 0; t.hi = vals[Math.ceil(vals.length * 0.98) - 1] ?? 1;
    // interior maxima, minima and saddles on the grid
    const ring = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
    for (let j = 1; j < N; j++) for (let i = 1; i < N; i++) {
      const z = Z[j][i]; if (!isFinite(z)) continue;
      const nb = ring.map(([a, b]) => Z[j + b][i + a]); if (!nb.every(isFinite)) continue;
      const x = t.x0 + (t.x1 - t.x0) * i / N, y = t.y0 + (t.y1 - t.y0) * j / N;
      if (nb.every(v => v < z)) t.stops.push({ x, y, what: 'local maximum' });
      else if (nb.every(v => v > z)) t.stops.push({ x, y, what: 'local minimum' });
      else { let ch = 0; for (let k = 0; k < 8; k++) if ((nb[k] - z) * (nb[(k + 1) % 8] - z) < 0) ch++; if (ch >= 4) t.stops.push({ x, y, what: 'saddle point' }); }
    }
    // polish each point with Newton steps on the gradient (numerical derivatives); keep it if it stays nearby
    const hx = (t.x1 - t.x0) * 1e-4, hy = (t.y1 - t.y0) * 1e-4, cell = Math.hypot((t.x1 - t.x0) / N, (t.y1 - t.y0) / N);
    for (const s of t.stops) {
      let x = s.x, y = s.y;
      for (let it = 0; it < 12; it++) {
        const f = t.f, fx = (f(x + hx, y) - f(x - hx, y)) / (2 * hx), fy = (f(x, y + hy) - f(x, y - hy)) / (2 * hy);
        const fxx = (f(x + hx, y) - 2 * f(x, y) + f(x - hx, y)) / (hx * hx), fyy = (f(x, y + hy) - 2 * f(x, y) + f(x, y - hy)) / (hy * hy);
        const fxy = (f(x + hx, y + hy) - f(x + hx, y - hy) - f(x - hx, y + hy) + f(x - hx, y - hy)) / (4 * hx * hy);
        const det = fxx * fyy - fxy * fxy; if (!isFinite(det) || Math.abs(det) < 1e-12) break;
        const nx = x - (fyy * fx - fxy * fy) / det, ny = y - (fxx * fy - fxy * fx) / det;
        if (!isFinite(nx) || !isFinite(ny) || Math.hypot(nx - s.x, ny - s.y) > 2 * cell) break;
        x = nx; y = ny;
      }
      s.x = x; s.y = y;
    }
    // dedupe neighbours (flat tops give several)
    t.stops = t.stops.filter((s, k) => !t.stops.slice(0, k).some(q => q.what === s.what && Math.hypot((q.x - s.x) / (t.x1 - t.x0), (q.y - s.y) / (t.y1 - t.y0)) < 0.06)).slice(0, 24);
    if (!t.stops.length && vals.length) {
      let bi = 0, bj = 0, si = 0, sj = 0; for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) { if (Z[j][i] > Z[bj][bi]) { bi = i; bj = j; } if (Z[j][i] < Z[sj][si]) { si = i; sj = j; } }
      t.stops.push({ x: t.x0 + (t.x1 - t.x0) * bi / N, y: t.y0 + (t.y1 - t.y0) * bj / N, what: 'highest point' }, { x: t.x0 + (t.x1 - t.x0) * si / N, y: t.y0 + (t.y1 - t.y0) * sj / N, what: 'lowest point' });
    }
  } else {
    let px = t.x0, py = t.f(px, 0), ps = NaN;
    for (let i = 1; i <= N; i++) {
      const x = t.x0 + (t.x1 - t.x0) * i / N, y = t.f(x, 0);
      if (isFinite(py) && isFinite(y)) {
        if (py === 0 || py * y < 0) { let a = px, b = x; for (let k = 0; k < 40; k++) { const m = (a + b) / 2; if (t.f(a, 0) * t.f(m, 0) <= 0) b = m; else a = m; } t.stops.push({ x: (a + b) / 2, y: 0, what: 'crosses zero' }); }
        const s = y - py;
        if (isFinite(ps) && ps * s < 0) {
          // the turning point: where the slope changes sign, by bisection on a central difference
          const h = (t.x1 - t.x0) * 1e-6, sl = (v: number) => (t.f(v + h, 0) - t.f(v - h, 0)) / (2 * h);
          let a = px - (t.x1 - t.x0) / N, b = x; for (let k = 0; k < 40; k++) { const m = (a + b) / 2; if (sl(a) * sl(m) <= 0) b = m; else a = m; }
          const xm = (a + b) / 2; t.stops.push({ x: xm, y: t.f(xm, 0), what: ps > 0 ? 'local maximum' : 'local minimum' });
        }
        ps = s;
      }
      px = x; py = y;
    }
    t.stops.sort((a, b) => a.x - b.x);
  }
  return t;
}

export class AudioTrace {
  el: HTMLDivElement | null = null; private live!: HTMLElement; private now!: HTMLElement; private title!: HTMLElement;
  private ac: AudioContext | null = null; private osc: OscillatorNode | null = null; private gain: GainNode | null = null; private pan: StereoPannerNode | null = null;
  private traces: Trace[] = []; private ti = 0; private x = 0; private y = 0; private si = -1; private speak = true; private lastZ = NaN;
  constructor(private parent: HTMLElement, private getCtx: () => RunCtx | null, private onStop: () => void = () => {}) {}
  get active() { return !!this.el; }
  toggle() { if (this.el) this.stop(); else this.start(); }
  start() {
    const ctx = this.getCtx(); if (!ctx) return;
    this.traces = tracesOf(ctx);
    if (!styled) { const s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s); styled = true; }
    const el = document.createElement('div'); el.className = 'atrace'; el.tabIndex = 0; el.setAttribute('role', 'application'); el.setAttribute('aria-label', 'Audio trace');
    el.innerHTML = `<h5><span>🔊</span><span class="tt"></span><button type="button" data-a="x" aria-label="Stop listening">Stop</button></h5><div class="now"></div>
      <div class="keys"><kbd>←</kbd><kbd>→</kbd>${'<kbd>↑</kbd><kbd>↓</kbd>'} move · <kbd>Shift</kbd> finer · <kbd>Tab</kbd> next point of interest · <kbd>H</kbd>/<kbd>V</kbd> play the row/column · <kbd>Space</kbd> say where · <kbd>N</kbd> next graph · <kbd>S</kbd> speech on/off · <kbd>Esc</kbd> stop</div>
      <div class="sr" aria-live="assertive" aria-atomic="true"></div>`;
    this.parent.appendChild(el); this.el = el;
    this.live = el.querySelector('.sr')!; this.now = el.querySelector('.now')!; this.title = el.querySelector('.tt')!;
    el.querySelector<HTMLElement>('[data-a="x"]')!.onclick = () => this.stop();
    el.addEventListener('keydown', this.key);
    el.focus();
    if (!this.traces.length) { this.title.textContent = 'Nothing to listen to'; this.say('This page has no graph or surface to listen to. Press Escape to close.'); return; }
    this.sound();
    this.pick(0);
  }
  stop() {
    if (!this.el) return;
    this.el.removeEventListener('keydown', this.key); this.el.remove(); this.el = null;
    try { this.osc?.stop(); this.ac?.close(); } catch { /* closed */ }
    this.ac = null; this.osc = null; this.gain = null; this.pan = null;
    try { speechSynthesis.cancel(); } catch { /* no speech */ }
    this.onStop();
  }
  private sound() {
    try {
      const AC = window.AudioContext || (window as any).webkitAudioContext; if (!AC) return;
      const ac = new AC(); const osc = ac.createOscillator(), gain = ac.createGain(), pan = ac.createStereoPanner();
      osc.type = 'triangle'; gain.gain.value = 0; osc.connect(gain).connect(pan).connect(ac.destination); osc.start();
      this.ac = ac; this.osc = osc; this.gain = gain; this.pan = pan;
    } catch { this.ac = null; }
  }
  private get T() { return this.traces[this.ti]; }
  private pick(i: number) {
    this.ti = (i + this.traces.length) % this.traces.length; const t = this.T;
    this.x = (t.x0 + t.x1) / 2; this.y = (t.y0 + t.y1) / 2; this.si = -1; this.lastZ = NaN;
    const what = t.kind === 'surface' ? `surface, line ${t.line}` : `graph, line ${t.line}`;
    this.title.textContent = `${what} (${this.ti + 1} of ${this.traces.length})`;
    this.say(`${what}, ${this.ti + 1} of ${this.traces.length}. ${t.stops.length} points of interest; press Tab to visit them. ${this.where()}`);
    this.update(false);
  }
  private z() { return this.T.f(this.x, this.y); }
  private where() {
    const z = this.z();
    return this.T.kind === 'surface' ? `x ${fmt(this.x)}, y ${fmt(this.y)}, height ${fmt(z)}` : `x ${fmt(this.x)}, y ${fmt(z)}`;
  }
  private update(sayIt: boolean, extra = '') {
    const z = this.z(), t = this.T;
    this.now.textContent = (extra ? extra + ' · ' : '') + this.where();
    if (sayIt) this.say((extra ? extra + '. ' : '') + this.where(), false);
    this.tone(z, (this.x - t.x0) / (t.x1 - t.x0));
    if (isFinite(this.lastZ) && isFinite(z) && this.lastZ * z < 0) this.tick();
    this.lastZ = z;
  }
  private freq(z: number) { const t = this.T; const u = Math.max(0, Math.min(1, (z - t.lo) / ((t.hi - t.lo) || 1))); return 220 * 2 ** (2 * u); }
  private tone(z: number, xn: number, hold = 0.45) {
    const ac = this.ac; if (!ac || !this.osc || !this.gain || !this.pan) return;
    if (ac.state === 'suspended') ac.resume();
    const now = ac.currentTime;
    this.gain.gain.cancelScheduledValues(now);
    if (!isFinite(z)) { this.gain.gain.setTargetAtTime(0, now, 0.02); return; }
    this.osc.frequency.setTargetAtTime(this.freq(z), now, 0.015);
    this.pan.pan.setTargetAtTime(Math.max(-1, Math.min(1, 2 * xn - 1)), now, 0.015);
    this.gain.gain.setTargetAtTime(0.13, now, 0.01);
    this.gain.gain.setTargetAtTime(0, now + hold, 0.06);
  }
  private tick() {
    const ac = this.ac; if (!ac) return;
    const b = ac.createBuffer(1, Math.floor(ac.sampleRate * 0.03), ac.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) * 0.5;
    const s = ac.createBufferSource(); s.buffer = b; s.connect(ac.destination); s.start();
  }
  /** play the current row (H) or column (V) as a two-second sweep */
  private sweep(dir: 'row' | 'col') {
    const ac = this.ac, t = this.T; if (!ac || !this.osc || !this.gain || !this.pan) return;
    if (dir === 'col' && t.kind !== 'surface') return;
    const now = ac.currentTime + 0.03, dur = 2, N = 80;
    this.gain.gain.cancelScheduledValues(now); this.osc.frequency.cancelScheduledValues(now); this.pan.pan.cancelScheduledValues(now);
    for (let i = 0; i <= N; i++) {
      const u = i / N, x = dir === 'row' ? t.x0 + (t.x1 - t.x0) * u : this.x, y = dir === 'col' ? t.y0 + (t.y1 - t.y0) * u : this.y;
      const z = t.f(x, y), at = now + dur * u;
      if (isFinite(z)) { this.osc.frequency.setValueAtTime(this.freq(z), at); this.gain.gain.setValueAtTime(0.12, at); } else this.gain.gain.setValueAtTime(0, at);
      this.pan.pan.setValueAtTime(dir === 'row' ? 2 * u - 1 : 0, at);
    }
    this.gain.gain.setTargetAtTime(0, now + dur, 0.05);
    this.say(dir === 'row' ? `playing along x${t.kind === 'surface' ? ` at y ${fmt(this.y)}` : ''}` : `playing along y at x ${fmt(this.x)}`, false);
  }
  private say(s: string, polite = true) {
    this.live.textContent = ''; requestAnimationFrame(() => { this.live.textContent = s; });
    if (!this.speak) return;
    try { if (!polite) speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(s); u.rate = 1.15; speechSynthesis.speak(u); } catch { /* no speech */ }
  }
  private key = (e: KeyboardEvent) => {
    e.stopPropagation();   // while the trace has focus it owns the keyboard (Space isn't play here)
    const t = this.T; const k = e.key;
    if (k === 'Escape') { e.preventDefault(); this.stop(); return; }
    if (!t) return;
    const fine = e.shiftKey ? 200 : 40, dx = (t.x1 - t.x0) / fine, dy = (t.y1 - t.y0) / fine;
    const clampX = (v: number) => Math.max(t.x0, Math.min(t.x1, v)), clampY = (v: number) => Math.max(t.y0, Math.min(t.y1, v));
    let moved = true;
    if (k === 'ArrowLeft') this.x = clampX(this.x - dx);
    else if (k === 'ArrowRight') this.x = clampX(this.x + dx);
    else if (k === 'ArrowUp' && t.kind === 'surface') this.y = clampY(this.y + dy);
    else if (k === 'ArrowDown' && t.kind === 'surface') this.y = clampY(this.y - dy);
    else if (k === 'Home') this.x = t.x0;
    else if (k === 'End') this.x = t.x1;
    else moved = false;
    if (moved) { e.preventDefault(); this.update(false); clearTimeout(this.sayT); this.sayT = window.setTimeout(() => this.say(this.where(), false), 350); return; }
    if (k === 'Tab') {
      e.preventDefault(); if (!t.stops.length) { this.say('No points of interest found here.'); return; }
      this.si = (this.si + (e.shiftKey ? -1 : 1) + t.stops.length) % t.stops.length; const s = t.stops[this.si];
      this.x = s.x; if (t.kind === 'surface') this.y = s.y;
      this.update(true, `${s.what}, ${this.si + 1} of ${t.stops.length}`); return;
    }
    const lk = k.toLowerCase();
    if (lk === 'h') { e.preventDefault(); this.sweep('row'); }
    else if (lk === 'v') { e.preventDefault(); this.sweep('col'); }
    else if (k === ' ' || lk === 'w') { e.preventDefault(); this.update(true); }
    else if (lk === 'n') { e.preventDefault(); this.pick(this.ti + 1); }
    else if (lk === 's') { e.preventDefault(); this.speak = !this.speak; this.live.textContent = this.speak ? 'speech on' : 'speech off (screen readers still hear every move)'; if (!this.speak) try { speechSynthesis.cancel(); } catch { /* none */ } }
  };
  private sayT = 0;
}
