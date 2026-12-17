// Classroom mode screens: the teacher's dashboard (a drawer beside the page) and the student's question card.
import type { Ask } from '../lang/extras';
import type { Stroke } from '../render/ink';
import { previewSVG } from '../render/tex';
import { inkSVG } from '../inkfile';
import { normalizeMath } from './check';
import { classCSV, type ClassHost, type ClassClient, type PublicAsk, type Shown, type Student, type Answer } from './net';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const h = (html: string) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild as HTMLElement; };
const TYPE_LABEL: Record<string, string> = { expr: 'expression', number: 'number', choice: 'choice', slider: 'slider', ink: 'drawing', text: 'text' };

/** an answer as something to look at: typeset math, a drawing, or plain text */
export function answerView(type: string, v: Answer['v'], ink?: Stroke[], page?: { w: number; h: number } | null): HTMLElement {
  const box = h('<div class="cl-ans"></div>');
  if (type === 'ink') {
    const P = page ?? { w: 210, h: 297 };
    box.innerHTML = ink?.length ? `<svg viewBox="0 0 ${P.w} ${P.h}" class="cl-inkview"><rect width="${P.w}" height="${P.h}" fill="#fbfbf8"/>${inkSVG(ink.map(s => ({ ...s, slide: undefined })), P.h)}</svg>` : '<i>no drawing</i>';
    return box;
  }
  if (v === null || v === '') { box.innerHTML = '<i>no answer</i>'; return box; }
  if (type === 'expr' || type === 'number' || type === 'slider') {
    const r = previewSVG(typeof v === 'number' ? String(+v.toPrecision(6)) : normalizeMath(v));
    if (r.el && !r.err) { box.appendChild(r.el); return box; }
  }
  box.textContent = String(v);
  return box;
}

/** the student work the teacher put on everyone's screen */
export function renderShown(el: HTMLElement, item: Shown | null, onClose?: () => void) {
  el.innerHTML = ''; el.classList.toggle('show', !!item);
  if (!item) return;
  el.appendChild(h(`<div class="cl-show-head"><b>${esc(item.who)}</b><span>${esc(item.q)}</span>${onClose ? '<button class="vbtn" data-x>Stop showing</button>' : ''}</div>`));
  el.appendChild(answerView(item.type, item.v, item.ink, item.page));
  el.querySelector<HTMLElement>('[data-x]')?.addEventListener('click', () => onClose?.());
}

// ---------------------------------------------------------------- teacher
export interface TeacherDeps {
  asks(): Ask[];
  slide(): number;
  slides(): number;
  page(): { w: number; h: number } | null;
  copy(text: string): Promise<boolean>;
  download(name: string, text: string): void;
  end(): void;
  toast(s: string): void;
}
export class TeacherPanel {
  el: HTMLElement;
  private anon = false; private allQs = false; private pick: { cid: string; qid: string } | null = null;
  constructor(private host: ClassHost, private deps: TeacherDeps, parent: HTMLElement) {
    this.el = h(`<aside id="classDash" aria-label="Class dashboard">
      <div class="cl-head"><b>Class</b><span class="cl-n"></span><button class="vbtn" data-a="hide" title="Hide the dashboard (the class keeps running)">—</button></div>
      <div class="cl-link"><input readonly aria-label="Join link"><button class="vbtn primary" data-a="copy">Copy link</button></div>
      <div class="cl-ctl">
        <button class="vbtn" data-a="paced" title="On: students see the slide you're on. Off: they move through the slides at their own pace">Pacing: follow me</button>
        <button class="vbtn" data-a="paused" title="Freeze students' screens so everyone looks up">Pause</button>
        <button class="vbtn" data-a="anon" title="Hide names on this screen, for projecting the dashboard">Anonymize</button>
        <button class="vbtn" data-a="feedback" title="Tell students straight away if their answer is right">Show ✓ ✗ to students</button>
      </div>
      <div class="cl-qs"><label><input type="checkbox" data-a="all"> all questions, not just this slide</label></div>
      <div class="cl-grid" role="table"></div>
      <div class="cl-detail"></div>
      <div class="cl-foot"><button class="vbtn" data-a="csv" title="Every student's answers, for a spreadsheet or gradebook">Export CSV</button><button class="vbtn" data-a="end">End class</button></div>
    </aside>`);
    parent.appendChild(this.el);
    this.el.addEventListener('click', e => this.click(e));
    this.el.querySelector<HTMLInputElement>('[data-a=all]')!.onchange = ev => { this.allQs = (ev.target as HTMLInputElement).checked; this.render(); };
    this.render();
  }
  get open() { return this.el.classList.contains('show'); }
  toggle(on = !this.open) { this.el.classList.toggle('show', on); if (on) this.render(); }
  private async click(e: Event) {
    const t = (e.target as HTMLElement).closest<HTMLElement>('[data-a],[data-cell],[data-mark],[data-show]'); if (!t) return;
    const H = this.host, S = H.settings;
    if (t.dataset.cell) { const [cid, qid] = t.dataset.cell.split('|'); this.pick = this.pick?.cid === cid && this.pick.qid === qid ? null : { cid, qid }; this.render(); return; }
    if (t.dataset.mark && this.pick) { H.mark(this.pick.cid, this.pick.qid, t.dataset.mark === 'y' ? true : t.dataset.mark === 'n' ? false : null); return; }
    if (t.dataset.show !== undefined) {
      if (!this.pick) return;
      const s = H.students.get(this.pick.cid), a = s?.answers[this.pick.qid], q = this.deps.asks().find(x => x.id === this.pick!.qid);
      if (!s || !a || !q) return;
      H.show({ who: this.anon || t.dataset.show === 'anon' ? 'A student' : s.name, q: q.text, type: q.type, v: q.type === 'ink' ? null : a.v, ...(a.ink ? { ink: a.ink, page: this.deps.page() ?? undefined } : {}) });
      return;
    }
    switch (t.dataset.a) {
      case 'hide': this.toggle(false); break;
      case 'copy': this.deps.toast(await this.deps.copy(H.link) ? 'join link copied' : 'select the link and copy it'); break;
      case 'paced': H.set({ paced: !S.paced }); break;
      case 'paused': H.set({ paused: !S.paused }); break;
      case 'feedback': H.set({ feedback: !S.feedback }); break;
      case 'anon': this.anon = !this.anon; this.render(); break;
      case 'csv': this.deps.download('class-results.csv', classCSV([...H.students.values()], this.deps.asks(), this.anon)); break;
      case 'end': this.deps.end(); break;
      case 'unshow': H.show(null); break;
      case 'remove': if (this.pick && confirm('Remove this student from the class?')) { H.remove(this.pick.cid); this.pick = null; } break;
    }
  }
  private visibleAsks(): Ask[] {
    const all = this.deps.asks(); if (this.allQs || !this.deps.slides()) return all;
    const k = this.deps.slide(); return all.filter(a => a.slide === k || a.slide === -1);
  }
  render() {
    const H = this.host, S = H.settings, el = this.el;
    const n = H.students.size, on = H.online;
    el.querySelector('.cl-n')!.textContent = `${on} online${n > on ? ` · ${n - on} away` : ''}`;
    const inp = el.querySelector<HTMLInputElement>('.cl-link input')!; if (inp.value !== H.link) inp.value = H.link;
    const tog = (a: string, v: boolean, lab?: string) => { const b = el.querySelector<HTMLElement>(`[data-a=${a}]`)!; b.classList.toggle('on', v); if (lab) b.textContent = lab; };
    tog('paced', S.paced, S.paced ? 'Pacing: follow me' : 'Pacing: free');
    tog('paused', S.paused, S.paused ? 'Paused' : 'Pause');
    tog('anon', this.anon); tog('feedback', S.feedback);
    if (!this.open) return;
    const qs = this.visibleAsks();
    const students = [...H.students.values()];
    const grid = el.querySelector<HTMLElement>('.cl-grid')!;
    if (!qs.length) grid.innerHTML = `<p class="cl-empty">${this.deps.asks().length ? 'No questions on this slide. Tick “all questions” to see the rest.' : 'This page has no questions yet. Add some with <code>ask("…", {answer: …})</code> in the code, and they show up here and on students\' screens.'}</p>`;
    else if (!students.length) grid.innerHTML = `<p class="cl-empty">Nobody has joined yet. Send students the link above.</p>`;
    else {
      const name = (s: Student, i: number) => this.anon ? `Student ${i + 1}` : esc(s.name);
      const cell = (s: Student, q: Ask) => {
        const a = s.answers[q.id]; const sel = this.pick?.cid === s.cid && this.pick.qid === q.id ? ' sel' : '';
        const [cls, g] = !a ? ['', ''] : a.ok === true ? ['ok', '✓'] : a.ok === false ? ['no', '✗'] : ['in', '●'];
        return `<td class="${cls}${sel}" data-cell="${esc(s.cid)}|${esc(q.id)}" title="${a ? 'click to see the answer' : 'no answer yet'}">${g}</td>`;
      };
      const pct = (q: Ask) => { const got = students.filter(s => s.answers[q.id]); const ok = got.filter(s => s.answers[q.id].ok === true).length; return `${got.length}/${students.length}${got.length ? ` · ${ok} ✓` : ''}`; };
      grid.innerHTML = `<table><thead><tr><th></th>${qs.map(q => `<th title="${esc(q.text)} (${TYPE_LABEL[q.type]})">${esc(q.id)}</th>`).join('')}</tr></thead><tbody>${
        students.map((s, i) => `<tr class="${s.online ? '' : 'away'}"><th title="${s.online ? 'online' : 'disconnected'}${this.deps.slides() ? ` · slide ${s.slide + 1}` : ''}">${name(s, i)}</th>${qs.map(q => cell(s, q)).join('')}</tr>`).join('')
      }</tbody><tfoot><tr><th>answered</th>${qs.map(q => `<td>${pct(q)}</td>`).join('')}</tr></tfoot></table>
      <ol class="cl-qlist">${qs.map(q => `<li><b>${esc(q.id)}</b> ${esc(q.text)} <small>${TYPE_LABEL[q.type]}${q.answer !== undefined ? '' : ', not checked'}</small></li>`).join('')}</ol>`;
    }
    // the answer picked in the grid
    const det = el.querySelector<HTMLElement>('.cl-detail')!; det.innerHTML = '';
    const p = this.pick, s = p && H.students.get(p.cid), a = s && p && s.answers[p.qid], q = p && this.deps.asks().find(x => x.id === p.qid);
    if (s && q) {
      const i = students.indexOf(s);
      det.appendChild(h(`<div class="cl-dhead"><b>${this.anon ? `Student ${i + 1}` : esc(s.name)}</b> · ${esc(q.text)}</div>`));
      if (a) {
        det.appendChild(answerView(q.type, a.v, a.ink, this.deps.page()));
        det.appendChild(h(`<div class="cl-dbtn"><button class="vbtn${a.ok === true ? ' on' : ''}" data-mark="y">✓ Right</button><button class="vbtn${a.ok === false ? ' on' : ''}" data-mark="n">✗ Wrong</button>${a.marked ? '<button class="vbtn" data-mark="auto" title="Let the checker decide again">Unmark</button>' : ''}<button class="vbtn primary" data-show="">Show to class</button><button class="vbtn" data-show="anon" title="Show it without the student's name">Show anonymously</button></div>`));
      } else det.appendChild(h('<div class="cl-ans"><i>no answer yet</i></div>'));
      det.appendChild(h('<div class="cl-dbtn"><button class="vbtn" data-a="remove">Remove student</button></div>'));
    }
    if (H.shown) det.appendChild(h(`<div class="cl-showing">On everyone's screen: ${esc(H.shown.who)} <button class="vbtn" data-a="unshow">Stop showing</button></div>`));
  }
}

// ---------------------------------------------------------------- student
export interface StudentDeps {
  slide(): number;
  slides(): number;
  go(k: number): void;
  slider(name: string): number | undefined;
  /** the student's own strokes on this slide */
  myInk(): Stroke[];
  draw(on: boolean): void;
  drawing(): boolean;
  clearInk(): void;
  leave(keep: boolean): void;
  follow(): void;
}
export class StudentPanel {
  el: HTMLElement; pauseEl: HTMLElement;
  private drafts: Record<string, string> = {};
  constructor(private c: ClassClient, private deps: StudentDeps, parent: HTMLElement) {
    this.el = h(`<aside id="classCard" aria-label="Class questions" aria-live="polite"></aside>`);
    this.pauseEl = h(`<div id="classPause" role="alert"><div><b>Eyes up front</b><span>Your teacher paused the class.</span></div></div>`);
    parent.appendChild(this.el); parent.appendChild(this.pauseEl);
    this.el.addEventListener('click', e => this.click(e));
    this.el.addEventListener('input', e => { const t = e.target as HTMLInputElement; if (t.dataset.q) { this.drafts[t.dataset.q] = t.value; this.preview(t.dataset.q, t.value); } });
    this.el.addEventListener('keydown', e => { const t = e.target as HTMLInputElement; if (e.key === 'Enter' && t.dataset.q) { e.preventDefault(); this.submit(t.dataset.q); } });
    this.render();
  }
  private asksHere(): PublicAsk[] {
    const n = this.deps.slides(), k = this.deps.slide();
    return this.c.asks.filter(a => !n || a.slide === -1 || a.slide === k);
  }
  private click(e: Event) {
    const t = (e.target as HTMLElement).closest<HTMLElement>('[data-a]'); if (!t) return;
    const qid = t.dataset.q || '';
    switch (t.dataset.a) {
      case 'send': this.submit(qid); break;
      case 'draw': this.deps.draw(!this.deps.drawing()); this.render(); break;
      case 'clear': this.deps.clearInk(); break;
      case 'prev': this.deps.go(this.deps.slide() - 1); break;
      case 'next': this.deps.go(this.deps.slide() + 1); break;
      case 'follow': this.deps.follow(); break;
      case 'min': this.el.classList.toggle('min'); break;
      case 'copy': this.deps.leave(true); break;
      case 'leave': this.deps.leave(false); break;
    }
  }
  private submit(qid: string) {
    const q = this.c.asks.find(a => a.id === qid); if (!q || this.c.settings.paused) return;
    let v: string | number | null = null, ink: Stroke[] | undefined;
    if (q.type === 'slider') { const x = this.deps.slider(q.slider!); if (x === undefined) return; v = x; }
    else if (q.type === 'ink') { ink = this.deps.myInk(); if (!ink.length) { this.flash(qid, 'Draw your answer on the page first.'); return; } this.deps.draw(false); }
    else if (q.type === 'choice') { const r = this.el.querySelector<HTMLInputElement>(`input[name="ch-${CSS.escape(qid)}"]:checked`); if (!r) return; v = r.value; }
    else { v = (this.drafts[qid] ?? '').trim(); if (!v) return; }
    if (this.c.answer(qid, v, ink)) { delete this.c.mine[qid]; this.flash(qid, 'Sending…'); }
  }
  private flash(qid: string, msg: string) { const s = this.el.querySelector<HTMLElement>(`[data-st="${CSS.escape(qid)}"]`); if (s) { s.textContent = msg; s.className = 'cl-st'; } }
  private preview(qid: string, v: string) {
    const p = this.el.querySelector<HTMLElement>(`[data-pv="${CSS.escape(qid)}"]`); if (!p) return;
    p.innerHTML = ''; if (!v.trim()) return;
    const r = previewSVG(normalizeMath(v)); if (r.el && !r.err) p.appendChild(r.el);
  }
  private sig = '';
  render() {
    const C = this.c, S = C.settings;
    // only redraw when something the card shows changed (compiles happen every frame while a page plays)
    const qsNow = C.status === 'live' ? this.asksHere() : [];
    const sig = JSON.stringify([C.status, S, qsNow, C.mine, this.deps.slide(), this.deps.slides(), this.deps.drawing(), qsNow.filter(q => q.type === 'slider').map(q => this.deps.slider(q.slider!))]);
    if (sig === this.sig) return; this.sig = sig;
    this.pauseEl.classList.toggle('show', S.paused && C.status === 'live');
    const status = C.status === 'connecting' ? 'Joining the class…' : C.status === 'live' ? `In class as ${esc(C.name)}` : C.status === 'ended' ? 'The class has ended. You can keep a copy of the page.' : C.status === 'removed' ? 'Your teacher removed you from the class.' : C.status === 'full' ? 'This class is full.' : "Couldn't reach the class. The link may be old, or the class has ended.";
    const n = this.deps.slides(), k = this.deps.slide();
    const nav = n ? (S.paced ? `<div class="cl-nav">Slide ${k + 1} / ${n} · your teacher sets the pace <button class="vbtn" data-a="follow" title="Back to your teacher's view">Follow view</button></div>`
      : `<div class="cl-nav"><button class="vbtn" data-a="prev" ${k <= 0 ? 'disabled' : ''} aria-label="Previous slide">‹</button> Slide ${k + 1} / ${n} <button class="vbtn" data-a="next" ${k >= n - 1 ? 'disabled' : ''} aria-label="Next slide">›</button></div>`) : '';
    const qs = C.status === 'live' ? this.asksHere() : [];
    const focus = document.activeElement as HTMLInputElement | null, fq = focus && this.el.contains(focus) ? focus.dataset.q : undefined, sel = fq ? [focus!.selectionStart, focus!.selectionEnd] : null;
    this.el.innerHTML = `<div class="cl-top"><span class="dot ${C.status === 'live' ? 'live' : ''}"></span><span class="cl-who">${status}</span><button class="vbtn" data-a="min" title="Fold the card away">—</button></div>
      ${nav}
      <div class="cl-body">${qs.map(q => this.qHTML(q)).join('') || (C.status === 'live' ? `<p class="cl-empty">${n ? 'No questions on this slide.' : 'No questions yet. Your teacher can add some.'}</p>` : '')}</div>
      <div class="cl-foot">${C.status !== 'live' && C.status !== 'connecting' ? '<button class="vbtn" data-a="copy">Save a copy</button>' : ''}<button class="vbtn" data-a="leave">Leave</button></div>`;
    for (const q of qs) if (this.drafts[q.id]) this.preview(q.id, this.drafts[q.id]);
    if (fq) { const f = this.el.querySelector<HTMLInputElement>(`[data-q="${CSS.escape(fq)}"]`); if (f) { f.focus(); try { f.setSelectionRange(sel![0], sel![1]); } catch { /* not a text box */ } } }
  }
  private qHTML(q: PublicAsk): string {
    const m = this.c.mine[q.id], fb = this.c.settings.feedback, id = esc(q.id), dis = this.c.settings.paused ? ' disabled' : '';
    const st = !m ? '' : m.ok === true ? '<span class="cl-st ok">✓ Right</span>' : m.ok === false ? '<span class="cl-st no">✗ Not yet: try again</span>' : `<span class="cl-st">Sent${fb && m.ok === null ? ': your teacher will look at it' : ''}</span>`;
    let input = '';
    switch (q.type) {
      case 'choice': input = `<div class="cl-ch">${q.choices!.map((c, i) => `<label><input type="radio" name="ch-${id}" value="${esc(c)}" ${m?.v === c ? 'checked' : ''}${dis}> ${esc(c)}</label>`).join('')}</div><button class="vbtn primary" data-a="send" data-q="${id}"${dis}>Submit</button>`; break;
      case 'slider': { const v = this.deps.slider(q.slider!); input = v === undefined ? `<i>(this page has no slider called ${esc(q.slider!)})</i>` : `<div class="cl-hint">Drag <b>${esc(q.slider!)}</b> on the page, then</div><button class="vbtn primary" data-a="send" data-q="${id}"${dis}>Submit ${esc(q.slider!)} = ${+v.toPrecision(4)}</button>`; break; }
      case 'ink': input = `<div class="cl-hint">Draw your answer on the page.</div><button class="vbtn${this.deps.drawing() ? ' on' : ''}" data-a="draw"${dis}>✎ Draw</button><button class="vbtn" data-a="clear"${dis}>Clear</button><button class="vbtn primary" data-a="send" data-q="${id}"${dis}>Submit drawing</button>`; break;
      default: input = `<input class="cl-in" data-q="${id}" value="${esc(this.drafts[q.id] ?? (typeof m?.v === 'string' ? m.v : ''))}" placeholder="${q.type === 'text' ? 'your answer' : q.type === 'number' ? 'a number, e.g. 3/4' : 'e.g. 2x sin(x) or \\frac{1}{2}'}" spellcheck="false" autocomplete="off" aria-label="${esc(q.text)}"${dis}><button class="vbtn primary" data-a="send" data-q="${id}"${dis}>Submit</button>${q.type === 'text' ? '' : `<div class="cl-pv" data-pv="${id}"></div>`}`;
    }
    return `<div class="cl-q"><div class="cl-qt">${esc(q.text)}</div><div class="cl-row">${input}</div><div data-st="${id}">${st}</div></div>`;
  }
}
