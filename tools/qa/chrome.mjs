/**
 * Headless Chrome over the DevTools protocol, for the QA scripts in this folder. No dependencies
 * (Node 22 or newer).
 *
 * The browser is this script's own child process with its own profile folder, and close() stops only
 * that child. Never clear a stuck run by image name (`taskkill /IM chrome.exe`, `Stop-Process -Name`):
 * that also closes the browser a person is using. Use another --port instead, or stop the one PID
 * whose command line contains the profile folder.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const args = Object.fromEntries(process.argv.slice(2).reduce((a, x, i, all) => {
  if (x.startsWith('--')) a.push([x.slice(2), all[i + 1] === undefined || all[i + 1].startsWith('--') ? 'true' : all[i + 1]]);
  return a;
}, []));
export const quantile = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : 0; };

const FAST_4G = { offline: false, latency: 165, downloadThroughput: (9e6 * 0.9) / 8, uploadThroughput: (1.5e6 * 0.9) / 8 };
export const PROFILES = {
  desktop: { width: 1440, height: 900, dpr: 1 },
  hidpi: { width: 1440, height: 900, dpr: 2 },
  phone: { width: 412, height: 915, dpr: 2.625, touch: true, cpu: 4, net: FAST_4G },
};

/** Runs in the page before its own scripts: collects paints, shifts, long tasks, interactions, frames. */
const OBSERVE = `(() => {
  const P = window.__qa = { lcp: 0, cls: 0, shifts: [], long: [], events: [], slow: [], frames: [], on: false };
  const watch = (type, cb, o = {}) => { try { new PerformanceObserver((l) => l.getEntries().forEach(cb)).observe({ type, buffered: true, ...o }); } catch {} };
  watch('largest-contentful-paint', (e) => { P.lcp = Math.round(e.startTime); });
  watch('layout-shift', (e) => { if (e.hadRecentInput) return; P.cls += e.value;
    if (e.value > 0.001) P.shifts.push([Math.round(e.startTime), +e.value.toFixed(4), ...(e.sources || []).slice(0, 2).map((s) => s.node?.className || s.node?.nodeName)]); });
  watch('longtask', (e) => P.long.push([Math.round(e.startTime), Math.round(e.duration)]));
  // frames over 50 ms with the scripts that took the time
  watch('long-animation-frame', (e) => P.slow.push([Math.round(e.startTime), Math.round(e.duration),
    (e.scripts || []).filter((s) => s.duration > 8).map((s) => Math.round(s.duration) + ' ms ' + (s.sourceFunctionName || s.invoker || '?') + ' ' + s.sourceURL.split('/').pop()).join('; ') || 'no script: style, paint or GPU']));
  watch('event', (e) => { if (e.interactionId) P.events.push([e.name, Math.round(e.duration)]); }, { durationThreshold: 16 });
  const tick = (t) => { if (!P.on) return; P.frames.push(t); requestAnimationFrame(tick); };
  P.start = () => { P.frames = []; P.on = true; requestAnimationFrame(tick); };
  P.stop = () => { P.on = false; return P.frames; };
})();`;

/**
 * The page's story controller, there with ?debug=1: __s its state, __n how many there were, __e the
 * mounted engines. Hooked at the moment the page sets it, so that no engine is missed.
 */
const WATCH_STORY = `(() => {
  let story;
  Object.defineProperty(window, '__story', { get: () => story, set(v) {
    story = v;
    window.__n = 0;
    window.__e = {};
    v.subscribe((s) => { window.__s = s; __n++; });
    for (const k of ['globe', 'terrain']) v.engines?.onEngine(k, (e) => { __e[k] = e; });
  } });
})();`;

/** Counts texture memory and draw calls of every WebGL context (4/3 for mipmaps; renderbuffers apart). */
const WATCH_GL = `(() => {
  const S = window.__gl = { ctx: [] };
  const BPP = { 0x8229: 1, 0x822B: 2, 0x8F95: 2, 0x8233: 2, 0x822D: 2, 0x8051: 3, 0x881A: 8, 0x8814: 16, 0x81A5: 2 };
  const get = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, a) {
    const gl = get.call(this, type, a);
    if (!gl || !/webgl/.test(type) || gl.__qa) return gl;
    gl.__qa = true;
    const c = { gl, canvas: this, tex: new Map(), rb: new Map(), draws: 0 };
    S.ctx.push(c);
    const bound = {}; let unit = 0, rb = null;
    const wrap = (n, fn) => { const o = gl[n]?.bind(gl); if (o) gl[n] = (...x) => { fn(...x); return o(...x); }; };
    const cur = (t) => bound[unit + ':' + (t >= 0x8515 && t <= 0x851A ? 0x8513 : t)];
    wrap('activeTexture', (u) => { unit = u; });
    wrap('bindTexture', (t, x) => { bound[unit + ':' + t] = x; });
    wrap('texImage2D', (...x) => { const t = cur(x[0]); if (!t || x[1] !== 0) return; const s = x.length < 9 ? x[5] : null;
      c.tex.set(t, { b: (s ? s.width * s.height : x[3] * x[4]) * (BPP[x[2]] ?? 4), m: false }); });
    wrap('texStorage2D', (t, l, f, w, h) => { const x = cur(t); if (x) c.tex.set(x, { b: w * h * (BPP[f] ?? 4), m: l > 1 }); });
    wrap('texStorage3D', (t, l, f, w, h, d) => { const x = cur(t); if (x) c.tex.set(x, { b: w * h * d * (BPP[f] ?? 4), m: l > 1 }); });
    wrap('generateMipmap', (t) => { const x = c.tex.get(cur(t)); if (x) x.m = true; });
    wrap('deleteTexture', (x) => c.tex.delete(x));
    wrap('bindRenderbuffer', (_, x) => { rb = x; });
    wrap('renderbufferStorage', (_, f, w, h) => { if (rb) c.rb.set(rb, w * h * 4); });
    wrap('renderbufferStorageMultisample', (_, s, f, w, h) => { if (rb) c.rb.set(rb, w * h * 4 * Math.max(1, s)); });
    wrap('deleteRenderbuffer', (x) => c.rb.delete(x));
    for (const n of ['drawArrays', 'drawElements', 'drawElementsInstanced', 'drawArraysInstanced', 'drawRangeElements']) wrap(n, () => { c.draws++; });
    return gl;
  };
  const sum = (m, f) => [...m.values()].reduce((s, v) => s + f(v), 0) / 1e6;
  S.report = () => S.ctx.map((c) => ({
    in: (c.canvas.closest('.globe, .terrain, [data-engine]')?.className ?? c.canvas.className) || 'canvas', lost: c.gl.isContextLost(), alive: c.canvas.isConnected,
    size: c.canvas.width + 'x' + c.canvas.height, texMB: c.gl.isContextLost() ? 0 : +sum(c.tex, (v) => v.b * (v.m ? 4 / 3 : 1)).toFixed(1), rbMB: +sum(c.rb, (v) => v).toFixed(1), draws: c.draws }));
  S.texMB = () => +S.report().reduce((s, c) => s + c.texMB, 0).toFixed(1);
  S.draws = () => S.ctx.reduce((s, c) => s + c.draws, 0);
})();`;

const chromePath = () => args.chrome ?? process.env.CHROME
  ?? ({ win32: 'C:/Program Files/Google/Chrome/Application/chrome.exe', darwin: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' }[process.platform] ?? 'google-chrome');

/**
 * @param {{ width: number, height: number, dpr?: number, touch?: boolean, cpu?: number, net?: object | null }} view
 * @param {{ port?: number, reducedMotion?: boolean, software?: boolean, flags?: string[] }} [opts]
 */
export async function launch(view, opts = {}) {
  const port = opts.port ?? Number(args.port ?? 9343);
  const root = args.profile ?? join(tmpdir(), 'dolomites-qa');
  mkdirSync(root, { recursive: true });
  const profile = mkdtempSync(join(root, `chrome-${port}-`));
  const proc = spawn(chromePath(), [
    '--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, `--window-size=${view.width},${view.height}`,
    '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', '--ignore-gpu-blocklist',
    ...(opts.software ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--enable-gpu-rasterization']), ...(opts.flags ?? []), 'about:blank',
  ], { stdio: 'ignore' });

  let url;
  for (let i = 0; i < 75 && !url; i++) {
    await sleep(200);
    try { url = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === 'page')?.webSocketDebuggerUrl; } catch { /* still starting */ }
  }
  if (!url) { proc.kill(); throw new Error(`Chrome did not open its debugging port ${port}`); }
  const ws = new WebSocket(url);
  await new Promise((r, no) => { ws.addEventListener('open', r, { once: true }); ws.addEventListener('error', no, { once: true }); });

  let id = 0;
  const pending = new Map();
  /** finished and running requests: { url, bytes, failed, status, start, end } */
  const requests = new Map();
  /** uncaught errors and console errors */
  const errors = [];
  /** protocol events a script wants to see: listeners[method] = (params) => … */
  const listeners = {};
  const send = (method, params = {}, sessionId) => new Promise((res, no) => {
    pending.set(++id, { res, no });
    ws.send(JSON.stringify({ id, method, params, sessionId }));
  });
  /** the page (undefined) and its workers */
  const targets = new Set();
  let blocked = [];
  const watchNetwork = async (sid) => {
    targets.add(sid);
    await send('Network.enable', {}, sid);
    if (blocked.length) await send('Network.setBlockedURLs', { urls: blocked }, sid).catch(() => {});
    if (view.net) await send('Network.emulateNetworkConditions', view.net, sid).catch(() => {});
  };
  ws.addEventListener('message', async ({ data }) => {
    const m = JSON.parse(data);
    if (m.id) { const p = pending.get(m.id); pending.delete(m.id); if (m.error) p.no(new Error(m.error.message)); else p.res(m.result); return; }
    const p = m.params;
    const r = requests.get((m.sessionId ?? '') + p?.requestId);
    listeners[m.method]?.(p);
    switch (m.method) {
      case 'Target.attachedToTarget': // workers load tiles and textures: count them too
        // the page never hears the end of a worker's own script
        for (const q of requests.values()) if (q.url === p.targetInfo.url && !q.end) q.end = q.start;
        try { await watchNetwork(p.sessionId); } catch { /* not a network target */ }
        await send('Runtime.runIfWaitingForDebugger', {}, p.sessionId).catch(() => {});
        break;
      case 'Target.detachedFromTarget': targets.delete(p.sessionId); break;
      case 'Network.requestWillBeSent':
        if (!/^(data|blob):/.test(p.request.url)) requests.set((m.sessionId ?? '') + p.requestId, { url: p.request.url, start: p.timestamp, bytes: 0 });
        break;
      case 'Network.responseReceived': if (r) r.status = p.response.status; break;
      case 'Network.dataReceived': if (r && !r.end) r.bytes += p.encodedDataLength; break;
      case 'Network.loadingFinished': if (r) { r.bytes = p.encodedDataLength; r.end = p.timestamp; } break;
      case 'Network.loadingFailed': if (r) { r.failed = p.canceled ? 'cancelled' : p.errorText; r.end = p.timestamp; } break;
      case 'Runtime.exceptionThrown': errors.push(p.exceptionDetails.exception?.description?.slice(0, 300) ?? p.exceptionDetails.text); break;
      case 'Runtime.consoleAPICalled': if (p.type === 'error') errors.push(p.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 300)); break;
    }
  });
  await send('Page.enable');
  await send('Runtime.enable');
  await watchNetwork();
  await send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true });

  /** Change the screen without a new browser. */
  const setView = async (v) => {
    await send('Emulation.setDeviceMetricsOverride', { width: v.width, height: v.height, deviceScaleFactor: v.dpr ?? 1, mobile: !!v.touch, screenWidth: v.width, screenHeight: v.height,
      screenOrientation: v.width > v.height ? { type: 'landscapePrimary', angle: 90 } : { type: 'portraitPrimary', angle: 0 } });
    await send('Emulation.setTouchEmulationEnabled', { enabled: !!v.touch, maxTouchPoints: v.touch ? 5 : 1 });
    if (v.touch) await send('Network.setUserAgentOverride', { userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36' });
  };
  await setView(view);
  if (view.cpu > 1) await send('Emulation.setCPUThrottlingRate', { rate: view.cpu });
  if (opts.reducedMotion) await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: OBSERVE + WATCH_STORY + WATCH_GL });

  /**
   * A fresh profile compiles Chrome's own drawing code for text, rounded boxes, shadows and moving layers the first
   * time it meets them, which takes 80 to 180 ms a piece. A browser in use did that long ago on other pages, so
   * draw an ordinary page once. Nothing of the site is loaded or cached by this.
   */
  const warmUp = async () => {
    const page = `<body style="margin:0;background:#223;color:#eee;font:18px serif"><style>@keyframes m{to{transform:translate(37.5px,21.3px);opacity:.4}}div{animation:m .6s infinite alternate}</style>
      ${['text-shadow:0 1px 4px #000', 'border:1px solid #888;border-radius:14px', 'background:rgba(18,21,28,.92);border-radius:99px', '-webkit-text-stroke:4px #111;paint-order:stroke fill',
        'background:linear-gradient(90deg,red,blue)', 'background:radial-gradient(circle,red,blue)', 'overflow:hidden;border-radius:50%;width:90px;height:90px;background:#c84', 'opacity:.5', 'box-shadow:0 2px 12px #000', 'font-size:56px', 'will-change:transform;font-size:13px', 'border:1.5px dashed #aaa']
        .map((s) => `<div style="display:inline-block;margin:12px;padding:9px;${s}">Abc 240 <svg width=20 height=20><path d="M3 3 L10 14 L17 4" stroke="#fa6" fill="none" stroke-width="2"/><circle cx=10 cy=10 r=4 fill="#5dc"/></svg></div>`).join('')}`;
    await send('Page.navigate', { url: 'data:text/html,' + encodeURIComponent(page) });
    await sleep(1500);
    requests.clear();
  };

  const ev = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  };
  /** Wait until the expression is true; resolves to the ms it took, or null after `ms`. */
  const until = async (expression, ms = 15000) => {
    const t0 = performance.now();
    while (performance.now() - t0 < ms) {
      if (await ev(`!!(${expression})`).catch(() => false)) return Math.round(performance.now() - t0);
      await sleep(50);
    }
    return null;
  };
  const everywhere = (method, params) => Promise.all([...targets].map((sid) => send(method, params, sid).catch(() => {})));
  const touch = (type, points) => send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], i) => ({ x, y, id: i })) });
  return {
    send, ev, until, setView, warmUp, requests, errors, listeners, pid: proc.pid,
    goto: (u) => send('Page.navigate', { url: u }),
    /** Requests of the page and its workers that match one of the patterns (`*` = anything) fail from now on; [] ends it. */
    block(urls) { blocked = urls; return everywhere('Network.setBlockedURLs', { urls }); },
    /** The network goes away, or comes back; the page gets its 'offline' and 'online' events. */
    offline: (offline) => everywhere('Network.emulateNetworkConditions', { offline, latency: 0, downloadThroughput: -1, uploadThroughput: -1 }),
    async shot(path, params = {}) {
      const { data } = await send('Page.captureScreenshot', { format: path.endsWith('.jpg') ? 'jpeg' : 'png', ...(path.endsWith('.jpg') ? { quality: 88 } : {}), ...params });
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, Buffer.from(data, 'base64'));
    },
    wheel: (x, y, dy) => send('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY: dy }),
    /** One finger from one point to another in `ms`. */
    async swipe([x0, y0], [x1, y1], ms = 180) {
      const n = Math.max(3, Math.round(ms / 16));
      await touch('touchStart', [[x0, y0]]);
      const t0 = performance.now();
      for (let i = 1; i <= n; i++) {
        await touch('touchMove', [[x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n]]);
        const wait = (ms * i) / n - (performance.now() - t0);
        if (wait > 1) await sleep(wait);
      }
      await touch('touchEnd', []);
    },
    touch,
    async tap(x, y) { await touch('touchStart', [[x, y]]); await sleep(40); await touch('touchEnd', []); },
    async click(x, y) {
      for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
    },
    async key(key, code = key) {
      const text = key === 'Enter' ? '\r' : undefined;
      const vk = { Enter: 13, Tab: 9, Escape: 27, ArrowUp: 38, ArrowDown: 40, ArrowLeft: 37, ArrowRight: 39 }[key];
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: vk, text });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk });
    },
    async close() {
      const gone = new Promise((r) => proc.once('exit', r));
      await Promise.race([send('Browser.close').catch(() => {}), sleep(1500)]);
      try { ws.close(); } catch { /* closed with the browser */ }
      await Promise.race([gone, sleep(1500)]);
      if (proc.exitCode === null) proc.kill(); // our own child, by PID
      await sleep(200);
      try { rmSync(profile, { recursive: true, force: true, maxRetries: 3 }); } catch { /* a file is still locked: it is a temporary folder */ }
    },
  };
}
