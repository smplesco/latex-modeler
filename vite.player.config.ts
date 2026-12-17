// Builds the standalone scripts in public/player/, each one self-contained:
//   player.js  the viewer (src/player.ts). The app's "Interactive HTML (3D)" export inlines it + MathJax + the page
//              code into one .html file, and embed.html runs it for live figures on other sites.
//   embed.js   the <latex-modeler> element (src/embed/element.ts) that other pages load to show live figures.
//   render.js  the static renderer (src/embed/render.ts): SVG / PDF / PNG for papers, used through render.html.
// LM_ENTRY picks one (npm run build:player builds all three).
import { defineConfig } from 'vite';

const ENTRIES: Record<string, { entry: string; name: string }> = {
  player: { entry: 'src/player.ts', name: 'LatexModelerPlayer' },
  embed: { entry: 'src/embed/element.ts', name: 'LatexModelerEmbed' },
  render: { entry: 'src/embed/render.ts', name: 'LatexModelerRenderer' },
};
const which = process.env.LM_ENTRY || 'player';
const e = ENTRIES[which];
if (!e) throw new Error('LM_ENTRY must be one of ' + Object.keys(ENTRIES).join(', '));

export default defineConfig({
  publicDir: false,
  build: {
    outDir: 'public/player',
    emptyOutDir: false,
    copyPublicDir: false,
    assetsInlineLimit: 100_000_000,
    lib: { entry: e.entry, name: e.name, formats: ['iife'], fileName: () => which + '.js' },
    rollupOptions: { output: { inlineDynamicImports: true } },
    minify: 'esbuild',
    reportCompressedSize: false,
  },
});
