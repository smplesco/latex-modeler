// LaTeX Modeler player: the viewer half of the app, packed into one script for exported .html pages.
// It reads the page code embedded in the file, renders the page in 3D, plays the timeline and opens
// any figure in the Figure Explorer. No editor, no file access, works offline.
import { runProgram, RunCtx } from './lang/interp';
import { Viewer } from './render/viewer';
import { texReady, measureTex, onTexUpgrade } from './render/tex';
import { Explorer } from './explore/explorer';
import { FigureChips } from './explore/chips';
import { APP_URL, shareFragment, readShare } from './share';
import { Ink, type Stroke } from './render/ink';
import { joinInk, splitInk } from './inkfile';
import { ControlPanel } from './ui/controls';
import { PAGE_EXT, pageBase } from './pagefile';
import { startVR, vrSupported, vrActive } from './render/vr';

type PlayerDoc = { name: string; source: string; exported?: string; ink?: Stroke[] };
/** embed mode: the player inside an iframe on someone else's page (embed.html), see EMBEDDING.md */
type EmbedOpts = { t?: number; autoplay?: boolean; slide?: number; controls?: boolean };
declare global { interface Window { __LATEX_MODELER_DOC?: PlayerDoc; __LATEX_MODELER_EMBED?: EmbedOpts } }

/** embed options from embed.html's query string (?t=1.5&autoplay=1&slide=2&controls=0) */
function embedOpts(): EmbedOpts | null {
  if (window.__LATEX_MODELER_EMBED) return window.__LATEX_MODELER_EMBED;
  if (!/\/embed(\.html)?$/.test(location.pathname)) return null;
  const q = new URLSearchParams(location.search), num = (k: string) => { const v = q.get(k); return v !== null && isFinite(+v) ? +v : undefined; };
  return { t: num('t'), slide: num('slide'), autoplay: q.get('autoplay') === '1', controls: q.get('controls') !== '0' };
}
/** a doc sent by the embedding page: {type: 'lmdl:doc', name, source} */
function asDoc(d: any): PlayerDoc | null {
  if (!d || d.type !== 'lmdl:doc' || typeof d.source !== 'string' || d.source.length > 1_000_000) return null;
  const { code, ink } = splitInk(d.source);
  const name = typeof d.name === 'string' && d.name.trim() ? d.name.trim().replace(/[\\/:*?"<>|]+/g, '-').slice(0, 80) : 'figure' + PAGE_EXT;
  return { name, source: code, ink };
}

const CSS = `
html,body{margin:0;height:100%;background:#202124;color:#d7dde4;font:13px Inter,system-ui,'Segoe UI',sans-serif;overflow:hidden}
#bp{position:fixed;inset:0;display:flex;flex-direction:column}
#bpBar{display:flex;align-items:center;gap:8px;padding:7px 12px;background:#17181b;border-bottom:1px solid #2c2e33;flex-wrap:wrap}
#bpBar b{color:#fff;font-weight:600;margin-right:6px}
#bpBar .sp{flex:1}
#bpBar small{color:#7f8994}
.bb{background:#2a2d33;color:#d7dde4;border:1px solid #3a3e46;border-radius:5px;padding:3px 10px;font:inherit;font-size:12px;cursor:pointer}
.bb:hover{border-color:#36b4ff}.bb.on{background:#1d3a52;border-color:#36b4ff;color:#fff}
#bpT{display:flex;align-items:center;gap:7px}
#bpT input{width:min(260px,30vw);accent-color:#36b4ff}
#bpT span{font:11px ui-monospace,Consolas,monospace;min-width:56px}
#bpView{position:relative;flex:1;min-height:0}
#bpGl{position:absolute;inset:0}
#bpHint{position:absolute;left:12px;bottom:12px;background:rgba(17,24,32,.75);color:#b9c3cd;padding:6px 10px;border-radius:6px;font-size:11.5px;line-height:1.5;pointer-events:none}
#bpErr{position:absolute;inset:0;display:none;place-items:center;color:#ff9b9b;font:13px ui-monospace,monospace;white-space:pre-wrap;padding:30px}
#bpLoad{position:absolute;inset:0;display:grid;place-items:center;color:#8d97a2}
/* embed mode: no top bar; a slim control strip over the bottom of the figure that shows on hover */
.emb #bpBar{position:absolute;left:8px;right:8px;bottom:8px;z-index:5;border:1px solid #2c2e33;border-radius:8px;background:rgba(23,24,27,.86);padding:5px 8px;gap:6px;opacity:0;transition:opacity .2s}
.emb:hover #bpBar,.emb:focus-within #bpBar,.emb.touch #bpBar,.emb.anim #bpBar{opacity:1}
.emb #bpBar b,.emb #bpBar small,.emb #bpHint{display:none}
.emb #bpBar .lm{color:#8fd3ff;text-decoration:none;font-size:11.5px;white-space:nowrap}
.emb #bpView{position:absolute;inset:0}
.emb.nobar #bpBar{display:none}
`;

async function main() {
  const style = document.createElement('style'); style.textContent = CSS; document.head.appendChild(style);
  const emb = embedOpts();
  let d0: PlayerDoc | undefined = window.__LATEX_MODELER_DOC;
  // embed.html gets its page from the link (#s=…, a share fragment) or from the embedding page (postMessage)
  if (!d0 && emb && /^#s=/.test(location.hash)) {
    try { const r = await readShare(location.hash); if (r) { const { code, ink } = splitInk(r.source); d0 = { name: r.name, source: code, ink }; } } catch { /* falls through to waiting */ }
  }
  if (!d0 && emb && window.parent !== window) {
    d0 = await new Promise<PlayerDoc>(res => {
      const on = (e: MessageEvent) => { const d = asDoc(e.data); if (d && e.source === window.parent) { removeEventListener('message', on); res(d); } };
      addEventListener('message', on);
      window.parent.postMessage({ type: 'lmdl:waiting' }, '*');
    });
  }
  let doc: PlayerDoc = d0 ?? { name: 'page' + PAGE_EXT, source: 'page("A4")\ntex("\\\\text{No page embedded}", (105, 200))' };
  const title = pageBase(doc.name);
  if (!emb) document.title = title + ' — LaTeX Modeler';
  document.body.innerHTML = `
  <div id="bp">
    <div id="bpBar">
      <b>${title.replace(/[<&]/g, c => (c === '<' ? '&lt;' : '&amp;'))}</b>
      <span id="bpT" style="display:none"><button class="bb" id="bpPlay" title="Play / pause (Space)">▶</button>
        <input type="range" id="bpSl" min="0" max="6" step="0.01" value="0"><span id="bpTv">t = 0.00</span></span>
      <button class="bb on" id="bpCam" title="Camera follows the page's animation">Camera</button>
      <button class="bb on" id="bpOrtho" title="Orthographic / perspective (O)">Ortho</button>
      <span id="bpSl2" style="display:none"><button class="bb" id="bpPrev" title="Previous slide (←)">‹</button> <span id="bpSn"></span> <button class="bb" id="bpNext" title="Next slide (→)">›</button></span>
      <button class="bb" id="bpReset" title="Back to the flat page view (F)">Reset</button>
      <button class="bb on" id="bpInk" style="display:none" title="Show or hide the ink drawn on this page (I)">Ink</button>
      <button class="bb" id="bpExp" title="Open the first figure in the explorer (E)">Explore figures</button>
      <button class="bb" id="bpVR" style="display:none" title="Step into this page with a VR headset: grab it with your hands or stand inside it">VR</button>
      <a class="bb" id="bpOpen" target="_blank" rel="noopener" style="display:none;text-decoration:none" title="Open a copy of this page in the LaTeX Modeler editor">Open in LaTeX Modeler ↗</a>
      <span class="sp"></span><small>made with LaTeX Modeler${doc.exported ? ' · ' + doc.exported : ''}</small>${emb ? '<a class="lm" id="bpLm" target="_blank" rel="noopener" href="' + APP_URL + '" title="Open this figure in LaTeX Modeler">LaTeX Modeler ↗</a>' : ''}
    </div>
    <div id="bpView"><div id="bpGl"></div>
      <div id="bpHint">drag to orbit · right-drag to pan · scroll to zoom<br>double-click a figure (or its ⤢ button) to explore it in 3D</div>
      <div id="bpErr"></div><div id="bpLoad">Loading…</div></div>
  </div>`;
  const $ = (id: string) => document.getElementById(id)!;
  if (emb) {
    $('bp').classList.add('emb'); if (emb.controls === false) $('bp').classList.add('nobar');
    if (matchMedia('(pointer: coarse)').matches) $('bp').classList.add('touch');
    $('bpOpen').remove();
  }
  if (matchMedia('(pointer: coarse)').matches) $('bpHint').innerHTML = 'drag to orbit · pinch to zoom · two-finger drag to pan<br>tap a figure\'s ⤢ button to explore it in 3D';
  await texReady();
  const viewer = new Viewer($('bpGl'));
  let last = performance.now();
  let t = 0, duration = 6, usesT = false, playing = false, follow = true, ctx: RunCtx | null = null, first = true;
  const vals: Record<string, number> = {}; let slide = 0, nSlides = 0;
  const controls = new ControlPanel($('bpView'));
  const explorer = new Explorer($('bpView'), {
    source: () => doc.source, time: () => t, measure: measureTex, title: () => doc.name, hooks: () => ({ sliders: vals, slide }),
    snapshot: (url, name) => { const a = document.createElement('a'); a.href = url; a.download = name; a.click(); },
  });
  const ink = new Ink(viewer);   // read-only here: never switched on, so it only draws the page's saved strokes
  ink.set(doc.ink);
  if (ink.strokes.length) $('bpInk').style.display = '';
  const chips = new FigureChips($('bpGl'), viewer, t => explorer.openTarget(t));
  const tour = () => ctx?.cam ?? (() => { const ph = duration > 0 ? t / duration : 0; return { yaw: 0.85 * Math.sin(2 * Math.PI * ph), pitch: 0.5 * Math.sin(Math.PI * ph), zoom: 1 + 0.3 * Math.sin(Math.PI * ph) }; })();
  const applyCam = () => { const c = tour(); viewer.place(c.yaw, c.pitch, c.zoom); };
  const compile = () => {
    try { ctx = runProgram(doc.source, t, { measure: measureTex, sliders: vals, slide }); }
    catch (e: any) { $('bpErr').style.display = 'grid'; $('bpErr').textContent = 'This page has an error:\n' + e.message; return; }
    nSlides = ctx.slides.length; if (nSlides) slide = Math.min(slide, nSlides - 1);
    ink.slide = nSlides ? slide : undefined;
    viewer.build(ctx, []); ink.redraw(); chips.update(ctx); controls.update(ctx.controls);
    $('bpSl2').style.display = nSlides ? '' : 'none'; $('bpSn').textContent = `${slide + 1} / ${nSlides}`;
    usesT = ctx.usesT; duration = ctx.duration ?? 6;
    ($('bpSl') as HTMLInputElement).max = String(duration);
    $('bpT').style.display = usesT || ctx.cam ? 'flex' : 'none';
    $('bpExp').style.display = chips.count ? '' : 'none';
    if (first) { first = false; viewer.place(0, 0, 1); }
  };
  const setT = (v: number) => {
    t = Math.max(0, Math.min(duration, v)); ($('bpSl') as HTMLInputElement).value = String(t); $('bpTv').textContent = `t = ${t.toFixed(2)}`;
    if (usesT) compile(); if (follow) applyCam();
  };
  const setFollow = (f: boolean) => { follow = f; $('bpCam').classList.toggle('on', f); if (f) applyCam(); };
  const play = (p: boolean) => { playing = p; $('bpPlay').textContent = p ? '❚❚' : '▶'; $('bp').classList.toggle('anim', p); if (p && t >= duration - 1e-6) t = 0; };
  $('bpSl').oninput = () => setT(+($('bpSl') as HTMLInputElement).value);
  $('bpPlay').onclick = () => play(!playing);
  $('bpCam').onclick = () => setFollow(!follow);
  $('bpOrtho').onclick = () => { viewer.setOrtho(!viewer.isOrtho); $('bpOrtho').classList.toggle('on', viewer.isOrtho); };
  $('bpReset').onclick = () => { setFollow(false); viewer.place(0, 0, 1); };
  controls.onChange = (name, v) => { if (name === null) { for (const k in vals) delete vals[k]; } else vals[name] = v; compile(); };
  const go = (k: number) => { if (!nSlides) return; k = Math.max(0, Math.min(nSlides - 1, k)); if (k === slide) return; slide = k; compile(); const c = ctx?.cam; if (c) { setFollow(true); applyCam(); } else { setFollow(false); viewer.place(0, 0, 1); } };
  $('bpPrev').onclick = () => go(slide - 1); $('bpNext').onclick = () => go(slide + 1);
  $('bpInk').onclick = () => { viewer.ink.visible = !viewer.ink.visible; $('bpInk').classList.toggle('on', viewer.ink.visible); viewer.dirty = true; };
  $('bpExp').onclick = () => { const f = chips.first(); if (f) explorer.openTarget(f); };
  vrSupported().then(ok => { if (ok) $('bpVR').style.display = ''; });
  $('bpVR').onclick = () => startVR(viewer, {
    step: () => advance(performance.now()),
    buttons: () => [{ id: 'play', label: playing ? '❚❚ Pause' : '▶ Play' }, ...(nSlides > 1 ? [{ id: 'prev', label: '‹' }, { id: 'next', label: '›' }] : [])],
    press: id => { if (id === 'play') play(!playing); else if (id === 'prev') go(slide - 1); else if (id === 'next') go(slide + 1); },
  }).catch(e => alert(e?.message || e)).finally(() => { last = performance.now(); viewer.dirty = true; });
  viewer.renderer.domElement.addEventListener('pointerdown', () => { if (follow && !playing) setFollow(false); });
  window.addEventListener('keydown', e => {
    if (explorer.isOpen || (e.target as HTMLElement).tagName === 'INPUT') return;
    if (nSlides && ['ArrowRight', 'PageDown', 'ArrowLeft', 'PageUp'].includes(e.key)) { e.preventDefault(); go(slide + (e.key === 'ArrowRight' || e.key === 'PageDown' ? 1 : -1)); }
    else if (e.key === ' ') { e.preventDefault(); play(!playing); }
    else if (e.key === 'f' || e.key === 'F') $('bpReset').click();
    else if (e.key === 'o' || e.key === 'O') $('bpOrtho').click();
    else if (e.key === 'e' || e.key === 'E') $('bpExp').click();
    else if ((e.key === 'i' || e.key === 'I') && ink.strokes.length) $('bpInk').click();
  });
  compile(); $('bpLoad').remove();
  // compact export: when MathJax arrives for labels that weren't pre-typeset, redraw
  onTexUpgrade(() => { compile(); explorer.refresh(); });
  // link to an editable copy (the page code travels inside the link; skipped for very large pages)
  const linkOpen = () => shareFragment(doc.name, joinInk(doc.source, ink.strokes)).then(f => {
    if (emb) { const a = document.getElementById('bpLm') as HTMLAnchorElement | null; if (a) a.href = APP_URL + (f.length < 30000 ? '#' + f : ''); return; }
    if (f.length < 30000) { const a = $('bpOpen') as HTMLAnchorElement; a.href = APP_URL + '#' + f; a.style.display = ''; }
  }).catch(() => {});
  linkOpen();
  if (emb) {
    // start where the embed asked: a slide, a time, playing
    if (emb.slide && nSlides) go(Math.round(emb.slide) - 1);
    if (emb.t) setT(emb.t);
    if (emb.autoplay && (usesT || ctx?.cam)) play(true);
    const tell = (m: object) => { if (window.parent !== window) window.parent.postMessage(m, '*'); };
    tell({ type: 'lmdl:ready', w: ctx?.page.w, h: ctx?.page.h, error: ctx ? undefined : $('bpErr').textContent });
    // the embedding page can send a new version of the page at any time (a notebook cell re-run, a live editor)
    addEventListener('message', e => {
      if (e.source !== window.parent) return;
      const d = asDoc(e.data); if (!d) return;
      doc = d; ink.set(d.ink); $('bpInk').style.display = ink.strokes.length ? '' : 'none';
      $('bpErr').style.display = 'none'; first = !e.data.keepView; ctx = null;
      compile(); if (t > duration) setT(0); linkOpen();
      tell({ type: 'lmdl:ready', w: ctx?.page.w, h: ctx?.page.h, error: ctx ? undefined : $('bpErr').textContent });
    });
  }
  const advance = (now: number) => {
    const dt = Math.min(0.1, Math.max(0, now - last) / 1000); last = now;
    if (playing) { let nt = t + dt; if (nt >= duration) nt %= duration; setT(nt); viewer.dirty = true; }
  };
  const loop = (now: number) => {
    requestAnimationFrame(loop);
    if (explorer.isOpen || vrActive()) return;
    advance(now);
    viewer.tick(); chips.position();
  };
  requestAnimationFrame(loop);
}
main().catch(e => { document.body.textContent = 'LaTeX Modeler failed to start: ' + (e?.message || e); });
