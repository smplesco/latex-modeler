// Embedding smoke test: live figures on another page (<latex-modeler>, embed.html links) and static figures
// (render.html), in a real browser.
//
//   npm run build && npm run test:embed
//
// It serves the built site (dist/) as the viewer, and a separate "someone else's page" on another port, so the
// figures run cross-origin exactly as they do when a notebook or a blog embeds them.
// Set SB_CHROME to a Chrome/Chromium binary to use that instead of Playwright's own.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', 'dist');
if (!fs.existsSync(path.join(root, 'embed.html'))) { console.error('Build the site first: npm run build'); process.exit(1); }
const example = (p) => fs.readFileSync(path.resolve(here, '..', 'src', 'examples', p), 'utf8');
const SADDLE = example('surfaces/saddle.lmdl'), RIPPLE = example('surfaces/ripple.lmdl');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.json': 'application/json', '.lmdl': 'text/plain', '.txt': 'text/plain' };
const serve = (files) => http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (files) { const body = files[p]; if (body === undefined) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'text/html' }); res.end(body); return; }
  const file = path.join(root, p.endsWith('/') ? p + 'index.html' : p);
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' }); fs.createReadStream(file).pipe(res);
});
const listen = async (s) => { await new Promise(r => s.listen(0, '127.0.0.1', r)); return s.address().port; };
const viewerPort = await listen(serve(null));
const viewer = `http://127.0.0.1:${viewerPort}/`;
// the embedding page lives on "localhost", a different origin from the viewer's 127.0.0.1
const host = serve({
  '/page.html': `<!DOCTYPE html><meta charset="utf-8"><title>someone's blog</title>
    <script src="${viewer}player/embed.js" defer></script>
    <h1>A post with figures</h1>
    <latex-modeler id="a" height="360"><script type="text/lmdl">
      ${SADDLE.replace(/\n/g, '\n      ')}
    </script></latex-modeler>
    <latex-modeler id="b" src="/ripple.lmdl" autoplay></latex-modeler>
    <latex-modeler id="c"><script type="text/lmdl">page("A6 landscape")
tex("\\\\text{bad", (10, 10)) oops(</script></latex-modeler>`,
  '/ripple.lmdl': RIPPLE,
});
const hostPort = await listen(host);
const hostUrl = `http://localhost:${hostPort}/page.html`;

let failed = 0;
const check = (name, ok, extra = '') => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok || !extra ? '' : '  -> ' + extra}`); };
const browser = await chromium.launch(process.env.SB_CHROME ? { executablePath: process.env.SB_CHROME } : {});
const ctx = await browser.newContext({ viewport: { width: 1100, height: 900 } });
const outside = [];
ctx.on('request', q => { const u = new URL(q.url()); if (/^https?:$/.test(u.protocol) && !['127.0.0.1', 'localhost'].includes(u.hostname)) outside.push(u.href); });
const errors = [];
const page = await ctx.newPage();
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text() + ' ' + (m.location()?.url || '')); });

// ---- <latex-modeler> on someone else's page
await page.addInitScript(() => { window.__ready = {}; window.__errors = {}; addEventListener('ready', e => { window.__ready[e.target.id] = e.detail; }, true); addEventListener('error', e => { if (e.target?.id) window.__errors[e.target.id] = e.detail; }, true); });
await page.goto(hostUrl);
const got = (id) => page.waitForFunction(id => window.__ready[id] || window.__errors[id], id, { timeout: 30000 }).then(() => true, () => false);
check('inline figure loads', await got('a'));
check('figure from src= loads', await got('b'));
const ready = await page.evaluate(() => window.__ready);
check('frame takes the page\'s shape', ready.a && ready.a.width > 0 && ready.a.height > 0, JSON.stringify(ready.a));
check('height attribute wins', await page.evaluate(() => document.getElementById('a').shadowRoot.querySelector('iframe').getBoundingClientRect().height) === 360);
const bh = await page.evaluate(() => { const r = document.getElementById('b').shadowRoot.querySelector('iframe').getBoundingClientRect(); return r.height / r.width; });
check('src figure sized by its page', Math.abs(bh - ready.b.height / ready.b.width) < 0.02 || bh === 1.5 || bh === 0.4, String(bh));
check('broken page reports its error', await got('c') && !!(await page.evaluate(() => window.__errors.c)), JSON.stringify(await page.evaluate(() => window.__errors)));
const frameOf = async (id) => (await page.evaluateHandle(id => document.getElementById(id).shadowRoot.querySelector('iframe'), id)).asElement().contentFrame();
const fa = await frameOf('a');
check('figure draws in WebGL', await fa.evaluate(() => { const c = document.querySelector('#bpGl canvas'); return !!c && c.width > 100; }));
check('figure is sandboxed (no access to the host page)', await fa.evaluate(() => { try { return window.parent.document && false; } catch { return true; } }));
check('control strip with LaTeX Modeler link', await fa.evaluate(() => { const a = document.getElementById('bpLm'); return !!a && a.href.startsWith('https://latexmodeler.app/'); }));
await page.waitForTimeout(300);
check('link opens an editable copy', await fa.evaluate(() => /#s=z/.test(document.getElementById('bpLm').href)));
const fb = await frameOf('b');
check('autoplay plays the animation', await fb.evaluate(() => document.getElementById('bpPlay').textContent === '❚❚'));
// live update: the host page changes the code, the figure redraws
await page.evaluate(src => { delete window.__ready.a; document.getElementById('a').source = src + '\ntex("\\\\text{edited}", (20, 20))\n'; }, SADDLE);
check('changing .source redraws the figure', await page.waitForFunction(() => window.__ready.a, null, { timeout: 5000 }).then(() => true, () => false));

// ---- embed.html with the page in the link (what the Python package and `latexmodeler embed` make)
const frag = 's=z' + zlib.deflateRawSync(Buffer.from(JSON.stringify({ n: 'saddle.lmdl', s: SADDLE }))).toString('base64url');
const p2 = await ctx.newPage();
p2.on('pageerror', e => errors.push('embed.html: ' + e.message));
await p2.goto(viewer + 'embed.html?controls=0#' + frag);
check('embed.html draws a page from its link', await p2.waitForFunction(() => { const c = document.querySelector('#bpGl canvas'); return c && !document.getElementById('bpLoad'); }, null, { timeout: 30000 }).then(() => true, () => false));
check('controls=0 hides the control strip', await p2.evaluate(() => getComputedStyle(document.getElementById('bpBar')).display === 'none'));

// ---- static figures
const p3 = await ctx.newPage();
await p3.goto(viewer + 'render.html');
await p3.waitForFunction(() => window.LatexModelerRender);
const svg = await p3.evaluate(s => LatexModelerRender.ready.then(() => LatexModelerRender.svg(s)), SADDLE);
check('render.html makes an SVG', svg.startsWith('<?xml') && svg.includes('<svg') && svg.length > 5000, svg.slice(0, 80));
check('SVG has typeset labels', /<path|<use/.test(svg));
const pdf = await p3.evaluate(s => LatexModelerRender.pdf(s), SADDLE);
check('render.html makes a PDF', Buffer.from(pdf, 'base64').subarray(0, 5).toString() === '%PDF-');
const png = await p3.evaluate(s => LatexModelerRender.png(s, { dpi: 72 }), SADDLE);
check('render.html makes a PNG', Buffer.from(png, 'base64').subarray(1, 4).toString() === 'PNG');
const info = await p3.evaluate(s => LatexModelerRender.info(s), SADDLE);
check('info reports the page size', info.w > 0 && info.h > 0, JSON.stringify(info));
let threw = false; try { await p3.evaluate(() => LatexModelerRender.svg('page("A4")\nnope(')); } catch { threw = true; }
check('a broken page is an error, not a blank figure', threw);

check('nothing loaded from outside the viewer and the host page', outside.length === 0, outside.slice(0, 3).join(' '));
const real = errors.filter(e => !/WebGL|GPU stall|GroupMarkerNotSet|favicon.ico/i.test(e));
check('no page errors', real.length === 0, real.slice(0, 3).join(' | '));
await browser.close();
console.log(failed ? `\n${failed} check(s) failed` : '\nall embedding checks passed');
process.exit(failed ? 1 : 0);
