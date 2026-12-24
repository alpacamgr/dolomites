/** Wiring for the dev page src/pages/en/dev/globe.astro. */
import { createGlobeEngine } from '../index';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const params = new URLSearchParams(location.search);
const num = (k: string, d: number) => Number(params.get(k) ?? d);
const stage = $('globe-stage');
const strings = JSON.parse(stage.dataset.strings!)[params.get('lang') ?? 'en'];
const time = $<HTMLInputElement>('time');

const engine = createGlobeEngine({ debug: true, strings, size: (params.get('size') as '2k' | '3k6' | null) ?? undefined });
const [top, right, bottom, left] = (params.get('pad') ?? '0,0,0,0').split(',').map(Number);
if (params.get('ui') === '0') $('globe-panel').hidden = true;

function show(ma: number) {
  time.value = String(ma);
  $('age').textContent = `${ma.toFixed(2)} Ma`;
  engine.setTime('ma', ma);
}

await engine.mount(stage);
void engine.setState({
  view: 'globe',
  time: { unit: 'ma', value: num('t', 240) },
  camera: { globe: { lat: num('lat', 20), lon: num('lon', 25), distance: num('dist', 2.6) } },
  layers: [{ id: 'scotese-wright-2018-model', label: 'modeled', source_ref: 'scotese-2018', style: params.get('bounds') === '0' ? '' : 'boundaries' }],
  padding: { top, right, bottom, left },
});
show(num('t', 240));
time.addEventListener('input', () => show(Number(time.value)));
engine.onStatus((s) => { $('info').textContent = s.loading ? 'loading' : ''; });

let playing = false;
$('play').addEventListener('click', () => {
  playing = !playing;
  let last = performance.now();
  const step = (now: number) => {
    if (!playing) return;
    show(Math.max(0, Number(time.value) - ((now - last) / 1000) * 10));
    last = now;
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
});

if (params.get('toy') === '1') {
  $('globe-toy').hidden = false;
  (window as unknown as { __toy: unknown }).__toy = { engine, strings };
  window.dispatchEvent(new Event('globe-dev'));
}
