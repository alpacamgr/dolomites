/**
 * Opens the crystal finder in its own headless Chrome and checks what a reader gets:
 *   node data/scripts/crystals/check_page.mjs --url http://localhost:4346 --port 9346 [--out <folder for pictures of failures>]
 * Every place in three languages with all its rules, reasons, marks and sources; kinds, switch and search; a pressed spot; what
 * stays on screen; keyboard; one finger and flights that can be stopped; tap sizes; no JavaScript; what the page loads or
 * stores. Exits with 1 when something fails.
 */
import { readFileSync } from 'node:fs';
import { args, launch, sleep } from '../../../tools/qa/chrome.mjs';

const base = (args.url ?? 'http://localhost:4346').replace(/\/+$/, '');
const root = new URL('../../../', import.meta.url);
const json = (p) => JSON.parse(readFileSync(new URL(p, root), 'utf8'));
const data = (f) => json(`app/public/data/crystals/${f}`);
const finder = data('finder.json'), finds = data('documented.json'), places = data('places.geojson').features.map((f) => f.properties);
const LANGS = ['en', 'de', 'it'];
const ui = Object.fromEntries(LANGS.map((l) => [l, json(`content/ui/crystals/${l}.json`)]));
const only = args.only?.split(',');
/** a number and its unit stay on one line */
const plain = (s) => s.replaceAll('\u00a0', ' ');

const b = await launch({ width: 1440, height: 900 }, { port: Number(args.port ?? 9346) });
const { ev } = b;
const until = async (x, ms = 40000) => { if ((await b.until(x, ms)) === null) throw new Error(`waited in vain for ${x}`); };
const size = (width, height, touch = false) => b.setView({ width, height, touch });
const open = async (path, wait = `document.querySelector('.map.ready')`) => {
  await b.goto('about:blank');
  await b.goto(base + path);
  await until(wait);
};
/** every part of an element is on the screen and nothing lies over its middle */
const seen = (sel) => ev(`(() => { const e = [...document.querySelectorAll(${JSON.stringify(sel)})].find((x) => x.checkVisibility({ visibilityProperty: true })); if (!e) return false;
  const r = e.getBoundingClientRect(); const at = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
  return r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight + 1 && r.right <= innerWidth + 1 && !!at && (e.contains(at) || at.contains(e)); })()`);
const camera = () => ev(`document.querySelector('.compass').style.transform`);

let failed = 0;
const check = (name, ok, more = '') => { if (!ok) failed++; console.log(`${ok ? 'pass' : 'FAIL'}  ${name}${more ? `  (${more})` : ''}`); };
const step = async (name, fn) => {
  if (only && !only.includes(name)) return;
  try { await fn(); } catch (e) { check(name, false, e.message); if (args.out) await b.shot(`${args.out}/fail-${name.replace(/\W+/g, '-')}.jpg`); }
};

await step('places', async () => {
  await size(1440, 900);
  for (const lang of LANGS) {
    await open(`/${lang}/crystals/`);
    const panel = () => ev(`document.querySelector('.panel').textContent`);
    check(`${lang}: the list says that it is a ranking and no promise`, await seen('.honest'));
    await ev(`document.querySelector('.about').click()`);
    await sleep(100);
    const about = await panel();
    check(`${lang}: one press says how it ranks and what the two checks gave`, [finder.check.sentence[lang], finder.photo_check[lang], finder.rule[lang], ui[lang].about.interpreted].every((x) => about.includes(x)));
    await ev(`document.querySelector('.back').click()`);
    await ev(`document.querySelector('.look button').click()`);
    await sleep(100);
    const rules = await panel();
    check(`${lang}: one press opens the full rules and dangers`, [ui[lang].rules.text, finder.law.single[lang], finder.law.danger[lang]].every((x) => rules.includes(x)) && (await ev(`document.querySelectorAll('.panel li a').length`)) === 5);
    await ev(`document.querySelector('.back').click()`);
    await sleep(100);
    await ev(`document.querySelector('.more .all').click()`);
    const wrong = [];
    for (const [i, id] of finder.ranking.all.entries()) {
      const p = places.find((x) => x.id === id);
      await ev(i ? `document.querySelectorAll('.step')[1].click()` : `document.querySelector('.row').click()`);
      await until(`document.querySelector('.panel h2').textContent === ${JSON.stringify(p.names[lang])} && document.querySelector('.panel .why')`, 5000);
      const card = await ev(`({ text: document.querySelector('.panel').textContent, links: [...document.querySelectorAll('.find a')].map((a) => a.href), marks: document.querySelectorAll('.dots').length })`);
      const want = [
        ...Object.keys(p.law.shares).map((k) => finder.law[k][lang]), ui[lang].rules.danger_title, ui[lang].place.paths,
        ...p.reasons.map((r) => (finder.kinds.find((k) => k.id === p.best).reasons?.[r.code] ?? finder.reasons[r.code])[lang].split('{')[0].trim()), ...p.finds.map((f) => finds.find((x) => x.id === f).statement[lang]),
      ];
      const missing = want.filter((x) => !plain(card.text).includes(plain(x)));
      const sources = p.finds.filter((f) => !card.links.includes(new URL(finds.find((x) => x.id === f).source_url).href));
      if (missing.length || sources.length || card.marks !== 2 * Object.keys(p.kinds).length) wrong.push(`${id}: ${missing[0] ?? sources[0] ?? `${card.marks} marks`}`);
      if (/\{|undefined|NaN|\b(place|crystals)\.[a-z_]+\b/.test(card.text)) wrong.push(`${id}: a hole in the text`);
    }
    check(`${lang}: ${places.length} places, each with all rules, danger, reasons, marks, finds and sources`, !wrong.length, wrong.slice(0, 3).join(' | '));
  }
});

await step('choice', async () => {
  await size(1440, 900);
  await open('/en/crystals/');
  const names = (ids) => ids.map((id) => places.find((p) => p.id === id).names.en);
  const shown = () => ev(`(document.querySelector('.more .all')?.click(), new Promise((r) => setTimeout(() => r([...document.querySelectorAll('.row .title')].map((x) => x.textContent)), 60)))`);
  const marks = () => ev(`document.querySelectorAll('.crystal-mark').length`);
  for (const kind of ['all', ...finder.kinds.map((k) => k.id)]) {
    await ev(`document.querySelector('.chips [value="${kind}"]').click()`);
    const got = await shown();
    check(`kind "${kind}" re-orders list and map`, got.join() === names(finder.ranking[kind]).join() && (await marks()) === got.length, `${got.length} places`);
  }
  await ev(`document.querySelector('.heads input').click()`);
  check('pyrite outside protected areas: Ciampinoi only', (await shown()).join() === names(['ciampinoi']).join());
  await ev(`document.querySelector('.chips [value="cipit"]').click()`);
  check('no place outside for celestine: the page says so', (await shown()).length === 0 && (await ev(`document.querySelector('.count').textContent`)) === ui.en.places.none);
  await ev(`document.querySelector('.chips [value="all"]').click()`);
  check('only outside protected areas', (await shown()).join() === names(finder.ranking.outside).join());
  await ev(`document.querySelector('.heads input').click()`);
  const type = (q) => ev(`(() => { const i = document.querySelector('[type=search]'); i.value = ${JSON.stringify(q)}; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await ev(`document.querySelector('[aria-expanded]').click()`);
  await until(`document.querySelector('[type=search]') === document.activeElement`, 3000);
  await type('strent de bula');
  check('search finds a Ladin name without its accents', (await shown()).join() === 'Pufler Loch');
  await type('agate');
  check('search finds a mineral', (await shown()).includes('Dialer'));
  await type('urtijei');
  await ev(`document.querySelector('button.name').click()`);
  await until(`document.querySelector('.panel .law') && location.hash.startsWith('#p=')`, 5000);
  check('search takes the reader to a town', true, await ev('location.hash'));
});

await step('pyrite', async () => {
  const pyrite = finder.kinds.find((k) => k.id === 'pyrite');
  const want = (l) => [...pyrite.answer[l], ...pyrite.elsewhere.flatMap((e) => [e.name[l], e.found[l], e.allowed[l], `${e.km} km`, e.source]), ui[l].elsewhere.title, ui[l].elsewhere.note];
  const words = {
    en: ['pyrite', "fool's gold", 'fool’s gold', 'fools gold', 'gold cube', 'golden cubes', 'Gold'],
    de: ['Pyrit', 'Katzengold', 'Narrengold', 'Goldwürfel', 'goldene Würfel', 'Gold'],
    it: ['pirite', 'oro degli stolti', 'cubi dorati', "cubo d'oro", 'oro'],
  };
  const type = async (q) => { await ev(`(() => { const i = document.querySelector('[type=search]'); i.value = ${JSON.stringify(q)}; i.dispatchEvent(new Event('input', { bubbles: true })); })()`); await sleep(80); };
  const titles = () => ev(`[...document.querySelectorAll('.row .title')].map((x) => x.textContent).join('|')`);
  for (const [w, h, touch] of [[1440, 900], [390, 844, true]]) {
    await size(w, h, touch);
    for (const l of LANGS) {
      await open(`/${l}/crystals/`);
      const both = finder.ranking.pyrite.map((id) => places.find((p) => p.id === id).names[l]).join('|');
      const wrong = [];
      await ev(`document.querySelector('[aria-expanded]').click()`);
      await until(`document.querySelector('[type=search]')`, 3000);
      for (const q of words[l]) {
        await ev(`document.querySelector('.chips [value="zeolite"]').click()`); // the search must also leave another kind
        await type(q);
        const text = await ev(`document.querySelector('.lead')?.textContent ?? ''`);
        if (!text.includes(pyrite.answer[l][1]) || !(await titles()).includes(both)) wrong.push(q);
        await type('');
      }
      check(`${l} ${w}: the search understands ${words[l].length} words for it`, !wrong.length, wrong.join(', '));
      await ev(`document.querySelector('[aria-expanded], .sheet .close').click()`);
      await sleep(300);
      await ev(`document.querySelector('.chips [value="pyrite"]').click()`);
      await sleep(100);
      check(`${l} ${w}: the honest answer is on screen at once`, await seen('.lead'));
      const text = await ev(`document.querySelector('.panel, .sheet .content').textContent`);
      check(`${l} ${w}: the two places, then cubes elsewhere with distance, source and rule`, want(l).every((x) => text.includes(x)) && (await titles()) === both, want(l).find((x) => !text.includes(x)) ?? '');
      await sleep(4200);
      const marks = await ev(`[...document.querySelectorAll('.crystal-mark')].map((e) => { const r = e.getBoundingClientRect(), x = r.x + 22, y = r.y + 22; return !!document.elementFromPoint(x, y)?.closest('.crystal-mark'); })`);
      check(`${l} ${w}: both numbers can be seen on the map`, marks.length === 2 && marks.every(Boolean), marks.join());
    }
  }
});

await step('spot', async () => {
  await size(1440, 900);
  for (const lang of LANGS) for (const f of finds.filter((x) => x.display === 'ring')) {
    await open(`/${lang}/crystals/#p=${f.lat},${f.lon}`, `document.querySelector('.panel .law')`);
    const text = await ev(`document.querySelector('.panel').textContent`);
    const place = places.find((p) => p.id === f.places[0]);
    check(`${lang} ${f.id}: rule, danger, nearest place`, [finder.law.monument[lang], ui[lang].rules.danger_title, place.names[lang]].every((x) => text.includes(x)) && !/\{|undefined|NaN/.test(text));
  }
  await open('/en/crystals/#p=46.40,11.40', `document.querySelector('.panel h2')`);
  await until(`document.querySelector('.panel h2').textContent === ${JSON.stringify(ui.en.spot.outside)}`, 8000);
  check('a spot outside the map says so', true);
});

await step('on screen', async () => {
  for (const [w, h, touch] of [[360, 740, true], [1440, 900], [390, 844, true], [1280, 720], [844, 390, true]]) {
    await size(w, h, touch);
    await open('/de/crystals/#place=cepei', `document.querySelector('.map.ready') && document.querySelector('.law')`);
    await sleep(500);
    await ev(`document.querySelector('.foot').style.pointerEvents = 'auto'`); // so that what lies over a line can be found
    check(`${w}x${h}: "look, don't take", the key, the credit and the law of the open place`, (await seen('.explorer .look')) && (await seen('.look button')) && (await seen('.key')) && (await seen('.credit')) && (await seen('.law p')));
    if (touch) await ev(`document.querySelector('.sheet .close').click()`);
    else await ev(`document.querySelector('.back').click()`);
    await sleep(500);
    check(`${w}x${h}: the list says it is no promise`, await seen('.honest'));
  }
});

await step('layout', async () => {
  for (const [w, h, touch] of [[360, 740, true], [430, 932, true], [820, 1180, true], [844, 390, true], [1280, 720], [1920, 1080]]) {
    await size(w, h, touch);
    for (const lang of LANGS) for (const hash of ['', '#place=palacia-south']) {
      await open(`/${lang}/crystals/${hash}`, `document.querySelector('.map.ready') && document.querySelector('${hash ? '.why' : '.row'}')`);
      await sleep(200);
      const r = await ev(`({ over: document.documentElement.scrollWidth - innerWidth,
        wide: [...document.querySelectorAll('.panel, .sheet .content, .note, .foot p, .bar h2')].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.className),
        small: [...document.querySelectorAll('button, .bar a, .site-header a, .chips label, .heads label, summary, [type=search]')].filter((e) => e.checkVisibility({ visibilityProperty: true }) && !e.closest('[inert]') && !e.matches('.skip, .scrim')).map((e) => [e, e.getBoundingClientRect()]).filter(([, b]) => b.width > 0 && (b.width < 43.5 || b.height < 43.5)).map(([e, b]) => (e.getAttribute('aria-label') ?? e.textContent).trim().slice(0, 30) + ' ' + Math.round(b.width) + 'x' + Math.round(b.height)),
        tiny: [...document.querySelectorAll('.explorer *, .sheet *')].filter((e) => !e.closest('.dot') && e.checkVisibility({ visibilityProperty: true }) && [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim()) && parseFloat(getComputedStyle(e).fontSize) < 13).length,
        chips: [...document.querySelectorAll('.chips span')].filter((s) => { const q = document.createRange(); q.selectNodeContents(s); const a = q.getBoundingClientRect(), b = s.closest('.explorer, .sheet').getBoundingClientRect(); return q.getClientRects().length > 1 || a.left < b.left || a.right > b.right; }).map((s) => s.textContent),
        cls: +__qa.cls.toFixed(3) })`);
      check(`${lang} ${w}x${h} ${hash || 'list'}: nothing too wide, chip names whole, targets 44 px, text 13 px, no jump`, r.over <= 0 && !r.wide.length && !r.chips.length && !r.small.length && !r.tiny && r.cls < 0.02, JSON.stringify(r));
    }
  }
});

await step('keyboard', async () => {
  await size(1440, 900);
  await open('/en/crystals/');
  await b.key('Tab');
  check('first stop is the text version', await ev(`document.activeElement.matches('[data-list-open]')`));
  await b.key('Enter');
  check('it opens from the keyboard', await ev(`document.documentElement.classList.contains('list-open') && document.activeElement.id === 'text-title'`));
  await b.key('Escape');
  const tabTo = async (what, max = 60) => { for (let i = 1; i <= max; i++) { await b.key('Tab'); if (await ev(`!!document.activeElement.matches(${JSON.stringify(what)})`)) return i; } return null; };
  check('map can be reached with Tab', (await tabTo('canvas')) !== null);
  check('centre cross shows', await ev(`getComputedStyle(document.querySelector('.cross')).display !== 'none'`));
  await b.key('Enter');
  await until(`document.querySelector('.panel .law')`, 8000);
  const first = await ev('location.hash');
  check('the answer takes the focus', await ev(`document.activeElement.matches('.panel')`));
  await ev(`document.querySelector('canvas').focus()`);
  await b.key('ArrowRight'); await sleep(900); await b.key('Enter'); await sleep(500);
  check('Enter asks, arrows move', first.startsWith('#p=') && (await ev('location.hash')) !== first, `${first} then ${await ev('location.hash')}`);
  await b.key('Escape');
  check('Escape goes back to the list', await ev(`!!document.querySelector('.panel h1')`));
  await tabTo('.chips input');
  await b.key('ArrowRight');
  check('arrow keys change the kind', (await ev(`document.querySelector('.chips :checked').value`)) === finder.kinds[0].id);
  check('a place can be reached with Tab', (await tabTo('.row')) !== null);
  await b.key('Enter');
  await until(`document.querySelector('.panel .law')`, 5000);
  check('and opens with Enter, focus at its top', await ev(`document.activeElement.matches('.panel') && document.activeElement.scrollTop === 0`));
  const nameless = await ev(`[...document.querySelectorAll('button, a, input, [role=img]')].filter((e) => e.checkVisibility() && !e.closest('[aria-hidden=true]') && !(e.getAttribute('aria-label') ?? (e.closest('label') ?? e).textContent).trim()).length`);
  check('everything to press has a name', nameless === 0);
});

await step('fingers and flights', async () => {
  await size(390, 844, true);
  await open('/en/crystals/');
  const tap = async () => { await b.tap(60, 250); await sleep(1500); return ev('location.hash'); };
  const a = await tap();
  check('a tap answers with rule and rock', (await seen('.sheet .law p')) && a.startsWith('#'), a);
  await b.swipe([200, 280], [230, 340], 200);
  await sleep(1200);
  const second = await tap();
  check('one finger moves the map, the page does not scroll', second && a !== second && (await ev('scrollY')) === 0, `${a} then ${second}`);
  await ev(`document.querySelector('.sheet .close').click()`);
  check('the cross of a card brings the list back', await ev(`new Promise((r) => setTimeout(() => r(!!document.querySelector('.sheet.half .row')), 100))`));
  await sleep(2600);
  const rest = await camera();
  await ev(`document.querySelectorAll('.row')[1].click()`);
  await sleep(900);
  await b.touch('touchStart', [[200, 300]]);
  await b.touch('touchMove', [[190, 300]]);
  await sleep(100);
  const held = await camera();
  await sleep(700);
  check('a finger stops the flight', held !== rest && held === (await camera()), `${rest} to ${held}`);
  await b.touch('touchEnd', []);
  for (let i = 0; i < 2; i++) { await ev(`document.querySelector('.sheet .close').click()`); await sleep(400); }
  check('the cross of the list shows the whole map', await ev(`!!document.querySelector('.sheet.closed')`));
  await ev(`document.querySelector('.reopen').click()`);
  await sleep(400);
  check('a closed sheet comes back with one press', await seen('.sheet .row'));
});

await step('privacy and weight', async () => {
  await size(412, 915, true);
  b.requests.clear();
  await open('/en/crystals/');
  await sleep(1500);
  const urls = [...b.requests.values()].map((r) => r.url);
  const outside = urls.filter((u) => /^https?:/.test(u) && new URL(u).host !== new URL(base).host);
  check('no request to another host', !outside.length, outside.slice(0, 3).join(' '));
  check('no globe code or data', !urls.some((u) => /globe|three/i.test(u)));
  check('nothing stored', await ev(`document.cookie === '' && localStorage.length === 0 && sessionStorage.length === 0`));
});

await step('without JavaScript', async () => {
  await b.send('Emulation.setScriptExecutionDisabled', { value: true });
  await b.goto(`${base}/de/crystals/`);
  await sleep(1500);
  const { root: doc } = await b.send('DOM.getDocument', { depth: 0 });
  const count = async (sel) => (await b.send('DOM.querySelectorAll', { nodeId: doc.nodeId, selector: sel })).nodeIds.length;
  const { outerHTML: html } = await b.send('DOM.getOuterHTML', { nodeId: doc.nodeId });
  check('every place and find is there as text, with source and rules', (await count('#as-text .rule')) === places.length && finds.every((f) => html.includes(`href="${f.source_url.replaceAll('&', '&amp;')}"`)) && html.includes(finder.law.danger.de));
  await b.send('Emulation.setScriptExecutionDisabled', { value: false });
});

const real = [...new Set(b.errors)];
check('no script errors', !real.length, real.slice(0, 4).join(' | '));
await b.close();
console.log(failed ? `${failed} checks failed` : 'all checks passed');
process.exitCode = failed ? 1 : 0;
