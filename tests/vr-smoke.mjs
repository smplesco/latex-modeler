// VR smoke test: runs the app in a real browser with an emulated Meta Quest 3 (IWER, Meta's WebXR emulator),
// enters VR, and uses tracked hands to grab, turn and resize the page, press the menu, and write in the air.
//
//   npm run build && npm run test:vr
//
// Set SB_CHROME to a Chrome/Chromium binary to use that instead of Playwright's own.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
if (!fs.existsSync(path.join(root, 'index.html'))) { console.error('Build the site first: npm run build'); process.exit(1); }
const iwer = fs.readFileSync(createRequire(import.meta.url).resolve('iwer/build/iwer.min.js'), 'utf8');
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

const browser = await chromium.launch({ ...(process.env.SB_CHROME ? { executablePath: process.env.SB_CHROME } : {}), args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
const errors = [];
const page = await ctx.newPage();
page.on('pageerror', e => errors.push(e.message));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
// the emulated headset, with hands instead of controllers, installed before the app starts
await page.addInitScript(src => {
  new Function(src)();
  const d = new IWER.XRDevice(IWER.metaQuest3); d.installRuntime({ forceInstall: true }); d.primaryInputMode = 'hand';
  d.position.set(0, 1.6, 0); window.__xrd = d;
}, iwer);

const ev = (fn, arg) => page.evaluate(fn, arg);
const frames = (n = 6) => page.waitForTimeout(n * 40);
const soon = (fn, arg, ms = 5000) => page.waitForFunction(fn, arg, { timeout: ms }).then(() => true, () => false);

await page.goto(base); await page.waitForFunction(() => !!window.__bdraw, null, { timeout: 60000 });
const SRC = `page("A4")
B = frame3d((105, 160), 150, (-2, 2), (-2, 2), (-1, 1), {labels: ["x", "y", "z"]})
splot(B, (x, y) => sin(x) * cos(y), {n: 30})
tex("z = \\\\sin x \\\\cos y", (105, 40), {size: 16})
`;
await ev(c => window.__bdraw.load(c), SRC); await page.waitForTimeout(1500);
check('the VR button shows when the browser offers VR', await soon(() => getComputedStyle(document.getElementById('bVR')).display !== 'none'));
await page.click('#bVR');
check('VR starts', await soon(() => !!window.__lmVR && !!window.__xrd.activeSession));
await frames(10);
const st = () => ev(() => window.__lmVR.state());
const rig = () => ev(() => { const r = window.__lmVR.rig; return { p: r.position.toArray(), s: r.scale.x, q: r.quaternion.toArray(), v: r.visible }; });
let r0 = await rig();
check('the page is placed at table size in front of you', r0.v && Math.abs(r0.s - 0.5 / 297) < 1e-9 && r0.p[2] < -0.4 && r0.p[1] > 0.8 && r0.p[1] < 1.3, JSON.stringify(r0));
check('labels are found in the copy so they can face you', (await st()).labels >= 1);

// hands: put both hands out in front, away from the menu
const hand = (h, x, y, z) => ev(([h, x, y, z]) => { window.__xrd.hands[h].position.set(x, y, z); }, [h, x, y, z]);
const pinch = (h, v) => ev(([h, v]) => window.__xrd.hands[h].updatePinchValue(v), [h, v]);
await hand('right', 0.25, 1.5, -0.35); await hand('left', -0.25, 1.5, -0.35); await frames();
await pinch('right', 1); await frames(12);   // let the fingers close before moving
check('a pinch grabs the page', (await st()).grabs === 1, JSON.stringify(await st()));
await hand('right', 0.40, 1.6, -0.35); await frames();
await pinch('right', 0); await frames();
let r1 = await rig();
check('the page follows the hand', Math.abs(r1.p[0] - r0.p[0] - 0.15) < 0.02 && Math.abs(r1.p[1] - r0.p[1] - 0.1) < 0.02, JSON.stringify([r0.p, r1.p]));
check('and lets go when the pinch opens', (await st()).grabs === 0);

// both hands: pull apart to make it bigger
await hand('right', 0.15, 1.5, -0.35); await hand('left', -0.15, 1.5, -0.35); await frames();
await pinch('right', 1); await pinch('left', 1); await frames();
check('two hands grab together', (await st()).grabs === 2);
await hand('right', 0.30, 1.5, -0.35); await hand('left', -0.30, 1.5, -0.35); await frames();
await pinch('right', 0); await pinch('left', 0); await frames();
let r2 = await rig();
check('pulling the hands apart makes the page bigger', r2.s / r1.s > 1.6 && r2.s / r1.s < 2.4, String(r2.s / r1.s));

// the menu, pressed by pointing a hand ray at a button and pinching
const aimAt = async (id) => {
  const t = await ev(id => {
    const m = window.__lmVR, b = m.rects().find(q => q.id === id); if (!b) return null;
    const p = m.panel; p.updateMatrixWorld(true);
    const u = (b.x + b.w / 2) / 1280 - 0.5, v = 0.5 - (b.y + b.h / 2) / 384;
    const e = p.matrixWorld.elements;   // the plane is 0.5 × 0.15 m
    const lx = u * 0.5, ly = v * 0.15;
    return [e[0] * lx + e[4] * ly + e[12], e[1] * lx + e[5] * ly + e[13], e[2] * lx + e[6] * ly + e[14], e[8], e[9], e[10]];
  }, id);
  if (!t) return false;
  // stand the right hand 20 cm in front of the button, its ray pointing at it
  const [x, y, z, nx, ny, nz] = t, hx = x + nx * 0.2, hy = y + ny * 0.2, hz = z + nz * 0.2;
  await ev(([hx, hy, hz, x, y, z]) => {
    const d = window.__xrd.hands.right;
    d.position.set(hx, hy, hz);
    // aim: the shortest rotation taking -Z onto the direction to the button: (cross(-Z, d), 1 + dot(-Z, d))
    let dx = x - hx, dy = y - hy, dz = z - hz; const l = Math.hypot(dx, dy, dz); dx /= l; dy /= l; dz /= l;
    const q = [dy, -dx, 0, 1 - dz], n = Math.hypot(...q) || 1; d.quaternion.set(q[0] / n, q[1] / n, q[2] / n, q[3] / n);
  }, [hx, hy, hz, x, y, z]);
  await frames();
  return true;
};
const pressMenu = async (id) => { if (!(await aimAt(id))) return false; await pinch('right', 1); await frames(); await pinch('right', 0); await frames(); return true; };
const rays = await ev(() => { const m = window.__lmVR; return m.rects().map(r => r.id); });
check('the menu has Table, Room, Write, Play and Exit', ['table', 'room', 'write', 'play', 'exit'].every(k => rays.includes(k)), rays.join());
await pressMenu('room');
let r3 = await rig(), s3 = await st();
check('Room puts you inside the page, on the floor', s3.mode === 'room' && Math.abs(r3.s - 6 / 297) < 1e-6 && r3.p[1] < 0.1, JSON.stringify([s3, r3]));
await pressMenu('table');
check('Table brings it back', (await st()).mode === 'table');

// writing in the air: a pinch draws, the reader reads it
await pressMenu('write');
check('Write opens the writing pad', (await st()).writing);
const stroke = async (pts) => {
  await hand('right', ...pts[0]); await frames(2); await pinch('right', 1); await frames(2);
  for (const p of pts.slice(1)) { await hand('right', ...p); await frames(1); }
  await pinch('right', 0); await frames(3);
};
// a "+" sign, 10 cm across, written in the air half a metre ahead
const z = -0.5, line = (a, b, n = 6) => Array.from({ length: n + 1 }, (_, i) => a.map((v, k) => v + (b[k] - v) * i / n));
await stroke(line([0.0, 1.53, z], [0.0, 1.43, z]));
await stroke(line([-0.05, 1.48, z], [0.05, 1.48, z]));
check('strokes are kept', (await st()).strokes === 2, JSON.stringify(await st()));
check('the handwriting is read as LaTeX: a plus sign', await soon(() => window.__lmVR.state().tex === '+'), JSON.stringify(await st()));
await pressMenu('w:undo');
check('Undo removes the last stroke', (await st()).strokes === 1);
await pressMenu('w:done');
check('Done closes the pad', !(await st()).writing);

// the page changes on the computer → the headset follows
const v0 = (await st()).version;
await ev(() => { const b = document.getElementById('play'); b.click(); });
await page.waitForTimeout(600);
await ev(() => document.getElementById('play').click());
await ev(c => window.__bdraw.compile(true), null).catch(() => {});
await ev(c => window.__bdraw.load(c), SRC.replace('sin(x) * cos(y)', 'x * y')); await frames(10);
check('a rebuilt page shows up in the headset', (await st()).version !== v0);

await pressMenu('exit');
check('Exit VR ends the session', await soon(() => !window.__lmVR && !window.__xrd.activeSession));
check('the page view comes back', await soon(() => !!window.__bdraw.viewer && window.__bdraw.viewer.renderer.domElement.width > 0));
check('no errors', errors.length === 0, errors.join(' | '));

await browser.close(); server.close();
console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
