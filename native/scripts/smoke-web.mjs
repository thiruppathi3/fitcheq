// Smoke test for the exported web app (run `npm run export:web` first). It serves dist/, opens each role's sample-data preview in headless
// Chrome, visits every menu item (or tab), and checks that the right page opened with its content and that nothing threw or logged an error.
// It types every address of the app, as a fresh page load, as each role (and signed out) and checks that a person opens only the pages of their own
// menu and that every other address, including ones that do not exist and the router's built-in site map, ends on their first page (or on sign-in).
// It also reloads on a deep link to prove a page keeps its place, checks a few layouts, and checks the #as= sign-in links.
// Nothing here reaches Supabase: pages use sample data, and the sign-in form is filled in but never sent.
//
//   npm run smoke:web                  all roles
//   npm run smoke:web -- owner         only these roles
//   npm run smoke:web -- --verbose     also list the passing checks
//   DUMP=1 npm run smoke:web           print each page's visible text (to choose or debug the expected text)
//
// It tests the prod build (`npm run export:web`), which has no sample logins.
// Needs Chrome, Chromium or Brave (CHROME=/path to choose one; CI=1 adds --no-sandbox). Exit code 1 if anything fails.
import { createServer } from 'node:http';
import { spawn, execFileSync } from 'node:child_process';
import { readFile, mkdtemp, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, extname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const DIST = fileURLToPath(new URL('../dist/', import.meta.url));
const BASE = process.env.BASE_PATH || '';   // e.g. /fitcheq, for a build made with EXPO_BASE_PATH=/fitcheq
const args = process.argv.slice(2), verbose = args.includes('--verbose');
const roles = args.filter((a) => !a.startsWith('--'));
if (!roles.length) roles.push('owner', 'trainer', 'member');
for (const r of roles) if (!['owner', 'trainer', 'member'].includes(r)) { console.error('Unknown role: ' + r); process.exit(2); }
if (!existsSync(join(DIST, 'index.html'))) { console.error('dist/index.html is missing. Run `npm run export:web` first.'); process.exit(2); }

// what each role should see: [menu label, route, text that only that page has]
const PAGES = {
  owner: [
    ['Business', '/staff/business', 'Fees collected'], ['Members', '/staff/members', 'Arjun Mehta'], ['Client performance', '/staff/client-performance', 'Arjun Mehta'], ['Trainer performance', '/staff/trainer-performance', 'Karthik Selvam'],
    ['Trainers', '/staff/trainers', 'Add trainer'], ['Fee plans', '/staff/fee-plans', 'Quarterly'], ['Gym profile', '/staff/gym-profile', 'Opening hours'], ['Facilities', '/staff/facilities', 'Spin bikes'],
    ['Diets', '/staff/diets', 'Starting points only'], ['Workouts', '/staff/workouts', 'Full body A'],
  ],
  trainer: [
    ['Today', '/staff/today', 'Recent workouts'], ['Members', '/staff/members', 'Arjun Mehta'], ['Client performance', '/staff/client-performance', 'Arjun Mehta'], ['Diets', '/staff/diets', 'Starting points only'], ['Workouts', '/staff/workouts', 'Full body A'], ['Gym', '/staff/gym', 'Members summary'],
  ],
  member: [
    ['Today', '/member/today', 'Hi, Arjun'], ['Diet', '/member/diet', 'Your own plan from'], ['Workouts', '/member/workouts', 'Next week'], ['Progress', '/member/progress', 'Log today’s weight'], ['Gym', '/member/gym', 'Opening hours'],
  ],
};
// below 900 px the owner and trainer get a bottom tab bar and a slide-out menu: [label, route, text that only that page has]
const PHONE = {
  owner: {
    tabs: [['Business', '/staff/business', 'Fees collected'], ['Members', '/staff/members', 'Arjun Mehta'], ['Performance', '/staff/trainer-performance', 'Karthik Selvam'], ['Trainers', '/staff/trainers', 'Add trainer']],
    menu: [['Client performance', '/staff/client-performance', 'Arjun Mehta'], ['Fee plans', '/staff/fee-plans', 'Quarterly'], ['Gym profile', '/staff/gym-profile', 'Opening hours'], ['Facilities', '/staff/facilities', 'Spin bikes'],
      ['Diets', '/staff/diets', 'Starting points only'], ['Workouts', '/staff/workouts', 'Full body A']],
  },
  trainer: {
    tabs: [['Today', '/staff/today', 'Recent workouts'], ['Members', '/staff/members', 'Arjun Mehta'], ['Diets', '/staff/diets', 'Starting points only'], ['Workouts', '/staff/workouts', 'Full body A']],
    menu: [['Client performance', '/staff/client-performance', 'Arjun Mehta'], ['Gym', '/staff/gym', 'Members summary']],
  },
  member: {
    tabs: [['Today', '/member/today', 'Hi, Arjun'], ['Diet', '/member/diet', 'Your own plan from'], ['Workouts', '/member/workouts', 'Next week'], ['Progress', '/member/progress', 'Log today’s weight']],
    menu: [['Gym', '/member/gym', 'Opening hours']],
  },
};
// reloading on these must keep the page, not fall back to Home
const DEEP = { owner: ['/staff/workouts', 'Full body A'], trainer: ['/staff/workouts', 'Full body A'], member: ['/member/workouts', 'Next week'] };
// where every person lands when an address is not theirs: the first page of their menu
const HOME = { owner: '/staff/business', trainer: '/staff/today', member: '/member/today' };
const STAFF_PAGES = ['today', 'members', 'client-performance', 'diets', 'workouts', 'business', 'trainer-performance', 'trainers', 'fee-plans', 'gym-profile', 'facilities', 'events', 'messages'];
const MEMBER_PAGES = ['today', 'diet', 'workouts', 'progress', 'gym'];
// addresses that are not a page of the app (the old flat ones, unknown ones, the router's own site map, group names)
const STRANGE = ['/', '/staff', '/member', '/login', '/test', '/a/b/c', '/_sitemap', '/staff/_sitemap', '/staff/test', '/member/test', '/staff/members/x/y', '/member/today/x', '/(staff)/business', '/(member)/today', '/%20',
  // the staff names used before the addresses matched the menu labels, and the trainer's Gym page that comes with FIT-123: none is a page yet
  ...['daily', 'library', 'templates', 'cperf', 'tperf', 'overview', 'fees', 'gymprofile', 'gym'].map((n) => '/staff/' + n),
  ...[...STAFF_PAGES, ...MEMBER_PAGES].map((n) => '/' + n)];
const BAD = ['Something went wrong', 'Unmatched Route', 'This screen doesn’t exist', 'System Information'];

// ---------- static server for dist/ (unknown paths get index.html, as a single-page app host would) ----------
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.ico': 'image/x-icon', '.ttf': 'font/ttf', '.svg': 'image/svg+xml', '.map': 'application/json' };
const server = createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (BASE) { if (!p.startsWith(BASE + '/')) { res.writeHead(404).end('outside the base path'); return; } p = p.slice(BASE.length); }
    let file = normalize(join(DIST, p));
    if (!file.startsWith(DIST)) { res.writeHead(403).end(); return; }
    if (p.endsWith('/') && p !== '/') file = join(file, 'index.html'); // /start/ and /demo/ are plain pages, as a static host serves them
    let body; try { body = await readFile(file); } catch { file = join(DIST, 'index.html'); body = await readFile(file); }
    res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' }).end(body);
  } catch { res.writeHead(404).end('not found'); }
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const origin = 'http://127.0.0.1:' + server.address().port + BASE;

// ---------- Chrome over the DevTools protocol ----------
function findChrome() {
  if (process.env.CHROME) return process.env.CHROME;
  for (const n of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'chrome', 'brave-browser', 'brave']) { try { return execFileSync('which', [n], { encoding: 'utf8' }).trim(); } catch {} }
  for (const p of ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser']) if (existsSync(p)) return p;
  return null;
}
const chromeBin = findChrome();
if (!chromeBin) { console.error('No Chrome, Chromium or Brave found. Install one or set CHROME=/path/to/browser.'); process.exit(2); }
const profile = await mkdtemp(join(tmpdir(), 'fitcheq-smoke-'));
const chrome = spawn(chromeBin, ['--headless=new', '--disable-gpu', '--remote-debugging-port=0', '--user-data-dir=' + profile, '--no-first-run', '--no-default-browser-check', '--disable-extensions',
  ...(process.env.CI ? ['--no-sandbox'] : []), 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'], detached: true });
let cleaned = false;
async function cleanup() {
  if (cleaned) return; cleaned = true;
  try { process.kill(-chrome.pid, 'SIGKILL'); } catch { try { chrome.kill('SIGKILL'); } catch {} }
  server.close(); await new Promise((r) => setTimeout(r, 300));
  await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => {});
}
process.on('SIGINT', async () => { await cleanup(); process.exit(130); });
const wsUrl = await new Promise((ok, no) => {
  let buf = ''; const t = setTimeout(() => no(new Error('Chrome did not start')), 20000);
  chrome.stderr.on('data', (d) => { buf += d; const m = buf.match(/DevTools listening on (ws:\/\/\S+)/); if (m) { clearTimeout(t); ok(m[1]); } });
  chrome.on('exit', (c) => no(new Error('Chrome exited early (code ' + c + '). ' + buf.slice(-300))));
}).catch(async (e) => { console.error(e.message); await cleanup(); process.exit(2); });
class CDP {
  constructor(url) { this.id = 0; this.wait = new Map(); this.on = []; this.ws = new WebSocket(url); this.ready = new Promise((ok, no) => { this.ws.onopen = ok; this.ws.onerror = () => no(new Error('DevTools connection failed')); });
    this.ws.onmessage = (e) => { const m = JSON.parse(e.data); const w = m.id && this.wait.get(m.id); if (w) { this.wait.delete(m.id); m.error ? w.no(new Error(m.error.message)) : w.ok(m.result); } else if (m.method) this.on.forEach((f) => f(m)); }; }
  send(method, params = {}, sessionId) { const id = ++this.id; return new Promise((ok, no) => { this.wait.set(id, { ok, no }); this.ws.send(JSON.stringify({ id, method, params, sessionId })); }); }
  close() { try { this.ws.close(); } catch {} }
}
const browser = new CDP(wsUrl); await browser.ready;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- one role ----------
async function runRole(role) {
  const out = [], ok = (c, m) => { out.push((c ? 'PASS ' : 'FAIL ') + m); return c; };
  const { targetId } = await browser.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await browser.send('Target.attachToTarget', { targetId, flatten: true });
  const s = (m, p) => browser.send(m, p, sessionId);
  const problems = [];
  browser.on.push((m) => {
    if (m.sessionId !== sessionId) return;
    if (m.method === 'Runtime.exceptionThrown') problems.push('uncaught: ' + ((m.params.exceptionDetails.exception && m.params.exceptionDetails.exception.description) || m.params.exceptionDetails.text).split('\n')[0]);
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') problems.push('console.error: ' + m.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 200));
  });
  await s('Page.enable'); await s('Runtime.enable');
  await s('Network.enable'); await s('Network.setBlockedURLs', { urls: ['*supabase.co*'] });
  await s('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  const ev = async (e) => { const r = await s('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); return r.exceptionDetails ? undefined : r.result.value; };
  // only what a person could see: the member tabs keep visited screens mounted underneath, marked `inert`, so they are skipped
  const text = () => ev(`(() => { const out = []; const walk = (n) => { if (n.nodeType === 3) { const t = n.nodeValue.trim(); if (t) out.push(t); return; }
    if (n.nodeType !== 1 || n.inert || n.hidden || n.tagName === 'NOSCRIPT') return; const cs = getComputedStyle(n); if (cs.display === 'none' || cs.visibility === 'hidden') return; n.childNodes.forEach(walk); };
    walk(document.body); return out.join('\\n'); })()`);
  const until = async (fn, ms = 15000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn().catch(() => false)) return true; await sleep(120); } return false; };
  const has = (t) => async () => ((await text()) || '').includes(t);
  const click = (label) => ev(`(() => { const L = ${JSON.stringify(label)}; const norm = (e) => e.innerText && e.innerText.trim() === L;
    const e = [...document.querySelectorAll('[role=button],[role=link],[role=tab],a')].find(norm) || [...document.querySelectorAll('div,span')].find((x) => x.children.length === 0 && norm(x));
    if (!e) return false; e.click(); return true; })()`);

  await s('Page.navigate', { url: `${origin}/#preview=${role}` });
  ok(await until(has('Sample data')), 'the app opens in sample-data mode');
  for (const [label, route, marker] of PAGES[role]) {
    const clicked = await until(() => click(label), 5000);   // the menu can appear a moment after the page does
    const shown = clicked && await until(async () => (await ev('location.pathname')) === BASE + route && ((await text()) || '').includes(marker));
    const t = (await text()) || '';
    if (process.env.DUMP) console.log('--- ' + role + ' ' + label + ' [' + (await ev('location.pathname')) + ']: ' + t.replace(/\n/g, ' | ').slice(0, 900));
    const crash = BAD.find((b) => t.includes(b));
    ok(clicked && shown && !crash, `${label}: opens ${route} and shows “${marker}”` + (clicked ? '' : ' (menu item not found)') + (crash ? ' (crash page: ' + crash + ')' : ''));
  }
  const [deepRoute, deepMarker] = DEEP[role];
  await s('Page.navigate', { url: `${origin}${deepRoute}?r=${Date.now()}#preview=${role}` });
  ok(await until(async () => (await ev('location.pathname')) === BASE + deepRoute && ((await text()) || '').includes(deepMarker)), `a reload on ${deepRoute} keeps that page`);
  await accessChecks(role, { s, ev, ok, until, text });
  await layoutChecks(role, { s, ev, ok, until, click, text });
  ok(problems.length === 0, 'no uncaught errors or console errors' + (problems.length ? ': ' + [...new Set(problems)].slice(0, 5).join(' || ') : ''));
  await browser.send('Target.closeTarget', { targetId }).catch(() => {});
  return out;
}

// typed addresses: each one is a fresh page load, which is what typing it in the address bar (or following a shared link) does
async function accessChecks(role, { s, ev, ok, until, text }) {
  const own = new Set(PAGES[role].map((p) => p[1]));
  const addresses = [...STAFF_PAGES.map((n) => '/staff/' + n), ...MEMBER_PAGES.map((n) => '/member/' + n), ...STRANGE];
  const wrong = [];
  for (const addr of [...new Set(addresses)]) {
    const want = own.has(addr) ? addr : HOME[role];
    await s('Page.navigate', { url: `${origin}${addr}?r=${Date.now()}#preview=${role}` });
    await until(async () => ((await text()) || '').includes('Sample data'), 20000);
    await until(async () => (await ev('location.pathname')) === BASE + want, 4000);
    const at = (await ev('location.pathname')).slice(BASE.length), t = (await text()) || '', bad = BAD.find((b) => t.includes(b));
    if (at !== want || bad) wrong.push(`${addr} -> ${at}${bad ? ' (shows ' + bad + ')' : ''} (wanted ${want})`);
  }
  ok(wrong.length === 0, `${addresses.length} typed addresses: the ${own.size} pages of the ${role}'s menu open, every other one ends on ${HOME[role]}` + (wrong.length ? ': ' + wrong.join('; ') : ''));
}
// signed out, nothing is a page: every address ends on the sign-in form
async function signedOutChecks() {
  const out = [], ok = (c, m) => { out.push((c ? 'PASS ' : 'FAIL ') + m); return c; };
  const { targetId } = await browser.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await browser.send('Target.attachToTarget', { targetId, flatten: true });
  const s = (m, p) => browser.send(m, p, sessionId);
  await s('Page.enable'); await s('Runtime.enable'); await s('Network.enable'); await s('Network.setBlockedURLs', { urls: ['*supabase.co*'] });
  const ev = async (e) => { const r = await s('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); return r.exceptionDetails ? undefined : r.result.value; };
  const addresses = [...STAFF_PAGES.map((n) => '/staff/' + n), ...MEMBER_PAGES.map((n) => '/member/' + n), ...STRANGE], wrong = [];
  for (const addr of [...new Set(addresses)]) {
    await s('Page.navigate', { url: `${origin}${addr}?r=${Date.now()}` });
    const done = async () => (await ev('location.pathname')) === BASE + '/login' && (await ev(`!!document.querySelector('input[aria-label="Mobile number"]')`)) === true;
    let good = false; for (let i = 0; i < 100 && !good; i++) { good = await done().catch(() => false); if (!good) await sleep(150); }
    const t = (await ev('document.body.innerText')) || '';
    if (!good || BAD.some((b) => t.includes(b))) wrong.push(`${addr} -> ${await ev('location.pathname')}`);
  }
  ok(wrong.length === 0, `signed out: ${addresses.length} typed addresses all end on the sign-in form` + (wrong.length ? ': ' + wrong.join('; ') : ''));
  await browser.send('Target.closeTarget', { targetId }).catch(() => {});
  return out;
}

// what only a real browser can show: where things end up on the screen, and the walkthrough's sign-in link
async function layoutChecks(role, { s, ev, ok, until, click, text }) {
  const width = (w) => s('Emulation.setDeviceMetricsOverride', { width: w, height: 900, deviceScaleFactor: 1, mobile: false });
  const box = (js) => ev(`(() => { const e = ${js}; if (!e) return null; const r = e.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }; })()`);
  const leaf = (t) => `[...document.querySelectorAll('div,span')].find((x) => !x.children.length && x.textContent.trim() === ${JSON.stringify(t)} && x.getBoundingClientRect().height && !x.closest('[inert]'))`;
  const show = async (path, marker) => { await s('Page.navigate', { url: `${origin}${path}?r=${Date.now()}#preview=${role}` }); await until(async () => ((await text()) || '').includes(marker)); await sleep(400); };

  if (role === 'member') {
    await show('/member/progress', 'Log today’s weight');
    for (const w of [390, 1280]) {
      await width(w);
      await sleep(400);
      // a name counts only if it has room to be read: it can be in the page and still be squeezed to nothing
      const tabs = await ev(`[...document.querySelectorAll('[role=tablist] [role=tab]')].map((a) => { const icon = a.querySelector('svg').getBoundingClientRect(), label = [...a.querySelectorAll('div,span')].find((x) => !x.children.length && x.textContent.trim()).getBoundingClientRect(); return label.height >= 12 && label.top >= icon.bottom - 2 && label.bottom <= a.getBoundingClientRect().bottom + 1; })`);
      if (w < 900) ok(tabs?.length === 4 && tabs.every(Boolean), `at ${w} px each tab name is readable under its icon`);
      else {
        // wide screens get the owner's frame: a sidebar with the five names and Sign out (no Password: it is in the Gym tab), and no bottom tab bar
        const side = await ev(`['Today', 'Diet', 'Workouts', 'Progress', 'Gym', 'Sign out'].map((n) => { const b = [...document.querySelectorAll('[role=button]')].find((x) => x.getAttribute('aria-label') === n && !x.closest('[inert]')); if (!b) return false; const r = b.getBoundingClientRect(); return r.height > 0 && r.left < 228; })`);
        const bar = await ev(`[...document.querySelectorAll('[role=tablist]')].some((t) => t.getBoundingClientRect().height > 0)`);
        ok(side?.every(Boolean) && !bar, `at ${w} px the member has the sidebar menu and no bottom tab bar`);
      }
    }
    const checked = await ev(`[...document.querySelectorAll('[role=radio]')].filter((x) => ['Vegetarian', 'Non-veg'].includes(x.textContent.trim()) && !x.closest('[inert]')).map((x) => x.getAttribute('aria-checked')).sort().join()`);
    ok(checked === 'false,true', 'the diet choice tells screen readers which one is selected (' + checked + ')');
  }
  {
    // the phone layout: bottom tabs for the pages used most, the rest in the menu that slides in from the left
    const { tabs, menu } = PHONE[role];
    await width(390);
    await show(tabs[0][1], tabs[0][2]);
    await sleep(500);
    const bar = await ev(`[...document.querySelectorAll('[role=tablist] [role=tab]')].filter((a) => a.getBoundingClientRect().height > 0 && !a.closest('[inert]')).map((a) => a.innerText.trim())`);
    ok(JSON.stringify(bar) === JSON.stringify(tabs.map((t) => t[0])), `at 390 px the ${role} has these bottom tabs: ${tabs.map((t) => t[0]).join(', ')} (${bar})`);
    const label = (l) => `[...document.querySelectorAll('[aria-label]')].find((x) => x.getAttribute('aria-label') === ${JSON.stringify(l)} && x.getBoundingClientRect().height > 0 && !x.closest('[inert]'))`;
    const tap = (l) => ev(`(() => { const e = ${label(l)}; if (!e) return false; e.click(); return true; })()`);
    ok(!!(await ev(`!!${label('Menu')}`)), 'at 390 px there is a menu button, and no sidebar');
    for (const [name, route, marker] of tabs) {
      const t = await until(() => click(name), 5000);
      const here = t && await until(async () => (await ev('location.pathname')) === BASE + route && ((await text()) || '').includes(marker));
      ok(!!here && !(await ev(`!!${label('Close menu')}`)), `phone tab ${name}: opens ${route} and shows “${marker}”`);
    }
    for (const [name, route, marker] of menu) {
      await tap('Menu'); await sleep(450);
      const opened = !!(await ev(`!!${label(name)}`));
      const t = opened && await tap(name);
      const here = t && await until(async () => (await ev('location.pathname')) === BASE + route && ((await text()) || '').includes(marker));
      await sleep(450);
      ok(!!here && !(await ev(`!!${label('Close menu')}`)), `phone menu ${name}: opens ${route}, shows “${marker}” and the menu closes` + (opened ? '' : ' (not in the menu)'));
    }
    await click(tabs[0][0]); await sleep(450);   // off the menu pages: the member's Gym page has its own Sign out
    await tap('Menu'); await sleep(450);
    ok(!(await ev(`!!${label('Password')}`)) && !!(await ev(`!!${label('Sign out')}`)), 'the menu has Sign out and no Password');
    await tap('Close menu'); await sleep(450);
    ok(!(await ev(`!!${label('Sign out')}`)), 'tapping the dimmed area closes the menu');
    await width(1280);
  }
  if (role === 'owner') {
    await width(390);
    await show('/staff/members', 'Arjun Mehta');
    const badge = await box(leaf('3 days ago') + '?.parentElement || ' + leaf('2 days ago') + '?.parentElement'), next = await box(leaf('14 days: '));
    const label = next || await box(`[...document.querySelectorAll('div,span')].find((x) => !x.children.length && x.textContent.startsWith('14 days'))`);
    ok(!!badge && !!label && (label.left >= badge.right - 1 || label.top >= badge.bottom - 1), 'on a phone the "14 days" label does not cover the last-workout badge');
    ok(!!label && label.bottom - label.top < 26, 'on a phone the "14 days" label stays on one line');
    await click('Arjun Mehta');
    await until(async () => ((await text()) || '').includes('Apply template'));
    await sleep(500);
    const first = await box(`document.querySelector('[aria-label^="Plan for Today"]')`);
    ok(!!first && first.left >= 0 && first.left < 40, 'the day strip on a member’s plan starts at Today');
    await width(1280);
  }
  // the prod build has no shared sample logins: the walkthrough lists none, and a #as= link leaves the sign-in form empty
  // (the staging shortcuts are covered by the component tests)
  if (role === 'owner') {
    await s('Page.navigate', { url: `${origin}/start/` });
    ok(await until(async () => (await ev(`document.getElementById('vid') !== null`)) === true), 'the walkthrough page at /start/ opens');
    ok(await until(async () => (await ev(`document.querySelectorAll('a[href^="../#as="]').length + document.querySelectorAll('[data-needs-logins]').length`)) === 0), 'the walkthrough page shows no sample logins');
  }
  await s('Page.navigate', { url: 'about:blank' });
  await s('Page.navigate', { url: `${origin}/#as=${role}` });
  ok(await until(async () => (await ev(`!!document.querySelector('input[aria-label="Mobile number"]')`)) === true), `the #as=${role} link opens the sign-in form`);
  ok((await ev(`document.querySelector('input[aria-label="Mobile number"]').value + document.querySelector('input[type=password]').value`)) === '', `the #as=${role} link fills in nothing`);
}

// ---------- run ----------
let failed = 0, passed = 0, broken = 0;
console.log(`Browser: ${chromeBin}\nApp:     ${origin} (dist/, sample data)\n`);
try {
  const r = await signedOutChecks(), f = r.filter((l) => l.startsWith('FAIL')).length;
  console.log(`== signed out: ${r.length - f} passed, ${f} failed`);
  for (const line of r) if (verbose || line.startsWith('FAIL')) console.log('  ' + line);
  passed += r.length - f; failed += f;
} catch (e) { console.log(`== signed out: could not run (${e.message})`); broken++; }
for (const role of roles) {
  try {
    const r = await runRole(role), f = r.filter((l) => l.startsWith('FAIL')).length;
    console.log(`== ${role}: ${r.length - f} passed, ${f} failed`);
    for (const line of r) if (verbose || line.startsWith('FAIL')) console.log('  ' + line);
    passed += r.length - f; failed += f;
  } catch (e) { console.log(`== ${role}: could not run (${e.message})`); broken++; }
}
console.log(`\n${passed} passed, ${failed} failed${broken ? ', ' + broken + ' role(s) could not run' : ''}`);
browser.close(); await cleanup();
process.exit(failed || broken ? 1 : 0);
