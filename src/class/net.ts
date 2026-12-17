// Classroom mode: live sessions that run both ways. The teacher's browser is the hub: students connect to it
// straight (WebRTC through PeerJS, like live presenting), get the page without its answers, and send answers back.
// The teacher's browser checks them and keeps the class list; nothing is stored on a server.
// The transport is behind the small Hub / Conn interfaces, so a server (for LMS grade sync) can replace PeerJS later.
import { Link, loadPeer, peerOpts, randId, cleanState, type LiveDoc, type LiveState } from '../live';
import type { Ask } from '../lang/extras';
import type { Stroke } from '../render/ink';
import { splitInk, INK_TAG } from '../inkfile';
import { checkAnswer, type AnswerValue } from './check';

// ---------------------------------------------------------------- what travels
/** a question as students see it: no answer */
export type PublicAsk = Omit<Ask, 'answer' | 'tol' | 'line'>;
export const publicAsk = (a: Ask): PublicAsk => ({ id: a.id, text: a.text, type: a.type, slide: a.slide, ...(a.slider ? { slider: a.slider } : {}), ...(a.choices ? { choices: a.choices } : {}) });
export interface ClassSettings { paced: boolean; paused: boolean; feedback: boolean }
/** a piece of student work the teacher puts on everyone's screen */
export interface Shown { who: string; q: string; type: string; v: AnswerValue; ink?: Stroke[]; page?: { w: number; h: number } }
export interface Answer { v: AnswerValue; ink?: Stroke[]; ok: boolean | null; at: number; /** the teacher marked it by hand */ marked?: boolean }
export interface Student { cid: string; name: string; online: boolean; slide: number; answers: Record<string, Answer>; conn?: Conn }

const MAX_STUDENTS = 200;
const cleanName = (s: any) => (typeof s === 'string' ? s.replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 40) : '');
const cleanId = (s: any) => (typeof s === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(s) ? s : '');
/** strokes from the network: the same checks as ink in a page file */
export function cleanInk(a: any): Stroke[] | undefined {
  if (!Array.isArray(a) || !a.length) return undefined;
  try { return splitInk(INK_TAG + JSON.stringify(a)).ink; } catch { return undefined; }
}
export function cleanValue(v: any): AnswerValue {
  if (typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 1e12) return v;
  if (typeof v === 'string') return v.slice(0, 1000);
  return null;
}
function cleanAsks(a: any): PublicAsk[] {
  if (!Array.isArray(a)) return [];
  const T = ['expr', 'number', 'choice', 'slider', 'ink', 'text'];
  return a.slice(0, 100).filter(q => q && cleanId(q.id) && typeof q.text === 'string' && T.includes(q.type) && Number.isInteger(q.slide) && q.slide >= -1 && q.slide < 1000)
    .map(q => ({ id: q.id, text: q.text.slice(0, 500), type: q.type, slide: q.slide,
      ...(typeof q.slider === 'string' ? { slider: q.slider.slice(0, 40) } : {}),
      ...(Array.isArray(q.choices) ? { choices: q.choices.slice(0, 12).map((c: any) => String(c).slice(0, 200)) } : {}) }));
}

// ---------------------------------------------------------------- transport
export interface Conn { send(m: any): void; close(): void; onMessage: (m: any) => void; onClose: () => void; readonly open: boolean }
export interface Hub { open(): Promise<string>; onConn: (c: Conn) => void; close(): void }

function linkConn(conn: any): Conn {
  const c: Conn = {
    onMessage: () => {}, onClose: () => {},
    send: m => L.send(m), close: () => { try { conn.close(); } catch { /* ignore */ } },
    get open() { return !!conn.open; },
  };
  const L = new Link(conn, m => c.onMessage(m));
  conn.on('close', () => c.onClose());
  conn.on('error', () => c.onClose());
  return c;
}
/** PeerJS: the address is the teacher's peer id */
export class PeerHub implements Hub {
  private peer: any = null; onConn: (c: Conn) => void = () => {};
  async open(): Promise<string> {
    await loadPeer();
    return new Promise((res, rej) => {
      let done = false;
      const peer = new window.Peer!('lmc-' + randId(14), peerOpts()); this.peer = peer;
      peer.on('open', (id: string) => { done = true; res(id); });
      peer.on('error', (e: any) => { if (!done) { this.close(); rej(new Error(e?.type === 'network' || e?.type === 'server-error' ? "couldn't reach the connection server: check your internet connection" : (e?.message || 'the class could not start'))); } });
      peer.on('disconnected', () => { try { peer.reconnect(); } catch { /* ignore */ } });
      peer.on('connection', (conn: any) => { const c = linkConn(conn); conn.on('open', () => this.onConn(c)); if (conn.open) this.onConn(c); });
    });
  }
  close() { try { this.peer?.destroy(); } catch { /* ignore */ } this.peer = null; }
}
export async function peerConnect(address: string): Promise<{ conn: Conn; close: () => void }> {
  await loadPeer();
  return new Promise((res, rej) => {
    const peer = new window.Peer!(undefined, peerOpts());
    const close = () => { try { peer.destroy(); } catch { /* ignore */ } };
    const t = setTimeout(() => { close(); rej(new Error('timeout')); }, 20000);
    peer.on('error', (e: any) => { clearTimeout(t); close(); rej(e); });
    peer.on('open', () => {
      const raw = peer.connect(address, { reliable: true });
      const c = linkConn(raw);
      raw.on('open', () => { clearTimeout(t); res({ conn: c, close }); });
    });
  });
}

// ---------------------------------------------------------------- links
/** "#class=<peer>.<key>" → its parts, or null */
export function parseClass(hash: string): { id: string; key: string } | null {
  const m = /^#class=(lmc-[a-z0-9]{14})\.([a-z0-9]{10})$/.exec(hash.trim()); return m ? { id: m[1], key: m[2] } : null;
}

// ---------------------------------------------------------------- teacher side
export interface HostSource {
  /** the page as students get it: answers already taken out */
  doc(): LiveDoc;
  state(): LiveState;
  /** the questions with their answers, from the teacher's latest run */
  asks(): Ask[];
}
export class ClassHost {
  readonly key = randId(10);
  link = ''; students = new Map<string, Student>();
  settings: ClassSettings = { paced: true, paused: false, feedback: true };
  shown: Shown | null = null;
  onChange: (() => void) | null = null;
  private hub: Hub | null = null;
  constructor(private src: HostSource, private makeHub: () => Hub = () => new PeerHub()) {}
  get on() { return !!this.hub; }
  get online() { let n = 0; for (const s of this.students.values()) if (s.online) n++; return n; }

  async start(): Promise<string> {
    const hub = this.makeHub(); this.hub = hub;
    hub.onConn = c => this.accept(c);
    let id: string;
    try { id = await hub.open(); } catch (e) { this.hub = null; throw e; }
    const base = /^https?:$/.test(location.protocol) && !/tauri/i.test(location.host) ? location.origin + location.pathname : 'https://latexmodeler.app/';
    this.link = `${base}#class=${id}.${this.key}`;
    this.onChange?.();
    return this.link;
  }
  private accept(c: Conn) {
    let st: Student | null = null;
    const timer = setTimeout(() => { if (!st) c.close(); }, 15000);
    c.onMessage = m => {
      if (!st) {
        const cid = cleanId(m?.cid), name = cleanName(m?.name);
        if (m?.t !== 'hello' || m.key !== this.key || !cid || !name) { c.close(); return; }
        clearTimeout(timer);
        st = this.students.get(cid) ?? null;
        if (!st) {
          if (this.students.size >= MAX_STUDENTS) { c.send({ t: 'full' }); c.close(); return; }
          st = { cid, name, online: true, slide: 0, answers: {} }; this.students.set(cid, st);
        }
        st.conn?.close(); st.conn = c; st.online = true; st.name = name;
        c.send({ t: 'welcome' });
        c.send({ t: 'doc', doc: this.src.doc() });
        c.send({ t: 'state', s: this.src.state() });
        c.send(this.classMsg());
        for (const [qid, a] of Object.entries(st.answers)) c.send(this.verdict(qid, a));
        if (this.shown) c.send({ t: 'show', item: this.shown });
        this.onChange?.();
        return;
      }
      this.fromStudent(st, m);
    };
    c.onClose = () => { clearTimeout(timer); if (st && st.conn === c) { st.online = false; st.conn = undefined; this.onChange?.(); } };
  }
  private fromStudent(st: Student, m: any) {
    if (m?.t === 'answer') {
      const qid = cleanId(m.qid); const q = this.src.asks().find(a => a.id === qid); if (!q) return;
      if (this.settings.paused) return;
      const v = cleanValue(m.v), ink = q.type === 'ink' ? cleanInk(m.ink) : undefined;
      if (q.type === 'ink' ? !ink : v === null || v === '') return;
      const a: Answer = { v, ...(ink ? { ink } : {}), ok: checkAnswer(q, v), at: Date.now() };
      st.answers[qid] = a;
      st.conn?.send(this.verdict(qid, a));
      this.onChange?.();
    } else if (m?.t === 'where' && Number.isInteger(m.slide) && m.slide >= 0 && m.slide < 1000) { st.slide = m.slide; this.onChange?.(); }
  }
  private verdict(qid: string, a: Answer) { return { t: 'verdict', qid, v: a.v, ok: this.settings.feedback || a.marked ? a.ok : undefined }; }
  private classMsg() { return { t: 'class', c: { ...this.settings }, asks: this.src.asks().map(publicAsk) }; }
  private each(m: any) { for (const s of this.students.values()) if (s.conn?.open) s.conn.send(m); }

  /** the page changed (code or ink): students get the new copy and the new questions */
  doc() { if (!this.on) return; this.each({ t: 'doc', doc: this.src.doc() }); this.each(this.classMsg()); }
  private stateT = 0; private lastSig = '';
  /** slide, time, sliders or camera changed (throttled; only sent when it changed) */
  state() {
    if (!this.on || this.stateT) return;
    this.stateT = window.setTimeout(() => {
      this.stateT = 0; const s = this.src.state(); const sig = JSON.stringify(s); if (sig === this.lastSig) return; this.lastSig = sig;
      this.each({ t: 'state', s });
    }, 90);
  }
  set(p: Partial<ClassSettings>) {
    Object.assign(this.settings, p);
    this.each(this.classMsg());
    if ('feedback' in p) for (const s of this.students.values()) for (const [qid, a] of Object.entries(s.answers)) s.conn?.send(this.verdict(qid, a));
    this.onChange?.();
  }
  /** the teacher marks an answer right or wrong by hand (ink and free text, or to overrule the checker) */
  mark(cid: string, qid: string, ok: boolean | null) {
    const s = this.students.get(cid), a = s?.answers[qid]; if (!s || !a) return;
    a.ok = ok; a.marked = ok !== null; s.conn?.send(this.verdict(qid, a)); this.onChange?.();
  }
  /** answers were checked against older questions: check them again (the teacher edited an answer) */
  recheck() {
    const qs = this.src.asks();
    for (const s of this.students.values()) for (const [qid, a] of Object.entries(s.answers)) {
      const q = qs.find(x => x.id === qid); if (!q || a.marked) continue;
      const ok = checkAnswer(q, a.v); if (ok !== a.ok) { a.ok = ok; s.conn?.send(this.verdict(qid, a)); }
    }
    this.onChange?.();
  }
  show(item: Shown | null) { this.shown = item; this.each({ t: 'show', item }); this.onChange?.(); }
  remove(cid: string) { const s = this.students.get(cid); if (!s) return; s.conn?.send({ t: 'bye', removed: true }); s.conn?.close(); this.students.delete(cid); this.onChange?.(); }
  stop() {
    this.each({ t: 'bye' });
    for (const s of this.students.values()) { s.conn?.close(); s.conn = undefined; s.online = false; }
    this.hub?.close(); this.hub = null; this.onChange?.();
  }
}

/** the class results as CSV: one row per student, an answer and a mark column per question */
export function classCSV(students: Student[], asks: Ask[], anon = false): string {
  const q = (s: string) => /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  // a spreadsheet would run a cell that starts with = + - @ as a formula
  const cell = (s: string) => q(/^[=+\-@\t\r]/.test(s) ? "'" + s : s);
  const head = ['Student', ...asks.flatMap(a => [`${a.id}: ${a.text}`, `${a.id} correct`]), 'Score'];
  const rows = students.map((s, i) => {
    let score = 0;
    const cols = asks.flatMap(a => {
      const x = s.answers[a.id]; if (x?.ok) score++;
      return [x ? (a.type === 'ink' ? '(drawing)' : String(x.v ?? '')) : '', x ? (x.ok === true ? 'yes' : x.ok === false ? 'no' : '') : ''];
    });
    return [anon ? `Student ${i + 1}` : s.name, ...cols, String(score)];
  });
  return [head, ...rows].map(r => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

// ---------------------------------------------------------------- student side
export class ClassClient {
  status: 'connecting' | 'live' | 'ended' | 'removed' | 'full' | 'failed' = 'connecting';
  settings: ClassSettings = { paced: true, paused: false, feedback: true };
  asks: PublicAsk[] = [];
  mine: Record<string, { v: AnswerValue; ok?: boolean | null }> = {};
  shown: Shown | null = null;
  onDoc: ((d: LiveDoc) => void) | null = null;
  onState: ((s: LiveState) => void) | null = null;
  onChange: (() => void) | null = null;
  private conn: Conn | null = null; private closer: (() => void) | null = null;
  readonly cid: string;
  constructor(private target: { id: string; key: string }, public name: string, private connect = peerConnect) {
    // the same browser tab keeps its place in the class if it reconnects
    const k = 'lm-class-cid-' + target.id; let cid = '';
    try { cid = sessionStorage.getItem(k) || ''; } catch { /* ignore */ }
    if (!cleanId(cid)) { cid = randId(16); try { sessionStorage.setItem(k, cid); } catch { /* ignore */ } }
    this.cid = cid;
  }
  async join() {
    try {
      const { conn, close } = await this.connect(this.target.id);
      this.conn = conn; this.closer = close;
      conn.onMessage = m => this.msg(m);
      conn.onClose = () => { if (this.status === 'live' || this.status === 'connecting') this.set('ended'); };
      conn.send({ t: 'hello', key: this.target.key, cid: this.cid, name: this.name });
      setTimeout(() => { if (this.status === 'connecting') this.set('failed'); }, 15000);
    } catch { this.set('failed'); }
  }
  private msg(m: any) {
    switch (m?.t) {
      case 'welcome': this.set('live'); break;
      case 'doc': if (m.doc && typeof m.doc.source === 'string' && m.doc.source.length <= 1_500_000) this.onDoc?.({ name: typeof m.doc.name === 'string' ? m.doc.name.slice(0, 80) : 'class', source: m.doc.source }); break;
      case 'state': { const s = cleanState(m.s); if (s) this.onState?.(s); break; }
      case 'class': if (m.c && typeof m.c === 'object') { this.settings = { paced: !!m.c.paced, paused: !!m.c.paused, feedback: !!m.c.feedback }; this.asks = cleanAsks(m.asks); this.onChange?.(); } break;
      case 'verdict': { const qid = cleanId(m.qid); if (qid) { this.mine[qid] = { v: cleanValue(m.v), ok: typeof m.ok === 'boolean' || m.ok === null ? m.ok : undefined }; this.onChange?.(); } break; }
      case 'show': this.shown = m.item && typeof m.item === 'object' ? { who: cleanName(m.item.who) || 'A student', q: typeof m.item.q === 'string' ? m.item.q.slice(0, 500) : '', type: ['expr', 'number', 'choice', 'slider', 'ink', 'text'].includes(m.item.type) ? m.item.type : 'text', v: cleanValue(m.item.v), ink: cleanInk(m.item.ink), page: m.item.page && Number.isFinite(m.item.page.w) && Number.isFinite(m.item.page.h) ? { w: +m.item.page.w, h: +m.item.page.h } : undefined } : null; this.onChange?.(); break;
      case 'full': this.set('full'); break;
      case 'bye': this.set(m.removed ? 'removed' : 'ended'); break;
    }
  }
  answer(qid: string, v: AnswerValue, ink?: Stroke[]) {
    if (this.status !== 'live') return false;
    this.conn?.send({ t: 'answer', qid, v, ...(ink ? { ink: ink.map(s => ({ ...s, pts: s.pts.map(x => (Number.isFinite(x) ? +x.toFixed(2) : null)) })) } : {}) });
    return true;
  }
  where(slide: number) { this.conn?.send({ t: 'where', slide }); }
  private set(s: ClassClient['status']) { this.status = s; this.onChange?.(); }
  leave() { this.closer?.(); this.closer = null; this.conn = null; if (this.status === 'live' || this.status === 'connecting') this.set('ended'); }
}
