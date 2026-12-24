/**
 * The film: turns a scroll position into the picture that belongs to it. Pure and browser-safe.
 *
 *  - Every card is a stop. While a card is at the reading position the camera and an anchored clock rest;
 *    in the gap to the next card they travel. Both follow the scroll, so they run backwards just as well.
 *    A card taller than the screen (the toy, an opened Source note) holds the picture until its end is visible.
 *  - Look, highlight, names and layers change once, late in the gap, when the camera has almost arrived.
 *    The engines fade them.
 *  - Between a globe and a terrain chapter the outgoing camera falls (or rises) and the incoming one settles,
 *    with the cut in the middle. The engine manager does the fade through ink.
 *  - `shownMa` is what the age numeral reads. It also runs in the gap between two chapters, while the maps
 *    already hold the time of their own chapter.
 */
import type { GlobeCamera, TerrainCamera, TimeUnit } from '../scene-api';
import { toMa, type ClientChapter, type Shot } from './types';

export interface Frame {
  /** index into `Track.stops`: the card whose map state is shown */
  stop: number;
  chapter: number;
  shot: Shot;
  view: 'globe' | 'terrain';
  /** camera of each view that is on screen or about to be */
  cameras: { globe?: GlobeCamera; terrain?: TerrainCamera };
  time: { unit: TimeUnit; value: number };
  shownMa: number;
  /** the numeral reads the chapter's subject interval instead of one age */
  interval: { start_ma: number; end_ma: number } | null;
}

interface Stop { chapter: number; shot: Shot; view: 'globe' | 'terrain'; camera: GlobeCamera | TerrainCamera; y: number; hold: number; rest: number }
/** Scroll position at which a card is at the reading position, and how much further until its end is visible. */
export type Place = [y: number, hold: number];
type Point = [y: number, value: number];

export interface Track {
  stops: Stop[];
  /** `still`: reduced motion, the camera cuts from stop to stop */
  sample(y: number, still?: boolean): Frame;
  /** scroll position in a globe chapter where the globe shows this age, or null */
  yAt(ma: number): number | null;
}

/** Part of the screen height the reader can scroll on each side of the reading position before the camera leaves. */
const REST = 0.16;
/** Where in the gap the map state changes; the camera is almost there (smoothstep(0.7) = 0.78). */
const ARRIVE = 0.7;
const PHONE_ZOOM = 0.7;
const DOLOMITES = { lat: 46.5, lon: 11.8 };

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp01 = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t);
const smooth = (t: number) => t * t * (3 - 2 * t);
const unsmooth = (v: number) => 0.5 - Math.sin(Math.asin(1 - 2 * v) / 3);
const wrap180 = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180;

function mixGlobe(a: GlobeCamera, b: GlobeCamera, t: number): GlobeCamera {
  return {
    lat: lerp(a.lat, b.lat, t),
    lon: a.lon + wrap180(b.lon - a.lon) * t,
    distance: a.distance * (b.distance / a.distance) ** t,
  };
}

/** A move that zooms keeps one point of the ground still, as a lens would; a far one rises on the way. */
function mixTerrain(a: TerrainCamera, b: TerrainCamera, t: number): TerrainCamera {
  const dz = b.zoom - a.zoom;
  const u = Math.abs(dz) < 0.01 ? t : (1 - 2 ** (-dz * t)) / (1 - 2 ** -dz);
  const km = Math.hypot((b.lon - a.lon) * 76.5, (b.lat - a.lat) * 111.2);
  // screen-widths travelled at the wider of the two zooms (about 27 km across at zoom 11)
  const screens = km / (27 * 2 ** (11 - Math.min(a.zoom, b.zoom)));
  const rise = Math.min(0.8, 0.5 * Math.max(0, screens - 0.4));
  return {
    lon: lerp(a.lon, b.lon, u),
    lat: lerp(a.lat, b.lat, u),
    zoom: lerp(a.zoom, b.zoom, t) - rise * 4 * t * (1 - t),
    pitch: lerp(a.pitch, b.pitch, t),
    bearing: a.bearing + wrap180(b.bearing - a.bearing) * t,
  };
}

const mix = (a: Stop, b: Stop, t: number) =>
  (a.view === 'globe' ? mixGlobe(a.camera as GlobeCamera, b.camera as GlobeCamera, t) : mixTerrain(a.camera as TerrainCamera, b.camera as TerrainCamera, t));

/** `t` 0 = at rest in its chapter, 1 = far along the way to the other view. */
function leaving(s: Stop, t: number): GlobeCamera | TerrainCamera {
  if (s.view === 'globe') {
    const c = s.camera as GlobeCamera;
    return mixGlobe(c, { ...DOLOMITES, distance: c.distance * 0.72 }, t);
  }
  const c = s.camera as TerrainCamera;
  return { ...c, zoom: c.zoom - 0.7 * t, pitch: Math.max(0, c.pitch - 10 * t) };
}
function arriving(s: Stop, t: number): GlobeCamera | TerrainCamera {
  if (s.view === 'globe') {
    const c = s.camera as GlobeCamera;
    return { ...c, lon: c.lon - 14 * (1 - t), distance: c.distance * (1 + 0.22 * (1 - t)) };
  }
  const c = s.camera as TerrainCamera;
  return { ...c, zoom: c.zoom - 0.45 * (1 - t), bearing: c.bearing - 8 * (1 - t) };
}

/** Eased like the camera between two points, so that time and camera start and stop together. */
function along(points: Point[], y: number): number {
  if (y <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    const [y1, v1] = points[i];
    if (y > y1) continue;
    const [y0, v0] = points[i - 1];
    return y1 === y0 ? v1 : lerp(v0, v1, smooth((y - y0) / (y1 - y0)));
  }
  return points[points.length - 1][1];
}

/** `places[c][s]`: where card `s` of chapter `c` is read. */
export function buildTrack(chapters: ClientChapter[], places: Place[][], screen: number, phone: boolean): Track {
  const stops: Stop[] = chapters.flatMap((ch, chapter) => ch.shots.map((shot, s) => {
    let camera = (phone && shot.cameraPhone) || shot.camera;
    if (phone && !shot.cameraPhone && 'zoom' in camera) camera = { ...camera, zoom: camera.zoom - PHONE_ZOOM };
    const [y, hold] = places[chapter][s];
    return { chapter, shot, view: ch.view, camera, y, hold, rest: 0 };
  }));
  stops.forEach((s, i) => {
    const before = stops[i - 1];
    const room = Math.min(before ? s.y - before.y - before.hold : Infinity, (stops[i + 1]?.y ?? Infinity) - s.y - s.hold);
    // the opening leaves at the first touch of the wheel
    s.rest = s.y <= 0 ? 0 : Math.min(REST * screen, room * 0.3);
  });

  /** time in the chapter's unit along the scroll: a glide between the anchors, still while an anchored card is read */
  const clocks: Point[][] = chapters.map((ch, c) => {
    const own = stops.filter((s) => s.chapter === c);
    const last = own[own.length - 1];
    const next = stops[stops.indexOf(last) + 1];
    const points: Point[] = [[own[0].y, ch.time.start]];
    for (const s of own) if (s.shot.time !== null) points.push([s.y - s.rest, s.shot.time], [s.y + s.hold + s.rest, s.shot.time]);
    const left = last.y + last.hold;
    const end = last.shot.time === null ? last.y : left + (next ? (next.y - left) * 0.45 : screen * 0.5);
    points.push([Math.max(end, points[points.length - 1][0]), ch.time.end]);
    return points;
  });

  /** what the numeral reads, across all chapters */
  const shown: Point[] = [];
  chapters.forEach((ch, c) => {
    const clock = clocks[c];
    const own = ch.subject && ch.time.start === ch.time.end;
    const first = own ? ch.subject!.start_ma : toMa(ch.time.unit, ch.time.start);
    const last = own ? ch.subject!.end_ma : toMa(ch.time.unit, ch.time.end);
    const y0 = clock[0][0];
    const y1 = Math.max(clock[clock.length - 1][0], stops.filter((s) => s.chapter === c).at(-1)!.y);
    if (shown.length) {
      // run between the chapters, clear of both cards
      const [from, value] = shown[shown.length - 1];
      shown.push([lerp(from, y0, 0.1), value], [lerp(from, y0, 0.8), first]);
    }
    if (own) shown.push([y0, first], [y1, first], [y1, last]);
    else shown.push(...clock.map(([y, v]): Point => [y, toMa(ch.time.unit, v)]), [y1, last]);
  });

  function sample(y: number, still = false): Frame {
    let i = 0;
    while (i < stops.length - 1 && stops[i + 1].y <= y) i++;
    const a = stops[i];
    const b = stops[i + 1];
    const from = a.y + a.hold + a.rest;
    const t = b ? clamp01((y - from) / Math.max(1, b.y - b.rest - from)) : 0;
    const cameras: Frame['cameras'] = {};
    let arrived = t >= ARRIVE;
    if (still) {
      arrived = t >= 0.5;
      const at = arrived ? b : a;
      cameras[at.view] = at.camera as never;
    } else if (!b || a.view === b.view) {
      cameras[a.view] = (b ? mix(a, b, smooth(t)) : a.camera) as never;
    } else {
      arrived = t >= 0.5;
      // both keep moving through the fade: the outgoing camera gathers speed, the incoming one comes to rest
      if (t < 0.75) cameras[a.view] = leaving(a, (t / 0.75) ** 2) as never;
      if (t > 0.3) cameras[b.view] = arriving(b, 1 - (1 - (t - 0.3) / 0.7) ** 2) as never;
    }
    const stop = arrived ? i + 1 : i;
    const { chapter, shot, view } = stops[stop];
    const ch = chapters[chapter];
    const own = ch.subject && ch.time.start === ch.time.end;
    const cards = stops.filter((s) => s.chapter === chapter);
    return {
      stop, chapter, shot, view, cameras,
      time: { unit: ch.time.unit, value: along(clocks[chapter], y) },
      shownMa: along(shown, y),
      interval: own && y >= cards[0].y - 0.35 * screen && y <= cards[cards.length - 1].y + 0.12 * screen ? ch.subject! : null,
    };
  }

  function yAt(ma: number): number | null {
    for (let c = 0; c < chapters.length; c++) {
      if (chapters[c].view !== 'globe') continue;
      const clock = clocks[c];
      for (let i = 1; i < clock.length; i++) {
        const [y0, v0] = clock[i - 1];
        const [y1, v1] = clock[i];
        if (v0 >= ma && v1 <= ma) return v0 === v1 ? (y0 + y1) / 2 : lerp(y0, y1, unsmooth((v0 - ma) / (v0 - v1)));
      }
    }
    return null;
  }

  return { stops, sample, yAt };
}
