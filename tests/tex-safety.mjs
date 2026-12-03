// LaTeX in a page must never reach outside it. MathJax lets TeX carry web addresses and markup (\href,
// \style, \class, \cssId, \color{url(...)}, \mmlToken{mglyph}[src=...]); this checks, in a real browser,
// that showing such a page contacts no other site and that its SVG and PDF exports carry no links.
//
//   npm run build && npm run test:tex
//
// Set SB_CHROME to a Chrome/Chromium binary to use that instead of Playwright's own.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
if (!fs.existsSync(path.join(root, 'index.html'))) { console.error('Build the site first: npm run build'); process.exit(1); }
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname), file = path.join(root, p.endsWith('/') ? p + 'index.html' : p);
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' }); fs.createReadStream(file).pipe(res);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}/`;

let failed = 0;
const check = (name, ok, extra = '') => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok || !extra ? '' : '  -> ' + extra}`); };

// every way we know for TeX to point outside the page, plus ordinary colours and boxes that must still draw
const HOSTILE = [
  '\\href{javascript:alert(1)}{A}', '\\href{https://outside.example/track}{B}', '\\href{//outside.example/rel}{C}',
  '\\style{background-image:url(https://outside.example/bg.png)}{D}', '\\class{outside}{E}', '\\cssId{outside}{F}',
  '\\mmlToken{mi}[href="javascript:alert(2)"]{G}', '\\mmlToken{mglyph}[src="https://outside.example/g.png",width="10",height="10"]{}',
  '\\color{url(https://outside.example/c.svg#p)}{K}', '\\colorbox{url(https://outside.example/b.svg#p)}{L}',
  '\\fcolorbox{url(https://outside.example/f)}{red}{M}', '\\bbox[border:1px solid url(https://outside.example/s)]{N}',
  '\\mmlToken{mi}[mathbackground="url(https://outside.example/mb)"]{P}', '\\mmlToken{mtext}[style="background:url(https://outside.example/st)"]{R}',
  '\\definecolor{z}{named}{url(https://outside.example/d)}\\color{z}{V}',
];
const ORDINARY = ['\\fcolorbox{red}{yellow}{x}', '\\color{blue}{y}', '\\colorbox{lime}{z}'];
const src = 'page("A4")\n' + [...HOSTILE, ...ORDINARY].map((s, i) => `tex("${s.replace(/"/g, '\\"')}", (105, ${285 - i * 15}), {size: 12})`).join('\n') + '\n';

const browser = await chromium.launch({ ...(process.env.SB_CHROME ? { executablePath: process.env.SB_CHROME } : {}), args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, acceptDownloads: true, serviceWorkers: 'block' });
const outside = [], dialogs = [], errors = [];
ctx.on('request', q => { const u = new URL(q.url()); if (/^https?:$/.test(u.protocol) && u.hostname !== '127.0.0.1') outside.push(u.href); });
const page = await ctx.newPage();
page.on('dialog', d => { dialogs.push(d.message()); d.dismiss(); });
page.on('pageerror', e => errors.push(e.message));
await page.goto(base); await page.waitForFunction(() => !!window.__bdraw, null, { timeout: 60000 });
await page.evaluate(c => window.__bdraw.load(c), src); await page.waitForTimeout(2500);

const problems = await page.evaluate(() => window.__bdraw.problems.map(p => p.msg));
check('the page draws without errors', problems.length === 0 && errors.length === 0, [...problems, ...errors].join('; '));
check('showing the page contacts no other site', outside.length === 0, outside.join(' '));

const svg = await page.evaluate(() => window.__bdraw.exportSVG());
const bad = svg.match(/<a[\s>]|href=|<image|<foreignObject|url\s*\(|javascript:|outside\.example|class="outside"|id="outside"/g);
check('the SVG export has no links, pictures or addresses', !bad, bad && [...new Set(bad)].join(' '));
check('ordinary colours and boxes still draw', /fill="yellow"/.test(svg) && /fill="lime"/.test(svg) && /fill="blue"/.test(svg), 'missing yellow, lime or blue');

const dl = page.waitForEvent('download', { timeout: 90000 }).catch(() => null);
await page.evaluate(() => document.querySelector('#exportMenu div[data-x="pdf"]').click());
const file = await dl;
check('the PDF export finishes', !!file, 'no PDF after 90 s');
const pdf = file ? fs.readFileSync(await file.path(), 'latin1') : '';
const pbad = pdf.match(/\/URI|\/JavaScript|\/Launch|outside\.example/g);
check('the PDF export has no links', !!file && !pbad, pbad ? [...new Set(pbad)].join(' ') : 'no PDF');
check('exporting contacted no other site', outside.length === 0, outside.join(' '));
check('nothing ran', dialogs.length === 0, dialogs.join(' '));

await browser.close(); server.close();
console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
process.exit(failed ? 1 : 0);
