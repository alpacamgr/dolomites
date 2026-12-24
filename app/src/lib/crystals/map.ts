/**
 * The map of the crystal page: the terrain engine with the crystal layers, the pin, the outline of the pressed rock
 * and the flags of the game. One MapLibre context, no globe. Unlike the story, one finger and the wheel move the map.
 */
import { LngLatBounds, Marker, type GeoJSONSource } from 'maplibre-gl';
import { createTerrainEngine } from '../terrain';
import { readTileJson } from '../terrain/data';
import type { SceneState, TerrainCamera, ViewPadding } from '../scene-api';
import { DATA } from './data';
import type { CrystalGrid, LngLat } from './score';
import type { Find, Lang } from './types';

const CRYSTAL = '#5fd0c5';
const PAPER = '#f4ede2';
const EDGE = 'rgba(18,22,34,0.75)';
const START: TerrainCamera = { lon: 11.665, lat: 46.545, zoom: 11.7, pitch: 58, bearing: 160 };
/** the ground around the area, so nobody gets lost */
const BOUNDS: [LngLat, LngLat] = [[11.36, 46.36], [12.06, 46.74]];
const PEAKS = ['langkofel', 'schlern', 'plattkofel', 'puflatsch', 'seceda', 'santnerspitze', 'sass-rigais', 'marmolada'];
const FADE_MS = 700;
/** colours of the classes, in the order they are drawn, with their opacity */
const COLOURS: [layer: string, opacity: number][] = [['crystal-2', 0.58], ['crystal-1', 0.9]];

export interface CrystalMapOptions {
  lang: Lang;
  finds: Find[];
  touch: boolean;
  reduceMotion: boolean;
  padding: ViewPadding;
  /** a phone starts further out, so the alm still shows from edge to edge */
  startZoom: number;
  onPress: (p: LngLat) => void;
  /** the reader moved the map by hand */
  onGesture: () => void;
  onTurn: (bearing: number, pitch: number) => void;
  onLost: () => void;
  /** credits of what the engine shows */
  onCredits: (lines: string[]) => void;
}

const line = (coordinates: LngLat[][]) => ({ type: 'Feature' as const, properties: {}, geometry: { type: 'MultiLineString' as const, coordinates } });
const none = { type: 'FeatureCollection' as const, features: [] };

function circle(f: Find) {
  const ring: LngLat[] = [];
  for (let i = 0; i <= 64; i++) {
    const a = (i / 64) * 2 * Math.PI;
    ring.push([
      f.lon! + (f.radius_m! * Math.cos(a)) / (111320 * Math.cos((f.lat! * Math.PI) / 180)),
      f.lat! + (f.radius_m! * Math.sin(a)) / 111320,
    ]);
  }
  return ring;
}

/** 45 degree hatch that repeats without a seam. */
function hatch(stroke: string, width: number, ground: string): ImageData {
  const s = 24;
  const ctx = Object.assign(document.createElement('canvas'), { width: s, height: s }).getContext('2d')!;
  ctx.fillStyle = ground;
  ctx.fillRect(0, 0, s, s);
  ctx.strokeStyle = stroke;
  ctx.lineWidth = width;
  for (const o of [-s, 0, s]) {
    for (const k of [0, s / 2]) {
      ctx.beginPath();
      ctx.moveTo(o + k - 2, s + 2);
      ctx.lineTo(o + k + s + 2, -2);
      ctx.stroke();
    }
  }
  return ctx.getImageData(0, 0, s, s);
}

export async function createCrystalMap(container: HTMLElement, o: CrystalMapOptions) {
  // `gestures` and `maxTileZoom` belong to the version 2 engine; `lock` keeps the page-scroll gestures of the first one off
  const engine = createTerrainEngine({ gestures: 'map', maxTileZoom: o.touch ? 13 : 14, lock: true, reduceMotion: o.reduceMotion, locale: o.lang, background: '#4a4552' } as Parameters<typeof createTerrainEngine>[0]);
  let padding = o.padding;
  const state: SceneState = {
    view: 'terrain', time: { unit: 'ma', value: 0 }, camera: { terrain: { ...START, zoom: o.startZoom } },
    layers: [{ id: 'dolomites-terrain', label: 'observed', source_ref: 'tarquini-2023' }],
    look: 'dusk', highlight: null, labels: PEAKS, padding,
  };
  engine.onContext?.((s) => { if (s === 'lost') o.onLost(); });
  engine.onStatus((s) => o.onCredits(s.attributions));
  void engine.setState(state); // so the engine can start at this camera
  await engine.mount(container);
  const map = engine.getMap()!;
  map.getCanvas().addEventListener('webglcontextlost', o.onLost);

  container.style.touchAction = 'none';
  map.cooperativeGestures.disable();
  for (const h of [map.scrollZoom, map.dragPan, map.dragRotate, map.keyboard, map.touchZoomRotate, map.touchPitch]) h.enable();
  map.setMaxZoom(15);
  map.setMaxBounds(BOUNDS);
  map.setPadding(padding);
  void engine.setState(state);

  const canvas = map.getCanvas();
  const release = () => { map.terrain?.tileManager.releaseAllRTT(); map.triggerRepaint(); };

  // ---------- layers: colours on top of the painted light, which would turn them pink, lines above them ----------
  const style = map.getStyle().layers;
  const labels = style.find((l) => l.type === 'symbol')?.id;
  const light = style.findLastIndex((l) => l.type === 'hillshade' || l.type === 'color-relief');
  const aboveLight = style[light + 1]?.id;
  map.addImage('crystal-hatch', hatch(CRYSTAL, 2.8, 'rgba(47,127,128,0.34)'), { pixelRatio: 2 });
  map.addImage('grey-hatch', hatch('rgba(185,179,168,0.42)', 2, 'rgba(18,21,28,0.18)'), { pixelRatio: 2 });
  map.addSource('crystal-classes', { type: 'geojson', data: `${DATA}/classes.geojson`, tolerance: 0.2 });
  map.addSource('crystal-zones', { type: 'geojson', data: `${DATA}/zones.geojson`, tolerance: 0.2 });
  for (const id of ['crystal-none', 'crystal-mask', 'crystal-outline']) map.addSource(id, { type: 'geojson', data: none, tolerance: 0.1 });
  const shown = o.finds.filter((f) => f.display !== 'text');
  map.addSource('crystal-finds', {
    type: 'geojson',
    data: {
      type: 'FeatureCollection',
      features: shown.flatMap((f) => [
        { type: 'Feature' as const, properties: { display: f.display }, geometry: { type: 'Polygon' as const, coordinates: [circle(f)] } },
        { type: 'Feature' as const, properties: { name: f.names[o.lang].replace(/ \(.*/, ''), display: f.display }, geometry: { type: 'Point' as const, coordinates: [f.lon!, f.lat!] } },
      ]),
    },
  });
  const ofClass = (c: number) => ['==', ['get', 'class'], c] as never;
  const of = (type: string, display?: string) => ['all', ['==', ['geometry-type'], type], ...(display ? [['==', ['get', 'display'], display]] : [])] as never;
  map.addLayer({ id: 'crystal-2', type: 'fill', source: 'crystal-classes', filter: ofClass(2), paint: { 'fill-color': CRYSTAL, 'fill-opacity': COLOURS[0][1], 'fill-antialias': false } }, aboveLight);
  map.addLayer({ id: 'crystal-1', type: 'fill', source: 'crystal-classes', filter: ofClass(1), paint: { 'fill-pattern': 'crystal-hatch', 'fill-opacity': COLOURS[1][1], 'fill-antialias': false } }, aboveLight);
  map.addLayer({ id: 'crystal-none', type: 'fill', source: 'crystal-none', paint: { 'fill-pattern': 'grey-hatch' } }, labels);
  map.addLayer({ id: 'crystal-mask', type: 'fill', source: 'crystal-mask', paint: { 'fill-color': '#12151c', 'fill-opacity': 0.5 } }, labels);
  map.addLayer({ id: 'crystal-zones', type: 'line', source: 'crystal-zones', layout: { 'line-join': 'round' }, paint: { 'line-color': PAPER, 'line-opacity': 0.6, 'line-width': 1.2, 'line-dasharray': [4, 3] } }, labels);
  map.addLayer({ id: 'crystal-areas', type: 'fill', source: 'crystal-finds', filter: of('Polygon', 'area'), paint: { 'fill-color': PAPER, 'fill-opacity': 0.13 } }, labels);
  map.addLayer({ id: 'crystal-areas-edge', type: 'line', source: 'crystal-finds', filter: of('Polygon', 'area'), paint: { 'line-color': PAPER, 'line-opacity': 0.35, 'line-width': 5, 'line-blur': 5 } }, labels);
  map.addLayer({ id: 'crystal-rings-edge', type: 'line', source: 'crystal-finds', filter: of('Polygon', 'ring'), paint: { 'line-color': '#12151c', 'line-opacity': 0.55, 'line-width': 5 } }, labels);
  map.addLayer({ id: 'crystal-rings', type: 'line', source: 'crystal-finds', filter: of('Polygon', 'ring'), paint: { 'line-color': '#fff8ee', 'line-width': 2.4 } }, labels);
  map.addLayer({ id: 'crystal-outline', type: 'line', source: 'crystal-outline', layout: { 'line-join': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': ['interpolate', ['linear'], ['zoom'], 11.5, 1.2, 13.5, 2.2] } }, labels);
  if (!map.getStyle()['font-faces']) map.setFontFaces({ 'Source Serif 4': '/fonts/source-serif-4-600.woff2' });
  map.addLayer({
    id: 'crystal-names', type: 'symbol', source: 'crystal-finds', filter: of('Point'), minzoom: 12.6,
    layout: { 'text-field': ['get', 'name'], 'text-font': ['Source Serif 4'], 'text-size': 14, 'text-anchor': 'bottom', 'text-offset': [0, -1], 'text-max-width': 9 },
    paint: { 'text-color': '#fff8ee', 'text-halo-color': EDGE, 'text-halo-width': 1.4, 'text-halo-blur': 0.6 },
  });

  // ---------- input ----------
  // Presses are taken before MapLibre sees them: the engine would answer them too, by loading the story's geology tiles
  // and outlining the rock from another map. A press is a click without a drag.
  let from = [0, 0];
  container.addEventListener('pointerdown', (e) => { from = [e.clientX, e.clientY]; }, true);
  container.addEventListener('click', (e) => {
    e.stopPropagation();
    if (Math.hypot(e.clientX - from[0], e.clientY - from[1]) > 6) return;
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
  map.on('movestart', (e) => { if ((e as { originalEvent?: unknown }).originalEvent) o.onGesture(); });
  map.on('move', () => o.onTurn(map.getBearing(), map.getPitch()));

  // ---------- pins and flags ----------
  const pin = new Marker({ element: Object.assign(document.createElement('div'), { className: 'crystal-pin' }), anchor: 'center', opacityWhenCovered: '1' });
  let flags: Marker[] = [];

  let fade = 0;
  let level = 1;
  const signs = ['crystal-areas', 'crystal-areas-edge', 'crystal-rings-edge', 'crystal-rings', 'crystal-names'];
  function paint(k: number) {
    level = k;
    for (const [id, v] of COLOURS) map.setPaintProperty(id, 'fill-opacity', v * k);
    release();
  }

  const ms = (n: number) => (o.reduceMotion ? 0 : n);
  /** from the middle of the map's own padding to the middle of the space that is free now */
  const offset = (c: ViewPadding): [number, number] => {
    const p = padding;
    return [(c.left - c.right - p.left + p.right) / 2, (c.top - c.bottom - p.top + p.bottom) / 2];
  };
  let photo: Promise<boolean> | null = null;
  let shade: number | undefined;

  if (import.meta.env.DEV) Object.assign(window, { __crystalMap: map }); // for the screenshot tools

  return {
    /** resolves when everything in view is drawn for the first time */
    ready: new Promise<void>((resolve) => { if (map.loaded() && map.areTilesLoaded()) resolve(); else map.once('idle', () => resolve()); }),

    /** ground without a map, and the dimmed land outside the area */
    setGrid(grid: CrystalGrid) {
      const frame = grid.frame();
      (map.getSource('crystal-mask') as GeoJSONSource).setData({
        type: 'Feature', properties: {},
        geometry: { type: 'Polygon', coordinates: [[[8, 44], [15, 44], [15, 49], [8, 49], [8, 44]], [...frame].reverse()] },
      });
      (map.getSource('crystal-none') as GeoJSONSource).setData({
        type: 'Feature', properties: {}, geometry: { type: 'MultiPolygon', coordinates: grid.notAssessed().map((r) => [r]) },
      });
    },

    /** Colours of the classes on or off, faded; the documented sites go with them, or the game would give itself away. */
    colours(on: boolean) {
      for (const id of signs) map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none');
      cancelAnimationFrame(fade);
      const from = level, to = on ? 1 : 0, t0 = performance.now();
      const step = () => {
        const t = o.reduceMotion ? 1 : Math.min(1, (performance.now() - t0) / FADE_MS);
        paint(from + (to - from) * t * (2 - t));
        if (t < 1) fade = requestAnimationFrame(step);
      };
      step();
    },

    select(p: LngLat | null, outline: LngLat[][] | null) {
      if (p) pin.setLngLat(p).addTo(map); else pin.remove();
      (map.getSource('crystal-outline') as GeoJSONSource).setData(outline ? line(outline) : none);
    },

    setFlags(points: LngLat[]) {
      while (flags.length > points.length) flags.pop()!.remove();
      points.slice(flags.length).forEach((p) => {
        const element = document.createElement('div');
        element.className = 'crystal-flag';
        element.innerHTML = `<svg viewBox="0 0 30 40" aria-hidden="true"><path class="pole" d="M5 39V3"/><path class="cloth" d="M5 3h22l-5 8 5 8H5z"/></svg><b>${flags.length + 1}</b>`;
        flags.push(new Marker({ element, anchor: 'bottom-left', offset: [-5, 0], opacityWhenCovered: '1' }).setLngLat(p).addTo(map));
      });
    },

    /** Move only when the point is covered by a panel or outside the view; `cover` are the covered pixels. */
    keepVisible(p: LngLat, cover: ViewPadding) {
      const at = map.project(p);
      const w = canvas.clientWidth, h = canvas.clientHeight, gap = 40;
      const free = at.x > cover.left + gap && at.x < w - cover.right - gap && at.y > cover.top + gap && at.y < h - cover.bottom - gap;
      if (!free) map.easeTo({ center: p, offset: offset(cover), duration: ms(500), essential: true });
    },

    /** The window changed between panel and sheet: a new resting frame for the camera. */
    frame(p: ViewPadding) {
      padding = p;
      void engine.setState({ ...state, camera: {}, padding });
    },

    showAll(points: LngLat[], cover: ViewPadding) {
      const p = padding;
      if (canvas.clientHeight - cover.top - cover.bottom < 160) return; // no room to show them all
      const bounds = new LngLatBounds();
      points.forEach((q) => bounds.extend(q));
      map.fitBounds(bounds, {
        padding: { top: Math.max(0, cover.top - p.top) + 50, right: Math.max(0, cover.right - p.right) + 40, bottom: Math.max(0, cover.bottom - p.bottom) + 20, left: Math.max(0, cover.left - p.left) + 40 },
        pitch: map.getPitch(), bearing: map.getBearing(), maxZoom: map.getZoom(), duration: ms(900), essential: true,
      });
    },

    /** Fly to a place, in the middle of what the panels leave free. */
    show(p: LngLat, cover: ViewPadding, zoom = 14) {
      map.easeTo({ center: p, zoom, offset: offset(cover), duration: ms(1400), essential: true });
    },

    zoom(by: number) { map.easeTo({ zoom: map.getZoom() + by, duration: ms(250) }); },
    getZoom: () => map.getZoom(),
    tilt() {
      const flat = map.getPitch() < 20;
      map.easeTo({ pitch: flat ? START.pitch : 0, bearing: flat ? START.bearing : 0, duration: ms(1200), essential: true });
    },

    /** false when the aerial photo was not built */
    hasPhoto: () => (photo ??= readTileJson('/data', 'terrain/ortho/tiles.json').then((tj) => {
      if (!tj) return false;
      map.addSource('crystal-ortho', { type: 'raster', tiles: [tj.tiles], tileSize: 512, minzoom: tj.minzoom, maxzoom: tj.maxzoom, bounds: tj.bounds });
      map.addLayer({ id: 'crystal-ortho', type: 'raster', source: 'crystal-ortho', layout: { visibility: 'none' } }, 'crystal-2');
      return true;
    })),
    /** The photo has its own light: the painted shading and tint step back while it shows. */
    photo(on: boolean) {
      map.setLayoutProperty('crystal-ortho', 'visibility', on ? 'visible' : 'none');
      shade ??= map.getPaintProperty('hillshade', 'hillshade-exaggeration') as number;
      map.setPaintProperty('hillshade', 'hillshade-exaggeration', on ? 0.15 : shade);
      release();
    },

    resize() { engine.resize(); },
    dispose() { cancelAnimationFrame(fade); engine.dispose(); },
  };
}
export type CrystalMap = Awaited<ReturnType<typeof createCrystalMap>>;
