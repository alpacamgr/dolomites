/**
 * Terrain engine: MapLibre GL JS 6.7 implementation of SceneEngine (../scene-api.ts).
 *
 * What it draws, bottom to top: height tint in one of two lights (`look`), geology by age (`ageMap` only),
 * painted rock groups (`highlight`), hillshade, modelled ice, outlines and faults, peak names (`labels`).
 *
 * Motion (docs/04 section 6): the caller owns the clock. `setState` and `setCamera(camera)` place the camera
 * in that frame. The engine only fades look, colours and names, follows the ground height softly, so that
 * crossing a ridge does not lift the camera with a jerk, and lets a view the reader moved by hand glide back
 * into the path at the next camera instead of jumping.
 *
 * Options that differ between the story and the crystal page (`/[lang]/crystals/`):
 *
 * | Option        | Story (default)                                  | Crystal page                                |
 * |---------------|--------------------------------------------------|---------------------------------------------|
 * | `gestures`    | 'page': one finger and the wheel scroll the page, two fingers or Ctrl/Cmd + wheel move the map | 'map': one finger pans, the wheel zooms |
 * | `maxTileZoom` | 12                                               | 14, on touch devices 13                     |
 *
 * `getMap()` returns the MapLibre map from the end of `mount()` on; the relief layers exist from the first
 * `setState` with a camera on. Add own layers with `beforeId: 'peaks'` once
 * `setState({ labels })` has resolved, or before 'hillshade' to let the relief shade them. After a lost WebGL
 * context there is a new map: on `onContext('restored')` call `getMap()` again and add own layers again. `setState` without `camera.terrain` leaves the view
 * alone, so a panel can change `padding` while the reader looks around; `setCamera(camera, 1400)` flies.
 * A press reports the rock through `onPick` in both modes, also where the geology was not loaded before;
 * without a listener it does nothing.
 */
import * as maplibregl from 'maplibre-gl';
import type * as GeoJSON from 'geojson';
import 'maplibre-gl/dist/maplibre-gl.css';
// MapLibre 6 loads its worker from a separate file that Vite's dependency
// optimizer does not copy; let Vite bundle the worker (with its shared chunk)
// and hand MapLibre the URL. Works in dev and in the static build.
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import type {
  SceneEngine, SceneState, EngineStatus, GlobeCamera, HighlightId, RockPick, SeaState, TerrainCamera, ViewPadding,
} from '../scene-api';
import {
  mixLooks, HIGHLIGHTS, geologyIsDatedExpression, isDatedColor, faultColorExpression, GEOLOGY_UNDATED_FILL,
} from './palette';
import { checkElevationTile, detectTerrain, fetchJson, noTile, readTileJson, type DetectedTerrain, type IceIndex, type Meta } from './data';
import { easeTo, type Eased } from './ease';
import { IceLayer } from './ice';
import { DRY, SeaLayer } from './sea';
import { drawLetters, FAULT_NAMES, FaultLabels, faultNames, isNamedFault, PeakLabels, PEAK_FONT } from './labels';
import { unitKey, type GeologyFocus, type GeologyKeyData } from '../story/geologyKey';

export interface TerrainOptions {
  /** base URL of the data directory, default '/data' */
  dataBase?: string;
  /** page language, for peak names and numbers; default 'en' */
  locale?: string;
  /** flat UI strings (content/ui) for the names of the geological maps; English fallbacks are built in */
  strings?: Record<string, string>;
  /** prefers-reduced-motion: cameras cut, fades take 150 ms at most */
  reduceMotion?: boolean;
  /** who gets one finger and the wheel, see the table above */
  gestures?: 'page' | 'map';
  /** finest elevation tiles to load, see the table above */
  maxTileZoom?: number;
}

/** Extras beyond the contract. */
export interface TerrainEngine extends SceneEngine {
  onPick(cb: (p: RockPick | null) => void): () => void;
  onContext(cb: (s: 'lost' | 'restored') => void): () => void;
  /**
   * Hand the strength of one layer to the caller, 0 to 1, on every frame if need be: a dataset id, a highlight
   * ('reefs', 'volcanics'), 'look' (0 day, 1 dusk), 'space' (1 the light and
   * colours of the globe) or 'evening' (dusk goes on: 0.5 the last glow, 1 night). While it is held, the engine neither fades it nor changes it with the state; null gives it back, and it goes to what the state asks for with the engine's own fade.
   * The layer has to be named in a state or in `preload` before, so that its data are there.
   */
  setLayerProgress(id: string, value: number | null): void;
  /** Remove the ring at the picked rock; the pick listeners get null. */
  clearPick(): void;
  getMap(): maplibregl.Map | null;
  getTerrainInfo(): DetectedTerrain | null;
  /** Highlight units of the age map and dim the rest; null ends it. */
  setGeologyFocus(focus: GeologyFocus | null): void;
  /** Colour-key data for the age map rendered in view; null while it is off. */
  onGeologyKey(cb: (key: GeologyKeyData | null) => void): () => void;
}

const DEM = 'dolomites-terrain';
const GEOLOGY = 'geology-dolomites';
/** the two painted groups, cut out of the geology into small tiles of their own */
const GROUPS = 'rock-groups';
const ICE = 'seguinot2018-alps-1km';
const FAULTS = 'diss-3-3-1';
/** The chapters still name the South Tyrol geology; both ids mean the merged tiles. */
const canonical = (id: string) => (id === 'geology-suedtirol' ? GEOLOGY : id);

/** English fallbacks for the merged geology sources; localized names come from `geology_popup.source.<id>`. */
const GEOLOGY_SOURCE_NAMES: Record<string, string> = {
  'bz-geology-carg': 'Geological map of South Tyrol (CARG)',
  'pat-geology-carta-geologica': 'Trentino geological map (PAT)',
  'veneto-litologia-250k': 'Veneto lithology map',
  'swisstopo-geocover': 'GeoCover geological vector data (swisstopo)',
  'ispra-geologia-100k-inspire': 'Geological Map of Italy (ISPRA)',
  'geosphere-geologicunits-500k': 'Geological units of Austria (GeoSphere Austria)',
};
/** Sources whose meta scale denominator exceeds this get a "coarser map in view" note in the key. */
const COARSE_ABOVE = 25_000;

interface GeologyMeta extends Meta {
  sources?: Array<{ dataset_id: string; title?: string; scale?: string; attribution?: string }>;
  coverage?: { gaps_file?: string };
}

/** Draw order of every style layer the engine may add (bottom to top). */
const ORDER = [
  // rock colours sit under the hillshade so the relief keeps reading through them
  'color-relief', 'geology-fill', 'geology-reefs', 'geology-volcanics', 'hillshade', 'valley-shade', 'geology-gaps', 'geology-line',
  'geology-extent', 'lgm-line', 'lia-casing', 'lia-line', 'rgi-fill', 'rgi-line', 'faults-casing', 'faults-line',
  // from here on nothing lies on the relief: a layer that does, above the ice, would cost every tile a second texture
  'sea', 'ice', 'faults-names', 'pick', 'peaks',
];

type Position = [number, number];
type FeatureCollection = GeoJSON.FeatureCollection<GeoJSON.Geometry | null>;

interface Overlay {
  /** name of its .meta.json, and of its .geojson unless it is in tiles */
  file: string;
  /** folder of a vector tileset instead of the GeoJSON file; it is the source of the layers too */
  tiles?: string;
  layers: maplibregl.AddLayerObject[];
  /** optional client-side reduction of the file before it is drawn */
  transform?: (fc: FeatureCollection, strings: Record<string, string>) => FeatureCollection;
}

const zoomWidth = (z0: number, w0: unknown, z1: number, w1: unknown) =>
  ['interpolate', ['linear'], ['zoom'], z0, w0, z1, w1] as never;

/**
 * DISS 3.3.1 fault traces only. Composite sources come as `composite_top` LineStrings
 * (the CSS top trace). Individual sources (ISS) are MultiPolygons holding the source's
 * surface-projection rectangle plus its top trace stored as a zero-area ring (A, B, A, A);
 * the trace is kept, the rectangles are not drawn.
 */
function faultTraces(fc: FeatureCollection, strings: Record<string, string>): FeatureCollection {
  const area = (ring: Position[]) => {
    let a = 0;
    for (let i = 0; i < ring.length - 1; i++) a += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
    return Math.abs(a / 2);
  };
  const out: FeatureCollection['features'] = [];
  for (const f of fc.features) {
    const g = f.geometry;
    if (!g) continue;
    if (g.type === 'LineString' || g.type === 'MultiLineString') { out.push(f); continue; }
    const polys = (g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []) as Position[][][];
    for (const ring of polys.flat()) {
      if (area(ring) > 1e-10) continue;
      const pts: Position[] = [];
      for (const p of ring) if (!pts.some((q) => q[0] === p[0] && q[1] === p[1])) pts.push(p);
      if (pts.length >= 2) out.push({ type: 'Feature', properties: f.properties, geometry: { type: 'LineString', coordinates: pts } });
    }
  }
  return { type: 'FeatureCollection', features: [...out, ...faultNames(fc, strings)] };
}

const OVERLAYS: Record<string, Overlay> = {
  'glacimontis-lgm': {
    file: 'lgm-extent',
    layers: [
      // One light, thin dashed line: the modelled ice frame carries the visual weight.
      { id: 'lgm-line', type: 'line', source: 'glacimontis-lgm',
        paint: { 'line-color': '#eaf6ff', 'line-width': zoomWidth(8, 0.8, 12, 1.4), 'line-dasharray': [3, 2.5], 'line-opacity': 0.75 } },
    ],
  },
  'reinthaler-paul-2025-lia': {
    file: 'glaciers-lia',
    tiles: 'glaciers',
    layers: [
      // dark casing: the dashes have to read on bright scree and in blue shade
      { id: 'lia-casing', type: 'line', source: 'glaciers', 'source-layer': 'lia',
        paint: { 'line-color': '#1d3f5c', 'line-width': zoomWidth(9, 1.6, 12, 3.8), 'line-opacity': 0.6 } },
      { id: 'lia-line', type: 'line', source: 'glaciers', 'source-layer': 'lia',
        paint: { 'line-color': '#f2fbff', 'line-width': zoomWidth(9, 0.7, 12, 1.8), 'line-dasharray': [2.5, 1.5], 'line-opacity': 1 } },
    ],
  },
  'rgi7-region11': {
    file: 'glaciers-rgi7',
    tiles: 'glaciers',
    layers: [
      { id: 'rgi-fill', type: 'fill', source: 'glaciers', 'source-layer': 'rgi', paint: { 'fill-color': '#d6efff', 'fill-opacity': 0.9 } },
      { id: 'rgi-line', type: 'line', source: 'glaciers', 'source-layer': 'rgi',
        paint: { 'line-color': '#1c7fb0', 'line-width': zoomWidth(9, 0.6, 12, 1.6), 'line-opacity': 1 } },
    ],
  },
  [FAULTS]: {
    file: 'faults',
    transform: faultTraces,
    layers: [
      // light casing keeps the thin traces legible on dark valleys
      { id: 'faults-casing', type: 'line', source: FAULTS, filter: isNamedFault as never,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#fff4e4', 'line-width': zoomWidth(8, 6.5, 12, 8.5), 'line-opacity': 0.85 } },
      { id: 'faults-line', type: 'line', source: FAULTS,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': faultColorExpression() as never, 'line-width': zoomWidth(8, ['case', isNamedFault, 3.8, 1.4], 12, ['case', isNamedFault, 5, 1.8]), 'line-opacity': 1 } },
      FAULT_NAMES,
    ],
  },
};

/** Opacities of the age map: undated units are a light wash, coarse maps read weaker, a focus dims the rest. */
const AGE_OPACITY = { dated: 0.55, undated: 0.34, focus: 0.72, dimmed: 0.3, coarse: 0.75 };
/**
 * Gap parts narrower than this mean width (metres) are thin seams along map-sheet borders; hatched,
 * they read as stripes across the mountains, so they stay plain terrain.
 */
const GAP_MIN_WIDTH_M = 200;

/** Fades: 95 % of the way after this time (ease.ts). */
const LOOK_MS = 900;
const COLOR_MS = 600;
/** Every new colour paints the drape of all tiles again. A phone has no time for that in every frame of a scroll. */
const DRAPE_MS = 45;
const LABEL_DELAY_MS = 250;
const REDUCED_MS = 150;
/** time constants of the soft parts of the camera */
const GROUND_TAU_MS = 350;
const DRIFT_TAU_MS = 220;
const PADDING_TAU_MS = 70;
/** at more than this the end of the elevation data shows as a pale band */
const MAX_PITCH = 66;
/** the sea goes on to the horizon */
const MAX_PITCH_SEA = 85;
/** and one of its places is seen from close by */
const MAX_ZOOM_SEA = 16;
const PIXEL_RATIO = 1.5;
/** screen size of an elevation tile that MapLibre aims at */
const TERRAIN_TILE_PX = 724;
const SLOW_FRAME_MS = 24;
/** Tiles kept for the way back, about 2 MB of textures each. MapLibre's own choice is 60 on a laptop screen. */
const TILE_CACHE = 12;
const SPARE_DRAPES = 1;
/**
 * Above this speed (screens per second) the finest elevation tiles wait: the reader passes the places they show.
 * Below it they come a few at a time, because each one costs its frame an upload and a new drape. A laptop has the
 * time for them while an ordinary wheel turns (up to 7 measured), a phone only when the camera is about to stop.
 */
const FAST = { touch: 0.6, mouse: 7 };
const RELEASE_MS = 48;
const NO_PADDING: ViewPadding = { top: 0, right: 0, bottom: 0, left: 0 };

const ENGINE_CSS = `
.maplibregl-cooperative-gesture-screen{display:none}
.tg-cross{display:none;position:absolute;left:0;top:0;width:26px;height:26px;margin:-13px 0 0 -13px;pointer-events:none;
background:linear-gradient(#fff8ee,#fff8ee) 50% 50%/2px 100% no-repeat,linear-gradient(#fff8ee,#fff8ee) 50% 50%/100% 2px no-repeat;
filter:drop-shadow(0 0 2px #12151c)}
.maplibregl-canvas:focus-visible~.tg-cross{display:block}
`;

let workerConfigured = false;

/** Scale denominator of a meta scale string such as "1:250,000 (digitised ...)". */
function scaleDenominator(scale: string | undefined): number | null {
  const m = scale?.match(/1:([\d,.\s]+\d)/);
  return m ? Number(m[1].replace(/[,.\s]/g, '')) : null;
}

/** Diagonal hatch for areas without an open geological map; the key's swatch mirrors it in CSS. */
function hatchPattern(): ImageData {
  const s = 16;
  const ctx = new OffscreenCanvas(s, s).getContext('2d')!;
  ctx.fillStyle = 'rgba(246,243,238,0.32)';
  ctx.fillRect(0, 0, s, s);
  ctx.strokeStyle = 'rgba(70,62,52,0.6)';
  ctx.lineWidth = 1.6;
  for (const o of [-s, 0, s]) {
    ctx.beginPath();
    ctx.moveTo(o, s);
    ctx.lineTo(o + s, 0);
    ctx.stroke();
  }
  return ctx.getImageData(0, 0, s, s);
}

/**
 * The one-pixel border of an elevation tile. MapLibre fills it from neighbours of the same zoom and otherwise
 * repeats the edge pixel, which halves the slope there: a pale hairline in the shading wherever two zoom levels
 * meet. Continue the slope instead; a neighbour that arrives later still overwrites it. (`data` holds Terrain-RGB
 * pixels, red in the lowest byte: check when MapLibre is updated.)
 */
function continueSlope({ data, dim, stride }: { data: Uint32Array; dim: number; stride: number }) {
  const units = (p: number) => ((p & 255) << 16) | (p & 0xff00) | ((p >>> 16) & 255);
  const sides: Array<[start: number, along: number, inwards: number]> = [
    [1, 1, stride], [(dim + 1) * stride + 1, 1, -stride], [stride, stride, 1], [2 * stride - 1, stride, -1],
  ];
  for (const [start, along, inwards] of sides) {
    let copied = true;
    for (let i = 0, p = start; copied && i < dim; i++, p += along) copied = data[p] === data[p + inwards];
    if (!copied) continue;
    for (let i = 0, p = start; i < dim; i++, p += along) {
      const v = 2 * units(data[p + inwards]) - units(data[p + 2 * inwards]);
      data[p] = 0xff000000 | (v >> 16) | (v & 0xff00) | ((v & 255) << 16);
    }
  }
}

/** Paint property that fades a layer. */
const opacityOf = (type: string) => (type === 'raster' ? 'raster-opacity' : type === 'fill' ? 'fill-opacity' : type === 'symbol' ? 'text-opacity' : 'line-opacity');
const shortWay = (deg: number) => ((((deg + 180) % 360) + 360) % 360) - 180;

export function createTerrainEngine(options: TerrainOptions = {}): TerrainEngine {
  const dataBase = (options.dataBase ?? '/data').replace(/\/$/, '');
  const strings = options.strings ?? {};
  const locale = options.locale ?? 'en';
  const reduceMotion = options.reduceMotion ?? false;
  const pageOwnsFinger = (options.gestures ?? 'page') === 'page';
  const maxTileZoom = options.maxTileZoom ?? 12;
  const touch = matchMedia('(pointer: coarse)').matches;
  const fast = touch ? FAST.touch : FAST.mouse;

  let map: maplibregl.Map | null = null;
  let container: HTMLElement | null = null;
  let terrain: DetectedTerrain | null = null;
  let labels: PeakLabels | null = null;
  let faults: FaultLabels | null = null;
  let ice: IceLayer | null = null;
  let sea: SeaLayer | null = null;
  let seaState: SeaState = { level: DRY, relief: 1, dark: 0 };
  let iceRange: [number, number] = [0, 0];
  let disposed = false;
  /** the style is loaded and the WebGL context is alive */
  let live = false;
  /** the first camera is placed: from here on tiles are requested */
  let begun = false;
  /** nothing of the scene is on screen yet, or the view is paused: apply changes without fades */
  let unseen = true;
  let state: SceneState | null = null;

  const metas = new Map<string, Meta>();
  const installs = new Map<string, Promise<void>>();
  const installed = new Set<string>();
  const statusListeners = new Set<(s: EngineStatus) => void>();
  const pickListeners = new Set<(p: RockPick | null) => void>();
  const contextListeners = new Set<(s: 'lost' | 'restored') => void>();
  const keyListeners = new Set<(k: GeologyKeyData | null) => void>();

  // ---------- status ----------
  let loading = true;
  function status(): EngineStatus {
    const ids = [DEM, ...(state?.layers ?? []).map((l) => canonical(l.id))];
    if (state?.highlight || state?.ageMap || picked) ids.push(GEOLOGY);
    const attributions = [...new Set(ids)].flatMap((id) => {
      const m = metas.get(id);
      return m?.attribution ? [m.label ? `${m.attribution} [${m.label}]` : m.attribution] : [];
    });
    return { loading, attributions };
  }
  function emitStatus() { const s = status(); statusListeners.forEach((cb) => cb(s)); }
  function setLoading(v: boolean) { if (v !== loading) { loading = v; emitStatus(); } }

  // ---------- fades: one value per thing that can appear, each turns round where it is ----------
  interface Fade extends Eased { to: number; ms: number; draw(value: number): void; stale?: boolean }
  const fades = new Map<string, Fade>();
  /** strengths the caller sets itself */
  const held = new Map<string, number>();
  function addFade(key: string, ms: number, draw: (value: number) => void) {
    fades.set(key, { value: 0, speed: 0, to: 0, ms: reduceMotion ? Math.min(ms, REDUCED_MS) : ms, draw });
  }
  function fadeTo(key: string, goal: number) {
    const f = fades.get(key);
    const to = held.get(key) ?? goal;
    if (!f || f.to === to) return;
    f.to = to;
    if (held.has(key)) { f.value = to; f.speed = 0; f.stale = true; }
    wake();
  }
  /** Layers that are switched off when fully transparent, so MapLibre does not load or draw them. */
  function drawLayers(layers: Array<{ id: string; type: string }>, base: number[], value: number) {
    layers.forEach((l, i) => {
      const visibility = value > 0 ? 'visible' : 'none';
      if (map!.getLayoutProperty(l.id, 'visibility') !== visibility) map!.setLayoutProperty(l.id, 'visibility', visibility);
      // each name has its own opacity too (labels.ts)
      const opacity = l.type === 'symbol' ? ['*', base[i] * value, ['number', ['feature-state', 'opacity'], 0]] : base[i] * value;
      map!.setPaintProperty(l.id, opacityOf(l.type) as 'fill-opacity', opacity as never);
    });
  }
  /** Look, distance and painted rock share these properties: set them once per frame. */
  let lookChanged = false;
  /** ms since colours changed last */
  let waited = 0;
  function drawLook() {
    const quiet = Math.max(...Object.keys(HIGHLIGHTS).map((id) => fades.get(id)?.value ?? 0));
    const v = mixLooks(fades.get('look')!.value, quiet, fades.get('space')!.value, fades.get('evening')!.value);
    const m = map!;
    sea?.setLook(fades.get('look')!.value);
    m.setPaintProperty('color-relief', 'color-relief-color', v.relief as never, { validate: false });
    m.setPaintProperty('valley-shade', 'color-relief-color', v.veil as never, { validate: false });
    for (const [k, x] of Object.entries(v.hillshade)) m.setPaintProperty('hillshade', k as 'hillshade-exaggeration', x as never, { validate: false });
    m.setPaintProperty('background', 'background-color', v.background);
    m.setSky(v.sky, { validate: false });
  }

  // ---------- frame loop: runs only while something changes ----------
  let raf = 0;
  let lastFrame = 0;
  function wake() { if (!raf && live) raf = requestAnimationFrame(frame); }
  function frame(now: number) {
    raf = 0;
    if (!live) return;
    const dt = unseen ? Infinity : lastFrame ? Math.min(64, now - lastFrame) : 16;
    let busy = false;
    waited += dt;
    const due = !touch || waited >= DRAPE_MS;
    for (const [key, f] of fades) {
      if (f.value === f.to && !f.stale) continue;
      // the ice does not lie in the drape
      if (!due && key !== ICE) { busy = true; continue; }
      if (easeTo(f, f.to, key === ICE ? dt : waited, f.ms)) busy = true;
      f.stale = false;
      f.draw(f.value);
    }
    if (due) waited = 0;
    if (lookChanged) { lookChanged = false; drawLook(); }
    if (stepCamera()) busy = true;
    if (labels?.step(now, dt, padding)) busy = true;
    if (fades.get(FAULTS)?.value && faults?.step(dt, padding)) busy = true;
    lastFrame = busy ? now : 0;
    if (busy) wake();
  }

  // ---------- camera ----------
  /** the camera the caller asked for last */
  let given: TerrainCamera | null = null;
  /** distance from it that is left over from the reader's own move, going to zero */
  let drift: TerrainCamera | null = null;
  /** the reader, or a flight, moved the view since `given` */
  let moved = false;
  let gesture = false;
  let ground = 0;
  let padding = NO_PADDING;

  /** Middle of the part of the map that is not covered, where the keyboard cross stands. */
  function middle(): [x: number, y: number] {
    const { clientWidth: w, clientHeight: h } = map!.getContainer();
    return [(w + padding.left - padding.right) / 2, (h + padding.top - padding.bottom) / 2];
  }
  function placeCross() {
    const [x, y] = middle();
    cross.style.translate = `${x}px ${y}px`;
  }

  function place() {
    const g = given!;
    const d = drift;
    const m = map!;
    // only the caller's own path looks out to the horizon of the sea; elsewhere the reader's fingers do not either
    const max = g.pitch > MAX_PITCH ? MAX_PITCH_SEA : MAX_PITCH;
    const nearest = g.zoom > maxTileZoom + 1 ? MAX_ZOOM_SEA : maxTileZoom + 1;
    if (max !== m.getMaxPitch()) m.setMaxPitch(max);
    if (nearest !== m.getMaxZoom()) m.setMaxZoom(nearest);
    m.jumpTo({
      center: [g.lon + (d?.lon ?? 0), g.lat + (d?.lat ?? 0)],
      zoom: g.zoom + (d?.zoom ?? 0),
      pitch: Math.min(max, Math.max(0, g.pitch + (d?.pitch ?? 0))),
      bearing: g.bearing + (d?.bearing ?? 0),
      padding,
      ...(pageOwnsFinger && { elevation: middleHeight() }),
    });
  }
  /** Height of the middle of the view. `ground` is in metres of today's relief. */
  function middleHeight() {
    const { elevation = 0, aloft = given!.elevation === undefined ? 0 : 1 } = given!;
    return ground * seaState.relief * (1 - aloft) + elevation * aloft;
  }

  function takeCamera(c: TerrainCamera) {
    const m = map!;
    if (c.padding) { padding = c.padding; placeCross(); }
    if (given && JSON.stringify(c) === JSON.stringify(given)) return;
    if (moved && given) {
      const at = m.getCenter();
      drift = {
        lon: at.lng - given.lon, lat: at.lat - given.lat, zoom: m.getZoom() - given.zoom,
        pitch: m.getPitch() - given.pitch, bearing: shortWay(m.getBearing() - given.bearing),
      };
      ground = m.getCenterElevation() / seaState.relief;
    }
    moved = gesture = false;
    // a cut, not a move: nothing to glide from
    const pxPerDeg = (512 * 2 ** c.zoom) / 360;
    const cut = !given || Math.hypot(c.lon - given.lon, c.lat - given.lat) * pxPerDeg > m.getContainer().clientWidth;
    const dt = Math.max(1, Number(document.timeline.currentTime) - steppedAt);
    speed = cut ? 0 : 1000 / dt * (Math.hypot(c.lon - given!.lon, c.lat - given!.lat) * pxPerDeg / m.getContainer().clientWidth
      + Math.abs(c.zoom - given!.zoom) / 2 + Math.abs(shortWay(c.bearing - given!.bearing)) / 60);
    given = { ...c };
    if (cut || unseen || reduceMotion || !pageOwnsFinger) {
      drift = null;
      ground = groundAt(c);
    }
    softBusy = followSoftly(sinceStep());
    place();
    fresh = true;
    wake();
  }

  const groundAt = ({ lon, lat }: TerrainCamera) => (map!.queryTerrainElevation([lon, lat]) ?? 0) / seaState.relief;

  /** Time of the last camera step, on the clock that stands still within a frame. */
  let steppedAt = 0;
  let softBusy = false;
  /** the caller set a camera since the engine's last frame, and will probably set the next one too: do not place it twice */
  let fresh = false;
  function sinceStep(): number {
    const now = Number(document.timeline.currentTime);
    const dt = unseen ? Infinity : Math.min(64, now - steppedAt);
    steppedAt = now;
    return dt;
  }

  // ---------- fine elevation tiles wait for a slow camera ----------
  /** screens per second, from the last two cameras of the caller */
  let speed = 0;
  const queue: Array<() => void> = [];
  let releasing = 0;
  function whenSlow(): Promise<void> {
    releasing ||= window.setInterval(() => {
      if (Number(document.timeline.currentTime) - steppedAt > 100) speed = 0;
      // the latest requests first: the older ones may already be out of view
      if (speed < fast) queue.splice(touch ? -1 : -4).forEach((go) => go());
      if (!queue.length) { clearInterval(releasing); releasing = 0; }
    }, RELEASE_MS);
    return new Promise((go) => queue.push(go));
  }
  function requestTile(url: string): maplibregl.RequestParameters | Promise<maplibregl.RequestParameters> {
    const [, set, z, x, y] = /\/([^/]+)\/(\d+)\/(\d+)\/(\d+)\.[^/]+$/.exec(url) ?? [];
    // many squares hold nothing of a set that lists its tiles: an empty answer without a round trip
    if (present.has(set) && !present.get(set)!.has(`${z}/${x}/${y}`)) return { url: 'data:,' };
    if (set !== 'elevation') return { url };
    checkTile(url, +z, +x, +y);
    if (firstView) {
      const tile = { z: +z, x: +x, y: +y };
      // MapLibre asks for the tiles of the view first and then for all their ancestors, as a stand-in while it moves
      if (firstView.some((t) => t.z > tile.z && t.x >> (t.z - tile.z) === tile.x && t.y >> (t.z - tile.z) === tile.y)) throw noTile(url);
      firstView.push(tile);
    }
    return pageOwnsFinger && !unseen && +z > map!.getZoom() - 1.5 ? whenSlow().then(() => ({ url })) : { url };
  }
  let checkTile: ReturnType<typeof checkElevationTile>;
  /** Until the first picture is complete, tiles that would only stand in for finer ones wait: a quarter of its bytes. */
  let firstView: Array<{ z: number; x: number; y: number }> | null = null;
  /** tilesets that list the tiles they have */
  const present = new Map<string, Set<string>>();
  async function addTiles(id: string) {
    const tj = await readTileJson(dataBase, `terrain/${id}/tiles.json`);
    if (!tj || !map) return false;
    if (tj.present) present.set(id, tj.present);
    if (!map.getSource(id)) map.addSource(id, { type: 'vector', tiles: [tj.tiles], minzoom: tj.minzoom, maxzoom: tj.maxzoom, bounds: tj.bounds });
    return true;
  }

  /** Engine side of the camera, for frames in which the caller did not set one. */
  function stepCamera(): boolean {
    if (!given || gesture || steppedAt === Number(document.timeline.currentTime)) return softBusy;
    if (fresh) { fresh = false; return true; }
    softBusy = followSoftly(sinceStep());
    if (softBusy) {
      if (moved || !pageOwnsFinger) map!.jumpTo({ padding }); else place();
    }
    return softBusy;
  }

  /** Move ground height, the rest of the reader's own move and the padding towards their goals. */
  function followSoftly(dt: number): boolean {
    let changed = false;
    const target = given?.padding ?? state?.padding ?? NO_PADDING;
    const near = (tau: number) => (reduceMotion ? 1 : 1 - Math.exp(-dt / tau));
    if ((Object.keys(target) as Array<keyof ViewPadding>).some((k) => padding[k] !== target[k])) {
      const k = near(PADDING_TAU_MS);
      const ease = (a: number, b: number) => (Math.abs(b - a) < 0.5 ? b : a + (b - a) * k);
      padding = {
        top: ease(padding.top, target.top), right: ease(padding.right, target.right),
        bottom: ease(padding.bottom, target.bottom), left: ease(padding.left, target.left),
      };
      placeCross();
      changed = true;
    }
    if (moved || !pageOwnsFinger || !given) return changed;
    const height = groundAt(given);
    if (Math.abs(height - ground) > 0.5) {
      ground += (height - ground) * near(GROUND_TAU_MS);
      changed = true;
    }
    if (drift) {
      const k = 1 - near(DRIFT_TAU_MS);
      drift = { lon: drift.lon * k, lat: drift.lat * k, zoom: drift.zoom * k, pitch: drift.pitch * k, bearing: drift.bearing * k };
      const px = Math.hypot(drift.lon, drift.lat) * ((512 * 2 ** given.zoom) / 360);
      if (px < 0.3 && Math.abs(drift.zoom) < 1e-3 && Math.abs(drift.pitch) + Math.abs(drift.bearing) < 0.02) drift = null;
      changed = true;
    }
    return changed;
  }

  // ---------- slow GPU: one step down to pixel ratio 1 ----------
  let lastRender = 0;
  let movedSince = false;
  const frameTimes: number[] = [];
  function watchFrameTime() {
    const now = performance.now();
    const dt = now - lastRender;
    lastRender = now;
    if (movedSince && dt < 250) frameTimes.push(Math.min(100, dt));
    movedSince = false;
    if (frameTimes.length < 60) return;
    // The average, not the median: a busy GPU takes a few frames at once and then stalls. Capped, so that
    // single hiccups while tiles load do not count as slow.
    const average = frameTimes.splice(0).reduce((a, b) => a + b) / 60;
    if (average <= SLOW_FRAME_MS || map!.getPixelRatio() <= 1) return;
    map!.setPixelRatio(1);
    map!.redraw(); // resizing cleared the canvas; do not show it empty
  }

  // ---------- style ----------
  const cross = document.createElement('div');
  cross.className = 'tg-cross';

  /** The elevation follows in begin(): with it in the style, MapLibre would load tiles of a wrong first view. */
  function emptyStyle(): maplibregl.StyleSpecification {
    const v = mixLooks(0);
    return {
      version: 8,
      transition: { duration: 0, delay: 0 },
      'font-faces': PEAK_FONT,
      sources: {},
      sky: v.sky,
      layers: [{ id: 'background', type: 'background', paint: { 'background-color': v.background } }],
    };
  }

  /**
   * One elevation source serves mesh, tint and shading. By default MapLibre then picks its tiles a full zoom
   * level coarser, and the towers of the Langkofel melt into lumps. Half a level keeps them, with
   * 18 instead of the 24 tiles of the full resolution (measured on the opening view). The fields are public but undocumented:
   * check them when MapLibre is updated.
   */
  function tuneTerrain() {
    const t = map?.terrain;
    if (!t) return;
    t.tileManager.maxzoom = maxTileZoom + 1;
    t.tileManager.tileSize = t.tileManager.tileManager.tileSize = TERRAIN_TILE_PX;
    (map!.painter.renderToTexture as unknown as { rttSize: number }).rttSize = touch ? 1024 : 2 * TERRAIN_TILE_PX;
    drapeOnce(t);
    // MapLibre draws the whole relief a second time, into a depth picture that only names and marks look at
    const { painter } = map!;
    const drawDepth = painter.maybeDrawDepth.bind(painter);
    painter.maybeDrawDepth = () => { if (!pageOwnsFinger || picked || labels?.drawn || fades.get(FAULTS)?.value) drawDepth(); };
  }

  /**
   * MapLibre loads the coarser elevation tiles above each tile too, for the mesh. It also paints all of them into the
   * drape, below the finest one that hides them, and paints the drape again whenever one of them arrives. Leave out
   * what is hidden: a third of the work for each drape, and fewer of them. (Undocumented: check when MapLibre is updated.)
   */
  function drapeOnce({ tileManager: drawn, painter }: NonNullable<maplibregl.Map['terrain']>) {
    type Id = maplibregl.OverscaledTileID;
    const dem = drawn.tileManager;
    const isDem = (id: Id) => dem.getTileByID(id.key)?.tileID === id;
    const hidden = (id: Id, below: Id) => {
      if (!below.isChildOf(id)) return false;
      for (let z = Math.min(below.canonical.z, dem.getSource().maxzoom); z > id.canonical.z; z--) if (dem.getTileByID(below.scaledTo(z).key)?.hasData()) return true;
      return false;
    };
    const coordsOf = drawn.getTerrainCoords.bind(drawn);
    drawn.getTerrainCoords = (id, ranges) => {
      if (!isDem(id)) return coordsOf(id, ranges);
      const all = drawn._renderableTilesKeys;
      drawn._renderableTilesKeys = all.filter((key) => !hidden(id, drawn.getTileByID(key).tileID));
      const coords = coordsOf(id, ranges);
      drawn._renderableTilesKeys = all;
      return coords;
    };
    const release = drawn.releaseRTT.bind(drawn);
    drawn.releaseRTT = (id) => {
      if (!isDem(id)) { release(id); return; }
      for (const tile of Object.values(drawn._tiles)) {
        if (tile.tileID.equals(id) || id.isChildOf(tile.tileID) || (tile.tileID.isChildOf(id) && !hidden(id, tile.tileID))) tile.releaseRTT(painter);
      }
    };
    // The shading is stronger the closer the view, and MapLibre paints it into the drape once, for the zoom of that moment.
    // Paint again what is too far from the zoom of now, the worst first, one in a frame
    const paintedAt = new WeakMap<object, number>();
    const giveBack = painter.releaseRTT.bind(painter);
    painter.releaseRTT = (drape) => { paintedAt.delete(drape); giveBack(drape); };
    let before = 0;
    map!.on('render', () => {
      const zoom = map!.getZoom();
      let off = zoom === before ? 0.02 : 0.25;
      before = zoom;
      let worst: maplibregl.Tile | null = null;
      for (const tile of drawn.getRenderableTiles()) {
        const drape = tile.rttObjects[0];
        if (!drape) continue;
        if (!paintedAt.has(drape)) paintedAt.set(drape, zoom);
        const by = Math.abs(zoom - paintedAt.get(drape)!);
        if (by > off) { off = by; worst = tile; }
      }
      if (worst) { worst.releaseRTT(painter); map!.triggerRepaint(); }
      // MapLibre keeps every drape of the busiest moment for ever, 4 to 8 MB each
      while (painter._rttObjectRecyclePool.length > SPARE_DRAPES) painter._rttObjectRecyclePool.pop()!.texture.destroy();
    });
  }

  function begin(c: TerrainCamera) {
    if (begun) return;
    begun = true;
    padding = c.padding ?? state?.padding ?? NO_PADDING;
    const m = map!;
    m.jumpTo({ center: [c.lon, c.lat], zoom: c.zoom, pitch: Math.min(MAX_PITCH, c.pitch), bearing: c.bearing, padding });
    placeCross();
    const t = terrain!;
    const v = mixLooks(0);
    firstView = [];
    m.addSource('dem', {
      type: 'raster-dem', tiles: [t.tiles], tileSize: t.tileSize, encoding: 'mapbox',
      minzoom: t.minzoom, maxzoom: Math.min(t.maxzoom, maxTileZoom), bounds: t.bounds,
    });
    m.setTerrain({ source: 'dem', exaggeration: seaState.relief });
    m.addLayer({ id: 'color-relief', type: 'color-relief', source: 'dem', paint: { 'color-relief-color': v.relief as never } });
    m.addLayer({ id: 'hillshade', type: 'hillshade', source: 'dem', paint: { 'hillshade-method': 'basic', ...v.hillshade } as never });
    m.addLayer({ id: 'valley-shade', type: 'color-relief', source: 'dem', paint: { 'color-relief-color': v.veil as never } });
    m.once('idle', () => {
      firstView = null;
      // after whoever waits for this picture has shown it
      onIdle(() => {
        const dem = map === m ? m.style?.tileManagers.dem : null;
        // not refreshTiles(): it takes a tile without data for one that can be drawn meanwhile, and the colours fail on it
        for (const id of dem?.getIds() ?? []) if (dem!.getTileByID(id)?.state === 'errored') void dem!._reloadTile(id, 'loading');
      });
      if (!paused) unseen = false;
      if (pageOwnsFinger) {
        drawLetters(m, onIdle);
        onIdle(() => { installSea(); void warmStory(); });
      }
    });
  }

  function addOrdered(layer: maplibregl.AddLayerObject) {
    const above = ORDER.slice(ORDER.indexOf(layer.id) + 1).find((id) => map!.getLayer(id));
    map!.addLayer(layer, above);
  }

  // ---------- geology ----------
  const coarseSources = new Map<string, { name: string; scale: string }>();
  let focus: GeologyFocus | null = null;

  /** Units the key's focus matches, or null without a focus. */
  function focusExpression(): unknown[] | null {
    if (!focus) return null;
    const any: unknown[] = ['any'];
    if (focus.keys?.length) {
      any.push(['in', ['concat', ['to-string', ['get', 'color']], '|', ['to-string', ['get', 'age_min_ma']]], ['literal', focus.keys]]);
    }
    if (focus.undated) any.push(['!', geologyIsDatedExpression]);
    if (focus.within) {
      const eps = 1e-6;
      any.push(['all',
        ['>=', ['to-number', ['coalesce', ['get', 'age_min_ma'], -1]], focus.within.end_ma - eps],
        ['<=', ['to-number', ['coalesce', ['get', 'age_max_ma'], 1e9]], focus.within.start_ma + eps]]);
    }
    return any.length > 1 ? any : ['literal', false];
  }
  /** Age colour of a unit. The strength is in the alpha channel, so the fade can stay a plain layer opacity. */
  function ageColor(): unknown[] {
    const G = AGE_OPACITY;
    const byDated: unknown = ['case', geologyIsDatedExpression, G.dated, G.undated];
    const f = focusExpression();
    const strength = f ? ['case', f, G.focus, G.dimmed] : byDated;
    const alpha = ['*', strength, ['case', ['in', ['get', 'source'], ['literal', [...coarseSources.keys()]]], G.coarse, 1]];
    return ['let', 'c', ['to-rgba', ['case', geologyIsDatedExpression,
      ['to-color', ['get', 'color'], GEOLOGY_UNDATED_FILL], ['to-color', GEOLOGY_UNDATED_FILL]]],
    ['rgba', ['at', 0, ['var', 'c']], ['at', 1, ['var', 'c']], ['at', 2, ['var', 'c']], alpha]];
  }
  const geologyMeta = () => fetchJson<GeologyMeta>(`${dataBase}/terrain/geology-dolomites.meta.json`);

  async function installGroups() {
    const [ok, meta] = await Promise.all([addTiles(GROUPS), geologyMeta()]);
    if (!ok) return false;
    if (meta) metas.set(GEOLOGY, meta);
    for (const id of Object.keys(HIGHLIGHTS) as HighlightId[]) {
      const h = HIGHLIGHTS[id];
      const layer = `geology-${id}`;
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.color.slice(i, i + 2), 16));
      addOrdered({
        id: layer, type: 'fill', source: GROUPS, 'source-layer': id, layout: { visibility: 'none' },
        paint: { 'fill-color': ['rgba', r, g, b, h.weak ? ['case', ['has', 'weak'], h.weak.opacity / h.opacity, 1] : 1] as never, 'fill-opacity': 0 },
      });
      addFade(id, COLOR_MS, (v) => {
        drawLayers([{ id: layer, type: 'fill' }], [h.opacity], v);
        lookChanged = true;
        if (id === 'reefs') sea?.setGlow(v);
      });
    }
    return true;
  }

  async function installGeology() {
    const [tj, meta] = await Promise.all([
      readTileJson(dataBase, 'terrain/geology/tiles.json'),
      geologyMeta(),
    ]);
    if (!tj || !map) return false;
    if (meta) metas.set(GEOLOGY, meta);
    for (const s of meta?.sources ?? []) {
      const den = scaleDenominator(s.scale);
      if (!den || den <= COARSE_ABOVE) continue;
      const name = strings[`geology_popup.source.${s.dataset_id}`] ?? GEOLOGY_SOURCE_NAMES[s.dataset_id] ?? s.title ?? s.dataset_id;
      coarseSources.set(s.dataset_id, { name, scale: `1:${new Intl.NumberFormat(locale).format(den)}` });
    }
    const source = { source: 'geology', 'source-layer': 'units' };
    map.addSource('geology', {
      type: 'vector', tiles: [tj.tiles], minzoom: tj.minzoom, maxzoom: tj.maxzoom, bounds: tj.bounds,
    });
    // Hidden unless the age map is on or a press reads the rock: the tiles are by far the heaviest of the page.
    const hidden = { layout: { visibility: 'none' as const } };
    addOrdered({ id: 'geology-fill', type: 'fill', ...source, ...hidden, paint: { 'fill-color': ageColor() as never, 'fill-opacity': 0 } });
    addOrdered({
      id: 'geology-line', type: 'line', ...source, ...hidden,
      paint: { 'line-color': '#3d352c', 'line-width': zoomWidth(9, 0.2, 13, 0.8), 'line-opacity': 0 },
    });
    // the hatched gaps and the outer border of the maps belong to the age map
    const layers = [{ id: 'geology-fill', type: 'fill' }, { id: 'geology-line', type: 'line' }];
    const strengths = [1, 0.35];
    if (meta?.coverage?.gaps_file) {
      map.addImage('tg-hatch', hatchPattern(), { pixelRatio: 2 });
      map.addSource('geology-gaps', { type: 'geojson', data: `${dataBase}/terrain/${meta.coverage.gaps_file}` });
      addOrdered({
        id: 'geology-gaps', type: 'fill', source: 'geology-gaps', layout: { visibility: 'none' },
        filter: ['>=', ['to-number', ['get', 'mean_width_m'], 0], GAP_MIN_WIDTH_M],
        paint: { 'fill-pattern': 'tg-hatch', 'fill-opacity': 0 },
      });
      layers.push({ id: 'geology-gaps', type: 'fill' });
      strengths.push(0.9);
    }
    const [w, s, e, n] = geologyBounds = tj.bounds;
    map.addSource('geology-extent', {
      type: 'geojson',
      data: { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [[w, s], [e, s], [e, n], [w, n], [w, s]] } },
    });
    addOrdered({
      id: 'geology-extent', type: 'line', source: 'geology-extent', layout: { visibility: 'none' },
      paint: { 'line-color': '#4a4238', 'line-width': zoomWidth(6, 0.6, 12, 1.2), 'line-opacity': 0, 'line-dasharray': [3, 2.5] },
    });
    layers.push({ id: 'geology-extent', type: 'line' });
    strengths.push(0.45);
    addFade('ages', COLOR_MS, (v) => drawLayers(layers, strengths, v));
    return true;
  }
  let geologyBounds: [number, number, number, number] | null = null;

  // ---------- a press reads the rock ----------
  let picked: Position | null = null;
  let pickRun = 0;

  /** A ring on the ground marks the press. An outline of the rock would break at every tile edge. */
  function mark(at: Position | null) {
    picked = at;
    const m = map!;
    const data = { type: 'FeatureCollection', features: at ? [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: at } }] : [] };
    const src = m.getSource<maplibregl.GeoJSONSource>('pick');
    if (src) { src.setData(data as GeoJSON.GeoJSON); return; }
    m.addSource('pick', { type: 'geojson', data: data as GeoJSON.GeoJSON });
    addOrdered({
      id: 'pick', type: 'circle', source: 'pick',
      paint: { 'circle-radius': 7, 'circle-color': 'rgba(18,21,28,.35)', 'circle-stroke-color': '#fff8ee', 'circle-stroke-width': 2.5 },
    });
  }
  function clearPick() {
    pickRun++;
    if (!picked) return;
    if (live) mark(null); else picked = null;
    pickListeners.forEach((cb) => cb(null));
  }

  async function pick(point: maplibregl.Point) {
    if (!pickListeners.size) return;
    const m = map!;
    const at = m.unproject(point);
    // above the horizon there is no ground
    if (m.project(at).dist(point) > 4) { clearPick(); return; }
    const run = ++pickRun;
    await install(GEOLOGY);
    if (!live || !installed.has(GEOLOGY)) return;
    m.setLayoutProperty('geology-fill', 'visibility', 'visible');
    await whenIdle();
    if (run !== pickRun || !live) return;
    const p = m.project(at);
    const query = (r: number) => m.queryRenderedFeatures([[p.x - r, p.y - r], [p.x + r, p.y + r]], { layers: ['geology-fill'] })[0]?.properties;
    // thin seams run along the sheet borders: look a few pixels around before calling it a gap
    const unit = query(0) ?? query(6);
    if (!fades.get('ages')?.to) m.setLayoutProperty('geology-fill', 'visibility', 'none');
    if (!unit && !(await isGap(at))) { clearPick(); return; }
    if (run !== pickRun || !live) return;
    const text = (v: unknown) => (v == null || v === '' ? null : String(v));
    const num = (v: unknown) => (typeof v === 'number' ? v : null);
    const u = unit ?? {};
    mark([at.lng, at.lat]);
    emitStatus();
    const result: RockPick = {
      lngLat: [at.lng, at.lat], unitName: text(u.unit_name), unitCode: text(u.unit_code), source: text(u.source),
      ageMinMa: num(u.age_min_ma), ageMaxMa: num(u.age_max_ma), ageBasis: text(u.age_basis),
    };
    pickListeners.forEach((cb) => cb(result));
  }

  let gaps: Promise<FeatureCollection | null> | null = null;
  /** True where no open geological map exists: outside the tiles, or inside a published gap. */
  async function isGap({ lng, lat }: maplibregl.LngLat): Promise<boolean> {
    const [w, s, e, n] = geologyBounds!;
    if (lng < w || lng > e || lat < s || lat > n) return true;
    const file = (metas.get(GEOLOGY) as GeologyMeta | undefined)?.coverage?.gaps_file;
    if (!file) return false;
    gaps ??= fetchJson<FeatureCollection>(`${dataBase}/terrain/${file}`);
    const inRing = (ring: number[][]) => {
      let inside = false;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [xi, yi] = ring[i];
        const [xj, yj] = ring[j];
        if ((yi > lat) !== (yj > lat) && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
      }
      return inside;
    };
    return ((await gaps)?.features ?? []).some((f) =>
      f.geometry?.type === 'Polygon' && f.geometry.coordinates.reduce((odd, ring) => odd !== inRing(ring), false));
  }

  // ---------- other datasets ----------
  function addOverlay(id: string, o: Overlay) {
    for (const l of o.layers) addOrdered({ ...l, layout: { ...(l as { layout?: object }).layout, visibility: 'none' } } as maplibregl.AddLayerObject);
    const base = o.layers.map((l) => (l as unknown as { paint: Record<string, number> }).paint[opacityOf(l.type)]);
    addFade(id, COLOR_MS, (v) => drawLayers(o.layers, base, v));
  }
  /** A GeoJSON overlay before its data: a speck in the middle of the view is enough to compile the shaders. */
  function addSpeck(id: string, o: Overlay) {
    if (map!.getSource(id)) return;
    const { lng, lat } = map!.getCenter();
    const speck = [[lng, lat], [lng + 0.001, lat], [lng, lat + 0.001], [lng, lat]];
    map!.addSource(id, { type: 'geojson', data: { type: 'Polygon', coordinates: [speck] }, tolerance: 0.5 });
    addOverlay(id, o);
  }
  async function installOverlay(id: string, o: Overlay) {
    const url = `${dataBase}/terrain/${o.file}.geojson`;
    const [meta, ok, fc] = await Promise.all([
      fetchJson<Meta>(`${dataBase}/terrain/${o.file}.meta.json`),
      !o.tiles || addTiles(o.tiles),
      o.transform ? fetchJson<FeatureCollection>(url) : null,
    ]);
    if (!map || !ok || (o.transform && !fc)) return false;
    if (meta) metas.set(id, meta);
    if (o.tiles) { addOverlay(id, o); return true; }
    addSpeck(id, o);
    const drawn = fc && o.transform!(fc, strings);
    if (drawn && id === FAULTS) faults = new FaultLabels(map, drawn);
    map.getSource<maplibregl.GeoJSONSource>(id)!.setData(drawn as GeoJSON.GeoJSON ?? url);
    return true;
  }

  async function installIce() {
    const [index, meta] = await Promise.all([
      fetchJson<IceIndex>(`${dataBase}/terrain/ice/index.json`),
      fetchJson<Meta>(`${dataBase}/terrain/ice/meta.json`),
    ]);
    if (!index?.parts?.length || !map) return false;
    if (meta) metas.set(ICE, meta);
    const ages = index.parts.flatMap((p) => p.ages_ka);
    iceRange = [Math.min(...ages), Math.max(...ages)];
    ice = new IceLayer(map, dataBase, index, touch);
    addOrdered(ice);
    map.setLayoutProperty('ice', 'visibility', 'none');
    addFade(ICE, COLOR_MS, (v) => {
      ice!.setOpacity(v);
      map!.setLayoutProperty('ice', 'visibility', v > 0 ? 'visible' : 'none');
    });
    return true;
  }

  /** Made ready while the picture stands still; `now`: the story is at the sea already. */
  function installSea(now = false) {
    if (!live || !map || map.getLayer('sea') || (sea && !now)) return;
    const layer = sea ??= new SeaLayer(map, touch, reduceMotion);
    layer.set(seaState);
    layer.setLook(fades.get('look')!.value);
    const add = () => {
      if (!live || sea !== layer || map!.getLayer('sea')) return;
      addOrdered(layer);
      // one dry frame
      requestAnimationFrame(() => requestAnimationFrame(showSea));
    };
    if (now) add(); else void layer.prepare().then(add);
  }
  function showSea() {
    if (!live || !map?.getLayer('sea') || !sea) return;
    const visibility = sea.visible ? 'visible' : 'none';
    if (map!.getLayoutProperty('sea', 'visibility') !== visibility) map!.setLayoutProperty('sea', 'visibility', visibility);
  }

  async function installPeaks() {
    const fc = await fetchJson<GeoJSON.FeatureCollection>(`${dataBase}/terrain/peaks.geojson`);
    if (!fc || !map) return false;
    // the widths are measured with the real font
    await document.fonts.load('600 16px "Source Serif 4"').catch(() => {});
    if (!map) return false;
    const { clientWidth: w, clientHeight: h } = map.getContainer();
    const phone = Math.min(w, h) < 600;
    labels = new PeakLabels(map, locale, phone ? 3 : 4, phone);
    labels.install(fc);
    return true;
  }

  /**
   * Add the sources and layers of a dataset the first time it is needed. A job answers false when its files could
   * not be read: the layer stays off, and the next state that needs it tries again.
   */
  function install(id: string): Promise<void> {
    let p = installs.get(id);
    if (!p) {
      const job = id === GEOLOGY ? installGeology() : id === GROUPS ? installGroups() : id === ICE ? installIce() : id === 'peaks' ? installPeaks()
        : OVERLAYS[id] ? installOverlay(id, OVERLAYS[id]) : Promise.resolve(true);
      p = job.then((ok) => {
        if (!ok) { installs.delete(id); return; }
        installed.add(id);
        if (live) { sync(); emitStatus(); }
      });
      installs.set(id, p);
    }
    return p;
  }
  /**
   * Draw new layers once, invisibly, while nothing moves. The first draw of a layer type compiles its shader,
   * 10 to 40 ms on a fast machine, which would otherwise be a dropped frame in the middle of a scroll.
   */
  async function warm(id: string) {
    const mine = id === GEOLOGY ? ['ages'] : id === GROUPS ? Object.keys(HIGHLIGHTS) : [id];
    if (warmed.has(id) || !(id === 'peaks' ? labels : fades.has(mine[0]))) return;
    warmed.add(id);
    const idle = () => mine.flatMap((k) => { const f = fades.get(k); return f && !f.value && !f.to ? [f] : []; });
    await whenIdle();
    if (!live) return;
    labels?.warm();
    idle().forEach((f) => f.draw(0.004));
    await whenIdle();
    if (live) idle().forEach((f) => f.draw(0));
  }
  const warmed = new Set<string>();
  /**
   * The same for everything the story will draw, one thing after the other, while the opening picture stands still.
   * What the reader does not leave time for is warmed by the `preload` of its beat.
   */
  async function warmStory() {
    const steps = [
      () => install('peaks').then(() => warm('peaks')),
      () => install(GROUPS).then(() => warm(GROUPS)),
      // a reader who does not stop at the mountains' rise meets the ice without a pause to compile it in
      () => install(ICE).then(() => warm(ICE)),
      ...Object.entries(OVERLAYS).filter(([, o]) => !o.tiles).map(([id, o]) => () => { addSpeck(id, o); return warm(id); }),
    ];
    for (const step of steps) {
      // also behind the globe, whenever the reader stops to read
      for (let y = -1; y !== scrollY || Number(document.timeline.currentTime) - steppedAt < 400;) { y = scrollY; await new Promise((go) => setTimeout(go, 300)); }
      if (!live) return;
      await step();
    }
  }
  const needs = (s: SceneState) => [
    ...s.layers.map((l) => canonical(l.id)).filter((id) => id !== DEM && id !== GEOLOGY),
    ...(s.highlight ? [GROUPS] : []),
    ...(s.ageMap ? [GEOLOGY] : []),
    ...(s.labels?.length ? ['peaks'] : []),
  ];

  // ---------- state ----------
  const iceKa = () => (state!.time.unit === 'ka' ? state!.time.value : state!.time.value * 1000);

  /** Bring everything that is installed to what the state asks for. Cheap when nothing changed. */
  function sync() {
    const s = state;
    if (!s) return;
    fadeTo('look', s.look === 'dusk' ? 1 : 0);
    fadeTo('space', 0);
    fadeTo('evening', 0);
    const shown = new Map(s.layers.map((l) => [canonical(l.id), l.opacity ?? 1]));
    for (const id of Object.keys(OVERLAYS)) if (installed.has(id)) fadeTo(id, shown.get(id) ?? 0);
    if (ice) {
      const ka = iceKa();
      const on = !!(held.get(ICE) ?? shown.get(ICE)) && ka >= iceRange[0] && ka <= iceRange[1] + 1;
      if (on) ice.setTime(ka);
      fadeTo(ICE, on ? shown.get(ICE) ?? 0 : 0);
      labels?.tone(on && ka > 16); // before the great melt
    }
    for (const id of Object.keys(HIGHLIGHTS)) fadeTo(id, s.highlight === id ? 1 : 0);
    if (installed.has(GEOLOGY) && (fades.get('ages')?.to === 1) !== !!s.ageMap) {
      fadeTo('ages', s.ageMap ? 1 : 0);
      if (s.ageMap) keyDirty = true; else publishKey(null);
    }
    // names belong to mountains that stand
    labels?.set(seaState.relief < 0.96 ? [] : s.labels ?? [], reduceMotion ? 0 : LABEL_DELAY_MS);
    wake();
  }

  function whenIdle(): Promise<void> {
    return new Promise((resolve) => {
      if (!map || (map.loaded() && map.areTilesLoaded() && !raf)) return resolve();
      map.once('idle', () => resolve());
      map.triggerRepaint();
    });
  }

  // ---------- colour key of the age map ----------
  let keyDirty = true;
  let keyRun = 0;
  let lastKey: GeologyKeyData | null = null;
  function publishKey(k: GeologyKeyData | null) {
    if (JSON.stringify(k) === JSON.stringify(lastKey)) return;
    lastKey = k;
    keyListeners.forEach((cb) => cb(k));
  }
  const onIdle = (cb: () => void) => {
    if ('requestIdleCallback' in window) window.requestIdleCallback(cb, { timeout: 600 });
    else setTimeout(cb, 30);
  };
  /**
   * A whole-view queryRenderedFeatures walks tens of thousands of features (measured 70-100 ms
   * at the reefs camera), so the view is queried as a grid of boxes spread over idle callbacks,
   * at most ~10 ms of work per callback. A camera move or a newer run abandons the pass.
   */
  function computeKey() {
    if (!live || paused || !state?.ageMap || !installed.has(GEOLOGY) || !keyListeners.size) return;
    const m = map!;
    keyDirty = false;
    const run = ++keyRun;
    const { clientWidth: w, clientHeight: h } = m.getContainer();
    const COLS = 6, ROWS = 4;
    const boxes: Array<[Position, Position]> = [];
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) boxes.push([[(c * w) / COLS, (r * h) / ROWS], [((c + 1) * w) / COLS, ((r + 1) * h) / ROWS]]);
    }
    const units = new Map<string, { color: string; ageMin: number | null }>();
    const coarse = new Map<string, { id: string; name: string; scale: string }>();
    let undated = false;
    let withheld = false;
    const step = () => {
      if (run !== keyRun || !live || paused) return;
      if (m.isMoving()) { keyDirty = true; return; }
      const t0 = performance.now();
      do {
        for (const f of m.queryRenderedFeatures(boxes.pop()!, { layers: ['geology-fill'] })) {
          const p = f.properties ?? {};
          const cs = coarseSources.get(p.source);
          if (cs) coarse.set(p.source, { id: p.source, ...cs });
          if (isDatedColor(p.color)) {
            const ageMin = typeof p.age_min_ma === 'number' ? p.age_min_ma : null;
            units.set(unitKey(p.color, ageMin), { color: p.color, ageMin });
          } else if (p.age_basis === 'withheld') withheld = true;
          else undated = true;
        }
      } while (boxes.length && performance.now() - t0 < 10);
      if (boxes.length) { onIdle(step); return; }
      publishKey({
        units: [...units.values()].sort((a, b) => (a.ageMin ?? 1e9) - (b.ageMin ?? 1e9) || a.color.localeCompare(b.color)),
        undated, withheld, coarse: [...coarse.values()], gapsLayer: !!m.getLayer('geology-gaps'),
      });
    };
    onIdle(step);
  }

  // ---------- map ----------
  async function createMap() {
    const t = terrain!;
    const [w, s, e, n] = t.bounds;
    checkTile = checkElevationTile(t);
    const m = map = new maplibregl.Map({
      container: container!,
      style: emptyStyle(),
      center: [(w + e) / 2, (s + n) / 2],
      zoom: 8,
      minZoom: 6,
      // the story goes on down to where the rock of its last scene covers the map (story/track.ts)
      maxZoom: options.maxTileZoom ? maxTileZoom + 1 : 15.3,
      maxPitch: MAX_PITCH,
      // at pitch 0 the view never leaves the elevation data; pitched views end in fog
      maxBounds: [[w, s], [e, n]],
      transformRequest: (url, type) => (type === 'Tile' ? requestTile(url) : { url }),
      renderWorldCopies: false,
      // more than an ordinary screen has: it smooths the ridge lines, which antialiasing here does not
      pixelRatio: PIXEL_RATIO,
      fadeDuration: reduceMotion ? 0 : 200,
      attributionControl: false,
      refreshExpiredTiles: false,
      maxTileCacheSize: TILE_CACHE,
      cooperativeGestures: pageOwnsFinger,
      centerClampedToGround: !pageOwnsFinger,
    });
    m.getCanvasContainer().appendChild(cross);
    for (const id of ['look', 'space', 'evening']) addFade(id, LOOK_MS, () => { lookChanged = true; });

    m.on('terrain', tuneTerrain);
    m.on('dataloading', () => setLoading(true));
    m.on('idle', () => {
      setLoading(false);
      if (keyDirty) computeKey();
    });
    m.on('sourcedata', (ev) => {
      if (!ev.tile) return;
      if (ev.sourceId === 'geology') keyDirty = true;
      if (ev.sourceId === 'dem') {
        if (ev.tile.dem) continueSlope(ev.tile.dem);
        wake(); // finer tiles change the height of the ground
      }
    });
    m.on('error', (ev) => console.warn('[terrain] map error:', ev.error?.message ?? ev));
    m.on('movestart', (ev) => { if ((ev as { originalEvent?: Event }).originalEvent) { gesture = moved = true; drift = null; } });
    m.on('move', () => { movedSince = true; wake(); });
    m.on('moveend', (ev) => {
      if ((ev as { originalEvent?: Event }).originalEvent) gesture = false;
      keyDirty = true;
    });
    m.on('render', watchFrameTime);
    m.on('click', (ev) => { void pick(ev.point); });
    m.getCanvas().addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape') clearPick();
      if (ev.key === 'Enter') void pick(new maplibregl.Point(...middle()));
    });
    m.on('webglcontextlost', () => {
      live = false;
      clearPick();
      contextListeners.forEach((cb) => cb('lost'));
    });
    m.on('webglcontextrestored', () => { setTimeout(() => { void rebuild(); }); });
    await new Promise<void>((resolve) => { m.once('load', () => resolve()); });
    if (disposed) return;
    live = true;
    if (state) void engine.setState(state);
  }

  /**
   * The WebGL context came back. MapLibre restores its style, but with one elevation source the drape stays
   * partly black (seen in 6.7), so the map is built again from the last state. Layers added by others are gone.
   */
  async function rebuild() {
    if (disposed) return;
    ice?.dispose();
    ice = null;
    sea = null;
    labels = null;
    faults = null;
    for (const c of [installs, installed, warmed, fades]) c.clear();
    if (state && given) state = { ...state, camera: { terrain: given } };
    given = drift = null;
    begun = moved = gesture = false;
    unseen = true;
    map!.remove();
    await createMap();
    await whenIdle();
    if (live) contextListeners.forEach((cb) => cb('restored'));
  }

  // ---------- engine ----------
  let paused = false;
  let beat = '';

  const engine: TerrainEngine = {
    kind: 'terrain',

    /** Creates the WebGL context, so call it in an idle moment. No tile is requested before the first camera. */
    async mount(el) {
      container = el;
      if (!document.getElementById('tg-engine-css')) {
        const style = document.createElement('style');
        style.id = 'tg-engine-css';
        style.textContent = ENGINE_CSS;
        document.head.appendChild(style);
      }
      if (!workerConfigured) {
        maplibregl.setWorkerUrl(workerUrl);
        workerConfigured = true;
      }
      terrain = await detectTerrain(dataBase);
      metas.set(DEM, { attribution: terrain.attribution, label: terrain.label });
      if (!disposed) await createMap();
    },

    async setState(next) {
      state = next;
      if (!live) return;
      const id = JSON.stringify([next.look, next.highlight, next.labels, next.ageMap, next.layers.map((l) => l.id)]);
      if (id !== beat) { beat = id; clearPick(); }
      const camera = next.camera.terrain;
      if (camera) { begin(camera); takeCamera(camera); }
      sync();
      emitStatus();
      await Promise.all(needs(next).map(install));
      if (state !== next) return;
      if (ice && fades.get(ICE)?.to) await ice.ready();
      await whenIdle();
    },

    setTime(unit, value) {
      if (!state) return;
      state = { ...state, time: { unit, value } };
      if (live && ice) sync();
    },

    setCamera(camera: GlobeCamera | TerrainCamera, durationMs = 0) {
      if (!('zoom' in camera)) return;
      if (!live) {
        if (state) state = { ...state, camera: { terrain: camera } };
        return;
      }
      begin(camera);
      if (durationMs <= 0 || reduceMotion) { takeCamera(camera); return; }
      given = { ...camera };
      moved = true;
      map!.easeTo({
        center: [camera.lon, camera.lat], zoom: camera.zoom, pitch: Math.min(MAX_PITCH, camera.pitch), bearing: camera.bearing,
        duration: durationMs, easing: (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2), essential: true,
      });
    },

    async preload(next) {
      if (!live) return;
      if (next.camera.terrain) {
        if (!begun) padding = next.padding ?? NO_PADDING;
        begin(next.camera.terrain);
      }
      await Promise.all(needs(next).map(install));
      if (!live) return;
      if (ice && next.layers.some((l) => l.id === ICE) && !fades.get(ICE)?.to) {
        ice.setTime(next.time.unit === 'ka' ? next.time.value : next.time.value * 1000);
        await ice.ready();
      }
      await Promise.all(needs(next).map(warm));
      if (!live) return;
      // hidden layers load no tiles: switch what comes next on, fully transparent
      for (const id of [...next.layers.map((l) => l.id), next.highlight ?? '']) {
        const f = fades.get(id);
        if (!f || f.value || f.to) continue;
        for (const layer of OVERLAYS[id]?.layers ?? (id === next.highlight ? [{ id: `geology-${id}` }] : [])) map!.setLayoutProperty(layer.id, 'visibility', 'visible');
      }
    },

    pause() {
      paused = unseen = true;
      clearPick();
      map?.stop();
      if (container) container.style.visibility = 'hidden';
    },

    resume() {
      if (!paused) return;
      paused = false;
      if (container) container.style.visibility = '';
      // the incoming state is applied without fades; from the next frame on the reader sees changes
      requestAnimationFrame(() => requestAnimationFrame(() => { if (!paused) unseen = false; }));
    },

    setLayerProgress(id, value) {
      const key = canonical(id);
      if (value === null) {
        if (held.delete(key) && live) sync();
        return;
      }
      if (held.get(key) === value) return;
      const first = !held.get(key);
      held.set(key, value);
      if (live && key === ICE && first) sync(); // it needs its time before it is seen
      else if (live) fadeTo(key, value);
    },

    setSea(next) {
      const { level, relief, dark } = seaState;
      if (next.level === level && next.relief === relief && next.dark === dark) return;
      const named = relief >= 0.96;
      seaState = next;
      if (!live || !map?.terrain) return;
      if (next.level > DRY || next.relief < 1) installSea(true);
      sea?.set(next);
      showSea();
      if (map.terrain.exaggeration !== next.relief) {
        map.terrain.exaggeration = next.relief;
        map.painter.terrainFacilitator.depthDirty = true;
      }
      if (named !== next.relief >= 0.96) sync();
      map.triggerRepaint();
    },

    onStatus(cb) {
      statusListeners.add(cb);
      cb(status());
      return () => { statusListeners.delete(cb); };
    },
    onPick(cb) {
      pickListeners.add(cb);
      return () => { pickListeners.delete(cb); };
    },
    onContext(cb) {
      contextListeners.add(cb);
      return () => { contextListeners.delete(cb); };
    },
    clearPick,

    resize() { map?.resize(); },

    dispose() {
      disposed = true;
      live = false;
      cancelAnimationFrame(raf);
      ice?.dispose();
      map?.remove();
      map = null;
      for (const l of [statusListeners, pickListeners, contextListeners, keyListeners]) l.clear();
    },

    getTerrainInfo: () => terrain,
    getMap: () => map,

    setGeologyFocus(next) {
      if (JSON.stringify(next) === JSON.stringify(focus)) return;
      focus = next;
      if (live && installed.has(GEOLOGY)) map!.setPaintProperty('geology-fill', 'fill-color', ageColor() as never);
    },
    onGeologyKey(cb) {
      keyListeners.add(cb);
      cb(lastKey);
      if (live && map!.loaded()) computeKey(); else keyDirty = true;
      return () => { keyListeners.delete(cb); };
    },
  };
  return engine;
}
