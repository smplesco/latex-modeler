// The start screen: an equation box, a tour for newcomers, the pages already open, and the library
// in five tabs (new page, maths, physics by topic, physics tools, boards) so nothing needs a long scroll.
import { TEMPLATES, EXAMPLES, FOLDER_INFO, SIZE_CHOICES, blankPage, type LibItem, type Folder } from '../library';
import { PAGE_STYLES, STAGES } from '../lang/pages';
import type { Thumbs } from './thumbs';
import { BOARD_URL, BOARD_THEMES, recentBoards, ago, boardSketch } from './boards';
import { PAGE_EXT } from '../pagefile';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const store = { get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } } };

export interface HomeHost {
  thumbs: Thumbs;
  /** pages currently open as tabs */
  openDocs(): { id: string; name: string; text: string; dirty: boolean; where: string }[];
  resume(id: string): void;
  create(name: string, src: string): void;
  openExample(item: LibItem): void;
  model(tex: string): void;
  openFile(): void;
  importTikz(): void;
  openBoard(query: string, name?: string): void;
  write(): void;
  /** start the guided tour */
  tour(): void;
  quickEquations: { label: string; tex: string }[];
  /** the signed-in user's cloud pages (null: not signed in, or no cloud in this build) */
  cloud(): { signedIn: boolean; canSignIn: boolean; pages: { id: string; name: string; text: string; updated: number }[] | null } | null;
  openCloud(id: string): void;
  deleteCloud(id: string): void;
  signIn(): void;
}

type Tab = 'new' | 'maths' | 'physics' | 'tools' | 'boards';
const TABS: [Tab, string, string][] = [
  ['new', 'New page', 'Templates for notes, slides, worksheets and figures. Every one is plain code you can change.'],
  ['maths', 'Maths', 'Surfaces, curves, calculus and linear algebra, all in 3D you can orbit.'],
  ['physics', 'Physics', 'Every topic from mechanics to quantum: animated scenes with sliders, graphs and the equations behind them.'],
  ['tools', 'Physics tools', 'Free-body diagrams, energy bar charts and labs with real uncertainty handling. Or type a law and get a full page.'],
  ['boards', 'Boards', 'Draw freehand on a chalkboard or whiteboard, great for explaining things on a call.'],
];
export const TOUR_DONE = 'lm.tourDone';

export class Home {
  el: HTMLElement; private query = '';
  private tab: Tab = (store.get('lm.homeTab') as Tab) || 'new';
  private topic: Record<string, string> = { maths: 'all', physics: 'motion' };
  private io: IntersectionObserver;
  private recent: Awaited<ReturnType<typeof recentBoards>> = [];
  private lawChips: { topic: string; label: string; tex: string }[] | null = null;
  constructor(parent: HTMLElement, private host: HomeHost) {
    this.el = document.createElement('div'); this.el.id = 'home'; parent.appendChild(this.el);
    if (!TABS.some(t => t[0] === this.tab)) this.tab = 'new';
    // pictures render only once their card scrolls into view
    this.io = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) { this.io.unobserve(e.target); this.paint(e.target as HTMLElement); } }, { root: this.el, rootMargin: '300px' });
    this.build();
  }

  private build() {
    const count = (s: Folder['section']) => EXAMPLES.filter(e => FOLDER_INFO.find(f => f.id === e.folder)?.section === s).length;
    const n: Record<Tab, string> = { new: String(TEMPLATES.length + 1), maths: String(count('maths')), physics: String(count('physics')), tools: String(count('tools')), boards: '' };
    this.el.innerHTML = `<div class="hin">
      <div class="hero">
        <div class="htop"><h1>What are you making today?</h1><button class="vbtn" id="hTour" title="A two-minute guided tour of the modeller">▶ Tour</button></div>
        <p>Type an equation and LaTeX Modeler builds an interactive 3D page from it. A physics law works too: try <button class="hlink" data-law="T = 2\\pi\\sqrt{L/g}">T = 2π√(L/g)</button>.</p>
        <div class="heq"><span class="sig">∑</span><input id="hEq" spellcheck="false" autocomplete="off" placeholder="type LaTeX, e.g.  z = \\sin\\sqrt{x^2+y^2}  and press Enter"><button class="vbtn" id="hWrite" title="Write the equation by hand">✎ Write</button><button class="vbtn primary" id="hGo">Model it</button></div>
        <div class="hchips"><span class="lead">try:</span>${this.host.quickEquations.map((q, i) => `<button class="chip" data-q="${i}" title="${esc(q.tex)}">${esc(q.label)}</button>`).join('')}
          <span class="lead" style="margin-left:auto">have a page file? <button class="hlink" id="hFile">Open it…</button> · <button class="hlink" id="hTikz" title="Paste TikZ or pgfplots code and get an editable 3D page">Import TikZ…</button></span></div>
      </div>
      <div class="tourban" id="hTourBan" ${store.get(TOUR_DONE) ? 'hidden' : ''}>
        <div class="tbi">▶</div>
        <div class="tbt"><b>New here? Take the two-minute tour.</b><span>Model an equation, orbit the page, change its code, drag a slider and export, with each step pointed out on screen.</span></div>
        <button class="vbtn primary" id="hTourGo">Start the tour</button><button class="tbx" id="hTourX" title="Hide this (the Tour button stays at the top)">×</button>
      </div>
      <section id="hOpen"></section>
      <section id="hCloud"></section>
      <div class="ltabs" role="tablist">${TABS.map(([k, l]) => `<button role="tab" class="ltab" data-t="${k}">${esc(l)}${n[k] ? ` <small>${n[k]}</small>` : ''}</button>`).join('')}
        <input id="hFind" type="search" placeholder="Search all examples" spellcheck="false"></div>
      <p class="lintro" id="hIntro"></p>
      <div id="hPane"></div>
      <p class="hfoot">Tip: the page under every card is real 3D — drag it to orbit, and click anything on it to jump to its code.</p>
    </div>`;
    const eq = this.el.querySelector<HTMLInputElement>('#hEq')!;
    const go = () => { const v = eq.value.trim(); if (!v) { eq.focus(); return; } this.host.model(v); };
    eq.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
    this.el.querySelector<HTMLElement>('#hGo')!.onclick = go;
    this.el.querySelector<HTMLElement>('#hFile')!.onclick = () => this.host.openFile();
    this.el.querySelector<HTMLElement>('#hTikz')!.onclick = () => this.host.importTikz();
    this.el.querySelector<HTMLElement>('#hWrite')!.onclick = () => this.host.write();
    this.el.querySelector<HTMLElement>('#hTour')!.onclick = () => this.host.tour();
    this.el.querySelector<HTMLElement>('#hTourGo')!.onclick = () => this.host.tour();
    this.el.querySelector<HTMLElement>('#hTourX')!.onclick = () => { store.set(TOUR_DONE, '1'); this.hideTourBanner(); };
    this.el.querySelectorAll<HTMLElement>('[data-law]').forEach(b => b.onclick = () => { eq.value = b.dataset.law!; this.host.model(b.dataset.law!); });
    this.el.querySelectorAll<HTMLElement>('.hchips .chip').forEach(b => b.onclick = () => { const q = this.host.quickEquations[+b.dataset.q!]; eq.value = q.tex; this.host.model(q.tex); });
    this.el.querySelectorAll<HTMLElement>('.ltab').forEach(b => b.onclick = () => { this.query = ''; find.value = ''; this.show(b.dataset.t as Tab); });
    const find = this.el.querySelector<HTMLInputElement>('#hFind')!;
    find.addEventListener('input', () => { this.query = find.value.trim().toLowerCase(); this.render(); });
    this.show(this.tab);
  }

  hideTourBanner() { this.el.querySelector<HTMLElement>('#hTourBan')?.setAttribute('hidden', ''); }

  /** switch the library to a tab ("physics", "tools", …) */
  show(tab: Tab, topic?: string) {
    this.tab = tab; store.set('lm.homeTab', tab);
    if (topic) this.topic[tab] = topic;
    this.el.querySelectorAll<HTMLElement>('.ltab').forEach(b => { const on = b.dataset.t === tab; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); });
    this.render();
  }

  private render() {
    const pane = this.el.querySelector<HTMLElement>('#hPane')!; pane.innerHTML = '';
    const intro = this.el.querySelector<HTMLElement>('#hIntro')!;
    if (this.query) { intro.textContent = ''; this.renderSearch(pane); return; }
    intro.textContent = TABS.find(t => t[0] === this.tab)![2];
    if (this.tab === 'new') this.renderTemplates(pane);
    else if (this.tab === 'maths') this.renderSection(pane, 'maths');
    else if (this.tab === 'physics') this.renderSection(pane, 'physics');
    else if (this.tab === 'tools') this.renderTools(pane);
    else this.renderBoards(pane);
  }

  private grid(parent: HTMLElement) { const g = document.createElement('div'); g.className = 'grid'; parent.appendChild(g); return g; }
  private exCard(e: LibItem) { return this.card(e.title, e.about, e.format, e.src, () => this.host.openExample(e)); }

  private renderTemplates(pane: HTMLElement) {
    const tpl = this.grid(pane);
    for (const t of TEMPLATES) tpl.appendChild(this.card(t.title, t.about, t.format, t.src, () => this.host.create(t.file === 'blank' + PAGE_EXT ? 'untitled' + PAGE_EXT : t.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + PAGE_EXT, t.src)));
    const sizes = SIZE_CHOICES.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join('');
    const styles = Object.entries(PAGE_STYLES).map(([k, s]) => `<option value="${k}">${esc(s.label)}</option>`).join('');
    const stages = Object.entries(STAGES).map(([k, s]) => `<option value="${k}" title="${esc(s.about)}">${esc(s.label)}</option>`).join('');
    const blank = document.createElement('div'); blank.className = 'card custom';
    blank.innerHTML = `<div class="th"></div><div class="meta"><div class="t">Blank page, your format</div>
      <div class="opts"><label>Size<select data-o="size">${sizes}</select></label><label>Paper<select data-o="style">${styles}</select></label><label>Stage<select data-o="stage">${stages}</select></label></div>
      <button class="vbtn primary">Create</button></div>`;
    const sel = (k: string) => blank.querySelector<HTMLSelectElement>(`[data-o="${k}"]`)!;
    const cur = () => blankPage(sel('size').value, sel('style').value, sel('stage').value);
    const repaint = () => { const th = blank.querySelector<HTMLElement>('.th')!; th.dataset.src = cur(); this.paint(th.parentElement!); };
    blank.querySelectorAll('select').forEach(s => s.addEventListener('change', repaint));
    blank.querySelector('button')!.onclick = () => this.host.create('untitled' + PAGE_EXT, cur());
    blank.querySelector<HTMLElement>('.th')!.onclick = () => this.host.create('untitled' + PAGE_EXT, cur());
    tpl.appendChild(blank);
    (blank.querySelector('.th') as HTMLElement).dataset.src = cur(); this.io.observe(blank);
  }

  /** a topic list on the left, the chosen topic's pages on the right */
  private renderSection(pane: HTMLElement, section: 'maths' | 'physics') {
    const folders = FOLDER_INFO.filter(f => f.section === section && EXAMPLES.some(e => e.folder === f.id));
    const wrap = document.createElement('div'); wrap.className = 'topics'; pane.appendChild(wrap);
    const nav = document.createElement('nav'); nav.className = 'tnav'; wrap.appendChild(nav);
    const body = document.createElement('div'); body.className = 'tbody'; wrap.appendChild(body);
    const all = section === 'maths';                       // maths is short enough to show at once
    let sel = this.topic[section];
    if (!(all && sel === 'all') && !folders.some(f => f.id === sel)) sel = all ? 'all' : folders[0]?.id;
    const item = (id: string, label: string, blurb: string, n: number) => {
      const b = document.createElement('button'); b.className = 'titem' + (id === sel ? ' on' : ''); b.title = blurb;
      b.innerHTML = `<span class="tl">${esc(label)}</span><small>${n}</small>`;
      b.onclick = () => { this.topic[section] = id; this.render(); };
      nav.appendChild(b);
    };
    if (all) item('all', 'Everything', '', folders.reduce((s, f) => s + EXAMPLES.filter(e => e.folder === f.id).length, 0));
    for (const f of folders) item(f.id, f.label, f.blurb, EXAMPLES.filter(e => e.folder === f.id).length);
    const shown = sel === 'all' ? folders : folders.filter(f => f.id === sel);
    for (const f of shown) {
      if (shown.length > 1) { const h = document.createElement('h3'); h.className = 'gh'; h.textContent = f.label; body.appendChild(h); }
      else { const h = document.createElement('div'); h.className = 'thead'; h.innerHTML = `<h3>${esc(f.label)}</h3><span>${esc(f.blurb)}</span>`; body.appendChild(h); }
      const g = this.grid(body);
      for (const e of EXAMPLES.filter(x => x.folder === f.id)) g.appendChild(this.exCard(e));
    }
    if (section === 'physics') {
      const p = document.createElement('p'); p.className = 'tnote';
      p.innerHTML = `Free-body diagrams, energy bars and labs are in <button class="hlink" data-go="tools">Physics tools</button>.`;
      p.querySelector<HTMLElement>('[data-go]')!.onclick = () => this.show('tools');
      body.appendChild(p);
    }
  }

  private renderTools(pane: HTMLElement) {
    const block = (title: string, about: string) => {
      const s = document.createElement('div'); s.className = 'tblock';
      s.innerHTML = `<div class="thead"><h3>${esc(title)}</h3><span>${about}</span></div>`;
      pane.appendChild(s); return s;
    };
    for (const id of ['free-body', 'labs', 'simulation']) {
      const f = FOLDER_INFO.find(x => x.id === id)!;
      const code = id === 'labs' ? '<code>labplot()</code>, <code>measure()</code>, <code>table()</code>, <code>csv()</code>' : id === 'simulation' ? '<code>world()</code>' : '<code>fbd()</code>, <code>energybars()</code>';
      const g = this.grid(block(f.label, `${esc(f.blurb)} · built with ${code}, which you can use on any page`));
      for (const e of EXAMPLES.filter(x => x.folder === id)) g.appendChild(this.exCard(e));
    }
    const laws = block('Type a law', 'type a physics law into the equation box, or pick one: you get sliders, a scene, a graph, a free-body diagram, the law solved for every quantity and a lab');
    const box = document.createElement('div'); box.className = 'laws'; laws.appendChild(box);
    const fill = () => {
      const by = new Map<string, typeof this.lawChips>();
      for (const c of this.lawChips!) { if (!by.has(c.topic)) by.set(c.topic, []); by.get(c.topic)!.push(c); }
      box.innerHTML = [...by].map(([t, cs]) => `<div class="lrow"><span class="lt">${esc(t)}</span>${cs!.map(c => `<button class="chip" title="${esc(c.tex)}" data-tex="${esc(c.tex)}">${esc(c.label)}</button>`).join('')}</div>`).join('');
      box.querySelectorAll<HTMLElement>('[data-tex]').forEach(b => b.onclick = () => this.host.model(b.dataset.tex!));
    };
    if (this.lawChips) fill();
    else {
      box.innerHTML = '<p class="none">loading…</p>';
      import('../model/laws').then(m => { this.lawChips = m.LAWS.filter(x => x.chip).map(x => ({ topic: x.topic, label: x.chip!, tex: x.forms[0] })); if (box.isConnected) fill(); })
        .catch(() => { box.innerHTML = '<p class="none">could not load the list: type a law into the box at the top instead</p>'; });
    }
  }

  /** new-board cards for each surface, then the boards you worked on last */
  private renderBoards(pane: HTMLElement) {
    const head = document.createElement('div'); head.className = 'bhead';
    head.innerHTML = `<a class="vbtn" id="hAllBoards" href="${BOARD_URL}?do=home">All boards</a>`;
    head.querySelector<HTMLElement>('a')!.onclick = e => { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); this.host.openBoard('?do=home', 'All boards'); };
    pane.appendChild(head);
    const g = this.grid(pane);
    const link = (href: string, th: string, title: string, about: string, foot: string) => {
      const a = document.createElement('a'); a.className = 'card board'; a.href = href;
      // boards open as tabs here; Ctrl/Cmd-click still opens one in its own browser tab
      a.onclick = e => { if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return; e.preventDefault(); this.host.openBoard(href.slice(href.indexOf('?')), title); };
      a.innerHTML = `<div class="th">${th}</div><div class="meta"><div class="t">${esc(title)}</div><div class="d">${esc(about)}</div><div class="f">${esc(foot)}</div></div>`;
      g.appendChild(a); return a;
    };
    for (const t of BOARD_THEMES) link(`${BOARD_URL}?new=${t.key}`, boardSketch(t), `New ${t.label.toLowerCase()}`, t.about, 'Board');
    for (const b of this.recent) {
      const a = link(`${BOARD_URL}?open=${encodeURIComponent(b.id)}`, '', b.name, `${b.pages} ${b.pages === 1 ? 'board' : 'boards'} · ${ago(b.updated)}`, 'Board');
      const th = a.querySelector<HTMLElement>('.th')!;
      if (b.thumb) { const img = document.createElement('img'); img.alt = ''; img.draggable = false; img.src = b.thumb; th.appendChild(img); }
      else th.classList.add('blank');
    }
  }

  private renderSearch(pane: HTMLElement) {
    const q = this.query;
    const hits = EXAMPLES.filter(e => { const f = FOLDER_INFO.find(x => x.id === e.folder); return (e.title + ' ' + e.about + ' ' + (f?.label ?? '') + ' ' + (f?.blurb ?? '')).toLowerCase().includes(q); });
    if (!hits.length) { pane.innerHTML = `<p class="none">No examples match “${esc(this.query)}”.</p>`; return; }
    for (const f of FOLDER_INFO) {
      const items = hits.filter(e => e.folder === f.id); if (!items.length) continue;
      const h = document.createElement('h3'); h.className = 'gh'; h.textContent = f.label; pane.appendChild(h);
      const g = this.grid(pane); for (const e of items) g.appendChild(this.exCard(e));
    }
  }

  private card(title: string, about: string, format: string, src: string, open: () => void, extra = '') {
    const c = document.createElement('div'); c.className = 'card'; c.tabIndex = 0;
    c.innerHTML = `<div class="th" data-src=""></div><div class="meta"><div class="t">${esc(title)}${extra}</div><div class="d">${esc(about)}</div><div class="f">${esc(format)}</div></div>`;
    (c.querySelector('.th') as HTMLElement).dataset.src = src;
    c.title = about;
    c.onclick = open; c.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } };
    const hit = this.host.thumbs.cached(src); if (hit) this.setPic(c, hit); else this.io.observe(c);
    return c;
  }
  private paint(card: HTMLElement) {
    const th = card.querySelector<HTMLElement>('.th'); const src = th?.dataset.src; if (!th || !src) return;
    th.classList.add('loading');
    this.host.thumbs.get(src).then(url => { if (th.dataset.src !== src) return; th.classList.remove('loading'); if (url) this.setPic(card, url); else th.classList.add('broken'); });
  }
  private setPic(card: HTMLElement, url: string) {
    const th = card.querySelector<HTMLElement>('.th')!; th.classList.remove('loading');
    let img = th.querySelector('img'); if (!img) { img = document.createElement('img'); img.alt = ''; img.draggable = false; th.appendChild(img); }
    img.src = url;
  }

  /** the "continue" row: pages that are already open */
  refresh() {
    recentBoards(5).then(list => { this.recent = list; if (this.tab === 'boards' && !this.query) this.render(); });
    const sec = this.el.querySelector('#hOpen')!; const docs = this.host.openDocs();
    if (!docs.length) { sec.innerHTML = ''; return; }
    sec.innerHTML = `<div class="shead"><h2>Continue</h2><span>${docs.length === 1 ? 'the page you have open' : `the ${docs.length} pages you have open`}</span></div><div class="grid"></div>`;
    const g = sec.querySelector('.grid')!;
    for (const d of docs) g.appendChild(this.card(d.name, d.where, d.dirty ? 'unsaved changes' : '', d.text, () => this.host.resume(d.id), d.dirty ? ' <span class="dot">●</span>' : ''));
  }
  /** "Your cloud library": the signed-in user's pages, on every device they sign in on */
  refreshCloud() {
    const sec = this.el.querySelector<HTMLElement>('#hCloud'); if (!sec) return;
    const c = this.host.cloud();
    if (!c || (!c.signedIn && !c.canSignIn)) { sec.innerHTML = ''; return; }
    if (!c.signedIn) {
      if (store.get('lm.cloudHint')) { sec.innerHTML = ''; return; }
      sec.innerHTML = `<div class="tourban cloudban"><div class="tbi">☁</div><div class="tbt"><b>Keep your pages in the cloud</b><span>Sign in with Google to open your pages on any device and share them with short links. Optional: everything else works without an account.</span></div><button class="vbtn primary" id="hSignIn">Sign in</button><button class="tbx" id="hCloudX" title="Hide this (Sign in stays at the top right)">×</button></div>`;
      sec.querySelector<HTMLElement>('#hSignIn')!.onclick = () => this.host.signIn();
      sec.querySelector<HTMLElement>('#hCloudX')!.onclick = () => { store.set('lm.cloudHint', '1'); sec.innerHTML = ''; };
      return;
    }
    const pages = c.pages;
    sec.innerHTML = `<div class="shead"><h2>Your cloud library</h2><span>${pages === null ? 'loading…' : pages.length ? `${pages.length} page${pages.length === 1 ? '' : 's'}, on every device you sign in on` : 'empty so far: Save a page while signed in and it lands here'}</span></div><div class="grid"></div>`;
    const g = sec.querySelector('.grid')!;
    for (const p of pages ?? []) {
      const card = this.card(p.name, 'saved ' + ago(p.updated), 'cloud', p.text, () => this.host.openCloud(p.id));
      const x = document.createElement('button'); x.className = 'cdel'; x.title = 'Delete from your cloud library'; x.textContent = '×';
      x.onclick = e => { e.stopPropagation(); this.host.deleteCloud(p.id); };
      card.appendChild(x); g.appendChild(card);
    }
  }
  focusEquation() { this.el.querySelector<HTMLInputElement>('#hEq')?.focus(); }
  scrollToTemplates() { this.show('new'); this.el.querySelector('.ltabs')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
}
