// The guided tour: a card that walks through the modeller one step at a time, with a spotlight
// on the part of the screen each step talks about. Steps can act (fill the equation box, model it).

export interface TourStep {
  /** CSS selector of what to point at; none: the card sits in the middle */
  target?: string | (() => HTMLElement | null);
  title: string;
  /** HTML */
  body: string;
  /** runs when the step opens */
  enter?: () => void | Promise<void>;
  /** label for the Next button on this step (default "Next") */
  next?: string;
  /** runs when Next is pressed, before moving on */
  leave?: () => void | Promise<void>;
}

const CSS = `
.tour-spot{position:fixed;z-index:9000;border-radius:10px;pointer-events:none;box-shadow:0 0 0 3px #36b4ff,0 0 0 9999px rgba(8,10,14,.58);transition:left .25s,top .25s,width .25s,height .25s}
.tour-spot.none{box-shadow:0 0 0 9999px rgba(8,10,14,.58);width:0!important;height:0!important}
.tour-card{position:fixed;z-index:9001;width:340px;max-width:calc(100vw - 24px);background:#202227;border:1px solid #3b3e45;border-radius:12px;box-shadow:0 18px 50px rgba(0,0,0,.5);color:#d9dde2;font:13px/1.5 Inter,system-ui,'Segoe UI',sans-serif;padding:16px 16px 12px;transition:left .25s,top .25s}
.tour-card h4{margin:0 0 6px;font-size:15px;color:#fff;font-weight:600}
.tour-card p{margin:0 0 8px}
.tour-card code{font:12px ui-monospace,Consolas,monospace;color:#9fd3ff;background:#26313c;padding:1px 4px;border-radius:3px}
.tour-card kbd{font:11px ui-monospace,Consolas,monospace;border:1px solid #4a4d55;border-bottom-width:2px;border-radius:4px;padding:0 4px;color:#e7eaee}
.tour-card .tf{display:flex;align-items:center;gap:8px;margin-top:12px}
.tour-card .dots{flex:1;display:flex;gap:4px}
.tour-card .dots i{width:6px;height:6px;border-radius:50%;background:#4a4d55}
.tour-card .dots i.on{background:#36b4ff}
.tour-card button{font:inherit;border-radius:6px;padding:5px 12px;cursor:pointer;border:1px solid #454850;background:#2a2c31;color:#e7eaee}
.tour-card button:hover{border-color:#6a6e77}
.tour-card button.pri{background:#36b4ff;border-color:#36b4ff;color:#06263a;font-weight:600}
.tour-card button.skip{background:none;border:0;color:#8a8f96;padding:5px 4px}
.tour-card button.skip:hover{color:#fff}
.tour-card button:disabled{opacity:.55;cursor:default}
`;
let styled = false;

export class Tour {
  private spot = document.createElement('div');
  private card = document.createElement('div');
  private i = 0;
  private timer = 0;
  private busy = false;
  constructor(private steps: TourStep[], private onEnd: (finished: boolean) => void) {
    if (!styled) { const s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s); styled = true; }
    this.spot.className = 'tour-spot'; this.card.className = 'tour-card';
    this.card.setAttribute('role', 'dialog'); this.card.setAttribute('aria-live', 'polite');
    document.body.append(this.spot, this.card);
    addEventListener('keydown', this.key, true);
    addEventListener('resize', this.place);
    this.timer = window.setInterval(this.place, 350);    // the layout moves as pages load: keep the spotlight on its target
    this.go(0);
  }
  private key = (e: KeyboardEvent) => {
    if (e.key === 'Escape') { e.preventDefault(); this.end(false); }
    else if ((e.key === 'ArrowRight' && !(e.target as HTMLElement).closest('input,textarea,.cm-editor'))) { e.preventDefault(); this.next(); }
    else if ((e.key === 'ArrowLeft' && !(e.target as HTMLElement).closest('input,textarea,.cm-editor'))) { e.preventDefault(); if (this.i > 0) this.go(this.i - 1); }
  };
  private el(): HTMLElement | null {
    const t = this.steps[this.i].target; if (!t) return null;
    const e = typeof t === 'function' ? t() : document.querySelector<HTMLElement>(t);
    if (!e) return null;
    const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 ? e : null;
  }
  private place = () => {
    const e = this.el(); const W = innerWidth, H = innerHeight, cw = Math.min(340, W - 24), ch = this.card.offsetHeight || 180;
    if (!e) {
      this.spot.classList.add('none'); Object.assign(this.spot.style, { left: W / 2 + 'px', top: H / 2 + 'px' });
      Object.assign(this.card.style, { left: (W - cw) / 2 + 'px', top: Math.max(12, (H - ch) / 2) + 'px' }); return;
    }
    const r = e.getBoundingClientRect(), pad = 6;
    const x = Math.max(4, r.left - pad), y = Math.max(4, r.top - pad), w = Math.min(W - 8, r.right + pad) - x, h = Math.min(H - 8, r.bottom + pad) - y;
    this.spot.classList.remove('none');
    Object.assign(this.spot.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' });
    // the card goes beside the target where there's room: below, above, right, left, or inside the bottom corner
    let cx: number, cy: number;
    if (y + h + 12 + ch < H) { cx = x; cy = y + h + 12; }
    else if (y - 12 - ch > 0) { cx = x; cy = y - 12 - ch; }
    else if (x + w + 12 + cw < W) { cx = x + w + 12; cy = y; }
    else if (x - 12 - cw > 0) { cx = x - 12 - cw; cy = y; }
    else { cx = x + w - cw - 16; cy = y + h - ch - 16; }
    cx = Math.max(12, Math.min(W - cw - 12, cx)); cy = Math.max(12, Math.min(H - ch - 12, cy));
    Object.assign(this.card.style, { left: cx + 'px', top: cy + 'px' });
  };
  private async go(i: number) {
    this.i = i; const s = this.steps[i]; const last = i === this.steps.length - 1;
    this.card.innerHTML = `<h4>${s.title}</h4>${s.body}<div class="tf"><div class="dots">${this.steps.map((_, k) => `<i class="${k === i ? 'on' : ''}"></i>`).join('')}</div>
      ${i > 0 ? '<button data-a="back">Back</button>' : '<button class="skip" data-a="skip">Skip</button>'}<button class="pri" data-a="next">${s.next ?? (last ? 'Finish' : 'Next')}</button></div>`;
    this.card.querySelector<HTMLElement>('[data-a="next"]')!.onclick = () => this.next();
    const b = this.card.querySelector<HTMLElement>('[data-a="back"]'); if (b) b.onclick = () => this.go(i - 1);
    const sk = this.card.querySelector<HTMLElement>('[data-a="skip"]'); if (sk) sk.onclick = () => this.end(false);
    this.busy = true;
    try { await s.enter?.(); } catch { /* a step that can't set itself up still shows its text */ }
    this.busy = false;
    if (this.i !== i) return;
    this.place(); requestAnimationFrame(this.place);
    this.card.querySelector<HTMLElement>('[data-a="next"]')?.focus({ preventScroll: true });
  }
  async next() {
    if (this.busy) return;
    const s = this.steps[this.i];
    const btn = this.card.querySelector<HTMLButtonElement>('[data-a="next"]'); if (btn) btn.disabled = true;
    this.busy = true;
    try { await s.leave?.(); } catch { /* keep going */ }
    this.busy = false;
    if (this.i >= this.steps.length - 1) this.end(true); else this.go(this.i + 1);
  }
  end(finished: boolean) {
    clearInterval(this.timer);
    removeEventListener('keydown', this.key, true); removeEventListener('resize', this.place);
    this.spot.remove(); this.card.remove();
    this.onEnd(finished);
  }
}
