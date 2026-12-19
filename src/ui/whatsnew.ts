// "What's new in 2.0": a slim banner across the top of the app, and the details it opens.
// Dismissing the banner is remembered per version; the details stay one click away from the status bar.

export const NEWS_VERSION = '2.0';
const SEEN = 'lm.newsSeen';
const store = { get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } } };

export interface NewsActions {
  /** open the details */
  open(): void;
}

/** show the banner unless this version's banner was already dismissed */
export function mountNewsBanner(app: HTMLElement, act: NewsActions): void {
  if (store.get(SEEN) === NEWS_VERSION) return;
  const el = document.createElement('div');
  el.id = 'news'; el.setAttribute('role', 'region'); el.setAttribute('aria-label', "What's new");
  el.innerHTML = `<button class="nmain" id="newsOpen" title="See what's new in LaTeX Modeler ${NEWS_VERSION}"><span class="ntag">New in ${NEWS_VERSION}</span>
    <span class="ntxt">Drag the picture to edit the code, complex functions and Riemann surfaces, live figures in Jupyter and Quarto, classroom mode, and VR on Quest and Vision Pro.</span>
    <span class="nmore">See what's new ›</span></button>
    <button class="nx" id="newsX" title="Hide this (What's new stays in the status bar)" aria-label="Hide the What's new banner">×</button>`;
  app.prepend(el); app.classList.add('has-news');
  el.querySelector<HTMLElement>('#newsOpen')!.onclick = () => act.open();
  el.querySelector<HTMLElement>('#newsX')!.onclick = () => hideNewsBanner();
}

/** dismiss the banner for this version */
export function hideNewsBanner(): void {
  store.set(SEEN, NEWS_VERSION);
  const el = document.getElementById('news'); if (!el) return;
  el.parentElement?.classList.remove('has-news'); el.remove();
  window.dispatchEvent(new Event('resize'));
}

/** the details, for the app's modal. Buttons carry data-news (embed and class only when a page is open)="drag" | "complex" | "embed" | "class" for the app to wire up. */
export function newsHTML(appUrl: string, hasPage: boolean): string {
  const ext = (href: string, label: string) => `<a href="${href}" target="_blank" rel="noopener">${label}</a>`;
  return `<div class="newsd">
  <div class="nhead"><h3>What's new in LaTeX Modeler ${NEWS_VERSION}</h3><p>Touch, teach, immerse: five big additions in one release.</p></div>
  <div class="nlist">
    <section><div class="ni">✥</div><div>
      <h4>Drag the picture, the code changes</h4>
      <p>Press <b>✥ Drag</b> (or <kbd>D</kbd>) and move any dot, corner, arrow tip, label, curve or surface. The numbers in your code that made it are rewritten so the mark stays under your pointer. If a slider made it, the slider moves instead, and the whole drag is one <kbd>Ctrl</kbd>+<kbd>Z</kbd>.</p>
      <div class="nact"><button class="vbtn" data-news="drag">Try it on an example</button></div>
    </div></section>
    <section><div class="ni">ℂ</div><div>
      <h4>Complex functions and Riemann surfaces</h4>
      <p>Type <code>f(z) = \\frac{z^2-1}{z^2+1}</code>, <code>w = \\sin z</code> or <code>w = \\Gamma(z)</code> into Auto-model for domain colouring, the modulus surface, the Riemann sphere, and labelled zeros and poles. Multivalued functions like <code>\\sqrt{z^2-1}</code> and <code>\\log z</code> get their full Riemann surface, every sheet joined across the branch cuts. New plots: <code>domaincolor</code>, <code>csurf</code>, <code>riemannsphere</code> and <code>riemannsurf</code>.</p>
      <div class="nact"><button class="vbtn" data-news="complex">Open the Complex functions examples</button></div>
    </div></section>
    <section><div class="ni">⧉</div><div>
      <h4>Live figures in web pages, Quarto and Jupyter</h4>
      <p>One page gives a live 3D figure anywhere you write, and a vector figure in PDFs. Drop a <code>&lt;latex-modeler&gt;</code> element into a web page, run <code>quarto add smplesco/latex-modeler</code> for Quarto, or <code>pip install latexmodeler</code> for Jupyter, JupyterLab, Colab and VS Code. The viewer is free to embed, commercial work included.</p>
      <div class="nact">${hasPage ? '<button class="vbtn" data-news="embed">Embed this page…</button>' : ''}${ext('https://pypi.org/project/latexmodeler/', 'latexmodeler on PyPI')}${ext('https://github.com/smplesco/latex-modeler/blob/main/EMBEDDING.md', 'Embedding guide')}${ext(appUrl + 'licenses/PLAYER-LICENSE.txt', 'Player License')}</div>
    </div></section>
    <section><div class="ni">✓</div><div>
      <h4>Classroom mode</h4>
      <p>Run a live class straight from a page, with no accounts and no server. Add questions with <code>ask()</code>, then use <b>Export ▾ → Run as a class</b> and send students the link. Your dashboard shows every student against every question, checks algebra for equivalent forms, paces slides and exports a CSV of scores. Answers are checked on your device and never sent to students.</p>
      ${hasPage ? '<div class="nact"><button class="vbtn" data-news="class">Run this page as a class…</button></div>' : ''}
    </div></section>
    <section><div class="ni">◎</div><div>
      <h4>VR on Quest and Vision Pro</h4>
      <p>A <b>VR</b> button appears on headsets and PC VR. The page floats at table size: pinch to grab it, use two hands to resize and turn it, or press <b>Room</b> to stand inside a surface or vector field. <b>✎ Write</b> lets you write maths in the air and model it on the spot. Live presentations and exported HTML pages work in VR too.</p>
    </div></section>
  </div>
  <p class="nlim"><b>Known limits:</b> VR and classroom mode have only been tested in emulators so far, so please report anything odd. Sliders aren't in VR yet. A class ends if the teacher's tab closes.</p>
  <div class="row"><span>${ext('https://github.com/smplesco/latex-modeler/issues', 'Report a problem')}</span><button class="vbtn primary" data-news="close">Got it</button></div>
</div>`;
}
