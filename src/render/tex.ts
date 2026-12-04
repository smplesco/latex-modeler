// LaTeX → vector glyph geometry (via MathJax's SVG output), plus raw SVG for vector export.
import * as THREE from 'three';
import { SVGLoader } from 'three/addons/loaders/SVGLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

declare global { interface Window { MathJax: any; __TEX_SVG?: Record<string, string> } }

// Compact exported pages ship pre-typeset SVG for every label they use (window.__TEX_SVG) instead of MathJax.
// A label that isn't in that set (e.g. new tick numbers after zooming in the explorer) loads MathJax from a CDN,
// and listeners redraw once it arrives. Offline, such labels stay blank.
const MATHJAX_CDN = 'https://cdn.jsdelivr.net/npm/mathjax@3.2.2/es5/tex-svg-full.js';
const hasMathJax = () => typeof window !== 'undefined' && typeof window.MathJax?.tex2svg === 'function';
let mjLoading: Promise<void> | null = null; const upgradeListeners: (() => void)[] = [];
/** called after MathJax arrives in a compact page, so views can redraw labels that were missing */
export function onTexUpgrade(f: () => void) { upgradeListeners.push(f); }
function loadMathJax() {
  if (mjLoading || hasMathJax()) return;
  mjLoading = new Promise<void>((res, rej) => {
    const sc = document.createElement('script'); sc.src = MATHJAX_CDN; sc.async = true;
    sc.onload = () => window.MathJax.startup.promise.then(res, rej); sc.onerror = () => rej(new Error('offline'));
    document.head.appendChild(sc);
  }).then(() => { for (const [k, e] of cache) if (e.missing) cache.delete(k); upgradeListeners.forEach(f => f()); })
    .catch(() => { /* offline: missing labels stay blank */ });
}
// export recorder: which typeset labels a page uses
let recording: Map<string, string> | null = null;
export function recordTex() { recording = new Map(); }
export function stopRecordingTex(): Record<string, string> { const r = Object.fromEntries(recording ?? []); recording = null; return r; }

export interface TexEntry {
  groups: { geom: THREE.BufferGeometry; color: string | null; opacity?: number }[];
  x0: number; x1: number; yTop: number; yBot: number;   // bounding box in em, y up, baseline at 0
  err: string | null;
  svgInner: string;                                      // MathJax <g> content (y down, 1/1000 em)
  raw?: string; missing?: boolean;                       // serialized SVG (for compact export); placeholder flag
}

import { readMorph, morphEntry } from './morph';
const loader = new SVGLoader();
const cache = new Map<string, TexEntry>();
const SENTINEL = '#010203';

export async function texReady() { if (window.MathJax?.startup?.promise) await window.MathJax.startup.promise; }

// ---- LaTeX from a page never reaches outside it
// MathJax lets TeX carry web addresses and markup: \href links, \style / \class / \cssId, colours like
// \color{url(...)}, and pictures via \mmlToken{mglyph}[src=...]. LaTeX Modeler only needs glyph outlines,
// and those would otherwise load things from other sites while a page is shown, or become clickable links
// in exported SVG and PDF files. So each formula is cleaned twice: its math before MathJax draws it, and the
// SVG it draws (which also covers pre-typeset labels in compact HTML exports).
const SAFE_COLOR = /^(#[0-9a-f]{3,8}|[a-z]+|(?:rgb|rgba|hsl|hsla)\(\s*[-\d.%\s,/]+\))$/i;
const COLOR_ATTRS = new Set(['mathcolor', 'mathbackground', 'color', 'background']);
const DROP_ATTRS = new Set(['href', 'src', 'altimg', 'class', 'id']);
/** a style keeps only plain borders and padding (\fcolorbox and \bbox draw their frames from these) */
function cleanStyle(s: string) {
  return s.split(';').map(d => d.trim()).filter(d => {
    const i = d.indexOf(':'); if (i < 0) return false;
    const prop = d.slice(0, i).trim().toLowerCase(), val = d.slice(i + 1).trim();
    return /^(border(-(top|right|bottom|left))?(-(width|style|color))?|padding(-(top|right|bottom|left))?)$/.test(prop)
      && /^[\w\s.#%,()-]*$/.test(val) && !/url|image|expression|var\(|attr\(/i.test(val);
  }).join('; ');
}
function safeMath({ data }: any) {
  data.root?.walkTree((n: any) => {
    const a = n.attributes?.getAllAttributes?.(); if (!a) return;
    for (const k of Object.keys(a)) {
      const v = String(a[k]);
      if (DROP_ATTRS.has(k)) delete a[k];
      else if (k === 'style') { const c = cleanStyle(v); if (c) a[k] = c; else delete a[k]; }
      else if (COLOR_ATTRS.has(k) && !SAFE_COLOR.test(v.trim())) delete a[k];
    }
    // a picture glyph keeps its size but shows nothing (MathJax fails on an mglyph with no picture at all)
    if (n.kind === 'mglyph') a.src = 'data:,';
  });
}
let guarded = false;
/** adds the math cleaning to MathJax's TeX input, once, before anything is typeset */
function guardMathJax() {
  if (guarded) return;
  const jax = window.MathJax?.startup?.input?.[0];
  if (!jax?.postFilters) throw new Error('MathJax is not ready');
  jax.postFilters.add(safeMath, -100);   // before MathJax's own filters pass colours on to inner nodes
  guarded = true;
}
const SVG_NS = 'http://www.w3.org/2000/svg';
const SVG_TAGS = new Set(['svg', 'g', 'path', 'rect', 'polygon', 'polyline', 'line', 'ellipse', 'circle', 'text', 'tspan', 'title']);
/** the SVG side: links become plain groups; only drawing elements and attributes without addresses are kept */
export function cleanSVG(svg: Element) {
  for (const el of Array.from(svg.querySelectorAll('*'))) {
    if (el.localName === 'a') { const g = el.ownerDocument.createElementNS(SVG_NS, 'g'); while (el.firstChild) g.appendChild(el.firstChild); el.replaceWith(g); continue; }
    if (!SVG_TAGS.has(el.localName)) { el.remove(); continue; }
    for (const at of Array.from(el.attributes)) {
      const n = at.name.toLowerCase();
      if (n.startsWith('on') || n === 'href' || n.endsWith(':href') || n === 'src' || n === 'class' || n === 'id' || n === 'style' || /url\s*\(|javascript:|expression/i.test(at.value)) el.removeAttribute(at.name);
    }
  }
  for (const at of Array.from(svg.attributes)) if (at.name.toLowerCase().startsWith('on') || /href$/i.test(at.name) || /url\s*\(/i.test(at.value)) svg.removeAttribute(at.name);
  return svg;
}

function convert(src: string, display: boolean) {
  guardMathJax();
  const node = window.MathJax.tex2svg(src, { display });
  return cleanSVG(node.querySelector('svg') as SVGSVGElement) as SVGSVGElement;
}
const parser = typeof DOMParser !== 'undefined' ? new DOMParser() : null;

export function getTex(src: string, display = false): TexEntry {
  const mo = readMorph(src);
  if (mo) { const [a, b, t] = mo; return morphEntry(getTex(a, display), getTex(b, display), t, (display ? 'D' : 'I') + src); }
  const key = (display ? 'D:' : 'I:') + src;
  const hit = cache.get(key); if (hit) { if (recording && hit.raw) recording.set(key, hit.raw); return hit; }
  let svg: SVGSVGElement;
  if (hasMathJax()) svg = convert(src, display);
  else {
    const pre = window.__TEX_SVG?.[key];
    if (!pre) {   // not pre-typeset: draw nothing for now, fetch MathJax, redraw later
      loadMathJax();
      const w = Math.max(0.5, src.length * 0.45), ph: TexEntry = { groups: [], x0: 0, x1: w, yTop: 0.7, yBot: -0.2, err: null, svgInner: '', missing: true };
      cache.set(key, ph); return ph;
    }
    svg = cleanSVG(parser!.parseFromString(pre, 'image/svg+xml').documentElement) as unknown as SVGSVGElement;
  }
  const errNode = svg.querySelector('[data-mjx-error]');
  const err = errNode ? errNode.getAttribute('data-mjx-error') : null;
  const vb = (svg.getAttribute('viewBox') || '0 0 0 0').split(/[\s,]+/).map(Number);
  const raw = new XMLSerializer().serializeToString(svg); const str = raw.replace(/currentColor/g, SENTINEL);
  const data = loader.parse(str);
  const byColor = new Map<string, THREE.BufferGeometry[]>();
  for (const path of data.paths) {
    const fill = (path as any).userData?.style?.fill;
    if (!fill || fill === 'none' || fill === 'transparent') continue;
    for (const sh of SVGLoader.createShapes(path)) {
      const g = new THREE.ShapeGeometry(sh, 5);
      g.deleteAttribute('uv'); g.deleteAttribute('normal');
      if (!byColor.has(fill)) byColor.set(fill, []);
      byColor.get(fill)!.push(g);
    }
  }
  const groups: TexEntry['groups'] = [];
  for (const [fill, geoms] of byColor) {
    const g = geoms.length === 1 ? geoms[0] : mergeGeometries(geoms, false)!;
    geoms.forEach(x => x !== g && x.dispose());
    g.scale(1 / 1000, -1 / 1000, 1);
    groups.push({ geom: g, color: fill.toLowerCase() === SENTINEL ? null : fill });
  }
  const inner = Array.from(svg.childNodes).map(n => new XMLSerializer().serializeToString(n)).join('');
  const entry: TexEntry = { groups, x0: vb[0] / 1000, x1: (vb[0] + vb[2]) / 1000, yTop: -vb[1] / 1000, yBot: -(vb[1] + vb[3]) / 1000, err, svgInner: inner, raw };
  if (recording) recording.set(key, raw);
  cache.set(key, entry);
  if (cache.size > 3000) { const first = cache.keys().next().value!; cache.get(first)!.groups.forEach(g => g.geom.dispose()); cache.delete(first); }
  return entry;
}

/** width of the typeset formula in em (used by tex(..., {maxw})) */
export function measureTex(src: string): number | null {
  try { const e = getTex(src); return e.x1 - e.x0; } catch { return null; }
}

/** a small inline SVG preview element for the auto-model bar */
export function previewSVG(src: string): { el: Element | null; err: string | null } {
  try {
    guardMathJax();
    const node = window.MathJax.tex2svg(src, { display: false });
    const svg = node.querySelector('svg'); if (svg) cleanSVG(svg);
    const errNode = svg?.querySelector('[data-mjx-error]');
    return { el: node, err: errNode ? errNode.getAttribute('data-mjx-error') : null };
  } catch (e: any) { return { el: null, err: String(e.message || e) }; }
}

export function anchorOffset(e: { x0: number; x1: number; yTop: number; yBot: number }, a: string): [number, number] {
  const cx = (e.x0 + e.x1) / 2, cy = (e.yTop + e.yBot) / 2;
  const map: Record<string, [number, number]> = {
    c: [cx, cy], center: [cx, cy], n: [cx, e.yTop], s: [cx, e.yBot], e: [e.x1, cy], w: [e.x0, cy],
    ne: [e.x1, e.yTop], nw: [e.x0, e.yTop], se: [e.x1, e.yBot], sw: [e.x0, e.yBot], base: [e.x0, 0], basec: [cx, 0], basee: [e.x1, 0],
  };
  return map[a] || map.c;
}
