/**
 * The film: turns a scroll position into the picture that belongs to it. Pure and browser-safe.
 *
 *  - The camera is a point on the ground in the middle of the free part of the screen, the size of a pixel there, tilt and
 *    heading. Its path is a uniform cubic B-spline through the cards and a few waypoints. It is smooth everywhere, never
 *    overshoots, never rests, and does not pass exactly through a card's camera: at its reading position a card has two
 *    thirds of the weight, its neighbours one sixth each.
 *  - Between globe and terrain the flight goes straight up or down over the Alps. Both engines draw the same camera there,
 *    and `alpha` cross-fades them while both can show the whole screen. The way down ends in a sea of the past: over the
 *    place of the light point in that time the water comes over the land of the globe, and when the screen is all water,
 *    the terrain takes over with the sea above the Alps.
 *  - The close scenes under water (lib/swimmer, acts `dying` and `sea`) lie over globe and terrain. Behind them one path
 *    ends and another begins, and the engines change places unseen. Every join is a picture that both sides can show.
 *  - The way down to the find in the rock of the Seceda, and back out of it, is the camera of that scene itself
 *    (`findCamera`). The paths before and after it take over its place and its speed.
 *  - The end comes back to the opening's camera and passes exactly through it. From there the same path leads down to a
 *    bubble in the lava, one zoom level after the other. The rock of the find and of the hollow (lib/hollow) spreads over
 *    the map from the place where the way leads, while both show the same ground at the same scale.
 *  - Time only runs forward once the globe has turned back from today to 300 Ma. The cards are anchors of a monotone curve,
 *    not stops. `shownMa` never grows after that, whatever the picture shows.
 *  - Light, painted rock and data layers ease along the same spline as the camera. Names, key and the card of the
 *    moment change once, in the middle of a gap.
 */
import type { HollowCamera } from '../hollow';
import type { GlobeCamera, SeaState, TerrainCamera, TimeUnit, ViewPadding } from '../scene-api';
import type { Act, SwimmerFrame } from '../swimmer';
import { FIND_AT, findCamera } from '../swimmer/findWay';
import { LANDFALL, seaOf, WAYS } from './sea';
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
  /** the animal and its sea; never together with the hollow */
  swimmer: SwimmerFrame | null;
  /** what a pixel measures where bones or crystals can be measured, m, and how much of the scale bar is seen */
  bar: { metres: number; alpha: number } | null;
  /** how much of the globe the dark of space still hides; its light point shines through */
  night: number;
  /** how far the sea has come over the globe's land from the light point on */
  flood: number;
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
  /** scroll position where the story is at this age, or null */
  yAt(ma: number): number | null;
}

const EARTH_KM = 6371;
/** Distance of the camera from the ground in screen heights: the 36.87 degrees that MapLibre and the globe look through. */
const CAMERA_HEIGHTS = 1.5;
/** km per pixel at the equator at zoom 0 */
const KM_PER_PX = 40075.017 / 512;
/** Extent of the elevation tiles: the terrain can be shown while the whole screen lies inside. */
const DATA = { west: 9, south: 45, east: 14, north: 48 };
const ALPS = { lon: 11.62, lat: 46.5 };
const NONE: ViewPadding = { top: 0, right: 0, bottom: 0, left: 0 };
/** From this distance on a chapter means "the whole Earth": it is then fitted into the free part of the screen. */
const WHOLE = 2.2;
const PHONE_ZOOM = 0.7;
/** Free part of the phone that the cards are framed for (390 x 844), px. In a smaller one the camera stands further off: it holds the same area of land. */
const PHONE_FREE = 390 * 442;
/** Zoom levels below the height where the terrain covers the screen between which the two pictures fade into each other on the way up. */
const FADE = [0, 1.4];
/** Zoom levels over which the terrain then finds its own light. */
const LIGHT_LEVELS = 1.7;
/** The flights between the views, by share of the way: scale 1 = where the terrain covers the screen, on the way down beside the cards. */
const DIVE = [{ at: 0.38, scale: 6.3 }, { at: 0.72, scale: 0.94 }];
const RISE = [{ at: 0.27, scale: 0.62, turn: 0.72 }, { at: 0.46, scale: 3, turn: 0.32 }, { at: 0.6, scale: 13, turn: 0.1 }, { at: 0.75, scale: 0, turn: 0 }];
/** Share of the way down at which the globe's clock stands. The numeral then goes on to the age of the title below. */
const LANDED = 0.45;
const DATED = 0.96;
/** Shares of the way down between which the sea comes over the globe's land, and the terrain over the globe. */
const FLOOD = [0.24, 0.68];
const OVER = [0.67, 0.81];
/** Share of the way from the opening to the first globe card in which time runs back. */
const REWIND = [0.5, 1];
/** The first card of the globe has the whole Earth of today before it. */
const SPACE: GlobeCamera = { lat: 24, lon: 14, distance: 2.7 };
/** Zoom levels over which the rock of the hollow comes in over the map, from the middle outwards. */
const ROCK = [12.7, 15.2];
/** The way down into the lava is even: waypoints by share of the way. */
const PLUNGE = [0.2, 0.4, 0.6, 0.8];
/** The opening's view again: waypoints on both sides, by share of the gap, moved by this share of the way between the neighbours. */
const PASS = { at: 0.42, move: 0.13 };
/** Evening light on the way out of the rock of the find, at and around that view, from dusk over the last glow to night. */
const EVENING = { find: 0.04, rise: 0.16, before: 0.3, at: 0.5, after: 0.66, land: 0.86 };
/**
 * Where the scenes under water come over the picture and go again, by share of the way from the card before and to the card
 * after them. `find` has only the way of its own camera: it comes and goes with the scale.
 */
const JOINS = {
  dying: { in: [0.47, 0.7], out: [0.44, 0.55] },
  sea: { in: [0.72, 0.9], out: [0.5, 0.56] },
};
/** Out of the dark behind the lava the light point comes first and then the globe, by share of the same way. */
const NIGHT = [0.62, 0.9];
/** The way of the find: share of the way from the card before where its camera begins; then place in the act by share of the way to the next card. */
const FIND = { from: 0.26, on: [[0.1, 0.44], [0.42, 0.79], [0.86, 1]], ends: [0.75, 0.55] };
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
/** One camera path, from `from` until the next one begins. */
interface Path { from: number; at(y: number): Pose }
/** A scene of lib/swimmer, from its first to its last card. */
interface Scene {
  act: Act; first: number; last: number;
  /** where it begins to cover the picture, covers all of it, begins to go and is gone */
  y: [number, number, number, number];
  /** the pictures behind it change here */
  mid: number;
  at: Curve;
}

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
  /** a beat may have the name of its chapter: the title comes first */
  const stopOf = (id: string) => stops.findLastIndex((s) => s.shot.id === id);
  const again = stops.find((s) => s.shot.opening)?.y ?? Infinity;
  const scaleOfDistance = (d: number) => Math.log2(((d - 1) * EARTH_KM) / (CAMERA_HEIGHTS * height));
  const scaleOfZoom = (zoom: number, lat: number) => Math.log2((KM_PER_PX * cosLat(lat)) / 2 ** zoom);

  function fitted(distance: number, p: ViewPadding): number {
    const r = Math.min(width - p.left - p.right, height - p.top - p.bottom) * (width < height ? 0.48 : 0.45);
    const fit = 1 / Math.sin(Math.atan(r / (CAMERA_HEIGHTS * height)));
    return distance >= WHOLE ? Math.max(distance, fit) : 1 + ((fit - 1) * (distance - 1)) / (WHOLE - 1);
  }
  const globePose = (c: GlobeCamera, p: ViewPadding): Pose => ({ lon: c.lon, lat: c.lat, scale: scaleOfDistance(fitted(c.distance, p)), pitch: 0, bearing: 0, aloft: 0, up: 0, east: 0, north: 0, ...p });

  /**
   * `up` is the height of the middle times how far it counts, so that both ease together. A camera with a height of its
   * own stands no further off on a tall screen: it has to reach the water there too.
   * `east` and `north`: from the terrain's place to the globe's, degrees.
   */
  const terrainPose = (c: TerrainCamera): Pose => ({
    lon: c.lon, lat: c.lat, scale: scaleOfZoom(c.zoom + (c.elevation === undefined ? 0 : Math.max(0, Math.log2(height / 900))), c.lat), pitch: c.pitch, bearing: c.bearing, aloft: c.elevation === undefined ? 0 : 1, up: c.elevation ?? 0, east: 0, north: 0,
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
    const zoom = c.zoom - (phone && !own && c.elevation === undefined ? PHONE_ZOOM : 0) + (phone && c.elevation === undefined ? Math.min(0, Math.log2(free / PHONE_FREE) / 2) : 0);
    const camera = hollow
      && { scale: Math.log2((hollow.width_cm * (phone ? 0.82 : 1) * 1e-5) / Math.min(width - p.left - p.right, height - p.top - p.bottom)), pitch: hollow.pitch, bearing: hollow.bearing };
    const pose = terrainPose({ ...c, zoom });
    // the wider the screen, the closer: beyond its western end the elevation data have nothing to show
    pose.scale = Math.min(pose.scale, Math.log2((kmEast * (c.lon - DATA.west)) / ((width + p.left - p.right) / 2)));
    return { ...pose, ...camera, ...p, ...strengthsOf(s.shot), ...inside };
  }

  /** The scale at which the terrain just covers the screen, straight from above the Alps. MapLibre keeps the middle of the whole screen inside too. */
  const kmPerDeg = (EARTH_KM * Math.PI) / 180;
  const kmEast = kmPerDeg * cosLat(ALPS.lat);
  const paddingOf = ({ top, right, bottom, left }: Pose): ViewPadding => ({ top, right, bottom, left });
  const coverWith = ({ left, right, top, bottom }: ViewPadding) => Math.log2(0.97 * Math.min(
    (kmEast * Math.min(ALPS.lon - DATA.west, DATA.east - ALPS.lon)) / ((width + Math.abs(left - right)) / 2),
    (kmPerDeg * Math.min(ALPS.lat - DATA.south, DATA.north - ALPS.lat)) / ((height + Math.abs(top - bottom)) / 2),
  ));
  const cover = coverWith(NONE);
  const [rockFrom, rockTo] = ROCK.map((zoom) => scaleOfZoom(zoom, FIND_AT.lat));
  /** how much of the map the rock covers */
  const rockAt = (scale: number) => 1 - ramp(rockTo, rockFrom, scale);

  // ---- the scenes under water and at the find ---------------------------------------------------
  const { padding } = screen;
  const findPose = (at: number): Pose => {
    const { scale, pitch, bearing } = findCamera(at, screen);
    return { ...FIND_AT, scale: Math.log2(scale / 1000), pitch, bearing, aloft: 0, up: 0, east: 0, north: 0, ...padding };
  };
  const scenes: Scene[] = [];
  stops.forEach(({ shot, y }, i) => {
    if (!shot.swimmer) return;
    const { act } = shot.swimmer;
    if (scenes.at(-1)?.act === act) { scenes.at(-1)!.last = i; return; }
    scenes.push({ act, first: i, last: i, y: [y, y, y, y], mid: y, at: () => 0 });
  });
  for (const s of scenes) {
    const [before, first, last, after] = [s.first - 1, s.first, s.last, s.last + 1].map((i) => stops[i].y);
    const cards = stops.slice(s.first, s.last + 1).map((x): Point => [x.y, x.shot.swimmer!.at]);
    if (s.act === 'find') {
      const on = FIND.on.map(([way, at]): Point => [lerp(last, after, way), at]);
      s.y = [lerp(before, first, FIND.from), first, last, on.at(-1)![0]];
      s.at = curve([[s.y[0], 0], ...cards, ...on], FIND.ends);
      s.mid = on[0][0];
      s.y[1] = crossing(s.y[0], first, (y) => findPose(s.at(y)).scale < rockTo);
      s.y[2] = crossing(on[1][0], s.y[3], (y) => findPose(s.at(y)).scale > rockTo);
    } else {
      const { in: [a, b], out: [c, d] } = JOINS[s.act];
      s.y = [lerp(before, first, a), lerp(before, first, b), lerp(last, after, c), lerp(last, after, d)];
      s.at = curve([[s.y[0], 0], ...cards, [s.y[2], 1]]);
      s.mid = (s.y[1] + s.y[2]) / 2;
    }
  }

  // ---- the paths ---------------------------------------------------------------------------------
  const paths: Path[] = [];
  let nodes: Node[] = [];
  let from = -Infinity;
  /** Goes on to a new path at `y`. */
  function endPath(y = Infinity) {
    paths.push({ from, at: spline(nodes) });
    nodes = [];
    from = y;
  }
  /** the stretch of scroll in which one view gives way to the other */
  const legs: { from: number; to: number; y0: number; y1: number; ready?: Record<View, Pose> }[] = [];
  /** the short way round from the camera before */
  const onwards = (p: Pose) => {
    const last = nodes.at(-1)?.pose.bearing ?? p.bearing;
    p.bearing = last + wrap180(p.bearing - last);
    return p;
  };
  stops.forEach((s, i) => {
    const before = stops[i - 1];
    const scene = scenes.find((x) => i >= x.first && i <= x.last);
    if (scene && i > scene.first) return;
    if (scene?.act === 'find') {
      const [y0, , , y3] = scene.y;
      const [down, up] = [{ ...strengthsOf(s.shot), evening: 0, grow: 0 }, { ...strengthsOf(stops[i + 1].shot), evening: EVENING.find, grow: 0 }];
      // beside its end a path has the place and the speed of the find's own camera
      const beside = (y: number, side: number, way: number, rest: Pose) => {
        const [p, q] = [findPose(scene.at(y)), findPose(scene.at(y - side))];
        return { y: y + side * way, pose: { ...Object.fromEntries(Object.keys(p).map((k) => [k, p[k] + (p[k] - q[k]) * way])), ...rest } };
      };
      nodes.push(beside(y0, -1, 0.35 * (y0 - before.y), down), { y: y0, pose: { ...findPose(0), ...down } });
      endPath(scene.mid);
      nodes.push({ y: y3, pose: { ...findPose(1), ...up } }, beside(y3, 1, 0.3 * (stops[i + 1].y - y3), { ...up, evening: EVENING.rise }));
      return;
    }
    const pose = poseOf(s);
    const flight = before && before.view !== s.view && !before.shot.swimmer && !s.shot.swimmer;
    if (flight) {
      const from = nodes.at(-1)!.pose;
      const y = (t: number) => lerp(before.y, s.y, t);
      if (s.view === 'terrain') {
        Object.assign(pose, { east: LANDFALL.lon - ALPS.lon, north: LANDFALL.lat - ALPS.lat });
        for (const w of DIVE) nodes.push({ y: y(w.at), pose: { ...pose, ...ALPS, scale: coverWith(paddingOf(pose)) + Math.log2(w.scale), pitch: 0, bearing: 0 } });
      } else {
        for (const w of RISE) {
          const over = w.scale ? { ...ALPS, scale: cover + Math.log2(w.scale), ...NONE } : globePose(SPACE, padding);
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
    const last = nodes.at(-1)?.pose ?? pose;
    for (const w of before ? WAYS.filter((x) => stopOf(x.after) === i - 1) : []) {
      const between = Object.fromEntries(Object.keys(pose).map((k) => [k, lerp(last[k], pose[k], w.way)]));
      const camera = phone && w.phone ? { ...w.camera, ...w.phone } : w.camera;
      nodes.push({ y: lerp(before.y, s.y, w.way), pose: onwards({ ...between, ...('distance' in camera ? globePose(camera, padding) : terrainPose(camera)) }) });
    }
    onwards(pose);
    if (s.shot.hollow && before && !before.shot.hollow) {
      for (const t of PLUNGE) {
        const mid = Object.fromEntries(Object.keys(pose).map((k) => [k, lerp(last[k], pose[k], t)]));
        nodes.push({ y: lerp(before.y, s.y, t), pose: { ...mid, evening: 1, grow: 0 } });
      }
    }
    nodes.push({ y: s.y, pose });
    if (scene) endPath(scene.mid);
  });
  const at = nodes.findIndex((n) => n.y === again);
  if (at > 0) {
    // the mean of two waypoints that lie opposite each other is the view itself: the path goes exactly through it
    const [a, { y, pose }, c] = nodes.slice(at - 1, at + 2);
    const beside = (side: number): Node => ({ y: y + PASS.at * (side < 0 ? a.y - y : c.y - y), pose: {
      ...pose, ...Object.fromEntries(['lon', 'lat', 'scale', 'pitch', 'bearing'].map((k) => [k, pose[k] + side * PASS.move * (c.pose[k] - a.pose[k])])),
      evening: side < 0 ? EVENING.before : EVENING.after,
    } });
    nodes.splice(at, 1, beside(-1), nodes[at], beside(1));
  }
  // the page goes on after the last card, and so does the camera
  const end = nodes.at(-1)!;
  if (stops.at(-1)!.shot.hollow) nodes.push({ y: end.y + 0.7 * height, pose: { ...end.pose, scale: end.pose.scale - 0.12, bearing: end.pose.bearing - 9, grow: 1 } });
  endPath();

  /** Behind a scene that covers everything the picture stands still, and changes once. */
  function poseAt(y: number): Pose {
    const s = scenes.find((x) => y > x.y[0] && y < x.y[3]);
    if (s && y > s.y[1] && y < s.y[2]) y = y < s.mid ? s.y[1] : s.y[2];
    const pose = paths.findLast((p) => y >= p.from)!.at(y);
    return s?.act === 'find' ? { ...pose, ...findPose(s.at(y)) } : pose;
  }

  const globeCamera = (p: Pose): GlobeCamera => ({
    lat: p.lat + p.north, lon: p.lon + p.east, distance: 1 + (2 ** p.scale * CAMERA_HEIGHTS * height) / EARTH_KM, pitch: p.pitch, bearing: p.bearing, padding: paddingOf(p),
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
  /** One clock for neighbouring chapters of one view whose time runs in the same unit. */
  const runs: { first: number; last: number; unit: TimeUnit; from: number; to: number; at: Curve; bare?: number }[] = [];
  chapters.forEach((ch, c) => {
    if (ch.time.start === ch.time.end) return;
    const run = runs.at(-1);
    if (run && run.last === c - 1 && run.unit === ch.time.unit && chapters[run.last].view === ch.view) run.last = c;
    else runs.push({ first: c, last: c, unit: ch.time.unit, from: 0, to: 0, at: () => 0 });
  });
  for (const run of runs) {
    const own = stops.filter((s) => s.chapter >= run.first && s.chapter <= run.last);
    const [before, next] = [stops[stops.indexOf(own[0]) - 1], stops[stops.indexOf(own.at(-1)!) + 1]];
    const sceneOf = (s: Stop) => scenes.find((x) => stops.indexOf(s) >= x.first && stops.indexOf(s) <= x.last);
    const end = chapters[run.last].time.end;
    // without a title the clock starts where the scene before has ended, or half way from the card before
    const start = own[0].shot.time === null ? own[0].y : sceneOf(before)?.y[2] ?? (before.y + own[0].y) / 2;
    const points: Point[] = [[start, chapters[run.first].time.start]];
    for (const s of own) if (s.shot.time !== null) points.push([s.y, s.shot.time]);
    const { tail } = chapters[run.last].time;
    if (tail) {
      waysOf(tail).forEach((way, i) => points.push([lerp(own.at(-1)!.y, next.y, way), tail[i].time]));
      // the ice is gone here: only now the picture is that of the next card
      run.bare = points.at(-2)![0];
    }
    else if (points.at(-1)![1] !== end) points.push([sceneOf(own.at(-1)!)?.y[2] ?? (next.view === own[0].view ? next.y : lerp(own.at(-1)!.y, next.y, LANDED)), end]);
    run.from = points[0][0];
    run.to = points.at(-1)![0];
    const at = curve(rounded(points), [1, 0.75]);
    run.at = (y) => Math.max(end, at(y));
  }
  const oldest = toMa(runs[0].unit, runs[0].at(runs[0].from));
  const rise = legs.find((l) => stops[l.to].view === 'globe');
  /** the numeral goes on from the age at which the globe stands to that of the title it falls to */
  const down = legs.find((l) => stops[l.to].view === 'terrain');
  const run = down && runs.find((r) => r.last === stops[down.from].chapter);
  const fall = run && { y: run.to, ma: run.at(run.to), to: lerp(down.y0, down.y1, DATED), end: chapters[stops[down.to].chapter].subject!.start_ma };
  /** what the map shows at this place: the clock of its view that is nearest */
  function timeOf(view: View, y: number): Frame['time'] {
    if (view === 'globe' && rise && y < rise.y1) return { unit: 'ma', value: oldest * glide(clamp01(((y - rise.y0) / (rise.y1 - rise.y0) - REWIND[0]) / (REWIND[1] - REWIND[0]))) };
    const far = (r: (typeof runs)[number]) => Math.max(r.from - y, y - r.to, 0);
    const run = runs.filter((r) => chapters[r.first].view === view).sort((a, b) => far(a) - far(b))[0];
    return run ? { unit: run.unit, value: run.at(y) } : { unit: 'ma', value: 0 };
  }

  const seaAt = seaOf((card, way) => {
    const i = stopOf(card);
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
    const scene = scenes.find((x) => y > x.y[0] && y < x.y[3]);
    const pose = still && !scene ? poseOf(stops[i]) : poseAt(y);
    const rock = y > again && pose.scale < rockFrom ? rockAt(pose.scale) : 0;
    const water = !scene ? 0 : scene.act === 'find' ? rockAt(findPose(scene.at(y)).scale) : ramp(scene.y[0], scene.y[1], y) * (1 - ramp(scene.y[2], scene.y[3], y));
    /** where the rock of the find covers the map, the map stands still too */
    const under = scene?.act === 'find' && water === 1 && poseAt(scene.y[y < scene.mid ? 1 : 2]);
    let alpha = 1;
    let [space, flood] = [0, 0];
    const cameras: Frame['cameras'] = {};
    const states: Frame['stops'] = {};
    /** the card of the moment, and the one whose names and layers the map has */
    let [stop, map] = [i, i];
    if (leg) {
      const down = stops[leg.to].view === 'terrain';
      const way = (y - leg.y0) / (leg.y1 - leg.y0);
      if (down) {
        // water covers the land, and has the globe's colours by itself (terrain/sea.ts)
        alpha = ramp(OVER[0], OVER[1], way);
        flood = clamp01((way - FLOOD[0]) / (FLOOD[1] - FLOOD[0]));
      } else {
        const [a, b] = FADE;
        alpha = ramp(a, b, cover - pose.scale);
        space = 1 - ramp(b, b + LIGHT_LEVELS, cover - pose.scale);
      }
      stop = map = (alpha < 0.5 ? 'globe' : 'terrain') === stops[leg.to].view ? leg.to : leg.from;
      for (const s of [leg.from, leg.to]) states[stops[s].view] = s;
      // the view that is not needed yet waits where the fade begins
      const ready = (leg.ready ??= down
        ? { globe: poseAt(lerp(leg.y0, leg.y1, OVER[1])), terrain: poseAt(lerp(leg.y0, leg.y1, OVER[0])) }
        : { globe: poseAtDepth(leg, FADE[1]), terrain: poseAtDepth(leg, FADE[0]) });
      cameras.globe = globeCamera(alpha === 1 ? ready.globe : pose);
      cameras.terrain = terrainCamera(alpha === 0 ? ready.terrain : pose, down ? coverWith(paddingOf(pose)) : cover);
    } else {
      const bare = runs.find((r) => r.bare && r.bare > stops[i].y && r.bare < next?.y)?.bare;
      const over = !still && next && y > (bare ?? (stops[i].y + next.y) / 2);
      const own = scenes.find((x) => i >= x.first && i <= x.last);
      if (own) map = y < own.mid ? own.first : own.last + 1;
      else if (over) map++;
      const [here, there] = [stops[i], next].map((s) => s?.shot.swimmer?.act ?? !!s?.shot.hollow);
      if (still || !next) stop = i;
      else if (here === there) stop = over ? i + 1 : i;
      // into a close scene or out of one: with the picture
      else if (y > again) stop = rock > 0.5 ? i + 1 : i;
      else stop = water > 0.5 === !!here ? i : i + 1;
      const { view } = stops[map];
      alpha = view === 'terrain' ? 1 : 0;
      cameras[view] = (view === 'globe' ? globeCamera(pose) : terrainCamera(rock === 1 ? (covered ??= poseAt(crossing(again, stops.at(-1)!.y, (y) => poseAt(y).scale < rockTo))) : under || pose)) as never;
      states[view] = map;
    }
    const { chapter, shot } = stops[stop];
    const { view } = stops[map];
    const time = timeOf(view, y);
    const { id, subject, time: own } = chapters[chapter];
    // a clock that still runs goes on under the next title
    const clock = runs.find((r) => (chapter >= r.first && chapter <= r.last) || (!subject && y > r.from && y < r.to));
    const rising = rise && y < rise.y1;
    const ma = rising ? (view === 'globe' ? time.value : 0) : clock || view === 'terrain' ? toMa(own.unit, clock ? clock.at(y) : own.start) : time.value;
    // a title reads the age at which its chapter begins
    const about = !subject || clock ? null : shot.subject ?? { ...subject, ...(shot.id === id && { end_ma: subject.start_ma }) };
    const interval = about && about.start_ma > about.end_ma ? about : null;
    return {
      stop, chapter, shot, view, cameras, stops: states, alpha, strengths: { space, evening: clamp01(pose.evening), ...Object.fromEntries(eased.map((id) => [id, share(pose[id])])) },
      hollow: rock ? { scale: 2 ** pose.scale * 1000, pitch: pose.pitch, bearing: pose.bearing, padding: paddingOf(pose), grow: clamp01(pose.grow), cover: rock } : null,
      bar: rock ? { metres: 2 ** pose.scale * 1000, alpha: rock }
        : scene?.act === 'find' ? { metres: 2 ** findPose(scene.at(y)).scale * 1000, alpha: water * (1 - ramp(0.42, 0.5, scene.at(y)) + ramp(0.95, 0.965, scene.at(y))) } : null,
      swimmer: scene ? { act: scene.act, at: scene.at(y), cover: water, padding } : null,
      night: nightAt(y), flood,
      sea: seaAt(y), time,
      shownMa: fall && y > fall.y && y < fall.to ? lerp(fall.ma, fall.end, (y - fall.y) / (fall.to - fall.y)) : about ? about.start_ma : ma,
      interval,
    };
  }

  const dark = scenes.find((s) => stops[s.last + 1].view === 'globe');
  function nightAt(y: number): number {
    if (!dark || y < dark.mid) return 0;
    const [a, b] = [stops[dark.last].y, stops[dark.last + 1].y];
    return 1 - ramp(NIGHT[0], NIGHT[1], (y - a) / (b - a));
  }

  /** Where the rock of the hollow covers the map, the map stands still. */
  let covered: Pose | undefined;

  /** The camera of the flight up where the terrain is `depth` zoom levels deeper than at its first possible height. */
  const poseAtDepth = ({ y0, y1 }: { y0: number; y1: number }, depth: number) => poseAt(crossing(y0, y1, (y) => cover - poseAt(y).scale <= depth));

  function yAt(ma: number): number | null {
    const run = runs.find((r) => r.unit === 'ma' && ma <= r.at(r.from) && ma >= r.at(r.to));
    if (run) return crossing(run.from, run.to, (y) => run.at(y) <= ma);
    // between the last age of the globe and the first of the mountains it is already the sea of those
    const about = chapters.findIndex(({ subject }, c) => subject && ma >= subject.end_ma && ma <= Math.max(subject.start_ma, toMa(chapters[c - 1].time.unit, chapters[c - 1].time.end)));
    return about < 0 ? null : stops.find((s) => s.chapter === about)!.y;
  }

  return { stops, sample, yAt };
}

/** The first place from which on `passed` holds. */
function crossing(lo: number, hi: number, passed: (y: number) => boolean): number {
  for (let i = 0; i < 30; i++) { const mid = (lo + hi) / 2; if (passed(mid)) hi = mid; else lo = mid; }
  return hi;
}

/** A uniform cubic B-spline through the nodes. It starts and ends exactly in the first and the last one. */
function spline(nodes: Node[]): (y: number) => Pose {
  const keys = Object.keys(nodes[0].pose);
  const mirror = (a: Pose, b: Pose): Pose => Object.fromEntries(keys.map((k) => [k, 2 * a[k] - b[k]]));
  const control = [mirror(nodes[0].pose, nodes[1].pose), ...nodes.map((n) => n.pose), mirror(nodes.at(-1)!.pose, nodes.at(-2)!.pose)];
  const along = curve(nodes.map((n, i): Point => [n.y, i]));
  return (y) => {
    const u = along(y);
    const i = Math.min(nodes.length - 2, Math.floor(u));
    const t = u - i;
    const w = [(1 - t) ** 3 / 6, (3 * t ** 3 - 6 * t * t + 4) / 6, (-3 * t ** 3 + 3 * t * t + 3 * t + 1) / 6, t ** 3 / 6];
    return Object.fromEntries(keys.map((k) => [k, w.reduce((sum, x, j) => sum + x * control[i + j][k], 0)]));
  };
}
