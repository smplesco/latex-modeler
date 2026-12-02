// Page file names. LaTeX Modeler saves pages as .lmdl; files from before the rename (.bd, from its
// bdraw days) still open, save back to where they came from, and keep their names.
export const PAGE_EXT = '.lmdl';
/** every extension a page file can have, newest first (for file dialogs) */
export const PAGE_EXTS = ['lmdl', 'bd'];
const PAGE_RE = /\.(lmdl|bd)$/i;

export const isPageFile = (name: string) => PAGE_RE.test(name);
/** "notes.lmdl" or "notes.bd" → "notes" */
export const pageBase = (name: string) => name.replace(PAGE_RE, '');
/** a page file name: kept as it is when it already has a page extension, otherwise .lmdl is added */
export const asPageName = (name: string) => (PAGE_RE.test(name) ? name : name + PAGE_EXT);
/** the name to suggest for a new file (Save As): always .lmdl */
export const newPageName = (name: string) => pageBase(name) + PAGE_EXT;
/** a library key saved by an older version ("examples/physics/projectile.bd") → today's key */
export const libKeyNow = (key: string) => key.replace(/\.bd$/i, PAGE_EXT);
