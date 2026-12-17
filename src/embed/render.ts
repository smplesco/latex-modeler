// LaTeX Modeler static renderer: turns a page's code into the same vector SVG / PDF (or a PNG) that the app's
// export menu makes, with no app around it. It runs in render.html, which the Python package and the Quarto
// extension open in a headless browser to put static figures into PDFs, Word files and notebooks.
//
//   await LatexModelerRender.ready
//   LatexModelerRender.svg(source, { t: 2, slide: 1 })      → '<svg …>'
//   LatexModelerRender.pdf(source, { slides: 'all' })        → base64 PDF (a deck gives one page per slide)
//   LatexModelerRender.png(source, { dpi: 200 })             → base64 PNG
import { runProgram, type RunCtx } from '../lang/interp';
import { texReady, measureTex } from '../render/tex';
import { exportSVG } from '../render/export';
import { svgToPDF } from '../render/pdf';
import { splitInk, inkSVG } from '../inkfile';

export interface RenderOpts {
  /** time on the page's timeline (default 0; 'end' for the last frame) */
  t?: number | 'end';
  /** 1-based slide of a deck (default 1) */
  slide?: number;
  /** PDF only: 'all' puts every slide of a deck on its own page */
  slides?: 'all';
  /** slider values by name */
  sliders?: Record<string, number>;
  /** PNG only: resolution (default 200) */
  dpi?: number;
}

function run(source: string, o: RenderOpts, slide = (o.slide ?? 1) - 1): RunCtx {
  const hooks = { measure: measureTex, sliders: { ...(o.sliders ?? {}) }, slide: Math.max(0, slide) };
  const first = runProgram(source, 0, hooks);
  const t = o.t === 'end' ? first.duration ?? 6 : o.t ?? 0;
  return t && first.usesT ? runProgram(source, t, hooks) : first;
}
function page(text: string, o: RenderOpts, slide?: number) {
  const { code, ink } = splitInk(text);
  const k = slide ?? Math.max(0, (o.slide ?? 1) - 1);
  const ctx = run(code, o, k);
  return { svg: exportSVG(ctx, inkSVG(ink, ctx.page.h, ctx.slides.length ? k : 0)), w: ctx.page.w, h: ctx.page.h, slides: ctx.slides.length };
}
const b64 = (u8: Uint8Array) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s); };

const api = {
  ready: texReady(),
  /** page size in millimetres, slide count, whether it animates */
  info(text: string) {
    const ctx = runProgram(splitInk(text).code, 0, { measure: measureTex });
    return { w: ctx.page.w, h: ctx.page.h, slides: ctx.slides.length, animated: ctx.usesT, duration: ctx.duration ?? 6 };
  },
  svg(text: string, o: RenderOpts = {}): string { return page(text, o).svg; },
  async pdf(text: string, o: RenderOpts = {}): Promise<string> {
    const p0 = page(text, o);
    const pages = o.slides === 'all' && p0.slides > 1 ? Array.from({ length: p0.slides }, (_, k) => page(text, { ...o, t: o.t ?? 'end' }, k)) : [p0];
    return b64(await svgToPDF(pages));
  },
  async png(text: string, o: RenderOpts = {}): Promise<string> {
    const p = page(text, o), dpi = o.dpi ?? 200, px = (mm: number) => Math.max(1, Math.round(mm / 25.4 * dpi));
    const img = new Image(); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(p.svg);
    await img.decode();
    const c = document.createElement('canvas'); c.width = px(p.w); c.height = px(p.h);
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/png').split(',')[1];
  },
};
(window as any).LatexModelerRender = api;
