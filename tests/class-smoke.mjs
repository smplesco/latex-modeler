// Classroom mode smoke test: a teacher runs a page as a class, two students join, answer, and the dashboard,
// pacing, pause, feedback, "show to class" and the CSV export all work end to end in real browsers.
//
//   npm run build && npm run test:class
//
// Students connect to the teacher through PeerJS. By default that uses PeerJS's public matchmaking server;
// set CLASS_PEER=host:port/path to use your own (e.g. a local `npx peerjs --port 9000 --path /p`).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
if (!fs.existsSync(path.join(root, 'index.html'))) { console.error('Build the site first: npm run build'); process.exit(1); }
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname), file = path.join(root, p.endsWith('/') ? p + 'index.html' : p);
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' }); fs.createReadStream(file).pipe(res);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}/`;
let peerOpts = null;
if (process.env.CLASS_PEER) { const m = /^([^:/]+):(\d+)(\/.*)?$/.exec(process.env.CLASS_PEER); peerOpts = { host: m[1], port: +m[2], path: m[3] || '/', secure: false }; }

let failed = 0;
const check = (name, ok, extra = '') => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok || !extra ? '' : '  -> ' + extra}`); };
const browser = await chromium.launch(process.env.SB_CHROME ? { executablePath: process.env.SB_CHROME } : {});
const errors = [];
async function newPage() {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, acceptDownloads: true, serviceWorkers: 'block' });
  if (peerOpts) await ctx.addInitScript(o => { window.LM_PEER_OPTS = o; }, peerOpts);
  await ctx.addInitScript(() => { try { localStorage.setItem('lm.tourDone', '1'); } catch {} });
  const p = await ctx.newPage();
  p.on('pageerror', e => errors.push('pageerror: ' + e.message));
  p.on('console', m => { if (m.type() === 'error' && !/WebSocket|ERR_|Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  p.on('dialog', d => d.accept());
  return p;
}
const SRC = `page("A4")
a = slider("a", 1, -3, 3)
slide("Derivatives")
tex("f(x) = x^2 \\sin x", (105, 250), {size: 14})
ask("What is f'(x)?", {answer: "2x\\sin x + x^2\\cos x"})
ask("Drag a to 2", {type: "slider", slider: "a", answer: 2, tol: 0.05})
slide("Pictures")
ask("Which is the maximum?", {choices: ["A", "B", "C"], answer: "B"})
ask("Sketch the tangent line", {type: "ink"})
`;
const until = async (p, fn, arg, ms = 20000) => {
  try { return await p.waitForFunction(fn, arg, { timeout: ms }); }
  catch (e) { const card = await p.evaluate(() => (document.querySelector('#classCard') || document.querySelector('#classDash'))?.innerText.replace(/\s+/g, ' ').slice(0, 400)).catch(() => ''); throw new Error(`timed out waiting for ${String(fn).slice(0, 160)}\n    screen: ${card}`); }
};

try {
  // ---- teacher
  const T = await newPage();
  await T.goto(base);
  await until(T, () => window.__bdraw);
  await T.evaluate(src => window.__bdraw.load(src), SRC);
  await until(T, () => window.__bdraw.ctx?.asks?.length === 4);
  check('ask() collects four questions on two slides', await T.evaluate(() => JSON.stringify(window.__bdraw.ctx.asks.map(a => [a.id, a.type, a.slide]))) === '[["q1","expr",0],["q2","slider",0],["q3","choice",1],["q4","ink",1]]');
  await T.click('#bExport'); await T.click('#exportMenu [data-x=class]');
  await until(T, () => document.querySelector('#classDash.show input')?.value.includes('#class='));
  const link = await T.inputValue('#classDash .cl-link input');
  check('the class starts and shows a join link', /#class=lmc-[a-z0-9]{14}\.[a-z0-9]{10}$/.test(link), link);

  // ---- two students
  const join = async name => {
    const S = await newPage(); await S.goto(link);
    await S.waitForSelector('#xName'); await S.fill('#xName', name); await S.click('#xJoin');
    await until(S, () => document.querySelector('#classCard .cl-who')?.textContent.startsWith('In class'));
    await until(S, () => document.querySelectorAll('#classCard .cl-q').length === 2);
    return S;
  };
  const A = await join('Ada'), B = await join('Ben');
  check('students join and see this slide\'s two questions', true);
  await until(T, () => document.querySelector('#classDash .cl-n').textContent.startsWith('2 online'));
  check('the dashboard counts two students', true);
  const leaked = await A.evaluate(() => window.__bdraw.docs().find(d => d.live)?.text ?? '');
  check('answers never reach students (the page they get has answer: "")', !leaked.includes('\\cos x') && !leaked.includes('"B"}') && leaked.includes('answer: ""'), leaked);
  check('students get the page and can see it', await A.evaluate(() => window.__bdraw.ctx?.prims.length > 0));

  // ---- answers
  await A.fill('#classCard .cl-in[data-q=q1]', 'x(2 sin(x) + x cos(x))'); await A.click('#classCard [data-a=send][data-q=q1]');
  await until(A, () => document.querySelector('#classCard [data-st=q1]').textContent.includes('Right'));
  check('a right expression in another form is marked right', true);
  await B.fill('#classCard .cl-in[data-q=q1]', '2x cos(x)'); await B.press('#classCard .cl-in[data-q=q1]', 'Enter');
  await until(B, () => document.querySelector('#classCard [data-st=q1]').textContent.includes('Not yet'));
  check('a wrong expression is marked wrong', true);
  // Ada drags her own slider to 2 (the teacher's slider stays where it is)
  await A.evaluate(() => { const d = window.__bdraw.docs().find(x => x.live); d.vals = { a: 2 }; window.__bdraw.compile(false); });
  await until(A, () => document.querySelector('#classCard [data-a=send][data-q=q2]').textContent.includes('= 2'));
  await A.click('#classCard [data-a=send][data-q=q2]');
  await until(A, () => document.querySelector('#classCard [data-st=q2]').textContent.includes('Right'));
  check('a slider question checks the student\'s own slider', true);
  await until(T, () => document.querySelectorAll('#classDash td.ok').length === 2 && document.querySelectorAll('#classDash td.no').length === 1);
  check('the dashboard grid shows ✓ ✓ ✗', true);

  // ---- pacing: students follow the teacher to slide 2
  await T.evaluate(() => window.__bdraw.setSlide(1));
  await until(A, () => document.querySelector('#classCard .cl-nav')?.textContent.includes('Slide 2 / 2'));
  await until(A, () => [...document.querySelectorAll('#classCard .cl-qt')].map(e => e.textContent).join('|') === 'Which is the maximum?|Sketch the tangent line');
  check('paced: students move to the teacher\'s slide and see its questions', true);
  await A.check('#classCard input[name="ch-q3"][value="B"]'); await A.click('#classCard [data-a=send][data-q=q3]');
  await until(A, () => document.querySelector('#classCard [data-st=q3]').textContent.includes('Right'));
  check('a choice question is checked', true);
  // Ben draws on the page and hands in the drawing
  await B.click('#classCard [data-a=draw]');
  const box = await B.locator('#gl canvas').first().boundingBox();
  await B.mouse.move(box.x + box.width * 0.4, box.y + box.height * 0.5); await B.mouse.down();
  for (let i = 1; i <= 10; i++) await B.mouse.move(box.x + box.width * (0.4 + i * 0.02), box.y + box.height * (0.5 - i * 0.01));
  await B.mouse.up();
  await until(B, () => window.__bdraw.docs().find(d => d.live)?.ink?.length === 1);
  await B.click('#classCard [data-a=send][data-q=q4]');
  await until(B, () => document.querySelector('#classCard [data-st=q4]').textContent.includes('Sent'));
  await until(T, () => document.querySelectorAll('#classDash td.in').length === 1);
  check('a drawing reaches the teacher (not auto-checked)', true);
  // the teacher opens Ben's drawing, marks it right and shows it to everyone
  await T.click('#classDash td.in');
  await until(T, () => !!document.querySelector('#classDash .cl-detail .cl-inkview polyline'));
  check('the teacher sees the drawing', true);
  if (process.env.SB_SHOTS) { await T.screenshot({ path: path.join(process.env.SB_SHOTS, 'class-teacher.png') }); await A.screenshot({ path: path.join(process.env.SB_SHOTS, 'class-student.png') }); }
  await T.click('#classDash [data-mark=y]');
  await until(B, () => document.querySelector('#classCard [data-st=q4]').textContent.includes('Right'));
  check('marking by hand reaches the student', true);
  await T.click('#classDash [data-show=anon]');
  await until(A, () => document.querySelector('#classShow.show .cl-inkview polyline') && document.querySelector('#classShow b').textContent === 'A student');
  check('show to class (anonymously) puts the drawing on other students\' screens', true);
  if (process.env.SB_SHOTS) await A.screenshot({ path: path.join(process.env.SB_SHOTS, 'class-shown.png') });
  await T.click('#classDash [data-a=unshow]');
  await until(A, () => !document.querySelector('#classShow.show'));
  check('stop showing clears it', true);

  // ---- pause, free pacing, feedback off
  await T.click('#classDash [data-a=paused]');
  await until(B, () => document.querySelector('#classPause.show'));
  check('pause covers students\' screens', true);
  if (process.env.SB_SHOTS) await B.screenshot({ path: path.join(process.env.SB_SHOTS, 'class-paused.png') });
  await T.click('#classDash [data-a=paused]');
  await until(B, () => !document.querySelector('#classPause.show'));
  await T.click('#classDash [data-a=paced]');
  await until(B, () => !!document.querySelector('#classCard [data-a=prev]'));
  await B.click('#classCard [data-a=prev]');
  await until(B, () => document.querySelector('#classCard .cl-nav').textContent.includes('Slide 1 / 2'));
  await until(T, () => [...document.querySelectorAll('#classDash tbody th')].some(th => th.textContent === 'Ben' && th.title.includes('slide 1')));
  check('free pacing: a student goes back a slide and the teacher sees where they are', true);
  await T.click('#classDash [data-a=feedback]');
  await B.fill('#classCard .cl-in[data-q=q1]', '2x\\sin x + x^2\\cos x'); await B.click('#classCard [data-a=send][data-q=q1]');
  await until(B, () => document.querySelector('#classCard [data-st=q1]').textContent.trim() === 'Sent');
  check('with feedback off, students only see "Sent"', true);

  // ---- a student reloads and keeps their answers
  await A.reload();
  await A.waitForSelector('#xName'); await A.click('#xJoin');
  await until(A, () => document.querySelector('#classCard [data-st=q3]')?.textContent.includes('Sent'));
  check('a student who rejoins keeps their place and answers', await T.evaluate(() => window.__bdraw.teach.students.size) === 2);

  // ---- the CSV
  await T.click('#classDash [data-a=anon]');
  const [dl] = await Promise.all([T.waitForEvent('download'), T.click('#classDash [data-a=csv]')]);
  const csv = fs.readFileSync(await dl.path(), 'utf8');
  const lines = csv.trim().split(/\r\n/);
  check('CSV: a header and one row per student, anonymized', lines.length === 3 && lines[1].startsWith('Student 1,') && !csv.includes('Ada'), csv);
  check('CSV: scores', lines[1].endsWith(',3') && lines[2].endsWith(',2'), csv);

  // ---- end
  await T.click('#classDash [data-a=end]');
  await until(B, () => document.querySelector('#classCard .cl-who').textContent.includes('ended'));
  check('ending the class tells students', true);
} catch (e) {
  failed++; console.log('FAIL ' + (e?.message || e));
}
check('no errors in the pages', errors.length === 0, errors.join('\n'));
await browser.close(); server.close();
console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
