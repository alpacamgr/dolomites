/**
 * The film: turns a scroll position into the picture that belongs to it. Pure and browser-safe.
 *
 *  - One camera for the whole story, from the mountains into space and back: a point on the ground in the middle of the
 *    free part of the screen, the size of a pixel there, tilt and heading. The path is a uniform cubic B-spline through
 *    the cards and a few waypoints. It is smooth everywhere, never overshoots, never rests, and does not pass exactly
 *    through a card's camera: at its reading position a card has two thirds of the weight, its neighbours one sixth each.
 *  - Where the story changes between globe and terrain the flight goes straight up or down over the Alps. Both engines
 *    draw the same camera there, and `alpha` cross-fades them while both can show the whole screen.
 *  - Time runs with every pixel of a chapter that has a clock, from its first to its last anchor. The cards are anchors
 *    of a monotone curve, not stops; the distance between two cards grows with the time between them (NarrativeSection).
 *  - Between the opening and the first globe card the globe turns back from today to 300 Ma.
 *  - The end comes back to the opening's camera and passes exactly through it. From there the same path leads down to a
 *    bubble in the lava, one zoom level after the other. The rock of the hollow (lib/hollow) spreads over the map from
 *    the place where the way leads, while both show the same dark ground at the same scale.
 *  - Light, painted rock and data layers ease along the same spline as the camera. Names, key and the card of the
 *    moment change once, in the middle of a gap.
 */
import type { HollowCamera } from '../hollow';
import type { GlobeCamera, SeaState, TerrainCamera, TimeUnit, ViewPadding } from '../scene-api';
import { seaOf, WAYS } from './sea';
import { toMa, type ClientChapter, type Shot } from './types';

export type View = 'globe' | 'terrain';
export interface Frame {
  /** index into `Track.stops`: the card of the moment */
  stop: number;
  chapter: number;
  shot: Shot;
  view: View;
  /** camera of each view that is on screen or about to be, and the card whose state it shows */
  cameras: { globe?: GlobeCamera; terrain?: TerrainCamera };
  stops: { globe?: number; terrain?: number };
  /** opacity of the terrain over the globe */
  alpha: number;
  /** strengths of the terrain's lights, painted rock and layers (`setLayerProgress`), 0 to 1 */
  strengths: Record<string, number>;
  /** the drawn-in sea and the height of the relief */
  sea: SeaState;
  /** the bubble in the lava; `cover`: how much of the terrain its rock covers */
  hollow: HollowCamera | null;
  time: { unit: TimeUnit; value: number };
  /** what the age numeral reads, Ma */
  shownMa: number;
  /** the numeral reads the subject interval of the card or chapter instead of one age */
  interval: { start_ma: number; end_ma: number } | null;
}

interface Stop { chapter: number; shot: Shot; view: View; y: number }
/** Scroll position at which a card is at the reading position, and how much further until its end is visible. */
export type Place = [y: number, hold: number];
type Point = [x: number, value: number];
type Curve = (x: number) => number;

export interface Screen { width: number; height: number; phone: boolean; padding: ViewPadding }

export interface Track {
  stops: Stop[];
  /** `still`: reduced motion, the picture changes once between two cards */
  sample(y: number, still?: boolean): Frame;
  /** scroll position in the globe chapters where the globe shows this age, or null */
  yAt(ma: number): number | null;
}

const EARTH_KM = 6371;
/** Distance of the camera from the ground in screen heights: the 36.87 degrees that MapLibre and the globe look through. */
const CAMERA_HEIGHTS = 1.5;
/** km per pixel at the equator at zoom 0 */
const KM_PER_PX = 40075.017 / 512;
/** Extent of the elevation tiles: the terrain can be shown while the whole screen lies inside. */
const DATA = { west: 9, south: 45, east: 14, north: 48 };
/** The left edge of the screen may lie this much further away than the data reach: the cards before and after draw the camera in. */
const WEST = 1.05;
const ALPS = { lon: 11.62, lat: 46.5 };
const NONE: ViewPadding = { top: 0, right: 0, bottom: 0, left: 0 };
/** From this distance on a chapter means "the whole Earth": it is then fitted into the free part of the screen. */
const WHOLE = 2.2;
const PHONE_ZOOM = 0.7;
/** Free part of the phone that the cards are framed for (390 x 844), px. In a smaller one the camera stands further off: it holds the same area of land. */
const PHONE_FREE = 390 * 442;
/** Zoom levels over which the two pictures fade into each other, and over which the terrain then finds its own light. */
const FADE_LEVELS = 1.4;
const LIGHT_LEVELS = 1.7;
/** The flights between the views, by share of the way: scale 1 = where the terrain covers the screen. */
const DIVE = [{ at: 0.36, scale: 5.5, pad: 0.5 }, { at: 0.68, scale: 0.8, pad: 0 }];
const RISE = [{ at: 0.27, scale: 0.62, turn: 0.72 }, { at: 0.46, scale: 3, turn: 0.32 }, { at: 0.6, scale: 13, turn: 0.1 }, { at: 0.75, scale: 0, turn: 0 }];
/** Share of the way from the opening to the first globe card in which time runs back. */
const REWIND = [0.5, 1];
/** The first card of the globe has the whole Earth of today before it. */
const SPACE: GlobeCamera = { lat: 24, lon: 14, distance: 2.7 };
/** Zoom levels over which the rock of the hollow comes in over the map, from the middle outwards. */
const ROCK = [12.7, 15.2];
/** The way down into the rock is even: waypoints by share of the way. */
const PLUNGE = [0.2, 0.4, 0.6, 0.8];
/** The opening's view again: waypoints on both sides, by share of the shorter gap, moved by this share of the way between the neighbours. */
const PASS = { at: 0.36, move: 0.13 };
/** Evening light at and around that view, from dusk over the last glow to night. */
const EVENING = { before: 0.04, at: 0.5, after: 0.66, land: 0.86 };
/** Rates of time between two pairs of cards differ at most this much. */
const RATE_SPREAD = 2.75;
/** The clock changes its pace over this many pixels on both sides of a card, and runs evenly in between. */
const TURN = 220;

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp01 = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t);
const ramp = (a: number, b: number, x: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const wrap180 = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180;
const cosLat = (lat: number) => Math.cos((lat * Math.PI) / 180);
/** even speed between two soft ends */
const glide = (t: number) => { const r = 0.2, v = 1 / (1 - r); return t < r ? (v * t * t) / (2 * r) : t > 1 - r ? 1 - (v * (1 - t) ** 2) / (2 * r) : v * (t - r / 2); };

/** Monotone cubic through the points: no overshoot, continuous slope. `ends`: slope at both ends as a share of the first and last secant. */
function curve(points: Point[], ends = [1, 1]): Curve {
  const n = points.length - 1;
  const h = Array.from({ length: n }, (_, i) => points[i + 1][0] - points[i][0]);
  const d = h.map((w, i) => (points[i + 1][1] - points[i][1]) / w);
  const m = points.map((_, i) => {
    if (i === 0) return d[0] * ends[0];
    if (i === n) return d[n - 1] * ends[1];
    const [w0, w1] = [2 * h[i] + h[i - 1], h[i] + 2 * h[i - 1]];
    return d[i - 1] * d[i] <= 0 ? 0 : (w0 + w1) / (w0 / d[i - 1] + w1 / d[i]);
  });
  return (x) => {
    if (x <= points[0][0]) return points[0][1];
    if (x >= points[n][0]) return points[n][1];
    let i = 0;
    while (x > points[i + 1][0]) i++;
    const t = (x - points[i][0]) / h[i];
    const [a, b] = [points[i][1], points[i + 1][1]];
    return a + h[i] * m[i] * t + (3 * (b - a) - h[i] * (2 * m[i] + m[i + 1])) * t * t + (h[i] * (m[i] + m[i + 1]) - 2 * (b - a)) * t ** 3;
  };
}

/** Where the cards of a layout are too close or too far for an even clock, their ages give way by a few steps. */
function even(points: Point[]): Point[] {
  const gaps = points.slice(1).map(([y, v], i) => ({ px: y - points[i][0], rate: (points[i][1] - v) / (y - points[i][0]) }));
  const total = points[0][1] - points.at(-1)![1];
  const run = (slowest: number) => gaps.map((g) => g.px * Math.min(slowest * RATE_SPREAD, Math.max(slowest, g.rate)));
  let [lo, hi] = [0, Math.max(...gaps.map((g) => g.rate))];
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (run(mid).reduce((a, b) => a + b) < total) lo = mid; else hi = mid;
  }
  let value = points[0][1];
  return [points[0], ...run(hi).map((dv, i): Point => [points[i + 1][0], (value -= dv)])];
}

/** The same broken line with its corners rounded off: next to a card the mean of both paces, so that no pace is ever higher or lower than on the line. */
function rounded(points: Point[]): Point[] {
  return points.flatMap(([y, v], i): Point[] => {
    const [before, after] = [points[i - 1], points[i + 1]];
    if (!before || !after) return [[y, v]];
    const w = Math.min(TURN, 0.45 * (y - before[0]), 0.45 * (after[0] - y));
    const [a, b] = [v + ((before[1] - v) * w) / (y - before[0]), v + ((after[1] - v) * w) / (after[0] - y)];
    return [[y - w, a], [y, (a + 2 * v + b) / 4], [y + w, b]];
  });
}

/** Share of the way from the last card to the end at which each time of a tail is reached. */
function waysOf(tail: { scroll: number }[]): number[] {
  const whole = tail.reduce((sum, t) => sum + t.scroll, 0);
  let way = 0;
  return tail.map((t) => (way += t.scroll) / whole);
}

/** Everything that eases with the scroll, as plain numbers: the camera, and the strengths. */
type Pose = Record<string, number>;
interface Node { y: number; pose: Pose }

/** `places[c][s]`: where card `s` of chapter `c` is read. */
export function buildTrack(chapters: ClientChapter[], places: Place[][], screen: Screen): Track {
  const { width, height, phone } = screen;
  const stops: Stop[] = chapters.flatMap((ch, chapter) => ch.shots.map((shot, s) => {
    const [y, hold] = places[chapter][s];
    return { chapter, shot, view: ch.view, y: y + hold / 2 };
  }));

  // ---- cameras in one space -------------------------------------------------------------------
  const layerIds = [...new Set(stops.flatMap((s) => s.shot.layers.map((l) => l.id)))];
  const strengthsOf = ({ look, highlight, layers }: Shot): Pose => ({
    look: look === 'dusk' ? 1 : 0, reefs: highlight === 'reefs' ? 1 : 0, volcanics: highlight === 'volcanics' ? 1 : 0,
    ...Object.fromEntries(layerIds.map((id) => { const l = layers.find((x) => x.id === id); return [id, l ? l.opacity ?? 1 : 0]; })),
  });
  const again = stops.find((s) => s.shot.opening)?.y ?? Infinity;
  const scaleOfDistance = (d: number) => Math.log2(((d - 1) * EARTH_KM) / (CAMERA_HEIGHTS * height));
  const scaleOfZoom = (zoom: number, lat: number) => Math.log2((KM_PER_PX * cosLat(lat)) / 2 ** zoom);

  function fitted(distance: number, p: ViewPadding): number {
    const r = Math.min(width - p.left - p.right, height - p.top - p.bottom) * (width < height ? 0.48 : 0.45);
    const fit = 1 / Math.sin(Math.atan(r / (CAMERA_HEIGHTS * height)));
    return distance >= WHOLE ? Math.max(distance, fit) : 1 + ((fit - 1) * (distance - 1)) / (WHOLE - 1);
  }
  const globePose = (c: GlobeCamera, p: ViewPadding): Pose => ({ lon: c.lon, lat: c.lat, scale: scaleOfDistance(fitted(c.distance, p)), pitch: 0, bearing: 0, aloft: 0, up: 0, ...p });

  /**
   * `up` is the height of the middle times how far it counts, so that both ease together. A camera with a height of its
   * own stands no further off on a tall screen: it has to reach the water there too.
   */
  const terrainPose = (c: TerrainCamera): Pose => ({
    lon: c.lon, lat: c.lat, scale: scaleOfZoom(c.zoom + (c.elevation === undefined ? 0 : Math.max(0, Math.log2(height / 900))), c.lat), pitch: c.pitch, bearing: c.bearing, aloft: c.elevation === undefined ? 0 : 1, up: c.elevation ?? 0,
  });

  function poseOf(s: Stop): Pose {
    const { hollow } = s.shot;
    // on a phone the hollow is larger and reaches down behind the card
    const p = s.chapter === 0 || s.shot.opening ? NONE : hollow && phone ? { ...screen.padding, bottom: 0.55 * screen.padding.bottom } : screen.padding;
    const inside = { evening: hollow ? 1 : s.shot.opening ? EVENING.at : s.y > again ? EVENING.land : 0, grow: hollow?.grow ?? 0 };
    const own = phone && s.shot.cameraPhone;
    const c = own || s.shot.camera;
    if ('distance' in c) return { ...globePose(c, p), ...strengthsOf(s.shot), ...inside };
    const free = (width - p.left - p.right) * (height - p.top - p.bottom);
    const zoom = c.zoom - (phone && !own ? PHONE_ZOOM : 0) + (phone && c.elevation === undefined ? Math.min(0, Math.log2(free / PHONE_FREE) / 2) : 0);
    const camera = hollow
      && { scale: Math.log2((hollow.width_cm * (phone ? 0.82 : 1) * 1e-5) / Math.min(width - p.left - p.right, height - p.top - p.bottom)), pitch: hollow.pitch, bearing: hollow.bearing };
    const pose = terrainPose({ ...c, zoom });
    // the wider the screen, the closer: beyond its western end the elevation data have nothing to show
    pose.scale = Math.min(pose.scale, Math.log2((WEST * kmEast * (c.lon - DATA.west)) / ((width + p.left - p.right) / 2)));
    return { ...pose, ...camera, ...p, ...strengthsOf(s.shot), ...inside };
  }

  /** The scale at which the terrain just covers the screen, straight from above the Alps. MapLibre keeps the middle of the whole screen inside too. */
  const kmPerDeg = (EARTH_KM * Math.PI) / 180;
  const kmEast = kmPerDeg * cosLat(ALPS.lat);
  const cover = Math.log2(0.97 * Math.min(
    (kmEast * Math.min(ALPS.lon - DATA.west, DATA.east - ALPS.lon)) / (width / 2),
    (kmPerDeg * Math.min(ALPS.lat - DATA.south, DATA.north - ALPS.lat)) / (height / 2),
  ));

  const nodes: Node[] = [];
  /** the stretch of scroll in which one view gives way to the other */
  const legs: { from: number; to: number; y0: number; y1: number; ready?: Record<View, Pose> }[] = [];
  /** index in `nodes` of each card */
  const nodeOf: number[] = [];
  stops.forEach((s, i) => {
    const pose = poseOf(s);
    const before = stops[i - 1];
    if (before && before.view !== s.view) {
      const from = nodes.at(-1)!.pose;
      const y = (t: number) => lerp(before.y, s.y, t);
      if (s.view === 'terrain') {
        for (const w of DIVE) {
          const pad = Object.fromEntries(Object.keys(NONE).map((k) => [k, from[k] * w.pad]));
          nodes.push({ y: y(w.at), pose: { ...pose, ...ALPS, scale: cover + Math.log2(w.scale), pitch: 0, bearing: 0, ...pad } });
        }
      } else {
        for (const w of RISE) {
          const over = w.scale ? { ...ALPS, scale: cover + Math.log2(w.scale), ...NONE } : globePose(SPACE, screen.padding);
          nodes.push({ y: y(w.at), pose: { ...from, ...over, pitch: 0, bearing: wrap180(from.bearing) * w.turn } });
        }
      }
      legs.push({ from: i - 1, to: i, y0: before.y, y1: s.y });
    }
    // after a tail the colours and layers of the last card stay until its last stretch: ice melts, it does not fade
    const tail = before && before.chapter !== s.chapter && chapters[before.chapter].time.tail;
    if (tail && tail.length > 1) {
      const t = waysOf(tail).at(-2)!;
      const from = nodes.at(-1)!.pose;
      const turned: Pose = { ...pose, bearing: from.bearing + wrap180(pose.bearing - from.bearing) };
      const camera = Object.fromEntries(Object.keys(from).map((k) => [k, lerp(from[k], turned[k], t)]));
      nodes.push({ y: lerp(before.y, s.y, t), pose: { ...camera, ...strengthsOf(before.shot) } });
    }
    // the short way round from the camera before
    const onwards = (p: Pose) => {
      const last = nodes.at(-1)?.pose.bearing ?? p.bearing;
      p.bearing = last + wrap180(p.bearing - last);
      return p;
    };
    const from = nodes.at(-1)?.pose;
    for (const w of before ? WAYS.filter((x) => x.after === before.shot.id) : []) {
      const between = Object.fromEntries(Object.keys(pose).map((k) => [k, lerp(from![k], pose[k], w.way)]));
      nodes.push({ y: lerp(before.y, s.y, w.way), pose: onwards({ ...between, ...terrainPose(phone && w.phone ? { ...w.camera, ...w.phone } : w.camera) }) });
    }
    onwards(pose);
    if (s.shot.hollow && before && !before.shot.hollow) {
      for (const t of PLUNGE) {
        const mid = Object.fromEntries(Object.keys(pose).map((k) => [k, lerp(from![k], pose[k], t)]));
        nodes.push({ y: lerp(before.y, s.y, t), pose: { ...mid, evening: 1, grow: 0 } });
      }
    }
    nodeOf.push(nodes.push({ y: s.y, pose }) - 1);
  });
  const passing = stops.findIndex((s) => s.shot.opening);
  if (passing > 0) {
    // the mean of two waypoints that lie opposite each other is the view itself: the path goes exactly through it
    const at = nodeOf[passing];
    const [a, { y, pose }, c] = nodes.slice(at - 1, at + 2);
    const way = PASS.at * Math.min(y - a.y, c.y - y);
    const beside = (side: number): Node => ({ y: y + side * way, pose: {
      ...pose, ...Object.fromEntries(['lon', 'lat', 'scale', 'pitch', 'bearing'].map((k) => [k, pose[k] + side * PASS.move * (c.pose[k] - a.pose[k])])),
      evening: side < 0 ? EVENING.before : EVENING.after,
    } });
    nodes.splice(at, 1, beside(-1), nodes[at], beside(1));
    for (let i = passing; i < nodeOf.length; i++) nodeOf[i] += i === passing ? 1 : 2;
  }
  // the page goes on after the last card, and so does the camera
  const end = nodes.at(-1)!;
  if (stops.at(-1)!.shot.hollow) nodes.push({ y: end.y + 0.7 * height, pose: { ...end.pose, scale: end.pose.scale - 0.12, bearing: end.pose.bearing - 9, grow: 1 } });
  const keys = Object.keys(nodes[0].pose);
  /** beyond both ends: the path starts and ends exactly in the first and the last camera */
  const mirror = (a: Pose, b: Pose): Pose => Object.fromEntries(keys.map((k) => [k, 2 * a[k] - b[k]]));
  const control = [mirror(nodes[0].pose, nodes[1].pose), ...nodes.map((n) => n.pose), mirror(nodes.at(-1)!.pose, nodes.at(-2)!.pose)];
  const along = curve(nodes.map((n, i): Point => [n.y, i]));

  function poseAt(y: number): Pose {
    const u = along(y);
    const i = Math.min(nodes.length - 2, Math.floor(u));
    const t = u - i;
    const w = [(1 - t) ** 3 / 6, (3 * t ** 3 - 6 * t * t + 4) / 6, (-3 * t ** 3 + 3 * t * t + 3 * t + 1) / 6, t ** 3 / 6];
    return Object.fromEntries(keys.map((k) => [k, w.reduce((sum, x, j) => sum + x * control[i + j][k], 0)]));
  }

  const paddingOf = ({ top, right, bottom, left }: Pose): ViewPadding => ({ top, right, bottom, left });
  const globeCamera = (p: Pose): GlobeCamera => ({
    lat: p.lat, lon: p.lon, distance: 1 + (2 ** p.scale * CAMERA_HEIGHTS * height) / EARTH_KM, pitch: p.pitch, bearing: p.bearing, padding: paddingOf(p),
  });
  /**
   * Where the view is nearly level, its middle comes down to the middle of the screen: MapLibre's far plane, and with it
   * its fog, turn over once the horizon (at most 89.25 degrees) lies lower than the middle of the free part.
   */
  function levelled(p: Pose): ViewPadding {
    const pad = paddingOf(p);
    const up = (pad.bottom - pad.top) / 2;
    const most = 0.7 * CAMERA_HEIGHTS * height * Math.tan(((89.25 - p.pitch) * Math.PI) / 180);
    return up > 0 ? { ...pad, bottom: pad.top + (2 * up) / (1 + (up / most) ** 4) ** 0.25 } : pad;
  }
  /** never from higher up than the elevation data reach, in a flight between the views */
  const terrainCamera = (p: Pose, highest = Infinity): TerrainCamera => ({
    lon: p.lon, lat: p.lat, zoom: Math.log2((KM_PER_PX * cosLat(p.lat)) / 2 ** Math.min(highest, p.scale)), pitch: p.pitch, bearing: p.bearing, padding: levelled(p),
    ...(p.aloft > 1e-4 && { elevation: p.up / p.aloft, aloft: Math.min(1, p.aloft) }),
  });
  /** a card has two thirds of the weight at its reading position: that is all of its own light and colours */
  const share = (v: number) => ramp(0.34, 0.66, v);
  const eased = Object.keys(strengthsOf(stops[0].shot));

  // ---- time -----------------------------------------------------------------------------------
  /** One clock for neighbouring chapters whose time runs in the same unit. */
  const runs: { first: number; last: number; unit: TimeUnit; from: number; to: number; at: Curve }[] = [];
  chapters.forEach((ch, c) => {
    if (ch.time.start === ch.time.end) return;
    const run = runs.at(-1);
    if (run && run.last === c - 1 && run.unit === ch.time.unit) run.last = c;
    else runs.push({ first: c, last: c, unit: ch.time.unit, from: 0, to: 0, at: () => 0 });
  });
  for (const run of runs) {
    const own = stops.filter((s) => s.chapter >= run.first && s.chapter <= run.last);
    const end = chapters[run.last].time.end;
    const points: Point[] = [[own[0].y, chapters[run.first].time.start]];
    for (const s of own) if (s.shot.time !== null) points.push([s.y, s.shot.time]);
    const next = stops[stops.indexOf(own.at(-1)!) + 1];
    const { tail } = chapters[run.last].time;
    if (points.at(-1)![1] !== end && !tail) points.push([next ? next.y : own.at(-1)!.y + 0.5 * height, end]);
    const paced = even(points);
    if (tail) {
      waysOf(tail).forEach((way, i) => paced.push([lerp(own.at(-1)!.y, next.y, way), tail[i].time]));
    }
    run.from = paced[0][0];
    run.to = paced.at(-1)![0];
    const at = curve(rounded(paced), [1, 0.75]);
    run.at = (y) => Math.max(end, at(y));
  }
  const globeRun = runs.find((r) => chapters[r.first].view === 'globe');
  const oldest = globeRun ? globeRun.at(globeRun.from) : 0;
  const rise = legs.find((l) => stops[l.to].view === 'globe');
  function timeOf(view: View, y: number): Frame['time'] {
    if (view === 'globe') {
      if (rise && y < rise.y1) return { unit: 'ma', value: oldest * glide(clamp01(((y - rise.y0) / (rise.y1 - rise.y0) - REWIND[0]) / (REWIND[1] - REWIND[0]))) };
      return { unit: 'ma', value: globeRun!.at(y) };
    }
    const run = runs.find((r) => chapters[r.first].view === 'terrain');
    return run ? { unit: run.unit, value: run.at(y) } : { unit: 'ma', value: 0 };
  }

  const seaAt = seaOf((card, way) => {
    const i = stops.findIndex((s) => s.shot.id === card);
    const other = stops[way < 0 ? i - 1 : i + 1];
    return i < 0 ? null : way && other ? stops[i].y + Math.abs(way) * (other.y - stops[i].y) : stops[i].y;
  }, curve);

  function sample(at: number, still = false): Frame {
    let i = Math.max(0, stops.findLastIndex((s) => s.y <= at));
    const next = stops[i + 1];
    let y = at;
    if (still) {
      if (next && at > (stops[i].y + next.y) / 2) i++;
      y = stops[i].y;
    }
    const leg = still ? undefined : legs.find((l) => l.from === i);
    const pose = still ? poseOf(stops[i]) : poseAt(y);
    const rock = y > again && pose.scale < rockFrom ? 1 - ramp(rockTo, rockFrom, pose.scale) : 0;
    let alpha = stops[i].view === 'terrain' ? 1 : 0;
    let space = 0;
    const cameras: Frame['cameras'] = {};
    const states: Frame['stops'] = {};
    let stop = i;
    if (leg) {
      const depth = cover - pose.scale;
      alpha = ramp(0, FADE_LEVELS, depth);
      space = 1 - ramp(FADE_LEVELS, FADE_LEVELS + LIGHT_LEVELS, depth);
      stop = (alpha < 0.5 ? 'globe' : 'terrain') === stops[leg.to].view ? leg.to : leg.from;
      for (const s of [leg.from, leg.to]) states[stops[s].view] = s;
      // the view that is not needed yet waits where the fade begins
      const ready = (leg.ready ??= { globe: poseAtDepth(leg, FADE_LEVELS), terrain: poseAtDepth(leg, 0) });
      cameras.globe = globeCamera(alpha === 1 ? ready.globe : pose);
      cameras.terrain = terrainCamera(alpha === 0 ? ready.terrain : pose, cover);
    } else {
      const crosses = next?.shot.hollow && !stops[i].shot.hollow;
      if (!still && next && (crosses ? rock > 0.5 : along(y) - nodeOf[i] > (nodeOf[i + 1] - nodeOf[i]) / 2)) stop++;
      const { view } = stops[stop];
      cameras[view] = (view === 'globe' ? globeCamera(pose) : terrainCamera(rock === 1 ? (covered ??= poseAtScale(rockTo)) : pose)) as never;
      states[view] = stop;
    }
    const { chapter, shot, view } = stops[stop];
    const time = timeOf(view, y);
    // straight from above it is today's mountains, until the first card of a chapter about another time comes near
    const flying = leg && y < leg.y1 - 0.55 * height;
    const { subject, time: own } = chapters[chapter];
    const running = runs.some((r) => y > r.from && y < r.to);
    return {
      stop, chapter, shot, view, cameras, stops: states, alpha, strengths: { space, evening: clamp01(pose.evening), ...Object.fromEntries(eased.map((id) => [id, share(pose[id])])) },
      hollow: rock ? { scale: 2 ** pose.scale * 1000, pitch: pose.pitch, bearing: pose.bearing, padding: paddingOf(pose), grow: clamp01(pose.grow), cover: rock } : null,
      sea: seaAt(y), time,
      shownMa: view === 'globe' || running || own.start !== own.end ? toMa(time.unit, time.value) : 0,
      interval: subject && own.start === own.end && !flying ? shot.subject ?? subject : null,
    };
  }

  /** Where the rock covers the map, the map stands still. */
  const [rockFrom, rockTo] = ROCK.map((zoom) => scaleOfZoom(zoom, stops.at(-1)!.shot.camera.lat));
  let covered: Pose | undefined;
  function poseAtScale(scale: number): Pose {
    let [lo, hi] = [stops.at(-1)!.y, stops.at(-1)!.y];
    lo = again;
    for (let i = 0; i < 30; i++) { const mid = (lo + hi) / 2; if (poseAt(mid).scale > scale) lo = mid; else hi = mid; }
    return poseAt(hi);
  }

  /** The camera in a flight where the terrain is `depth` zoom levels deeper than at its first possible height. */
  function poseAtDepth({ from, y0, y1 }: { from: number; y0: number; y1: number }, depth: number): Pose {
    const down = stops[from].view === 'globe';
    let [lo, hi] = [y0, y1];
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      if (cover - poseAt(mid).scale > depth === down) hi = mid; else lo = mid;
    }
    return poseAt(lo);
  }

  function yAt(ma: number): number | null {
    if (!globeRun || ma > oldest) return null;
    let [lo, hi] = [globeRun.from, globeRun.to];
    for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (globeRun.at(mid) > ma) lo = mid; else hi = mid; }
    return hi;
  }

  return { stops, sample, yAt };
}
