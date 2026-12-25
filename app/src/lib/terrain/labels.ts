/**
 * Peak names: a symbol layer from terrain/peaks.geojson (docs/04 section 2.6), drawn with our own font file.
 * MapLibre drops the less important of two names that collide. This class chooses the names, fades them, and hides a
 * name behind a ridge, and as soon as it would touch the padding, where cards lie. A name is there or not: MapLibre's
 * own way with ridges leaves names half dissolved over the rock (index.ts turns it off).
 */
import type * as maplibregl from 'maplibre-gl';
import type * as GeoJSON from 'geojson';
import type { ViewPadding } from '../scene-api';
import { easeTo, type Eased } from './ease';

const FADE_MS = 200;
/**
 * The age stands at the top right, [width, height] px, and the timeline or the key at the bottom (components/TimeRail, MapKey):
 * on a wide screen, and on a phone that lies on its side. Upright, all of it is in the padding.
 */
const HUD = { wide: { age: [320, 132], bottom: 100 }, low: { age: [230, 62], bottom: 48 } };
/** metres between a summit and its name; seen level and from close by that is a good part of the screen */
const ABOVE_M = 120;
/** Nothing in the relief is higher, m. */
const HIGHEST_M = 3400;
/** The line of sight from a name to the eye is tried at every step, from beyond the summit's own flank on; a name that is there bears a ridge this much higher, m. */
const SIGHT = { from: 400, step: 200, slack: 60 };
/** kept free between a name that appears and the padding edge, px; once there it stays until it touches the edge */
const MARGIN = 10;
const FONT_FAMILY = 'Source Serif 4';
export const PEAK_FONT = { [FONT_FAMILY]: '/fonts/source-serif-4-600.woff2' };
/** the letters of all peak names and heights */
const LETTERS = [...' /-0123456789ABCDFGILMPRSTVWZabcdefghijklmnopqrstuvzßèëöùü'];

/**
 * MapLibre draws the letters of all names that appear together in one go, some of them twice while the font is on its
 * way: 50 to 60 ms on a slow phone. Have them drawn before, three at each `idle` moment. The glyph manager is public
 * but undocumented: check it when MapLibre is updated.
 */
export function drawLetters(map: maplibregl.Map, idle: (cb: () => void) => void, from = 0) {
  if (from >= LETTERS.length) return;
  idle(() => {
    void map.style?.glyphManager.getGlyphs({ [FONT_FAMILY]: LETTERS.slice(from, from + 3) }).then(() => drawLetters(map, idle, from + 3));
  });
}

/** Is a place on the screen free for a name: inside the picture, and not under a card, the age or the timeline? */
function isFree({ clientWidth: w, clientHeight: h }: HTMLElement, pad: ViewPadding, left: number, right: number, top: number, bottom: number): boolean {
  if (left <= pad.left || right >= w - pad.right || top <= pad.top || bottom >= h - pad.bottom) return false;
  const hud = w > h && h <= 500 ? HUD.low : w > 900 ? HUD.wide : null;
  return !hud || (!(right > w - hud.age[0] && top < hud.age[1]) && bottom <= h - hud.bottom);
}

/** Where a card lies with its shade, px. `reach`: how far the shade comes from the left edge; without it, over the whole width. */
export interface CardArea { top: number; bottom: number; reach?: number }
/** Further out than this share of its size the shade beside a card (.card::before in global.css) is too thin to dull a name. */
const SHADE = 0.8;
function inShade({ top, bottom, reach }: CardArea, left: number, from: number, to: number): boolean {
  if (from >= bottom || to <= top) return false;
  const mid = (top + bottom) / 2;
  return !reach || Math.hypot(left / reach, Math.max(0, from - mid, mid - to) / (bottom - mid)) < SHADE;
}

/** Light names, and dark ones for a land under ice. */
const LIGHT = { 'text-color': '#fffdf8', 'text-halo-color': '#1b212c' } as const;
const DARK = { 'text-color': '#1b2430', 'text-halo-color': '#e4ecf4' } as const;

interface Peak { id: string; at: [number, number]; width: number; lines: number; opacity: Eased }

export class PeakLabels {
  private peaks = new Map<string, Peak>();
  private wanted: string[] = [];
  /** ids in the layer's filter: wanted ones and those still fading out */
  private filtered = '';
  private startAt = 0;
  /** the peak the card is about, the first of `wanted`: the only one with its height. It changes while its name is not seen. */
  private main = '';
  private dark = false;
  /** text size at zoom 13, px; far names are drawn a little smaller */
  private readonly size: number;

  constructor(private readonly map: maplibregl.Map, private readonly locale: string, private readonly limit: number, small: boolean) {
    this.size = small ? 16 : 17;
  }

  install(fc: GeoJSON.FeatureCollection) {
    const ctx = document.createElement('canvas').getContext('2d')!;
    ctx.font = `600 ${this.size}px "${FONT_FAMILY}", Georgia, serif`;
    for (const f of fc.features) {
      const p = f.properties as Record<string, string | number | null>;
      // English pages use the German name of a peak; the Ladin one stands in the card of a pressed rock (story/RockCard)
      p.label = String(this.locale === 'it' ? p.name_it : (this.locale === 'en' && p.name_en) || p.name_de);
      p.height = p.ele_m == null ? '' : `\n${p.ele_m} m`;
      const id = String(p.id);
      this.peaks.set(id, {
        id, at: (f.geometry as GeoJSON.Point).coordinates as [number, number],
        width: ctx.measureText(p.label).width, lines: p.height ? 2 : 1, opacity: { value: 0, speed: 0 },
      });
    }
    this.map.addSource('peaks', { type: 'geojson', data: fc, promoteId: 'id' });
    this.map.addLayer({
      id: 'peaks', type: 'symbol', source: 'peaks', filter: ['in', ['get', 'id'], ['literal', []]],
      layout: {
        'text-field': this.field(),
        'text-font': [FONT_FAMILY],
        'text-size': ['interpolate', ['linear'], ['zoom'], 9, this.size - 2, 11, this.size - 1, 13, this.size],
        'text-max-width': 30,
        'text-line-height': 1.15,
        // always centred above the summit: a name that may slip sideways could slip under a card
        'text-anchor': 'bottom',
        'text-offset': [0, -0.6],
        'text-padding': 1,
        'symbol-height-offset': ABOVE_M,
        'symbol-sort-key': ['get', 'rank'],
      },
      paint: {
        // a thin solid edge without blur: on sunlit rock a soft one turns into a grey smudge
        ...LIGHT, 'text-halo-width': 1.4,
        'text-opacity': ['number', ['feature-state', 'opacity'], 0],
      },
    });
  }

  private field(): maplibregl.ExpressionSpecification {
    return ['format', ['get', 'label'], {}, ['case', ['==', ['get', 'id'], this.main], ['get', 'height'], ''], { 'font-scale': 0.86 }];
  }

  /** `ice`: most of the land is white. */
  tone(ice: boolean) {
    if (ice === this.dark || !this.map.getLayer('peaks')) return;
    this.dark = ice;
    const colors = ice ? DARK : LIGHT;
    for (const k of ['text-color', 'text-halo-color'] as const) this.map.setPaintProperty('peaks', k, colors[k]);
  }

  /** Names to show, most important first, at most `limit` of those that fit. They start to fade in after `delayMs`. */
  set(ids: string[], delayMs: number) {
    if (ids.join() === this.wanted.join()) return;
    this.wanted = ids;
    this.startAt = performance.now() + delayMs;
  }

  /** One step of the fades; true while more steps are needed. `dt` Infinity finishes at once. */
  step(now: number, dt: number, padding: ViewPadding, card: CardArea | null): boolean {
    if (!this.map.getLayer('peaks')) return false;
    const container = this.map.getContainer();
    const w = container.clientWidth;
    const { transform: tr } = this.map.painter;
    const camera = tr.getCameraLngLat();
    const [sin, cos] = [Math.sin(tr.pitchInRadians), Math.cos(tr.pitchInRadians)];
    const metres = 111320;
    const [sinB, cosB, altitude] = [Math.sin(tr.bearingInRadians), Math.cos(tr.bearingInRadians), tr.getCameraAltitude()];
    /** metres to the right of the camera and ahead of it */
    const from = ([lon, lat]: [number, number]) => {
      const [east, north] = [(lon - camera.lng) * metres * Math.cos((lat * Math.PI) / 180), (lat - camera.lat) * metres];
      return [east * cosB - north * sinB, east * sinB + north * cosB];
    };
    const above = (at: [number, number]) => {
      const depth = from(at)[1] * sin + (altitude - (this.map.queryTerrainElevation(at) ?? 0)) * cos;
      return (ABOVE_M * sin * tr.cameraToCenterDistance) / Math.max(depth, 1);
    };
    /** surely beside the picture, whatever its height: to ask the relief for that is slow */
    const beside = (at: [number, number]) => {
      const [right, ahead] = from(at);
      return Math.abs(right) * tr.cameraToCenterDistance > w * Math.max(ahead * sin + altitude * cos, 0);
    };
    const behindRidge = (p: Peak) => {
      const [lon, lat] = p.at;
      const far = Math.hypot(...from(p.at));
      const foot = (this.map.queryTerrainElevation(p.at) ?? 0) + ABOVE_M;
      for (let s = SIGHT.from; s < far; s += SIGHT.step) {
        const height = foot + ((altitude - foot) * s) / far + (p.opacity.value ? SIGHT.slack : 0);
        if (height > HIGHEST_M) return false;
        if ((this.map.queryTerrainElevation([lon + ((camera.lng - lon) * s) / far, lat + ((camera.lat - lat) * s) / far]) ?? 0) > height) return true;
      }
      return false;
    };
    let busy = false;
    const shown = new Set<string>();
    // a height that comes or goes moves the name: fade it out, change it, fade it in
    const next = this.wanted[0] ?? this.main;
    const changing = next === this.main ? [] : [this.main, next];
    if (changing.length && changing.every((id) => !this.peaks.get(id)?.opacity.value)) {
      this.main = next;
      this.map.setLayoutProperty('peaks', 'text-field', this.field());
      changing.length = 0;
    }
    for (const id of this.wanted) {
      if (changing.includes(id)) { busy = true; continue; }
      const p = this.peaks.get(id);
      if (!p || shown.size === this.limit || beside(p.at)) continue;
      const q = this.map.project(p.at);
      const margin = p.opacity.value ? 0 : MARGIN;
      const half = p.width / 2 + margin;
      const top = q.y - above(p.at) - this.size * (0.6 + (id === this.main ? p.lines : 1) * 1.15) - margin;
      if (isFree(container, padding, q.x - half, q.x + half, top, q.y) && !(card && inShade(card, q.x - half, top, q.y)) && !behindRidge(p)) shown.add(id);
    }
    const early = now < this.startAt && dt !== Infinity;
    for (const p of this.peaks.values()) {
      const to = shown.has(p.id) ? 1 : 0;
      if (p.opacity.value === to) continue;
      if (to && !p.opacity.value && early) { busy = true; continue; }
      if (easeTo(p.opacity, to, dt, FADE_MS)) busy = true;
      this.map.setFeatureState({ source: 'peaks', id: p.id }, { opacity: p.opacity.value });
    }
    const inUse = [...this.peaks.values()].filter((p) => p.opacity.value > 0 || shown.has(p.id)).map((p) => p.id);
    if (inUse.join() !== this.filtered) {
      this.filtered = inUse.join();
      this.map.setFilter('peaks', ['in', ['get', 'id'], ['literal', inUse]]);
    }
    return busy;
  }

  /** Let MapLibre load the font and compile the text shader before the first name is needed. */
  warm() {
    if (this.filtered) return;
    const first = this.peaks.keys().next().value!;
    this.map.setFilter('peaks', ['==', ['get', 'id'], first]);
    this.filtered = first;
  }
}
