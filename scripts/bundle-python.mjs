// Puts the built viewer into the Python package (integrations/python/src/latexmodeler/_viewer/) so that
// `pip install latexmodeler` works offline: live figures with offline=True, and static figures with no network.
// Run after `npm run build:player`; the Python release workflow does this before building the wheel.
import { copyFileSync, mkdirSync, existsSync, writeFileSync } from 'node:fs';
const out = 'integrations/python/src/latexmodeler/_viewer/';
const files = {
  'public/player/player.js': 'player.js',
  'public/player/render.js': 'render.js',
  'public/vendor/tex-svg-full.js': 'tex-svg-full.js',
  'public/licenses/PLAYER-LICENSE.txt': 'PLAYER-LICENSE.txt',
  'public/licenses/MathJax-Apache-2.0.txt': 'MathJax-LICENSE.txt',
  'public/licenses/three.js-MIT.txt': 'three.js-LICENSE.txt',
  'public/licenses/jsPDF-MIT.txt': 'jsPDF-LICENSE.txt',
  'public/licenses/svg2pdf.js-MIT.txt': 'svg2pdf.js-LICENSE.txt',
};
mkdirSync(out, { recursive: true });
for (const [src, dst] of Object.entries(files)) {
  if (!existsSync(src)) { console.error(`missing ${src}: run npm run vendor && npm run build:player first`); process.exit(1); }
  copyFileSync(src, out + dst);
}
writeFileSync(out + 'README.txt', 'The LaTeX Modeler viewer, bundled so figures work offline. player.js and render.js are licensed under\nthe LaTeX Modeler Player License (PLAYER-LICENSE.txt): free to redistribute unmodified. The other files are\nthird-party components under the licences next to them.\n');
console.log('python: viewer bundled in', out);
