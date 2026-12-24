/**
 * Peak names: a symbol layer from terrain/peaks.geojson (docs/04 section 2.6), drawn with our own font file.
 * MapLibre hides a name behind a ridge and drops the less important of two names that collide. This class
 * chooses the names, fades them, and hides a name as soon as it would touch the padding, where cards lie.
 */
import type * as maplibregl from 'maplibre-gl';
import type * as GeoJSON from 'geojson';
import type { ViewPadding } from '../scene-api';

const FADE_MS = 250;
/** largest text size, px */
const SIZE_MAX = 19;
/** kept free between a name and the padding edge, px */
const MARGIN = 10;
const FONT_FAMILY = 'Source Serif 4';
export const PEAK_FONT = { [FONT_FAMILY]: '/fonts/source-serif-4-600.woff2' };

interface Peak { id: string; at: [number, number]; width: number; lines: number; opacity: number }

export class PeakLabels {
  private peaks = new Map<string, Peak>();
  private wanted: string[] = [];
  /** ids in the layer's filter: wanted ones and those still fading out */
  private filtered = '';
  private startAt = 0;

  constructor(private readonly map: maplibregl.Map, private readonly locale: string) {}

  install(fc: GeoJSON.FeatureCollection) {
    const ctx = document.createElement('canvas').getContext('2d')!;
    ctx.font = `600 ${SIZE_MAX}px "${FONT_FAMILY}", Georgia, serif`;
    for (const f of fc.features) {
      const p = f.properties as Record<string, string | number | null>;
      // English pages use the German name; the Ladin one follows where the file has it (Val Gardena)
      const name = String(this.locale === 'it' ? p.name_it : p.name_de);
      p.label = p.name_lld && p.name_lld !== name ? `${name} / ${p.name_lld}` : name;
      p.height = p.ele_m == null ? '' : `\n${p.ele_m} m`;
      const id = String(p.id);
      this.peaks.set(id, {
        id, at: (f.geometry as GeoJSON.Point).coordinates as [number, number],
        width: ctx.measureText(p.label).width, lines: p.height ? 2 : 1, opacity: 0,
      });
    }
    this.map.addSource('peaks', { type: 'geojson', data: fc, promoteId: 'id' });
    this.map.addLayer({
      id: 'peaks', type: 'symbol', source: 'peaks', filter: ['in', ['get', 'id'], ['literal', []]],
      layout: {
        'text-field': ['format', ['get', 'label'], {}, ['get', 'height'], { 'font-scale': 0.84 }],
        'text-font': [FONT_FAMILY],
        'text-size': ['interpolate', ['linear'], ['zoom'], 9, 13, 11, 16, 13, SIZE_MAX],
        'text-max-width': 30,
        'text-line-height': 1.15,
        'text-anchor': 'bottom',
        'text-offset': [0, -0.6],
        'text-padding': 4,
        'symbol-height-offset': 120,
        'symbol-sort-key': ['get', 'rank'],
      },
      paint: {
        'text-color': '#fff8ee',
        'text-halo-color': 'rgba(18,22,34,.75)', 'text-halo-width': 1.4, 'text-halo-blur': 0.6,
        'text-opacity': ['number', ['feature-state', 'opacity'], 0],
      },
    });
  }

  /** Names to show; they start to fade in after `delayMs`. */
  set(ids: string[], delayMs: number) {
    if (ids.join() === this.wanted.join()) return;
    this.wanted = ids;
    this.startAt = performance.now() + delayMs;
  }

  /** One step of the fades; true while more steps are needed. `dt` Infinity finishes at once. */
  step(now: number, dt: number, padding: ViewPadding): boolean {
    if (!this.map.getLayer('peaks')) return false;
    const { clientWidth: w, clientHeight: h } = this.map.getContainer();
    const size = SIZE_MAX;
    let busy = false;
    for (const p of this.peaks.values()) {
      let to = 0;
      if (this.wanted.includes(p.id)) {
        const q = this.map.project(p.at);
        const half = p.width / 2 + MARGIN;
        const free = q.x - half > padding.left && q.x + half < w - padding.right
          && q.y - size * (0.6 + p.lines * 1.15) - MARGIN > padding.top && q.y < h - padding.bottom;
        if (free && now < this.startAt && p.opacity === 0 && dt !== Infinity) { busy = true; continue; }
        to = free ? 1 : 0;
      }
      if (p.opacity === to) continue;
      const d = dt / FADE_MS;
      p.opacity = to > p.opacity ? Math.min(to, p.opacity + d) : Math.max(to, p.opacity - d);
      this.map.setFeatureState({ source: 'peaks', id: p.id }, { opacity: p.opacity });
      busy ||= p.opacity !== to;
    }
    const inUse = [...this.peaks.values()].filter((p) => p.opacity > 0 || this.wanted.includes(p.id)).map((p) => p.id);
    if (inUse.join() !== this.filtered) {
      this.filtered = inUse.join();
      this.map.setFilter('peaks', ['in', ['get', 'id'], ['literal', inUse]]);
    }
    return busy;
  }

  /** The WebGL context came back with an empty feature state. */
  restore() {
    for (const p of this.peaks.values()) this.map.setFeatureState({ source: 'peaks', id: p.id }, { opacity: p.opacity });
  }
}
