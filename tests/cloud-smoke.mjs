// Cloud smoke test: sign in, save to the cloud library, see it on a second device, edits follow between devices,
// short share links open signed out, and deleting works. Runs in real browsers against the Firebase emulators:
//
//   npm run test:cloud      (builds with VITE_FIREBASE_EMULATOR=1 into dist-emu, starts the emulators; needs Java)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist-emu');
if (!fs.existsSync(path.join(root, 'index.html'))) { console.error('Build the emulator site first: npm run build:emu'); process.exit(1); }
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname), file = path.join(root, p.endsWith('/') ? p + 'index.html' : p);
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' }); fs.createReadStream(file).pipe(res);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}/`;

let failed = 0;
const check = (name, ok, extra = '') => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok || !extra ? '' : '  -> ' + extra}`); };
const browser = await chromium.launch(process.env.SB_CHROME ? { executablePath: process.env.SB_CHROME } : {});
const errors = [];
async function device() {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
  await ctx.addInitScript(() => { try { localStorage.setItem('lm.tourDone', '1'); } catch {} });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base });
  const p = await ctx.newPage();
  p.on('pageerror', e => errors.push('pageerror: ' + e.message));
  p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_/.test(m.text())) errors.push('console: ' + m.text()); });
  return p;
}
const until = async (p, fn, arg, ms = 20000) => {
  try { return await p.waitForFunction(fn, arg, { timeout: ms }); }
  catch { const t = await p.evaluate(() => document.querySelector('#toast')?.textContent).catch(() => ''); throw new Error(`timed out waiting for ${String(fn).slice(0, 160)} (last toast: ${t})`); }
};
const SRC = 'page((160, 100))\ntex("E = mc^2", (80, 50), {size: 14})\n';
const EMAIL = `ann${Date.now()}@example.com`;

let A;
try {
  // ---- device A: signs in, saves a page
  A = await device(); await A.goto(base);
  await until(A, () => window.__bdraw);
  check('the account button shows when a Firebase project is set', await A.isVisible('#bAcct'));
  check('signed out, the start screen offers sign-in', await A.isVisible('#hCloud .cloudban'));
  await A.evaluate(async email => { const c = await window.__bdraw.getCloud(); await c.testSignIn(email); }, EMAIL);
  await until(A, () => !!window.__bdraw.cloudUser && Array.isArray(window.__bdraw.cloudPages));
  check('signing in shows the avatar', await A.isVisible('#bAcct .av'));
  check('the cloud library starts empty', await A.evaluate(() => window.__bdraw.cloudPages.length === 0));
  await A.evaluate(src => window.__bdraw.load(src), SRC);
  await A.keyboard.press('Control+s');
  await until(A, () => window.__bdraw.docs()[0]?.cloud && window.__bdraw.cloudPages.length === 1);
  check('Save while signed in goes to the cloud library, not a download', await A.evaluate(() => /cloud library/.test(document.querySelector('#toast').textContent)));

  // ---- device B: the same account sees the page and edits it
  const B = await device(); await B.goto(base);
  await until(B, () => window.__bdraw);
  await B.evaluate(async email => { const c = await window.__bdraw.getCloud(); await c.testSignIn(email); }, EMAIL);
  await until(B, () => document.querySelectorAll('#hCloud .card').length === 1);
  check('a second device lists the page in "Your cloud library"', (await B.textContent('#hCloud .card .t')).includes('test'));
  await B.click('#hCloud .card');
  await until(B, () => window.__bdraw.docs()[0]?.cloud && window.__bdraw.editor.value.includes('mc^2'));
  check('opening it from the library gives the saved code', true);
  await B.evaluate(() => { const ed = window.__bdraw.editor; ed.value = ed.value.replace('mc^2', 'mc^3'); ed.ta.dispatchEvent(new Event('input', { bubbles: true })); });
  await until(B, () => window.__bdraw.docs()[0].text.includes('mc^3'));
  await B.keyboard.press('Control+s');
  await until(B, () => /cloud library/.test(document.querySelector('#toast').textContent));
  await until(A, () => window.__bdraw.editor.value.includes('mc^3'));
  check('the open, unedited tab on device A follows the edit from device B', true);
  check('only one cloud page exists (Save overwrote it)', await A.evaluate(() => window.__bdraw.cloudPages.length === 1));

  // ---- short link from A, opened signed out
  await A.click('#bExport'); await A.click('#exportMenu [data-x=share]');
  await A.waitForSelector('#xShort'); await A.click('#xShort');
  await until(A, () => /#p=[A-Za-z0-9]{10}$/.test(document.querySelector('#xLink').value));
  const short = await A.inputValue('#xLink'); await A.click('#xClose');
  check('a short link is made', short.length < base.length + 20, short);
  const C = await device(); await C.goto(short);
  await until(C, () => window.__bdraw?.editor?.value.includes('mc^3'));
  check('the short link opens the page for someone signed out', true);
  check('the signed-out reader gets their own copy, not a cloud page', await C.evaluate(() => !window.__bdraw.docs()[0].cloud));
  const C2 = await device(); await C2.goto(base + '#p=Zzzzzzzzzz');
  await until(C2, () => /no longer exists/.test(document.querySelector('#toast')?.textContent || ''));
  check('an unknown short link says so', true);

  // ---- delete from B
  await B.evaluate(() => window.__bdraw.showHome());
  await B.hover('#hCloud .card'); await B.click('#hCloud .cdel');
  await B.click('#mbox [data-b=Delete]');
  await until(A, () => window.__bdraw.cloudPages.length === 0);
  check('deleting on one device removes it everywhere', true);
  check('the open tab on A stays, now as an unsaved page', await A.evaluate(() => { const d = window.__bdraw.docs()[0]; return d && !d.cloud && d.text.includes('mc^3'); }));
  await C.goto(short); await C.reload();
  await until(C, () => window.__bdraw?.editor?.value.includes('mc^3'));
  check('links shared from a deleted page keep working', true);

  // ---- sign out
  await A.click('#bAcct'); await A.click('#acctMenu [data-a=out]');
  await until(A, () => !window.__bdraw.cloudUser);
  check('sign out returns the button to "Sign in"', (await A.textContent('#acctLabel')) === 'Sign in');
} catch (e) {
  failed++; console.log('FAIL', e.message);
  if (A) console.log('    device A screen:', await A.evaluate(() => [document.querySelector('#modal.show #mbox')?.innerText, document.querySelector('#toast')?.textContent, document.querySelector('#sMsg')?.textContent].join(' | ')).catch(() => ''));
}

check('no page errors', errors.length === 0, errors.slice(0, 5).join('\n    '));
await browser.close(); server.close();
console.log(failed ? `\n${failed} check(s) failed` : '\nall cloud checks passed');
process.exit(failed ? 1 : 0);
