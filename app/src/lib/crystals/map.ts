/**
 * The map of the crystal finder: the terrain engine under the aerial photo, the good ground in turquoise, the outlines and
 * numbers of the places, and the pin of a pressed spot. One MapLibre context, no globe. Unlike the story, one finger and the
 * wheel move the map.
 */
import { Marker, type CanvasSource, type GeoJSONSource } from 'maplibre-gl';
import { createTerrainEngine } from '../terrain';
import { readTileJson } from '../terrain/data';
import type { SceneState, TerrainCamera, ViewPadding } from '../scene-api';
import { DATA } from './data';
import type { FinderGrid } from './grid';
import type { Find, GridInfo, Lang, LngLat, MapName, Place } from './types';

const PAPER = '#f4ede2';
const START: TerrainCamera = { lon: 11.664, lat: 46.533, zoom: 11.6, pitch: 56, bearing: 165 };
/** the ground around the area, so nobody gets lost */
const BOUNDS: [LngLat, LngLat] = [[11.36, 46.36], [12.06, 46.74]];
const PEAKS = ['langkofel', 'schlern', 'seceda', 'sass-rigais', 'plattkofel', 'marmolada'];
/** places with a number, and those with their name beside it; the others are dots */
const NUMBERS = 10, NAMES = 3;
/** the good ground: on the overview, and with a place open, where the photo should show through */
const GROUND = { all: 0.66, one: 0.4 };
const FADE_MS = 280;
/** zooms of the photo tiles above the overview picture */
const PHOTO = [13, 14];
const ANGLE: Record<string, number> = { N: 0, NE: 45, E: 90, SE: 135, S: 180, SW: 225, W: 270, NW: 315 };

export interface CrystalMapOptions {
  lang: Lang;
  grid: GridInfo;
  outlines: Promise<GeoJSON.FeatureCollection>;
  names: Promise<MapName[]>;
  touch: boolean;
  reduceMotion: boolean;
  padding: ViewPadding;
  /** a phone starts further out, so the alm still shows from edge to edge */
  startZoom: number;
  onPlace: (id: string) => void;
  onPress: (p: LngLat) => void;
  onTurn: (bearing: number, pitch: number) => void;
  onLost: () => void;
  /** credits of what the engine shows */
  onCredits: (lines: string[]) => void;
}

const none = { type: 'FeatureCollection' as const, features: [] };

function circle(f: Find): GeoJSON.Feature {
  const ring = Array.from({ length: 65 }, (_, i) => {
    const a = (i / 64) * 2 * Math.PI;
    return [
      f.lon! + (f.radius_m! * Math.cos(a)) / (111320 * Math.cos((f.lat! * Math.PI) / 180)),
      f.lat! + (f.radius_m! * Math.sin(a)) / 111320,
    ];
  });
  return { type: 'Feature', properties: { display: f.display }, geometry: { type: 'Polygon', coordinates: [ring] } };
}

/** The direction to look in, so that the good slopes of a place face the reader. */
function towards(facing: string[]): number {
  const x = facing.reduce((s, d) => s + Math.sin((ANGLE[d] * Math.PI) / 180), 0);
  const y = facing.reduce((s, d) => s + Math.cos((ANGLE[d] * Math.PI) / 180), 0);
  return (Math.atan2(x, y) * 180) / Math.PI + 180;
}

/** The square of whole tiles around `bounds`: what build_photo_overview.py joined. */
function tileCorners([w, s, e, n]: [number, number, number, number], z: number): [LngLat, LngLat, LngLat, LngLat] {
  const k = 2 ** z;
  const row = (lat: number) => Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * k);
  const lon = (x: number) => (x / k) * 360 - 180;
  const lat = (y: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / k))) * 180) / Math.PI;
  const [left, right] = [lon(Math.floor(((w + 180) / 360) * k)), lon(Math.floor(((e + 180) / 360) * k) + 1)];
  const [top, bottom] = [lat(row(n)), lat(row(s) + 1)];
  return [[left, top], [right, top], [right, bottom], [left, bottom]];
}

/** soft at both ends, and never much faster in the middle than on average */
const smooth = (t: number) => (1 - Math.cos(Math.PI * t)) / 2;

export async function createCrystalMap(container: HTMLElement, o: CrystalMapOptions) {
  const engine = createTerrainEngine({ gestures: 'map', maxTileZoom: o.touch ? 13 : 14, reduceMotion: o.reduceMotion, locale: o.lang });
  let padding = o.padding;
  const state: SceneState = {
    view: 'terrain', time: { unit: 'ma', value: 0 }, camera: { terrain: { ...START, zoom: o.startZoom } },
    layers: [{ id: 'dolomites-terrain', label: 'observed', source_ref: 'tarquini-2023' }],
    look: 'day', highlight: null, labels: [], padding,
  };
  engine.onContext((s) => { if (s === 'lost') o.onLost(); });
  engine.onStatus((s) => o.onCredits(s.attributions));
  void engine.setState(state); // so the engine can start at this camera
  const [outlines, names, photo, peaks] = await Promise.all([
    o.outlines, o.names, readTileJson('/data', 'terrain/ortho/tiles.json'),
    fetch('/data/terrain/peaks.geojson').then((r) => r.json() as Promise<GeoJSON.FeatureCollection<GeoJSON.Point>>).catch(() => none as never),
    engine.mount(container),
  ]);
  const map = engine.getMap()!;

  map.setMaxZoom(15);
  map.setMaxBounds(BOUNDS);
  map.setPadding(padding);
  void engine.setState(state);

  const canvas = map.getCanvas();
  /** the ground is drawn once into textures: draw them again after a change of paint */
  const release = () => { map.terrain?.tileManager.releaseAllRTT(); map.triggerRepaint(); };

  // ---------- layers: photo and colours on top of the painted light, lines above them ----------
  const style = map.getStyle().layers;
  const labels = style.find((l) => l.type === 'symbol')?.id;
  const light = style.findLastIndex((l) => l.type === 'hillshade' || l.type === 'color-relief');
  const aboveLight = style[light + 1]?.id;
  if (photo) {
    // one picture of the whole area below, the sharp tiles above it from the zoom where they show more
    map.addSource('crystal-overview', { type: 'image', url: `${DATA}/photo-overview.webp`, coordinates: tileCorners(photo.bounds, photo.minzoom) });
    map.addLayer({ id: 'crystal-overview', type: 'raster', source: 'crystal-overview', paint: { 'raster-fade-duration': 0 } }, aboveLight);
    for (const z of PHOTO) {
      map.addSource(`crystal-photo-${z}`, { type: 'raster', tiles: [photo.tiles], tileSize: 512, minzoom: z, maxzoom: z, bounds: photo.bounds });
      map.addLayer({ id: `crystal-photo-${z}`, type: 'raster', source: `crystal-photo-${z}`, minzoom: z - 0.5, paint: { 'raster-fade-duration': 0 } }, aboveLight);
    }
  }
  // two pictures of the good ground: a new choice is drawn into the hidden one, then they change places
  const grounds = [0, 1].map((i) => {
    const picture = Object.assign(document.createElement('canvas'), { width: o.grid.cols, height: o.grid.rows });
    map.addSource(`ground-${i}`, { type: 'canvas', canvas: picture, coordinates: o.grid.corners, animate: false } as never);
    map.addLayer({ id: `ground-${i}`, type: 'raster', source: `ground-${i}`, paint: { 'raster-opacity': 0, 'raster-fade-duration': 0 } }, aboveLight);
    return { picture, opacity: 0 };
  });
  map.addSource('crystal-places', { type: 'geojson', data: outlines, tolerance: 0.2 });
  map.addSource('crystal-zones', { type: 'geojson', data: `${DATA}/zones.geojson`, tolerance: 0.2 });
  map.addSource('crystal-finds', { type: 'geojson', data: none, tolerance: 0.1 });
  // outside our area the picture gets darker step by step, not at a hard edge
  const middle = [0, 1].map((k) => o.grid.corners.reduce((s, c) => s + c[k], 0) / 4);
  const wider = (by: number) => [...o.grid.corners, o.grid.corners[0]].map((c) => c.map((v, k) => middle[k] + (v - middle[k]) * by));
  map.addSource('crystal-mask', {
    type: 'geojson', tolerance: 0,
    data: { type: 'FeatureCollection', features: Array.from({ length: 12 }, (_, i) => ({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[[8, 44], [15, 44], [15, 49], [8, 49], [8, 44]], wider(1 + i * 0.006)] } })) },
  });
  const nothing = ['==', ['get', 'id'], ''] as never;
  const display = (d: string) => ['==', ['get', 'display'], d] as never;
  map.addLayer({ id: 'crystal-mask', type: 'fill', source: 'crystal-mask', paint: { 'fill-color': '#12151c', 'fill-opacity': 0.048, 'fill-antialias': false } }, labels);
  map.addLayer({ id: 'crystal-zones', type: 'line', source: 'crystal-zones', layout: { 'line-join': 'round' }, paint: { 'line-color': PAPER, 'line-opacity': 0, 'line-width': 1.3, 'line-dasharray': [4, 3] } }, labels);
  map.addLayer({ id: 'crystal-areas', type: 'fill', source: 'crystal-finds', filter: display('area'), paint: { 'fill-color': PAPER, 'fill-opacity': 0.16 } }, labels);
  map.addLayer({ id: 'crystal-places', type: 'line', source: 'crystal-places', filter: nothing, layout: { 'line-join': 'round' }, paint: { 'line-color': '#0d3b3b', 'line-width': 1.4, 'line-opacity': 0.75 } }, labels);
  map.addLayer({ id: 'crystal-open-edge', type: 'line', source: 'crystal-places', filter: nothing, layout: { 'line-join': 'round' }, paint: { 'line-color': '#12151c', 'line-opacity': 0.5, 'line-width': 6 } }, labels);
  map.addLayer({ id: 'crystal-open', type: 'line', source: 'crystal-places', filter: nothing, layout: { 'line-join': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': 2.6 } }, labels);
  map.addLayer({ id: 'crystal-rings', type: 'line', source: 'crystal-finds', filter: display('ring'), paint: { 'line-color': '#fff8ee', 'line-width': 2.2, 'line-dasharray': [2, 1.2] } }, labels);

  // Towns and peaks, each with one name in the language of the page; the Ladin name of a place stands on its card.
  // They give way to the names and numbers of the places: layout() below.
  const nameOf = (n: MapName) => (o.lang === 'de' ? n.de : n.it ?? n.de) ?? n.lad!;
  const lands = [
    ...names.filter((n) => n.kind === 'town').map((n) => ({ name: nameOf(n).replace(/ (Val Gardena|in Gröden)$/, ''), at: n.at, peak: false })),
    ...peaks.features.filter((f) => PEAKS.includes(f.properties!.id)).map((f) => ({ name: String(f.properties![o.lang === 'it' ? 'name_it' : 'name_de']), at: f.geometry.coordinates as LngLat, peak: true })),
  ].map((l, id) => ({ ...l, id, width: 0, on: false, opacity: 0 }));
  const FAMILY = 'Source Serif 4';
  map.addSource('crystal-names', {
    type: 'geojson',
    data: { type: 'FeatureCollection', features: lands.map(({ id, name, at, peak }) => ({ type: 'Feature', id, properties: { name, peak }, geometry: { type: 'Point', coordinates: at } })) },
  });
  if (!map.getStyle()['font-faces']) map.setFontFaces({ [FAMILY]: '/fonts/source-serif-4-600.woff2' });
  map.addLayer({
    id: 'crystal-names', type: 'symbol', source: 'crystal-names',
    layout: {
      'text-field': ['get', 'name'], 'text-font': [FAMILY], 'text-size': 16, 'text-max-width': 20, 'text-allow-overlap': true,
      'text-anchor': ['case', ['get', 'peak'], 'bottom', 'center'], 'text-offset': ['case', ['get', 'peak'], ['literal', [0, -0.5]], ['literal', [0, 0]]],
    },
    paint: { 'text-color': '#fffdf8', 'text-halo-color': 'rgba(16,20,29,0.8)', 'text-halo-width': 1.5, 'text-halo-blur': 0.5, 'text-opacity': ['number', ['feature-state', 'opacity'], 0] },
  });

  // ---------- numbers ----------
  // Plain elements that follow `move`. MapLibre's own markers read the depth buffer back for every one of them while the
  // camera flies, which a phone cannot afford.
  interface Mark { id: string; at: LngLat; el: HTMLElement; width: number; look: string }
  let marks: Mark[] = [];
  let open: string | null = null;
  /** the place under the pointer, on the map or in the list */
  let pointed: string | null = null;
  const measure = document.createElement('canvas').getContext('2d')!;
  measure.font = `600 16px "${FAMILY}", Georgia, serif`;
  void document.fonts.load(measure.font).then(() => {
    for (const l of lands) l.width = measure.measureText(l.name).width;
    for (const m of marks) m.width = measure.measureText(m.el.dataset.name!).width;
    layout();
  });

  /** pixels that the page has laid over the map */
  let cover = o.padding;
  type Box = [left: number, top: number, right: number, bottom: number];
  /** Numbers for the best ten, names for the best three, the open and the pointed one, dots for the rest. Nothing overlaps. */
  function layout() {
    // read before anything is written, or every number costs a layout of the page
    const w = canvas.clientWidth, h = canvas.clientHeight, pad = cover;
    // free of the bar above, the lines below, and the buttons at the right of a desktop
    const taken: Box[] = [[0, 0, w, pad.top], [0, h - pad.bottom, w, h], [w - 72, 0, w, o.touch ? 0 : 220]];
    const free = ([a, b, c, d]: Box, self?: Box) => a > pad.left && c < w - pad.right && taken.every((t) => t === self || c < t[0] || a > t[2] || d < t[1] || b > t[3]);
    const first = (m: Mark) => (m.id === open ? 0 : m.id === pointed ? 1 : 2);
    const seen = marks.map((m, i) => ({ m, i, at: map.project(m.at), box: undefined as Box | undefined, as: 'dot' })).sort((a, b) => first(a.m) - first(b.m) || a.i - b.i);
    for (const s of seen) {
      const box: Box = [s.at.x - 15, s.at.y - 15, s.at.x + 15, s.at.y + 15];
      if (first(s.m) < 2 || (s.i < NUMBERS && taken.every((t) => box[2] < t[0] || box[0] > t[2] || box[3] < t[1] || box[1] > t[3]))) { taken.push((s.box = box)); s.as = ''; }
    }
    for (const s of seen) if (!s.box) taken.push([s.at.x - 7, s.at.y - 7, s.at.x + 7, s.at.y + 7]);
    for (const s of seen) {
      if (first(s.m) === 2 && s.i >= NAMES) continue;
      const { x, y } = s.at, right: Box = [x - 15, y - 13, x + 24 + s.m.width, y + 13], left: Box = [x - 24 - s.m.width, y - 13, x + 15, y + 13];
      // the open one shows its name even over others, but never cut off: the card says it too
      const whole = right[2] < w - pad.right;
      const flip = !free(right, s.box) && (free(left, s.box) || (first(s.m) < 2 && !whole));
      if (flip ? left[0] < pad.left : !whole) continue;
      if (first(s.m) === 2 && !free(flip ? left : right, s.box)) continue;
      s.as = flip ? 'named flip' : 'named';
      taken.push(flip ? left : right);
    }
    for (const { m, at, as } of seen) {
      m.el.style.transform = `translate(${at.x - 22}px, ${at.y - 22}px)`;
      // behind the lines of the page, or behind the way back on a phone
      const under = m.id !== open && (at.y > h - pad.bottom || (!pad.left && at.x < 64 && at.y < 64));
      const look = `crystal-mark ${as}${m.id === open ? ' open' : ''}${under ? ' under' : ''}`;
      if (look !== m.look) m.el.className = m.look = look;
    }
    let changed = false;
    for (const l of lands) {
      const { x, y } = map.project(l.at), half = l.width / 2 + 6;
      const box: Box = l.peak ? [x - half, y - 32, x + half, y - 4] : [x - half, y - 13, x + half, y + 13];
      const on = l.width > 0 && free(box);
      if (on) taken.push(box);
      if (on !== l.on) { l.on = on; changed = true; }
    }
    if (changed) fadeNames();
  }

  let naming = 0;
  /** Towns and peaks that have to give way fade out, and in again. */
  function fadeNames() {
    cancelAnimationFrame(naming);
    let last = performance.now();
    const step = () => {
      const now = performance.now(), by = o.reduceMotion ? 1 : (now - last) / 200;
      last = now;
      let busy = false;
      for (const l of lands) {
        const to = l.on ? 1 : 0;
        if (l.opacity === to) continue;
        l.opacity = to ? Math.min(1, l.opacity + by) : Math.max(0, l.opacity - by);
        map.setFeatureState({ source: 'crystal-names', id: l.id }, { opacity: l.opacity });
        busy ||= l.opacity !== to;
      }
      if (busy) naming = requestAnimationFrame(step);
    };
    naming = requestAnimationFrame(step);
  }
  function point(id: string | null) {
    if (pointed === id) return;
    pointed = id;
    stack();
    layout();
  }
  const stack = () => marks.forEach((m, i) => { m.el.style.zIndex = String(m.id === open ? 99 : m.id === pointed ? 98 : 50 - i); });
  /** the borders of the protected areas: with a place open, or when the reader asks for ground outside them */
  let borders = false;
  const showZones = () => { map.setPaintProperty('crystal-zones', 'line-opacity', open || borders ? 0.55 : 0); };

  // ---------- input ----------
  // Presses are taken before MapLibre sees them: the engine would answer them too, by loading the story's geology tiles
  // and outlining the rock from another map. A press is a click without a drag.
  let from = [0, 0];
  container.addEventListener('pointerdown', (e) => { from = [e.clientX, e.clientY]; }, true);
  container.addEventListener('click', (e) => {
    e.stopPropagation();
    if (Math.hypot(e.clientX - from[0], e.clientY - from[1]) > 6) return;
    const mark = (e.target as Element).closest<HTMLElement>('.crystal-mark');
    if (mark) return o.onPlace(mark.dataset.id!);
    const box = canvas.getBoundingClientRect();
    const p = map.unproject([e.clientX - box.left, e.clientY - box.top]);
    o.onPress([p.lng, p.lat]);
  }, true);
  if (!o.touch) {
    container.addEventListener('pointerover', (e) => point((e.target as Element).closest<HTMLElement>('.crystal-mark')?.dataset.id ?? null));
    container.addEventListener('pointerleave', () => point(null));
  }
  container.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.target !== canvas) return;
    e.preventDefault();
    e.stopPropagation();
    const { left, right, top, bottom } = map.getPadding() as Required<ViewPadding>;
    const p = map.unproject([left + (canvas.clientWidth - left - right) / 2, top + (canvas.clientHeight - top - bottom) / 2]);
    o.onPress([p.lng, p.lat]);
  }, true);
  map.on('move', () => { layout(); o.onTurn(map.getBearing(), map.getPitch()); });
  map.on('idle', layout); // finer relief has arrived: the ground under the numbers moved
  // Phones: the sharpest photo tiles wait until the camera rests. Unpacking them on the way costs a third of the frames.
  let photoOn = true;
  if (photo && o.touch) {
    const sharp = (on: boolean) => { if (photoOn) map.setLayoutProperty(`crystal-photo-${PHOTO[1]}`, 'visibility', on ? 'visible' : 'none'); };
    map.on('movestart', () => sharp(false));
    map.on('moveend', () => { sharp(true); release(); });
  }

  // ---------- colours ----------
  const pin = new Marker({ element: Object.assign(document.createElement('div'), { className: 'crystal-pin' }), anchor: 'center', opacityWhenCovered: '1' });
  let front = 0;
  let level = GROUND.all;
  let fade = 0;
  let current = '';

  /** Bring the front picture to the level of now and the other one to nothing. */
  function fadeGrounds() {
    cancelAnimationFrame(fade);
    const start = grounds.map((g) => g.opacity), t0 = performance.now();
    const step = () => {
      const t = o.reduceMotion ? 1 : Math.min(1, (performance.now() - t0) / FADE_MS);
      grounds.forEach((g, i) => {
        g.opacity = start[i] + ((i === front ? level : 0) - start[i]) * t * (2 - t);
        map.setPaintProperty(`ground-${i}`, 'raster-opacity', g.opacity);
      });
      release();
      if (t < 1) fade = requestAnimationFrame(step);
    };
    step();
  }

  // ---------- camera ----------
  const ms = (n: number) => (o.reduceMotion ? 0 : n);
  /** from the middle of the map's own padding to the middle of the space that is free now */
  const offset = (c: ViewPadding): [number, number] => {
    const p = padding;
    return [(c.left - c.right - p.left + p.right) / 2, (c.top - c.bottom - p.top + p.bottom) / 2];
  };
  type View = { center: LngLat; zoom: number; pitch: number; bearing: number };
  /** One movement that starts and ends softly. A finger or the wheel takes over at any moment. */
  function fly(v: View, cover: ViewPadding) {
    const c = map.getCenter();
    const km = Math.hypot((v.center[0] - c.lng) * 76.5, (v.center[1] - c.lat) * 111.3);
    const turn = Math.abs(((v.bearing - map.getBearing() + 540) % 360) - 180);
    // MapLibre keeps the height of the old centre for the whole flight: a higher place would end up above the middle, or out
    // of view. So aim behind it, where the line of sight through the place meets that height.
    const rise = (map.queryTerrainElevation(v.center) ?? 0) - map.getCenterElevation();
    const behind = rise * Math.tan((v.pitch * Math.PI) / 180), way = (v.bearing * Math.PI) / 180;
    const center: LngLat = [v.center[0] + (behind * Math.sin(way)) / 76500, v.center[1] + (behind * Math.cos(way)) / 111300];
    map.flyTo({ ...v, center, offset: offset(cover), curve: 1.15, easing: smooth, duration: ms(Math.min(3200, 1400 + 130 * km + 6 * turn)), essential: true });
  }

  if (import.meta.env.DEV) Object.assign(window, { __crystalMap: map }); // for the screenshot tools

  return {
    /** resolves when everything in view is drawn for the first time */
    ready: new Promise<void>((resolve) => { if (map.loaded() && map.areTilesLoaded()) resolve(); else map.once('idle', () => resolve()); }),
    hasPhoto: photo !== null,

    /** The good ground of one kind, or of all; faded over the last one. */
    ground(grid: FinderGrid, kind: string, outside: boolean) {
      if (current === `${kind} ${outside}`) return;
      current = `${kind} ${outside}`;
      borders = outside;
      showZones();
      front = 1 - front;
      grounds[front].picture.getContext('2d')!.putImageData(grid.draw(kind, outside), 0, 0);
      const source = map.getSource<CanvasSource>(`ground-${front}`)!;
      source.play(); // copies the picture once, then stands still again
      source.pause();
      fadeGrounds();
    },

    /** Numbers and outlines of the places on the list, best first. */
    places(list: { place: Place; n: number }[]) {
      const old = new Map(marks.map((m) => [m.id, m]));
      marks = list.map(({ place, n }) => {
        const found = old.get(place.id);
        old.delete(place.id);
        if (found) { found.el.querySelector('b')!.textContent = String(n); return found; }
        const el = document.createElement('div');
        el.dataset.id = place.id;
        el.dataset.name = place.title;
        el.append(Object.assign(document.createElement('b'), { textContent: String(n) }), Object.assign(document.createElement('span'), { textContent: place.title }));
        map.getCanvasContainer().append(el);
        return { id: place.id, at: place.point, el, width: measure.measureText(place.title).width, look: '' };
      });
      for (const m of old.values()) m.el.remove();
      stack();
      map.setFilter('crystal-places', ['in', ['get', 'id'], ['literal', marks.map((m) => m.id)]] as never);
      release();
      layout();
    },

    /** A place is open: white outline, its circles, the photo through the colour. null closes it. */
    open(place: Place | null, finds: Find[]) {
      open = place?.id ?? null;
      for (const id of ['crystal-open', 'crystal-open-edge']) map.setFilter(id, ['==', ['get', 'id'], open ?? ''] as never);
      map.getSource<GeoJSONSource>('crystal-finds')!.setData({ type: 'FeatureCollection', features: finds.filter((f) => f.display !== 'text').map(circle) });
      stack();
      showZones();
      level = place ? GROUND.one : GROUND.all;
      fadeGrounds();
      layout();
    },

    /** The pointer is on a row of the list: its place shows its name. */
    point,

    pin(p: LngLat | null) { if (p) pin.setLngLat(p).addTo(map); else pin.remove(); },

    /** Fly to a place and look at its slopes; `cover` are the pixels that panels take. */
    visit(p: Place, cover: ViewPadding) {
      const [w, s, e, n] = p.box;
      const metres = Math.max(500, Math.hypot((e - w) * 76500, (n - s) * 111300));
      const free = Math.min(canvas.clientWidth - cover.left - cover.right, 1.6 * (canvas.clientHeight - cover.top - cover.bottom));
      const zoom = Math.max(12.6, Math.min(14.3, Math.log2((78271.5 * Math.cos((p.point[1] * Math.PI) / 180) * free * 0.8) / metres)));
      fly({ center: [(w + e) / 2, (s + n) / 2], zoom, pitch: 58, bearing: towards(p.facing) }, cover);
    },
    /** Fly to where several places are in view together. */
    visitAll(places: Place[], cover: ViewPadding) {
      const box = [0, 1, 2, 3].map((i) => Math[i < 2 ? 'min' : 'max'](...places.map((p) => p.box[i])));
      const metres = Math.hypot((box[2] - box[0]) * 76500, (box[3] - box[1]) * 111300);
      const free = Math.min(canvas.clientWidth - cover.left - cover.right, 1.1 * (canvas.clientHeight - cover.top - cover.bottom));
      const zoom = Math.log2((78271.5 * Math.cos((box[1] * Math.PI) / 180) * free * 0.7) / metres);
      fly({ center: [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2], zoom, pitch: START.pitch, bearing: START.bearing }, cover);
    },
    /** Fly to a spot and keep the direction. */
    show(p: LngLat, cover: ViewPadding, zoom = 13.6) { fly({ center: p, zoom, pitch: map.getPitch(), bearing: map.getBearing() }, cover); },
    /** What the camera sees now, to come back to; `offset` is not part of it, so ask only with nothing open. */
    view(): View { const c = map.getCenter(); return { center: [c.lng, c.lat], zoom: map.getZoom(), pitch: map.getPitch(), bearing: map.getBearing() }; },
    goBack(v: View) { fly(v, padding); },

    /** Move only when the point is covered by a panel or outside the view. */
    keepVisible(p: LngLat, cover: ViewPadding) {
      const at = map.project(p);
      const w = canvas.clientWidth, h = canvas.clientHeight, gap = 40;
      const free = at.x > cover.left + gap && at.x < w - cover.right - gap && at.y > cover.top + gap && at.y < h - cover.bottom - gap;
      if (!free) map.easeTo({ center: p, offset: offset(cover), duration: ms(600), easing: smooth, essential: true });
    },

    /** The window changed between panel and sheet: a new resting frame for the camera. */
    frame(p: ViewPadding) {
      padding = p;
      void engine.setState({ ...state, camera: {}, padding });
    },

    zoom(by: number) { map.easeTo({ zoom: map.getZoom() + by, duration: ms(300) }); },
    tilt() {
      const flat = map.getPitch() < 20;
      map.easeTo({ pitch: flat ? START.pitch : 0, bearing: flat ? START.bearing : 0, duration: ms(1200), easing: smooth, essential: true });
    },
    photo(on: boolean) {
      photoOn = on;
      for (const id of ['crystal-overview', ...PHOTO.map((z) => `crystal-photo-${z}`)]) map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none');
      release();
    },

    /** The page covers these pixels now: names keep out of them. */
    cover(c: ViewPadding) { cover = c; layout(); },

    resize() { engine.resize(); },
    dispose() {
      cancelAnimationFrame(fade);
      cancelAnimationFrame(naming);
      lands.length = 0; // the pointer can still leave a number, and layout() would fade the names again
      engine.dispose();
    },
  };
}
export type CrystalMap = Awaited<ReturnType<typeof createCrystalMap>>;
