/**
 * Opens the crystal page in its own headless Chrome and checks what a reader gets:
 *   node data/scripts/crystals/check_page.mjs http://localhost:4346 <temporary folder> [debug port]
 * Four monuments in three languages, sources on the place card, rules on screen, keyboard, the game, one finger, tap sizes,
 * no JavaScript, and what the page loads or stores. Exits with 1 when something fails.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const [base, dir, port = '9346'] = process.argv.slice(2);
if (!dir) throw new Error('usage: check_page.mjs <url> <temporary folder> [debug port]');
mkdirSync(dir, { recursive: true });
const root = new URL('../../../', import.meta.url);
const json = (p) => JSON.parse(readFileSync(new URL(p, root), 'utf8'));
const meta = json('app/public/data/crystals/meta.json'), finds = json('app/public/data/crystals/finds.json');
const ui = Object.fromEntries(['en', 'de', 'it'].map((l) => [l, json(`content/ui/crystals/${l}.json`)]));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const chrome = spawn(process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', [
  '--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${dir}/profile`, '--no-first-run',
  '--no-default-browser-check', '--ignore-gpu-blocklist', '--mute-audio', 'about:blank'], { stdio: 'ignore' });
let ws;
for (let i = 0; i < 80 && !ws; i++) {
  await sleep(200);
  try {
    const page = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === 'page');
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((r) => ws.addEventListener('open', r, { once: true }));
  } catch { ws = undefined; }
}
let id = 0;
const waiting = new Map(), problems = [], requests = [];
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.id) { const [ok, no] = waiting.get(m.id); waiting.delete(m.id); m.error ? no(new Error(m.error.message)) : ok(m.result); }
  else if (m.method === 'Runtime.exceptionThrown') problems.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
  else if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(m.params.type)) problems.push(m.params.args.map((a) => a.value ?? a.description).join(' '));
  else if (m.method === 'Network.requestWillBeSent') requests.push(m.params.request.url);
});
const send = (method, params = {}) => new Promise((ok, no) => { waiting.set(++id, [ok, no]); ws.send(JSON.stringify({ id, method, params })); });
const ev = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
  return r.result.value;
};
const until = async (expression, ms = 40000) => {
  for (const t = Date.now(); Date.now() - t < ms; await sleep(100)) if (await ev(expression)) return;
  throw new Error(`waited in vain for ${expression}`);
};
const size = async (width, height, mobile) => {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
  await send('Emulation.setTouchEmulationEnabled', { enabled: mobile, maxTouchPoints: 5 });
};
const open = async (path, wait = `!!document.querySelector('.map.ready')`) => {
  await send('Page.navigate', { url: 'about:blank' });
  await send('Page.navigate', { url: base + path });
  await sleep(300);
  await until(wait);
};
const KEYS = { Enter: 13, Tab: 9, Escape: 27, ArrowUp: 38, ArrowRight: 39 };
const press = async (key) => {
  for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key, code: key, windowsVirtualKeyCode: KEYS[key], ...(key === 'Enter' && type === 'keyDown' ? { text: '\r' } : {}) });
};
const click = async (x, y) => { for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }); };
const shot = async (name) => writeFileSync(`${dir}/${name}.jpg`, Buffer.from((await send('Page.captureScreenshot', { format: 'jpeg', quality: 80 })).data, 'base64'));
/** every part of an element is on the screen and nothing lies over its middle */
const seen = (sel) => ev(`(() => { const e = [...document.querySelectorAll(${JSON.stringify(sel)})].find((x) => x.offsetParent !== null || getComputedStyle(x).position === 'fixed'); if (!e) return false;
  const r = e.getBoundingClientRect(); const at = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
  return r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth && e.contains(at); })()`);

let failed = 0;
const check = (name, ok, more = '') => { if (!ok) failed++; console.log(`${ok ? 'pass' : 'FAIL'}  ${name}${more ? `  (${more})` : ''}`); };
const step = async (name, fn) => { try { await fn(); } catch (e) { check(name, false, e.message); await shot(`fail-${name.replace(/\W+/g, '-')}`); } };

try {
  for (const d of ['Page', 'Runtime', 'Network']) await send(`${d}.enable`);

  await step('monuments', async () => {
    await size(1440, 900, false);
    for (const lang of ['en', 'de', 'it']) {
      for (const s of meta.site_check) {
        const f = finds.find((x) => x.id === s.id);
        await open(`/${lang}/crystals/#p=${f.lat},${f.lon}&z=14`, `!!document.querySelector('.top details')`);
        const card = await ev(`({ title: document.querySelector('.panel h2').textContent, name: document.querySelector('.head .rock').textContent, rule: document.querySelector('.head .rule').textContent, cls: document.querySelector('.class').textContent,
          parts: [...document.querySelectorAll('.top section, .top details')].map((x) => [x.innerText.slice(0, 30), !!x.querySelector('.source'), !!x.querySelector('.source')?.textContent.trim()]) })`);
        const t = ui[lang];
        check(`${lang} ${s.register_code}`, card.title === t.place.site_title && card.name === f.names[lang] && card.rule === t.rules.zone.protected && card.cls === t.class[s.class].name, `${card.title} | ${card.name} | ${card.cls} | ${card.rule}`);
        const bare = card.parts.filter((p) => !p[1] || !p[2]);
        if (bare.length) check(`${lang} ${s.register_code} source on every part`, false, JSON.stringify(bare));
      }
    }
    check('every part of the 12 cards has a label word and a source', !failed);
  });

  await step('rules on screen', async () => {
    for (const [w, h, m] of [[360, 740, true], [1440, 900, false], [390, 844, true], [1280, 720, false], [844, 390, true]]) {
      await size(w, h, m);
      await open('/en/crystals/');
      check(`rules visible at ${w}x${h}`, await seen('.rules'), await ev(`document.querySelector('.rules.open') ? 'in full' : 'first sentence, one press opens the rest'`));
    }
  });

  await step('layout', async () => {
    for (const [w, h, m] of [[360, 740, true], [430, 932, true], [820, 1180, true], [844, 390, true], [1280, 720, false], [1920, 1080, false]]) {
      await size(w, h, m);
      for (const lang of ['en', 'de', 'it']) {
        await open(`/${lang}/crystals/`, `!!document.querySelector('.controls button')`);
        await sleep(300);
        const r = await ev(`({ over: document.documentElement.scrollWidth - innerWidth,
          small: [...document.querySelectorAll('button, .bar a, .site-header a, summary')].filter((e) => e.checkVisibility({ visibilityProperty: true }) && !e.closest('[inert]') && !e.matches('.skip, .scrim')).map((e) => [e, e.getBoundingClientRect()]).filter(([, b]) => b.width > 0 && (b.width < 43.5 || b.height < 43.5)).map(([e, b]) => (e.getAttribute('aria-label') ?? e.textContent).trim().slice(0, 30) + ' ' + Math.round(b.width) + 'x' + Math.round(b.height)),
          tiny: [...document.querySelectorAll('.explorer *, .sheet *')].filter((e) => e.checkVisibility() && [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim()) && parseFloat(getComputedStyle(e).fontSize) < 12).length })`);
        check(`${lang} ${w}x${h}: no sideways scroll, targets 44 px, text 12 px`, r.over <= 0 && !r.small.length && !r.tiny, JSON.stringify(r));
      }
    }
  });

  await step('keyboard', async () => {
    await size(1440, 900, false);
    await open('/en/crystals/');
    await press('Tab');
    check('first stop is the list of finds', await ev(`document.activeElement.matches('[data-list-open]')`));
    await press('Enter');
    check('list opens from the keyboard', await ev(`document.documentElement.classList.contains('list-open') && document.activeElement.id === 'finds-title'`));
    await press('Escape');
    let steps = 0;
    while (steps++ < 60 && !(await ev(`document.activeElement.tagName === 'CANVAS'`))) await press('Tab');
    check('map can be reached with Tab', await ev(`document.activeElement.tagName === 'CANVAS'`), `${steps} stops`);
    check('centre cross shows', await ev(`getComputedStyle(document.querySelector('.cross')).display !== 'none'`));
    await press('Enter');
    await until(`!!document.querySelector('.head .rock')`);
    const first = await ev('location.hash');
    await press('ArrowRight'); await sleep(900); await press('Enter'); await sleep(500);
    check('Enter picks, arrows move', first.startsWith('#p=') && (await ev('location.hash')) !== first, `${first} then ${await ev('location.hash')}`);
    await press('Escape');
    check('Escape goes back', await ev(`!!document.querySelector('.panel h1')`));
    // the game without a pointer
    await ev(`document.querySelector('.top .btn-primary').focus()`);
    await press('Enter'); await sleep(900);
    await ev(`document.querySelector('.map canvas').focus()`);
    for (let i = 0; i < 3; i++) { await press('Enter'); await sleep(300); await press('ArrowUp'); await sleep(700); }
    check('game ends with three reasons', (await ev(`document.querySelectorAll('.top ol li').length`)) === 3, await ev(`document.querySelector('.panel h2').textContent`));
    await shot('game');
  });

  await step('one finger', async () => {
    await size(390, 844, true);
    await open('/en/crystals/');
    const pick = async () => { await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 150, y: 300 }] }); await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(900); return ev('location.hash'); };
    const a = await pick();
    check('a tap answers at peek with class, rock and rule', await seen('.sheet .head .rule'), await ev(`document.querySelector('.sheet').innerText.split('\\n').slice(0, 3).join(' | ')`));
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 200, y: 400 }] });
    for (let i = 1; i <= 10; i++) { await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 200, y: 400 - 12 * i }] }); await sleep(16); }
    await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await sleep(1200);
    const b = await pick();
    check('one finger moves the map, the page does not scroll', a !== b && (await ev('scrollY')) === 0, `${a} then ${b}`);
  });

  await step('privacy and weight', async () => {
    await size(412, 915, true);
    requests.length = 0;
    await open('/en/crystals/');
    await sleep(1500);
    const host = new URL(base).host;
    const outside = requests.filter((u) => /^https?:/.test(u) && new URL(u).host !== host);
    check('no request to another host', !outside.length, outside.slice(0, 3).join(' '));
    check('no globe code or data', !requests.some((u) => /globe|three/i.test(u)));
    check('nothing stored', await ev(`document.cookie === '' && localStorage.length === 0 && sessionStorage.length === 0`));
  });

  await step('without JavaScript', async () => {
    await send('Emulation.setScriptExecutionDisabled', { value: true });
    await send('Page.navigate', { url: `${base}/de/crystals/` });
    await sleep(1500);
    const { root: doc } = await send('DOM.getDocument', { depth: 0 });
    const count = async (sel) => (await send('DOM.querySelectorAll', { nodeId: doc.nodeId, selector: sel })).nodeIds.length;
    check('24 finds with source and rule', (await count('#finds li')) === finds.length && (await count('#finds li dd a')) >= finds.length);
    check('rules text in the page', (await count('.rules')) === 1);
    await shot('no-js');
    await send('Emulation.setScriptExecutionDisabled', { value: false });
  });

  const real = [...new Set(problems)].filter((p) => !/GPU stall|ReadPixels/.test(p));
  check('no script errors or warnings', !real.length, real.slice(0, 4).join(' | '));
} finally {
  try { await send('Browser.close'); } catch { /* it is gone already */ }
  await sleep(300);
  chrome.kill();
}
console.log(failed ? `${failed} checks failed` : 'all checks passed');
process.exitCode = failed ? 1 : 0;
