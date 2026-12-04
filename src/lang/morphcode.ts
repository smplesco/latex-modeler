// How a page asks for an equation in the middle of turning into another: tex() gets this code instead of
// TeX, and the renderer (render/morph.ts) draws the in-between formula.
export const MORPH_MARK = '\u0001morph';
export const morphCode = (a: string, b: string, s: number) => MORPH_MARK + JSON.stringify([a, b, Math.round(Math.max(0, Math.min(1, s)) * 240) / 240]);
export const readMorph = (src: string): [string, string, number] | null => {
  if (!src.startsWith(MORPH_MARK)) return null;
  try { const v = JSON.parse(src.slice(MORPH_MARK.length)); return Array.isArray(v) && v.length === 3 && typeof v[0] === 'string' && typeof v[1] === 'string' ? v as [string, string, number] : null; } catch { return null; }
};
