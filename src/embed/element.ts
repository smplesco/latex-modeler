// <latex-modeler>: a live LaTeX Modeler figure on any web page. Served as /player/embed.js; see EMBEDDING.md.
//
//   <script src="https://latexmodeler.app/player/embed.js" defer></script>
//   <latex-modeler src="pendulum.lmdl"></latex-modeler>
//   <latex-modeler height="420" autoplay>
//     <script type="text/lmdl">page("A5") …</script>
//   </latex-modeler>
//
// Each figure is an iframe of embed.html (sandboxed, so a page can't reach the document around it). The page
// code is handed to it with postMessage, so it never travels in a URL and nothing is uploaded.
const SCRIPT_SRC = (document.currentScript as HTMLScriptElement | null)?.src || location.href;
const DEFAULT_VIEWER = new URL('../embed.html', SCRIPT_SRC).href;

class LatexModelerFigure extends HTMLElement {
  static observedAttributes = ['src', 'height', 't', 'slide', 'autoplay', 'controls', 'viewer', 'name'];
  private frame: HTMLIFrameElement | null = null;
  private code: string | null = null;
  private aspect = 0.75;
  private loadSeq = 0;

  /** the page code shown (set it to change the figure live) */
  get source(): string | null { return this.code; }
  set source(v: string | null) { this.code = v; this.send(true); }

  connectedCallback() { if (!this.frame) this.build(); }
  attributeChangedCallback(name: string, old: string | null, now: string | null) {
    if (!this.frame || old === now) return;
    if (name === 'src') this.fetchSource(); else if (name === 'height') this.size(); else this.build();
  }

  private build() {
    const root = this.shadowRoot ?? this.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>:host{display:block;position:relative;max-width:100%;margin:1em 0}
      iframe{display:block;width:100%;border:0;border-radius:6px;background:#202124}</style>`;
    const q = new URLSearchParams();
    for (const k of ['t', 'slide']) { const v = this.getAttribute(k); if (v !== null && isFinite(+v)) q.set(k, v); }
    if (this.hasAttribute('autoplay')) q.set('autoplay', '1');
    if (this.getAttribute('controls') === 'none') q.set('controls', '0');
    const f = document.createElement('iframe');
    f.src = (this.getAttribute('viewer') || DEFAULT_VIEWER) + (q.size ? '?' + q : '');
    f.title = this.getAttribute('name') || 'LaTeX Modeler figure';
    f.loading = 'lazy';
    f.allow = 'fullscreen';
    f.setAttribute('sandbox', 'allow-scripts allow-popups allow-popups-to-escape-sandbox allow-downloads');
    root.appendChild(f); this.frame = f;
    this.size();
    // inline code: <script type="text/lmdl"> inside the element (or plain text)
    if (this.code === null && !this.getAttribute('src')) {
      const s = this.querySelector('script[type="text/lmdl"],template');
      const txt = s ? (s instanceof HTMLTemplateElement ? s.content.textContent : s.textContent) : this.textContent;
      this.code = dedent((txt ?? '').replace(/<\\\/(script)/gi, '</$1'));   // the Quarto extension writes "</script" as "<\/script"
    }
    if (this.getAttribute('src') && this.code === null) this.fetchSource();
  }

  private async fetchSource() {
    const src = this.getAttribute('src'); if (!src) return;
    const seq = ++this.loadSeq;
    try {
      const r = await fetch(new URL(src, document.baseURI)); if (!r.ok) throw new Error(`${r.status}`);
      const text = await r.text(); if (seq !== this.loadSeq) return;
      this.code = text; this.send(false);
    } catch (e: any) { this.code = `page("A6", "plain")\ntex("\\\\text{Could not load ${src.replace(/["\\]/g, '')} (${String(e?.message || e).replace(/["\\]/g, '')})}", (74, 52))`; this.send(false); }
  }

  private size() {
    if (!this.frame) return;
    const h = this.getAttribute('height');
    if (h && isFinite(+h)) { this.frame.style.height = h + 'px'; this.frame.style.aspectRatio = ''; }
    else { this.frame.style.height = ''; this.frame.style.aspectRatio = `1 / ${Math.min(1.5, Math.max(0.4, this.aspect))}`; }
  }

  private send(keepView: boolean) {
    if (this.code === null) return;
    this.frame?.contentWindow?.postMessage({ type: 'lmdl:doc', name: this.getAttribute('name') || fileName(this.getAttribute('src')), source: this.code, keepView }, '*');
  }

  /** messages from this figure's own frame only */
  handle(e: MessageEvent) {
    if (!this.frame || e.source !== this.frame.contentWindow) return;
    const d = e.data;
    if (d?.type === 'lmdl:waiting') this.send(false);
    else if (d?.type === 'lmdl:ready' && d.w > 0 && d.h > 0) {
      // the viewer has a toolbar strip only on hover, so the page's own shape fits the frame
      this.aspect = d.h / d.w; this.size();
      this.dispatchEvent(new CustomEvent('ready', { detail: { width: d.w, height: d.h } }));
    } else if (d?.type === 'lmdl:ready' && d.error) this.dispatchEvent(new CustomEvent('error', { detail: d.error }));
  }
}

const fileName = (src: string | null) => (src ? decodeURIComponent(src.split(/[?#]/)[0].split('/').pop() || '') : '') || 'figure.lmdl';
/** strip the indentation shared by every line, so code can be indented inside HTML */
function dedent(s: string): string {
  const lines = s.replace(/^\s*\n/, '').replace(/\s+$/, '').split('\n');
  const ind = Math.min(...lines.filter(l => l.trim()).map(l => /^[ \t]*/.exec(l)![0].length));
  return lines.map(l => l.slice(isFinite(ind) ? ind : 0)).join('\n') + '\n';
}

if (!customElements.get('latex-modeler')) {
  customElements.define('latex-modeler', LatexModelerFigure);
  addEventListener('message', e => document.querySelectorAll('latex-modeler').forEach(el => (el as LatexModelerFigure).handle(e)));
}
