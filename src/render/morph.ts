// Equations that move: one typeset formula turning into another. Both are typeset by MathJax, split into
// glyphs (characters, fraction bars, radicals) with their positions, and matched: the longest run in
// reading order first, then any leftover twin glyph nearest by position (a term crossing the = sign).
// Matched glyphs slide and resize; the rest shrink away or grow in. The result is an ordinary TeX
// entry, so the viewer, SVG/PDF export and the HTML player draw it like any other formula.
import * as THREE from 'three';
import { SVGLoader } from 'three/examples/jsm/loaders/SVGLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { TexEntry } from './tex';

export { MORPH_MARK, morphCode, readMorph } from '../lang/morphcode';

type M = [number, number, number, number, number, number];   // SVG matrix a b c d e f
interface Glyph { key: string; m: M; leaf: string; geom: THREE.BufferGeometry | null; color: string | null; cx: number; cy: number }
interface Split { glyphs: Glyph[]; defs: string; box: [number, number, number, number] }

const loader = new SVGLoader();
const SENT = '#010203';
const mul = (p: M, q: M): M => [p[0] * q[0] + p[2] * q[1], p[1] * q[0] + p[3] * q[1], p[0] * q[2] + p[2] * q[3], p[1] * q[2] + p[3] * q[3], p[0] * q[4] + p[2] * q[5] + p[4], p[1] * q[4] + p[3] * q[5] + p[5]];
const I: M = [1, 0, 0, 1, 0, 0];
function parseTransform(t: string | null): M {
  let m = I; if (!t) return m;
  const re = /(matrix|translate|scale|rotate)\s*\(([^)]*)\)/g; let r: RegExpExecArray | null;
  while ((r = re.exec(t))) {
    const v = r[2].split(/[\s,]+/).filter(Boolean).map(Number);
    if (r[1] === 'matrix') m = mul(m, v.slice(0, 6) as M);
    else if (r[1] === 'translate') m = mul(m, [1, 0, 0, 1, v[0] || 0, v[1] || 0]);
    else if (r[1] === 'scale') m = mul(m, [v[0], 0, 0, v[1] ?? v[0], 0, 0]);
    else if (r[1] === 'rotate') { const a = (v[0] || 0) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); m = mul(m, [c, s, -s, c, 0, 0]); }
  }
  return m;
}
const geomCache = new Map<string, THREE.BufferGeometry | null>();
function leafGeom(markup: string): THREE.BufferGeometry | null {
  if (geomCache.has(markup)) return geomCache.get(markup)!;
  let g: THREE.BufferGeometry | null = null;
  try {
    const data = loader.parse(`<svg xmlns="http://www.w3.org/2000/svg">${markup}</svg>`);
    const gs: THREE.BufferGeometry[] = [];
    for (const path of data.paths) for (const sh of SVGLoader.createShapes(path)) { const x = new THREE.ShapeGeometry(sh, 5); x.deleteAttribute('uv'); x.deleteAttribute('normal'); gs.push(x); }
    g = gs.length ? (gs.length === 1 ? gs[0] : mergeGeometries(gs, false)) : null;
  } catch { g = null; }
  geomCache.set(markup, g); return g;
}

const splits = new Map<string, Split>();
/** the glyphs of one typeset formula, from MathJax's SVG (units of 1/1000 em, y down) */
function split(raw: string): Split {
  const hit = splits.get(raw); if (hit) return hit;
  const doc = new DOMParser().parseFromString(raw, 'image/svg+xml'); const svg = doc.documentElement;
  const vb = (svg.getAttribute('viewBox') || '0 0 0 0').split(/[\s,]+/).map(Number);
  const defsEl = svg.querySelector('defs');
  const defs = defsEl ? new XMLSerializer().serializeToString(defsEl) : '';
  const paths = new Map<string, string>();
  defsEl?.querySelectorAll('path[id]').forEach(p => paths.set(p.getAttribute('id')!, p.getAttribute('d') || ''));
  const glyphs: Glyph[] = [];
  const walk = (el: Element, m: M, color: string | null) => {
    const tag = el.tagName.toLowerCase(); if (tag === 'defs' || tag === 'title') return;
    let mm = mul(m, parseTransform(el.getAttribute('transform')));
    const c = el.getAttribute('fill'); const col = c && c !== 'currentColor' && c !== 'none' ? c : color;
    if (tag === 'use') {
      const href = el.getAttribute('xlink:href') || el.getAttribute('href') || ''; const d = paths.get(href.replace(/^#/, '')); if (d === undefined) return;
      mm = mul(mm, [1, 0, 0, 1, +(el.getAttribute('x') || 0), +(el.getAttribute('y') || 0)]);
      const leaf = `<path d="${d}" fill="${SENT}"/>`;
      push(href.replace(/^#MJX-\d+-/, ''), mm, leaf, col);
    } else if (tag === 'path' && el.getAttribute('d')) {
      const leaf = `<path d="${el.getAttribute('d')}" fill="${SENT}"/>`; push('path:' + el.getAttribute('d'), mm, leaf, col);
    } else if (tag === 'rect') {
      const x = +(el.getAttribute('x') || 0), y = +(el.getAttribute('y') || 0), w = +(el.getAttribute('width') || 0), h = +(el.getAttribute('height') || 0);
      if (w > 0 && h > 0) push('rect', mul(mm, [w, 0, 0, h, x, y]), `<rect x="0" y="0" width="1" height="1" fill="${SENT}"/>`, col);
    } else for (const ch of Array.from(el.children)) walk(ch, mm, col);
  };
  function push(key: string, m: M, leaf: string, color: string | null) {
    const geom = leafGeom(leaf); if (!geom) return;
    geom.computeBoundingBox(); const b = geom.boundingBox!;
    const lx = (b.min.x + b.max.x) / 2, ly = (b.min.y + b.max.y) / 2;
    glyphs.push({ key, m, leaf, geom, color, cx: m[0] * lx + m[2] * ly + m[4], cy: m[1] * lx + m[3] * ly + m[5] });
  }
  for (const ch of Array.from(svg.children)) walk(ch, I, null);
  const out: Split = { glyphs, defs, box: [vb[0], vb[1], vb[2], vb[3]] };
  splits.set(raw, out); if (splits.size > 400) splits.delete(splits.keys().next().value!);
  return out;
}

/** pairs [i in a, j in b]: longest common run in reading order, then twins nearest by position */
const pairCache = new Map<string, { pairs: [number, number][]; goneA: number[]; newB: number[] }>();
function match(A: Split, B: Split, key: string) {
  const hit = pairCache.get(key); if (hit) return hit;
  const a = A.glyphs, b = B.glyphs, n = a.length, m = b.length;
  const L: number[][] = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = a[i].key === b[j].key ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const pairs: [number, number][] = []; const ua = new Set<number>(), ub = new Set<number>();
  for (let i = 0, j = 0; i < n && j < m;) {
    if (a[i].key === b[j].key && L[i][j] === L[i + 1][j + 1] + 1) { pairs.push([i, j]); ua.add(i); ub.add(j); i++; j++; }
    else if (L[i + 1][j] >= L[i][j + 1]) i++; else j++;
  }
  // leftovers with the same glyph: nearest first
  const cand: [number, number, number][] = [];
  for (let i = 0; i < n; i++) if (!ua.has(i)) for (let j = 0; j < m; j++) if (!ub.has(j) && a[i].key === b[j].key) cand.push([Math.hypot(a[i].cx - b[j].cx, a[i].cy - b[j].cy), i, j]);
  cand.sort((p, q) => p[0] - q[0]);
  for (const [, i, j] of cand) if (!ua.has(i) && !ub.has(j)) { pairs.push([i, j]); ua.add(i); ub.add(j); }
  const out = { pairs, goneA: a.map((_, i) => i).filter(i => !ua.has(i)), newB: b.map((_, j) => j).filter(j => !ub.has(j)) };
  pairCache.set(key, out); if (pairCache.size > 400) pairCache.delete(pairCache.keys().next().value!);
  return out;
}

const ease = (s: number) => s * s * (3 - 2 * s);
const lerpM = (p: M, q: M, s: number): M => p.map((v, k) => v + (q[k] - v) * s) as M;
const aboutCentre = (m: M, g: Glyph, k: number): M => mul([1, 0, 0, 1, g.cx * (1 - k), g.cy * (1 - k)], mul([k, 0, 0, k, 0, 0], m));
const f = (v: number) => +v.toFixed(3);

const morphs = new Map<string, TexEntry>();
/** the in-between formula; ea and eb are the TeX entries of the two ends */
export function morphEntry(ea: TexEntry, eb: TexEntry, s0: number, key: string): TexEntry {
  const hit = morphs.get(key); if (hit) return hit;
  if (!ea.raw || !eb.raw || ea.missing || eb.missing) return s0 < 0.5 ? ea : eb;
  const A = split(ea.raw), B = split(eb.raw), mt = match(A, B, ea.raw.length + ':' + eb.raw.length + ':' + key.slice(0, 400));
  const s = ease(Math.max(0, Math.min(1, s0)));
  const parts: { g: Glyph; m: M; o: number }[] = [];
  for (const [i, j] of mt.pairs) parts.push({ g: s < 0.5 ? A.glyphs[i] : B.glyphs[j], m: lerpM(A.glyphs[i].m, B.glyphs[j].m, s), o: 1 });
  // what leaves fades and shrinks a little in the first part of the move; what arrives fades in during the second
  const out = Math.max(0, 1 - s * 1.7), inn = Math.max(0, Math.min(1, (s - 0.3) / 0.7));
  for (const i of mt.goneA) if (out > 0.02) parts.push({ g: A.glyphs[i], m: aboutCentre(A.glyphs[i].m, A.glyphs[i], 0.7 + 0.3 * out), o: out });
  for (const j of mt.newB) if (inn > 0.02) parts.push({ g: B.glyphs[j], m: aboutCentre(B.glyphs[j].m, B.glyphs[j], 0.8 + 0.2 * inn), o: inn });
  const byColor = new Map<string, THREE.BufferGeometry[]>();
  let svgInner = A.defs + B.defs;
  for (const { g, m, o } of parts) {
    const geo = g.geom!.clone(); geo.applyMatrix4(new THREE.Matrix4().set(m[0], m[2], 0, m[4], m[1], m[3], 0, m[5], 0, 0, 1, 0, 0, 0, 0, 1));
    const ob = Math.round(o * 10) / 10, c = (g.color ?? SENT) + '|' + ob;
    if (!byColor.has(c)) byColor.set(c, []); byColor.get(c)!.push(geo);
    svgInner += `<g transform="matrix(${m.map(f).join(' ')})"${o < 0.999 ? ` opacity="${f(o)}"` : ''}>${g.leaf.replace(SENT, g.color ?? 'currentColor')}</g>`;
  }
  const groups: TexEntry['groups'] = [];
  for (const [ck, gs] of byColor) {
    const [c, o] = ck.split('|');
    const g = gs.length === 1 ? gs[0] : mergeGeometries(gs, false)!; gs.forEach(x => x !== g && x.dispose());
    g.scale(1 / 1000, -1 / 1000, 1); groups.push({ geom: g, color: c === SENT ? null : c, opacity: +o });
  }
  const e: TexEntry = {
    groups, err: null, svgInner,
    x0: ea.x0 + (eb.x0 - ea.x0) * s, x1: ea.x1 + (eb.x1 - ea.x1) * s, yTop: ea.yTop + (eb.yTop - ea.yTop) * s, yBot: ea.yBot + (eb.yBot - ea.yBot) * s,
  };
  morphs.set(key, e);
  if (morphs.size > 240) { const k = morphs.keys().next().value!; morphs.get(k)!.groups.forEach(g => g.geom.dispose()); morphs.delete(k); }
  return e;
}
