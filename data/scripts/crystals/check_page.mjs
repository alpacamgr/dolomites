/**
 * Opens the crystal finder in its own headless Chrome and checks what a reader gets:
 *   node data/scripts/crystals/check_page.mjs --url http://localhost:4346 --port 9346 [--out <folder for pictures of failures>]
 * Every place in three languages with all its rules, reasons, marks and sources; kinds, switch and search; a pressed spot; the
 * way back; what stays on screen; keyboard; one finger and flights that can be stopped; tap sizes; blocked files and a lost 3D
 * context; no JavaScript; what the page loads or stores. Exits with 1 when something fails.
 */
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { args, launch, sleep } from '../../../tools/qa/chrome.mjs';

const base = (args.url ?? 'http://localhost:4346').replace(/\/+$/, '');
const root = new URL('../../../', import.meta.url);
const json = (p) => JSON.parse(readFileSync(new URL(p, root), 'utf8'));
const data = (f) => json(`app/public/data/crystals/${f}`);
const finder = data('finder.json'), finds = data('documented.json'), places = data('places.geojson').features.map((f) => f.properties);
const LANGS = ['en', 'de', 'it'];
const ui = Object.fromEntries(LANGS.map((l) => [l, json(`content/ui/crystals/${l}.json`)]));
/** ADR 0010, point 6 */
const STRICT = ['monument', 'biotope', 'park', 'seiser-alm', 'permit', 'trentino', 'veneto'];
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
      const card = await ev(`({ text: document.querySelector('.panel').textContent, links: [...document.querySelectorAll('.find a')].map((a) => a.href), law: [...document.querySelectorAll('.law div p')].map((x) => x.firstChild.data), marks: document.querySelectorAll('.dots').length })`);
      const want = [
        ...Object.keys(p.law.shares).map((k) => finder.law[k][lang]), ui[lang].rules.danger_title, ui[lang].place.paths,
        ...p.reasons.map((r) => (finder.kinds.find((k) => k.id === p.best).reasons?.[r.code] ?? finder.reasons[r.code])[lang].split('{')[0].trim()), ...p.finds.map((f) => finds.find((x) => x.id === f).statement[lang]),
      ];
      const missing = want.filter((x) => !plain(card.text).includes(plain(x)));
      const sources = p.finds.filter((f) => !card.links.includes(new URL(finds.find((x) => x.id === f).source_url).href));
      if (missing.length || sources.length || card.marks !== 2 * Object.keys(p.kinds).length) wrong.push(`${id}: ${missing[0] ?? sources[0] ?? `${card.marks} marks`}`);
      if (card.law.join() !== STRICT.filter((k) => k in p.law.shares).map((k) => finder.law[k][lang]).join()) wrong.push(`${id}: the strictest rule is not first`);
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
    check(`${lang} ${f.id}: a known site, its find, rule, nearest place`, [finder.law.monument[lang], ui[lang].spot.title.site, f.statement[lang], ui[lang].place.paths, place.names[lang]].every((x) => text.includes(x)) && !text.includes(ui[lang].spot.text[0]) && !/\{|undefined|NaN/.test(text));
  }
  // one square of every sort: good, weak or no ground, bare, covered or in shadow, flat or steep, in a monument or not
  const { cols, rows, laws, reason_bits: bits, corners: [nw, ne, se, sw] } = finder.grid, n = cols * rows;
  const planes = gunzipSync(readFileSync(new URL('app/public/data/crystals/finder.bin', root))), rock = gunzipSync(readFileSync(new URL('app/public/data/crystals/grid.bin', root)));
  const sorts = new Map();
  for (let i = 0; i < n; i++) {
    const c = i % cols, r = (i - c) / cols;
    if (!rock[i] || c < 20 || r < 20 || c > cols - 20 || r > rows - 20) continue;
    const has = (b) => ((planes[n + i] >> bits.indexOf(b)) & 1) === 1;
    const kinds = planes[i], level = Math.max(kinds & 3, (kinds >> 2) & 3, (kinds >> 4) & 3, kinds >> 6, planes[5 * n + i] & 3);
    const x = { level, bare: !has('photo_blind') && planes[2 * n + i] >= 10, blind: has('photo_blind'), falls: ['over_30_deg', 'step', 'blocks'].some(has), monument: laws[planes[4 * n + i]] === 'monument' };
    const key = Object.values(x).join();
    if (sorts.has(key)) continue;
    const [u, v] = [(c + 0.5) / cols, (r + 0.5) / rows];
    sorts.set(key, { ...x, at: [1, 0].map((k) => (nw[k] * (1 - u) * (1 - v) + ne[k] * u * (1 - v) + se[k] * u * v + sw[k] * (1 - u) * v).toFixed(5)) });
  }
  for (const lang of LANGS) {
    const s = ui[lang].spot, start = (x) => x.split('{')[0], end = (x) => x.split('}').at(-1);
    await open(`/${lang}/crystals/`);
    const wrong = [];
    for (const [key, x] of sorts) {
      await ev(`location.hash = 'p=${x.at}'`);
      await until(`location.hash === '#p=${x.at}' && document.querySelector('.panel .law')`, 5000);
      const text = plain(await ev(`document.querySelector('.panel').textContent`)), title = await ev(`document.querySelector('.panel h2').textContent`);
      // the corner of a square can answer for its neighbour: judge the card by what it says itself
      const surface = text.includes(end(s.text[2])), covered = text.includes(s.covered) || text.includes(s.blind), danger = text.includes(ui[lang].rules.danger_title);
      if (surface && covered) wrong.push(`${key}: at the surface and covered`);
      if (surface !== (x.level === 2 && x.bare)) wrong.push(`${key}: at the surface ${surface}`);
      if (danger !== (x.falls || (x.level === 2 && !x.bare)) || (text.includes(end(s.text.steep)) && !danger)) wrong.push(`${key}: steep ${danger}`);
      if (title !== s.title[x.level] && !(x.monument && title === s.title.site)) wrong.push(`${key}: ${title}`);
      if (text.includes(finder.law.monument[lang]) !== x.monument) wrong.push(`${key}: monument`);
      await ev(`history.back()`);
      await until(`document.querySelector('.panel h1')`, 5000);
    }
    check(`${lang}: ${sorts.size} sorts of ground: "at the surface" only on bare ground, "steep" only where it is`, !wrong.length, wrong.slice(0, 4).join(' | '));
  }
  await open('/en/crystals/#p=46.40,11.40', `document.querySelector('.panel h2')`);
  await until(`document.querySelector('.panel h2').textContent === ${JSON.stringify(ui.en.spot.outside)}`, 8000);
  check('a spot outside the map says so', true);
});

await step('back', async () => {
  const LIST = `!!document.querySelector('.honest')`;
  const inList = () => ev(`({ rows: document.querySelectorAll('.row').length, top: document.querySelector('.panel, .sheet .content').scrollTop, row: document.activeElement.dataset?.id ?? null, url: location.pathname + location.hash })`);
  const press = (sel) => ev(`document.querySelector(${JSON.stringify(sel)}).click()`);
  for (const [w, h, touch] of [[1440, 900], [390, 844, true]]) {
    await size(w, h, touch);
    await b.goto(`${base}/en/`); // the page before this one
    await until(`document.readyState === 'complete'`);
    await b.goto(`${base}/en/crystals/`);
    await until(`document.querySelector('.map.ready')`);
    const id = finder.ranking.all[19], CARD = (x) => `location.hash === '#place=${x}' && document.querySelector('.law')`;
    await ev(`document.querySelector('.all').focus()`);
    await b.key('Enter');
    check(`${w}: "All places" moves the keyboard to row 11`, (await until(`document.querySelectorAll('.row').length === ${places.length}`, 3000), (await inList()).row === finder.ranking.all[10]));
    await ev(`document.querySelector('.row[data-id="${id}"]').scrollIntoView({ block: 'center' })`);
    await sleep(200);
    const was = await inList();
    const same = (x) => x.rows === was.rows && Math.abs(x.top - was.top) <= 1 && was.top > 200;
    for (const [how, close] of [['the way back on the page', () => press(touch ? '.sheet .close' : '.back')], ['the browser\'s Back', () => ev('history.back()')], ['Escape', () => b.key('Escape')]]) {
      await ev(`document.querySelector('.row[data-id="${id}"]').focus({ preventScroll: true })`);
      await b.key('Enter');
      await until(CARD(id), 5000);
      await sleep(300);
      await close();
      await until(LIST, 3000);
      await sleep(300);
      const now = await inList();
      check(`${w}: ${how} keeps length, scroll and row of the list`, same(now) && now.row === id && now.url === '/en/crystals/', JSON.stringify([was, now]));
    }
    await ev(`document.querySelector('.about').scrollIntoView({ block: 'nearest' })`);
    const low = await inList();
    await press('.about');
    await until(`!document.querySelector('.chips')`, 3000);
    await sleep(400); // on a phone the sheet is now at its full height
    await press(touch ? '.sheet .close' : '.back');
    await until(LIST, 3000);
    await sleep(600);
    const again = await inList();
    check(`${w}: "About this map" and back keeps length and scroll`, again.rows === low.rows && Math.abs(again.top - low.top) <= 1, `${low.top} then ${again.top}`);
    await ev(`document.querySelector('.row[data-id="${id}"]').click()`);
    await until(CARD(id), 5000);
    await ev('history.back()');
    await until(LIST, 3000);
    await ev('history.forward()');
    await until(CARD(id), 5000);
    check(`${w}: Forward opens the card again`, true);
    await press('.step:last-child');
    await until(`!location.hash.endsWith('${id}')`, 3000);
    await press('.look button');
    await until(`document.querySelector('.danger')`, 3000);
    await ev('history.back()');
    await until(`!document.querySelector('.danger') && document.querySelector('.law')`, 3000);
    check(`${w}: Back closes the rules, the card stays`, (await ev('location.hash')).startsWith('#place='));
    if (touch) { await press('.leave'); await until(LIST, 3000); check(`${w}: the arrow at the top left leads back to the list`, (await ev('location.pathname')) === '/en/crystals/'); }
    else { await ev('history.back()'); await until(LIST, 3000); }
    await ev('history.back()');
    await until(`location.pathname === '/en/'`, 8000);
    check(`${w}: from the list, Back leaves the page`, true);

    await b.goto(`${base}/en/crystals/#place=${id}`);
    await until(`document.querySelector('.map.ready') && document.querySelector('.law')`);
    await press(touch ? '.sheet .close' : '.back');
    await until(LIST, 3000);
    check(`${w}: a link to a card: its way back shows the list`, (await inList()).url === '/en/crystals/');
    await press('.row');
    await until(CARD(finder.ranking.all[0]), 5000);
    await b.send('Page.reload');
    await sleep(500);
    await until(`document.querySelector('.map.ready') && ${CARD(finder.ranking.all[0])}`);
    await press(touch ? '.sheet .close' : '.back');
    await until(LIST, 3000);
    check(`${w}: the same after a reload`, (await inList()).url === '/en/crystals/');
    await press('.row');
    await until(CARD(finder.ranking.all[0]), 5000);
    await ev(`document.querySelector('.site-header a[lang=de], .languages a[lang=de]')?.click() ?? (location.href = '/de/crystals/' + location.hash)`);
    await until(`document.documentElement.lang === 'de' && document.querySelector('.law')`, 20000);
    check(`${w}: another language keeps the card`, (await ev(`document.body.textContent`)).includes(places[0].names.de) && (await ev('location.hash')) === `#place=${places[0].id}`);
    await until(`document.querySelector('.map.ready')`);
    await press(touch ? '.sheet .close' : '.back');
    await until(LIST, 3000);
    check(`${w}: and closes there too`, (await inList()).url === '/de/crystals/');
    await ev('history.back()');
    await until(`document.documentElement.lang === 'en' && document.querySelector('.law')`, 20000);
    await ev('history.back()');
    await until(LIST, 8000);
    check(`${w}: Back returns to the card in the first language, then to its list`, (await inList()).url === '/en/crystals/');
  }
  await ev('sessionStorage.clear()'); // the story notes how its 3D start went; "nothing stored" is about this page
});

await step('faults', async () => {
  await size(1440, 900);
  await b.block(['*/places.geojson']);
  await open('/en/crystals/', `document.querySelector('.status .btn-primary')`);
  check('a file that did not load: the connection is named, with a reload', (await ev(`document.querySelector('.status').textContent`)).includes(ui.en.offline) && (await ev(`!!document.querySelector('.status [data-list-open]')`)));
  await b.block(['*/finder.bin']);
  await open('/en/crystals/', `document.querySelector('.key button')`);
  check('no colours: the key says so instead of explaining them', (await ev(`document.querySelector('.key').textContent`)).includes(ui.en.ground_failed));
  await b.block([]);
  check('nothing lies over the middle of "try again"', await ev(`(() => { const b = document.querySelector('.key button'), r = b.getBoundingClientRect(); return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === b; })()`));
  await ev(`document.querySelector('.key button').click()`);
  await until(`document.querySelector('.key .good')`, 8000);
  check('and one press loads them', true);
  b.errors.length = 0; // the blocked files
  await ev(`document.querySelector('.map canvas').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext()`);
  await until(`document.querySelector('.status .btn-primary')`, 5000);
  check('a lost context: message on the dusk, no names or numbers left over', await ev(`!document.querySelector('.crystal-mark') && !document.querySelector('.map.ready')`));
  await ev(`document.querySelector('.row').click()`);
  await until(`document.querySelector('.law')`, 5000);
  await ev(`document.querySelector('.back').click()`);
  await until(`document.querySelector('.chips')`, 5000);
  await ev(`document.querySelector('.chips [value="pyrite"]').click()`);
  await sleep(600);
  check('list and cards still work, without an error', !b.errors.length, b.errors.slice(0, 2).join(' | '));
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
