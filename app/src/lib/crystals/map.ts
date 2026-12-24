/**
 * The map of the crystal finder: the terrain engine under the aerial photo, the good ground in turquoise, the outlines and
 * numbers of the places, and the pin of a pressed spot. One MapLibre context, no globe. Unlike the story, one finger and the
 * wheel move the map.
 */
import { Marker, type CanvasSource, type GeoJSONSource } from 'maplibre-gl';
import { createTerrainEngine } from '../terrain';
import { readTileJson } from '../terrain/data';
import type { Box } from '../terrain/labels';
import type { SceneState, TerrainCamera, ViewPadding } from '../scene-api';
import { DATA } from './data';
import type { FinderGrid } from './grid';
import type { Find, GridInfo, Lang, LngLat, MapName, Place } from './types';

const PAPER = '#f4ede2';
const START: TerrainCamera = { lon: 11.664, lat: 46.533, zoom: 11.6, pitch: 56, bearing: 165 };
/** the ground around the area, so nobody gets lost */
const BOUNDS: [LngLat, LngLat] = [[11.36, 46.36], [12.06, 46.74]];
const PEAKS = ['langkofel', 'schlern', 'seceda', 'sass-rigais', 'plattkofel', 'marmolada'];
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
  /** where the names of towns and places are now */
  let taken: Box[] = [];
  const engine = createTerrainEngine({ gestures: 'map', maxTileZoom: o.touch ? 13 : 14, reduceMotion: o.reduceMotion, locale: o.lang, taken: () => taken });
  let padding = o.padding;
  const state: SceneState = {
    view: 'terrain', time: { unit: 'ma', value: 0 }, camera: { terrain: { ...START, zoom: o.startZoom } },
    layers: [{ id: 'dolomites-terrain', label: 'observed', source_ref: 'tarquini-2023' }],
    look: 'day', highlight: null, labels: PEAKS, padding,
  };
  engine.onContext((s) => { if (s === 'lost') o.onLost(); });
  engine.onStatus((s) => o.onCredits(s.attributions));
  void engine.setState(state); // so the engine can start at this camera
  const [outlines, names, photo] = await Promise.all([o.outlines, o.names, readTileJson('/data', 'terrain/ortho/tiles.json'), engine.mount(container)]);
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
  map.addSource('crystal-mask', {
    type: 'geojson',
    data: { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[[8, 44], [15, 44], [15, 49], [8, 49], [8, 44]], [...o.grid.corners, o.grid.corners[0]]] } },
  });
  const nothing = ['==', ['get', 'id'], ''] as never;
  const display = (d: string) => ['==', ['get', 'display'], d] as never;
  map.addLayer({ id: 'crystal-mask', type: 'fill', source: 'crystal-mask', paint: { 'fill-color': '#12151c', 'fill-opacity': 0.45 } }, labels);
  map.addLayer({ id: 'crystal-zones', type: 'line', source: 'crystal-zones', layout: { 'line-join': 'round' }, paint: { 'line-color': PAPER, 'line-opacity': 0.55, 'line-width': 1.3, 'line-dasharray': [4, 3] } }, labels);
  map.addLayer({ id: 'crystal-areas', type: 'fill', source: 'crystal-finds', filter: display('area'), paint: { 'fill-color': PAPER, 'fill-opacity': 0.16 } }, labels);
  map.addLayer({ id: 'crystal-places', type: 'line', source: 'crystal-places', filter: nothing, layout: { 'line-join': 'round' }, paint: { 'line-color': '#0d3b3b', 'line-width': 1.4, 'line-opacity': 0.75 } }, labels);
  map.addLayer({ id: 'crystal-open-edge', type: 'line', source: 'crystal-places', filter: nothing, layout: { 'line-join': 'round' }, paint: { 'line-color': '#12151c', 'line-opacity': 0.5, 'line-width': 6 } }, labels);
  map.addLayer({ id: 'crystal-open', type: 'line', source: 'crystal-places', filter: nothing, layout: { 'line-join': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': 2.6 } }, labels);
  map.addLayer({ id: 'crystal-rings', type: 'line', source: 'crystal-finds', filter: display('ring'), paint: { 'line-color': '#fff8ee', 'line-width': 2.2, 'line-dasharray': [2, 1.2] } }, labels);

  // Ladin first, the page's language below; two lines of one name are one too many
  const label = (n: MapName) => [...new Set([n.lad, o.lang === 'de' ? n.de : n.it ?? n.de])].filter(Boolean).join('\n');
  map.addSource('crystal-names', {
    type: 'geojson',
    data: { type: 'FeatureCollection', features: names.filter((n) => n.kind === 'town' || n.kind === 'hamlet').map((n) => ({ type: 'Feature', properties: { town: n.kind === 'town', label: label(n) }, geometry: { type: 'Point', coordinates: n.at } })) },
  });
  if (!map.getStyle()['font-faces']) map.setFontFaces({ 'Source Serif 4': '/fonts/source-serif-4-600.woff2' });
  for (const [id, town, minzoom, size] of [['crystal-hamlets', false, 12.7, 13], ['crystal-towns', true, 0, 16]] as const) {
    map.addLayer({
      id, type: 'symbol', source: 'crystal-names', minzoom, filter: ['==', ['get', 'town'], town] as never,
      layout: { 'text-field': ['get', 'label'], 'text-font': ['Source Serif 4'], 'text-size': size, 'text-max-width': 12, 'text-line-height': 1.1, 'text-padding': 4 },
      paint: { 'text-color': '#fff8ee', 'text-halo-color': 'rgba(18,22,34,0.85)', 'text-halo-width': 1.6, 'text-halo-blur': 0.4 },
    });
  }

  // ---------- numbers ----------
  // Plain elements that follow `move`. MapLibre's own markers read the depth buffer back for every one of them while the
  // camera flies, which a phone cannot afford.
  interface Mark { id: string; at: LngLat; el: HTMLElement; width: number; look: string }
  let marks: Mark[] = [];
  let open: string | null = null;
  const measure = document.createElement('canvas').getContext('2d')!;
  measure.font = '600 13px "Segoe UI", system-ui, sans-serif';

  const towns = names.filter((n) => n.kind === 'town').map((n) => ({ at: n.at, half: Math.max(...label(n).split('\n').map((l) => measure.measureText(l).width)) * 0.62 + 6 }));

  /** Best place first: a name where there is room, else its number, else a dot. */
  function layout() {
    taken = towns.map(({ at, half }): Box => { const { x, y } = map.project(at); return [x - half, y - 20, x + half, y + 20]; });
    const free = (x: number, y: number, w: number, h: number) => taken.every(([a, b, c, d]) => x + w < a || x > c || y + h < b || y > d);
    const width = canvas.clientWidth - (map.getPadding().right ?? 0); // read before anything is written, or every number costs a layout of the page
    const ordered = open ? [...marks].sort((a, b) => Number(b.id === open) - Number(a.id === open)) : marks;
    for (const m of ordered) {
      const { x, y } = map.project(m.at);
      const [left, top] = [x - 17, y - 17];
      const wide = 38 + m.width;
      const flip = left + wide > width; // the name goes to the other side of the number
      const from = flip ? left + 34 - wide : left;
      const as = m.id === open || free(from, top, wide, 34) ? 'named' : free(left, top, 34, 34) ? '' : 'dot';
      m.el.style.transform = `translate(${x - 22}px, ${y - 22}px)`;
      const look = `crystal-mark ${as}${flip ? ' flip' : ''}${m.id === open ? ' open' : ''}`;
      if (look !== m.look) m.el.className = m.look = look;
      if (as === 'named') taken.push([from, top, from + wide, top + 34]);
      else if (!as) taken.push([left, top, left + 34, top + 34]);
    }
  }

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
        el.append(Object.assign(document.createElement('b'), { textContent: String(n) }), Object.assign(document.createElement('span'), { textContent: place.title }));
        map.getCanvasContainer().append(el);
        return { id: place.id, at: place.point, el, width: Math.ceil(measure.measureText(place.title).width), look: '' };
      });
      for (const m of old.values()) m.el.remove();
      marks.forEach((m, i) => { m.el.style.zIndex = String(m.id === open ? 99 : 50 - i); });
      map.setFilter('crystal-places', ['in', ['get', 'id'], ['literal', marks.map((m) => m.id)]] as never);
      release();
      layout();
    },

    /** A place is open: white outline, its circles, the photo through the colour. null closes it. */
    open(place: Place | null, finds: Find[]) {
      open = place?.id ?? null;
      for (const id of ['crystal-open', 'crystal-open-edge']) map.setFilter(id, ['==', ['get', 'id'], open ?? ''] as never);
      map.getSource<GeoJSONSource>('crystal-finds')!.setData({ type: 'FeatureCollection', features: finds.filter((f) => f.display !== 'text').map(circle) });
      marks.forEach((m, i) => { m.el.style.zIndex = String(m.id === open ? 99 : 50 - i); });
      level = place ? GROUND.one : GROUND.all;
      fadeGrounds();
      layout();
    },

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

    resize() { engine.resize(); },
    dispose() { cancelAnimationFrame(fade); engine.dispose(); },
  };
}
export type CrystalMap = Awaited<ReturnType<typeof createCrystalMap>>;
