/**
 * Test bench for the terrain engine: a small stand-in for the story shell. Cards scroll over a full stage,
 * one loop eases the scroll position, and every frame hands the engine its camera and time (docs/04 section 6).
 * The beats cover every terrain chapter; their cameras are start values, not the story's content.
 */
import type { SceneState, TerrainCamera, ViewPadding } from '../../scene-api';
import type { TerrainEngine } from '../index';

export interface DevBeat extends Pick<SceneState, 'look' | 'highlight' | 'labels' | 'ageMap'> {
  id: string;
  text: string;
  camera: TerrainCamera;
  layers?: string[];
  ka?: number;
}

const cam = (lon: number, lat: number, zoom: number, pitch: number, bearing: number): TerrainCamera => ({ lon, lat, zoom, pitch, bearing });
const ICE = ['seguinot2018-alps-1km', 'glacimontis-lgm'];
const GLACIERS = ['rgi7-region11', 'reinthaler-paul-2025-lia'];

export const BEATS: DevBeat[] = [
  { id: 'opening', text: 'Dusk over Seceda and Langkofel.', look: 'dusk', camera: cam(11.745, 46.545, 11.3, 66, 170) },
  { id: 'reef-names', text: 'Names on.', look: 'dusk', camera: cam(11.7, 46.47, 10.6, 58, 20),
    labels: ['schlern', 'latemar', 'marmolada', 'rosengarten', 'langkofel', 'piz-boe', 'seceda', 'furchetta'] },
  { id: 'reef-rock', text: 'Reef rock lights up.', look: 'dusk', highlight: 'reefs', camera: cam(11.7, 46.45, 10.6, 55, 20),
    labels: ['schlern', 'latemar', 'marmolada', 'rosengarten', 'langkofel', 'piz-boe', 'seceda', 'furchetta'] },
  { id: 'schlern', text: 'Close to the Schlern.', look: 'dusk', highlight: 'reefs', camera: cam(11.63, 46.5, 11.3, 60, 120),
    labels: ['schlern', 'rosengarten', 'langkofel', 'marmolada', 'plattkofel', 'latemar', 'piz-boe', 'vajolettuerme'] },
  { id: 'lavas', text: 'Lavas light up.', look: 'dusk', highlight: 'volcanics', camera: cam(11.665, 46.53, 11.1, 58, 160),
    labels: ['langkofel', 'schlern', 'marmolada', 'rosengarten', 'puflatsch', 'latemar', 'raschoetz', 'seceda'] },
  { id: 'faults', text: 'Three great faults frame the block.', look: 'day', layers: ['diss-3-3-1'], camera: cam(11.65, 46.3, 9.2, 45, 15),
    labels: ['schlern', 'marmolada', 'latemar', 'langkofel', 'peitlerkofel', 'piz-boe', 'furchetta'] },
  { id: 'coastline', text: 'An old coastline on Monte Parei.', look: 'day', camera: cam(11.95, 46.58, 10.7, 60, 60),
    labels: ['monte-parei', 'sassongher', 'piz-boe', 'peitlerkofel', 'puezspitze', 'furchetta', 'pisciadu'] },
  { id: 'ice-start', text: 'Ice comes and goes.', look: 'day', layers: ICE, ka: 119, camera: cam(11.45, 46.45, 9.2, 55, 20) },
  { id: 'ice-24', text: 'About 24,000 years ago.', look: 'day', layers: ICE, ka: 24, camera: cam(11.5, 46.45, 10, 60, 20),
    labels: ['schlern', 'latemar', 'marmolada', 'langkofel', 'rosengarten', 'piz-boe', 'peitlerkofel', 'furchetta'] },
  { id: 'ice-end', text: 'The ice goes.', look: 'day', layers: ICE, ka: 11, camera: cam(11.5, 46.45, 10, 60, 20),
    labels: ['schlern', 'latemar', 'marmolada', 'langkofel', 'rosengarten', 'piz-boe', 'peitlerkofel', 'furchetta'] },
  { id: 'glaciers', text: 'Around 1850 and now.', look: 'day', layers: GLACIERS, ka: 0, camera: cam(11.8, 46.46, 10.8, 58, 190),
    labels: ['marmolada', 'latemar', 'piz-boe', 'rosengarten', 'langkofel', 'pisciadu'] },
  { id: 'ages', text: 'Every rock by age.', look: 'day', ageMap: true, camera: cam(11.7, 46.47, 10.4, 55, 20),
    labels: ['schlern', 'latemar', 'marmolada', 'langkofel'] },
];

/** The card column and the rail of brief section 4. */
export function stagePadding(): ViewPadding {
  const { clientWidth: w, clientHeight: h } = document.documentElement;
  if (w > 900) return { top: 48, right: 0, bottom: 44, left: w >= 1920 ? 560 : w >= 1440 ? 490 : w >= 1280 ? 430 : 390 };
  return { top: 72, right: 0, bottom: Math.round(h * 0.4), left: 0 };
}

export function beatState(b: DevBeat): SceneState {
  const phone = document.documentElement.clientWidth <= 900;
  const { look, highlight, labels, ageMap } = b;
  return {
    view: 'terrain', time: { unit: 'ka', value: b.ka ?? 0 }, look, highlight, labels, ageMap,
    camera: { terrain: { ...b.camera, zoom: b.camera.zoom - (phone ? 0.7 : 0) } },
    layers: ['dolomites-terrain', ...(b.layers ?? [])].map((id) => ({ id, label: 'observed' as const, source_ref: id })),
    padding: stagePadding(),
  };
}

const mix = (a: TerrainCamera, b: TerrainCamera, t: number): TerrainCamera => {
  const n = (x: number, y: number) => x + (y - x) * t;
  const turn = ((((b.bearing - a.bearing + 180) % 360) + 360) % 360) - 180;
  return { lon: n(a.lon, b.lon), lat: n(a.lat, b.lat), zoom: n(a.zoom, b.zoom), pitch: n(a.pitch, b.pitch), bearing: a.bearing + turn * t };
};
const ease = (t: number) => t * t * (3 - 2 * t);

export function runStory(engine: TerrainEngine, cards: HTMLElement[]) {
  let eased = scrollY;
  let raf = 0;
  let last = 0;
  let active = -1;
  /** scroll position at which each card is at the reading position (its middle at 45 % of the stage) */
  const stops = () => cards.map((c) => c.offsetTop + c.offsetHeight / 2 - innerHeight * 0.45);
  function frame(now: number) {
    raf = 0;
    const dt = last ? Math.min(64, now - last) : 16;
    eased += (scrollY - eased) * (1 - Math.exp(-dt / 110));
    if (Math.abs(scrollY - eased) < 0.3) eased = scrollY;
    const at = stops();
    let i = at.findIndex((_, k) => k === at.length - 1 || eased < at[k + 1]);
    if (i < 0) i = 0;
    const t = i === at.length - 1 ? 0 : Math.max(0, Math.min(1, (eased - at[i]) / (at[i + 1] - at[i])));
    const from = beatState(BEATS[i]);
    const to = beatState(BEATS[Math.min(BEATS.length - 1, i + 1)]);
    const camera = mix(from.camera.terrain!, to.camera.terrain!, ease(Math.min(1, Math.max(0, (t - 0.15) / 0.7))));
    const ka = from.time.value + (to.time.value - from.time.value) * t;
    const near = t < 0.6 ? i : i + 1;
    if (near !== active) {
      active = near;
      void engine.setState({ ...(near === i ? from : to), camera: { terrain: camera }, time: { unit: 'ka', value: ka } })
        .then(() => { for (const b of BEATS.slice(near + 1, near + 5)) void engine.preload(beatState(b)); });
    } else {
      engine.setTime('ka', ka);
      engine.setCamera(camera);
    }
    last = eased === scrollY ? 0 : now;
    if (last) raf = requestAnimationFrame(frame);
  }
  const wake = () => { if (!raf) raf = requestAnimationFrame(frame); };
  addEventListener('scroll', wake, { passive: true });
  addEventListener('resize', () => { active = -1; wake(); });
  frame(performance.now());
}
