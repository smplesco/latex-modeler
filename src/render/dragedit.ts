// Drag mode in the viewer: press on a dot, a corner, a label, a curve or a surface and drag it, and the numbers
// in the code that made it are rewritten so it follows the pointer (sliders move instead when a slider made it).
// The solving lives in lang/dragsolve.ts; this file turns pointer events and the camera into screen points.
import * as THREE from 'three';
import type { Viewer, PickRec } from './viewer';
import { DragSession, handlePoint, type Handle, type RunOut } from '../lang/dragsolve';

export interface DragHost {
  source(): string;
  sliders(): Record<string, number> | undefined;
  /** run the page as it would be shown (same time and slide), or null if it has an error */
  run(src: string, sliders: Record<string, number> | undefined): RunOut;
  /** show a new version while dragging (final: the drag ended, keep it as one undo step) */
  apply(src: string, sliders: Record<string, number> | undefined, final: boolean, line: number): void;
  /** a press that didn't move: jump to the mark's code, like a click */
  click(rec: PickRec, alt: boolean): void;
  status(msg: string): void;
}

export class DragEdit {
  on = false;
  private saved: { mouse: any; touches: any } | null = null;
  private sess: DragSession | null = null;
  private rec: PickRec | null = null;
  private down: { x: number; y: number; id: number; alt: boolean } | null = null;
  private offset: [number, number] = [0, 0]; private msg = ''; private moved = false; private changed = false; private queued: [number, number] | null = null; private raf = 0;
  private last: { src: string; sliders: Record<string, number> | undefined; line: number } | null = null;

  constructor(private v: Viewer, private host: DragHost) {
    const el = v.renderer.domElement;
    el.addEventListener('pointerdown', e => this.onDown(e), { capture: true });
    el.addEventListener('pointermove', e => this.onMove(e), { capture: true });
    el.addEventListener('pointerup', e => this.onUp(e), { capture: true });
    el.addEventListener('pointercancel', e => this.onUp(e), { capture: true });
  }

  /** drag mode on: left button / one finger drags marks; right-drag still turns the page, wheel still zooms */
  setOn(on: boolean) {
    if (on === this.on) return; this.on = on;
    const c = this.v.controls as any;
    if (on) {
      this.saved = { mouse: { ...c.mouseButtons }, touches: { ...c.touches } };
      c.mouseButtons = { LEFT: -1, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.ROTATE };
      c.touches = { ONE: -1, TWO: THREE.TOUCH.DOLLY_ROTATE };
    } else if (this.saved) { c.mouseButtons = this.saved.mouse; c.touches = this.saved.touches; }
    if (!on) this.end(true);
  }
  get dragging() { return !!this.down; }

  private local(e: PointerEvent): [number, number] {
    const r = this.v.renderer.domElement.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top];
  }
  private screen(x: number, y: number, z: number): [number, number] {
    const r = this.v.renderer.domElement.getBoundingClientRect();
    const p = new THREE.Vector3(x, y, z).project(this.v.camera);
    return [(p.x + 1) / 2 * r.width, (1 - p.y) / 2 * r.height];
  }

  /** which part of the mark is under the pointer */
  private handleFor(rec: PickRec, m: [number, number], raw: any): Handle | null {
    const p = rec.prim, sc = (q: number[]) => this.screen(q[0], q[1], q[2]);
    const nearest = (pts: number[][]) => { let bi = -1, bd = Infinity; pts.forEach((q, i) => { if (!q || !q.every(isFinite)) return; const s = sc(q), d = Math.hypot(s[0] - m[0], s[1] - m[1]); if (d < bd) { bd = d; bi = i; } }); return { i: bi, d: bd }; };
    switch (p.kind) {
      case 'dot': return { kind: 'point', field: 'p' };
      case 'tex': return { kind: 'point', field: 'pos' };
      case 'arrow': { const n = nearest([p.a, p.b]); return { kind: 'point', field: n.i === 0 && n.d < 14 ? 'a' : 'b' }; }
      case 'line': case 'poly': {
        if (!raw?.pts || raw.pts.length !== p.pts.length) return null;
        const n = nearest(p.pts);
        // a few corners: hold the corner; a sampled curve: hold the curve wherever it's nearest
        if (p.kind === 'poly' || (p.pts.length <= 60 && n.d < 12)) return n.i >= 0 ? { kind: 'vertex', field: 'pts', i: n.i } : null;
        return { kind: 'curve' };
      }
      case 'segs': return { kind: 'curve' };
      case 'trimesh': {
        const a: number[] = p.pos, pts: number[][] = [];
        for (let i = 0; i + 2 < a.length; i += 3) pts.push([a[i], a[i + 1], a[i + 2]]);
        const n = nearest(pts); return n.i >= 0 ? { kind: 'vertex', field: 'pos', i: n.i } : null;
      }
    }
    return null;
  }

  private onDown(e: PointerEvent) {
    if (!this.on || e.button !== 0 || this.down) return;
    e.stopImmediatePropagation(); e.preventDefault();
    try { (e.target as Element).setPointerCapture(e.pointerId); } catch { /* ignore */ }
    const m = this.local(e);
    this.down = { x: m[0], y: m[1], id: e.pointerId, alt: e.altKey }; this.moved = false; this.changed = false; this.last = null;
    const rec = this.v.pickAt(e.clientX, e.clientY);
    this.rec = rec; this.sess = null;
    if (!rec) { this.host.status('nothing here to drag: press on a dot, a corner, a label or a curve'); return; }
    const src = this.host.source(), sliders = this.host.sliders();
    const base = this.host.run(src, sliders);
    const idx = rec.order, raw = base?.prims[idx];
    if (!raw || raw.kind !== rec.prim.kind) { this.host.status('this mark changes as the page runs: drag it with the timeline stopped'); return; }
    const handle = this.handleFor(rec, m, raw);
    if (!handle) { this.host.status(`line ${rec.line}: this mark can't be dragged`); return; }
    // the viewer lifts figures off the paper and lays flat marks onto it: map the page's own z to the screen the same way
    const flat = !!rec.prim.flat, paperZ = this.v.paperZ + 0.03;
    let dz = 0;
    if (!flat) {
      const w = handle.kind === 'curve' ? firstPoint(rec.prim) : handlePoint(rec.prim, handle), r0 = handle.kind === 'curve' ? firstPoint(raw) : handlePoint(raw, handle);
      if (w && r0) dz = w[2] - r0[2];
    }
    const project = (q: number[]) => this.screen(q[0], q[1], flat ? paperZ : q[2] + dz);
    const grab: [number, number] = handle.kind === 'curve' ? m : project(handlePoint(raw, handle)!);
    const sess = new DragSession(src, sliders, idx, handle, project, (s, v) => this.host.run(s, v), [rec.line, rec.inner], grab);
    if (!sess.start()) { this.host.status(`line ${rec.line}: no number in the code moves this mark`); return; }
    this.sess = sess;
    // keep the held point where it is relative to the pointer (pressing beside a dot shouldn't make it jump)
    this.offset = [grab[0] - m[0], grab[1] - m[1]];
    this.v.renderer.domElement.style.cursor = 'grabbing'; this.v.el.classList.add('grabbing');
    this.host.status(`dragging the mark from line ${rec.line}…`);
  }
  private onMove(e: PointerEvent) {
    if (!this.down || e.pointerId !== this.down.id) return;
    e.stopImmediatePropagation();
    const m = this.local(e);
    if (Math.hypot(m[0] - this.down.x, m[1] - this.down.y) > 4) this.moved = true;
    if (!this.sess || !this.moved) return;
    this.queued = m;
    if (!this.raf) this.raf = requestAnimationFrame(() => this.step());
  }
  private step() {
    this.raf = 0; const m = this.queued; this.queued = null;
    if (!m || !this.sess) return;
    const r = this.sess.move([m[0] + this.offset[0], m[1] + this.offset[1]]);
    if (!r) return;
    const line = r.params.map(p => (p.kind === 'lit' ? p.lit.line : p.line))[0] ?? this.rec?.line ?? 0;
    this.last = { src: r.src, sliders: r.sliders, line }; this.changed = true;
    this.host.apply(r.src, r.sliders, false, line);
    this.msg = this.sess.describe(r); this.host.status(this.msg);
  }
  private onUp(e: PointerEvent) {
    if (!this.down || e.pointerId !== this.down.id) return;
    e.stopImmediatePropagation();
    if (this.queued) { cancelAnimationFrame(this.raf); this.step(); }
    const rec = this.rec, alt = this.down.alt;
    if (!this.moved && rec) { this.end(true); this.host.click(rec, alt); return; }
    this.end(false);
  }
  /** finish a drag: keep what it wrote as one undo step */
  private end(cancel: boolean) {
    cancelAnimationFrame(this.raf); this.raf = 0; this.queued = null;
    const last = this.last, changed = this.changed;
    this.down = null; this.sess = null; this.rec = null; this.last = null; this.changed = false;
    this.v.renderer.domElement.style.cursor = ''; this.v.el.classList.remove('grabbing');
    if (!cancel && changed && last) { this.host.apply(last.src, last.sliders, true, last.line); if (this.msg) this.host.status(this.msg); }
    this.msg = '';
  }
}

function firstPoint(p: any): number[] | null {
  if (p.pts) return p.pts.find((q: number[]) => q && q.every(isFinite)) ?? null;
  if (p.pos && p.pos.length >= 3) return [p.pos[0], p.pos[1], p.pos[2]];
  if (p.a) return p.a;
  return null;
}
