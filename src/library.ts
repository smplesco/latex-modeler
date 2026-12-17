// The built-in library: page templates and example pages, read from src/templates and src/examples/<folder>.
// Each file starts with "// Title — what it shows"; the page() line gives its format.
import { PAGES, PAGE_STYLES, STAGES } from './lang/pages';
import { pageBase, libKeyNow } from './pagefile';

export interface LibItem {
  /** stable key: "templates/notes.lmdl", "examples/physics/projectile.lmdl" */
  key: string; kind: 'template' | 'example';
  folder: string; file: string; title: string; about: string; src: string;
  /** e.g. "A4 · Lined · Desk" */
  format: string;
}

/** a folder of examples, and which part of the start screen it lives in */
export interface Folder { id: string; label: string; section: 'maths' | 'physics' | 'tools'; blurb: string }
export const FOLDER_INFO: Folder[] = [
  { id: 'getting-started', label: 'Getting started', section: 'maths', blurb: 'your first page, a tour of the plots, the unit circle' },
  { id: 'surfaces', label: 'Surfaces', section: 'maths', blurb: 'z = f(x, y), implicit and parametric surfaces' },
  { id: 'curves-and-fields', label: 'Curves & fields', section: 'maths', blurb: 'space curves, attractors, vector fields' },
  { id: 'calculus', label: 'Calculus', section: 'maths', blurb: 'Riemann sums, solids of revolution, Taylor series' },
  { id: 'linear-algebra', label: 'Linear algebra', section: 'maths', blurb: 'matrices as maps, cross products' },
  { id: 'interactive', label: 'Sliders & decks', section: 'maths', blurb: 'pages you drag and present' },
  { id: 'complex', label: 'Complex functions', section: 'maths', blurb: 'domain colouring, modulus surfaces, Riemann sphere and surfaces' },
  { id: 'steps', label: 'Equations that move', section: 'maths', blurb: 'worked solutions where each line turns into the next' },
  { id: 'motion', label: 'Motion', section: 'physics', blurb: 'velocity and acceleration, projectiles, relative velocity, drag' },
  { id: 'forces', label: 'Forces', section: 'physics', blurb: "Newton's laws, friction, slopes, pulleys, circular motion" },
  { id: 'energy', label: 'Work & energy', section: 'physics', blurb: 'kinetic and potential energy, work, power, efficiency' },
  { id: 'momentum', label: 'Momentum', section: 'physics', blurb: 'collisions, conservation, impulse' },
  { id: 'rotation', label: 'Rotation', section: 'physics', blurb: 'torque, moment of inertia, rolling, angular momentum' },
  { id: 'oscillations', label: 'Oscillations', section: 'physics', blurb: 'simple harmonic motion, springs, pendulums, resonance' },
  { id: 'waves', label: 'Waves', section: 'physics', blurb: 'travelling and standing waves, interference, Doppler, refraction' },
  { id: 'fluids', label: 'Fluids', section: 'physics', blurb: 'pressure, buoyancy, flow and Bernoulli' },
  { id: 'thermal', label: 'Thermal physics', section: 'physics', blurb: 'gases, heat engines, heating curves, radiation' },
  { id: 'circuits', label: 'Circuits', section: 'physics', blurb: 'current, resistance, series and parallel, internal resistance' },
  { id: 'fields', label: 'Fields', section: 'physics', blurb: 'electric and gravitational fields, potential, orbits' },
  { id: 'magnetism', label: 'Magnetism & induction', section: 'physics', blurb: 'magnetic forces, currents, generators' },
  { id: 'relativity', label: 'Relativity', section: 'physics', blurb: 'spacetime diagrams, time dilation' },
  { id: 'quantum', label: 'Quantum & nuclear', section: 'physics', blurb: 'photons, energy levels, decay, binding energy' },
  { id: 'free-body', label: 'Free-body diagrams', section: 'tools', blurb: 'forces and energy bars at a glance' },
  { id: 'labs', label: 'Labs', section: 'tools', blurb: 'readings with uncertainties, error bars, best and worst lines' },
  { id: 'simulation', label: 'Physics engine', section: 'tools', blurb: 'rigid bodies with friction, bounce, ropes, pulleys and springs' },
];
export const FOLDERS: [string, string][] = FOLDER_INFO.map(f => [f.id, f.label]);
const TEMPLATE_ORDER = ['blank', 'notes', 'chalkboard', 'slides', 'deck', 'blueprint', 'poster', 'worksheet', 'figure'];

/** "A4 · Lined · Desk" from a page("A4", "lined", {stage: "desk"}) line */
export function formatOf(src: string): string {
  const m = /^\s*page\s*\(\s*"([^"]*)"\s*(?:,\s*"([^"]*)")?\s*(?:,\s*\{[^}]*stage\s*:\s*"([^"]*)"[^}]*\})?/m.exec(src);
  if (!m) return 'A4 · Plain · Studio';
  const size = m[1].replace(/^slide$/i, 'Slide 16:9').replace(/^square$/i, 'Square').replace(/^letter/i, 'Letter').replace(/\s*landscape$/i, ' landscape');
  return [size, PAGE_STYLES[m[2] || 'paper']?.label ?? m[2], STAGES[m[3] || 'studio']?.label ?? m[3]].join(' · ');
}

function parse(key: string, src: string, kind: LibItem['kind']): LibItem {
  const parts = key.split('/'); const file = parts[parts.length - 1];
  const folder = kind === 'example' ? parts[parts.length - 2] : 'templates';
  const head = /^\/\/\s*(.+?)\s+—\s+(.+)$/.exec(src.split('\n')[0] || '');
  const title = head ? head[1] : pageBase(file).replace(/-/g, ' ');
  return { key, kind, folder, file, title, about: head ? head[2] : '', src, format: formatOf(src) };
}

const raw = (g: Record<string, unknown>) => Object.entries(g as Record<string, string>).map(([k, v]) => [k.replace(/^\.\//, ''), v] as const);
export const TEMPLATES: LibItem[] = raw(import.meta.glob('./templates/*.lmdl', { query: '?raw', import: 'default', eager: true }))
  .map(([k, v]) => parse(k, v, 'template'))
  .sort((a, b) => TEMPLATE_ORDER.indexOf(pageBase(a.file)) - TEMPLATE_ORDER.indexOf(pageBase(b.file)));
export const EXAMPLES: LibItem[] = raw(import.meta.glob('./examples/**/*.lmdl', { query: '?raw', import: 'default', eager: true }))
  .map(([k, v]) => parse(k, v, 'example'))
  .sort((a, b) => FOLDERS.findIndex(f => f[0] === a.folder) - FOLDERS.findIndex(f => f[0] === b.folder) || (a.file === 'first-page.lmdl' ? -1 : b.file === 'first-page.lmdl' ? 1 : a.title.localeCompare(b.title)));
/** a library page by key (keys saved by older versions end in .bd and still work) */
// physics examples that moved into topic folders keep working under their old keys
const MOVED: Record<string, string> = {
  'examples/physics/projectile.lmdl': 'examples/physics/motion/projectile.lmdl',
  'examples/physics/spring-mass.lmdl': 'examples/physics/oscillations/spring-mass.lmdl',
  'examples/physics/damped-pendulum.lmdl': 'examples/physics/oscillations/damped-pendulum.lmdl',
  'examples/physics/interference.lmdl': 'examples/physics/waves/interference.lmdl',
  'examples/physics/kepler-orbit.lmdl': 'examples/physics/fields/kepler-orbit.lmdl',
  'examples/physics/stress-tensor.lmdl': 'examples/physics/forces/stress-tensor.lmdl',
};
export const byKey = (key: string | undefined) => {
  if (!key) return undefined; let k = libKeyNow(key); k = MOVED[k] ?? k;
  return EXAMPLES.find(e => e.key === k) ?? TEMPLATES.find(e => e.key === k);
};

// ---- a blank page in any format
export const SIZE_CHOICES: [string, string][] = [['A4', 'A4'], ['A4 landscape', 'A4 landscape'], ['A5', 'A5'], ['A5 landscape', 'A5 landscape'], ['A3', 'A3'], ['letter', 'Letter'], ['slide', 'Slide 16:9'], ['square', 'Square']];
export function blankPage(size: string, style: string, stage: string): string {
  const [w0, h0] = PAGES[size.replace(/\s*landscape$/i, '')] ?? PAGES.A4;
  const [w, h] = /landscape$/i.test(size) ? [h0, w0] : [w0, h0];
  const r = (v: number) => +v.toFixed(1);
  const cx = r(w / 2), top = h - Math.max(14, h * 0.085), title = Math.max(14, Math.min(24, w / 9.5));
  return `// Untitled — a blank ${formatOf(`page("${size}", "${style}", {stage: "${stage}"})`)} page.
page("${size}", "${style}"${stage !== 'studio' ? `, {stage: "${stage}"}` : ''})

tex("\\textbf{Untitled}", (${cx}, ${r(top)}), {size: ${r(title)}})
line((${r(w * 0.1)}, ${r(top - title * 0.55)}), (${r(w * 0.9)}, ${r(top - title * 0.55)}), {width: 0.3})
`;
}
