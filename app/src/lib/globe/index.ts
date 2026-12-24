/**
 * Globe engine: the whole Earth through 300 million years. Implements SceneEngine (../scene-api.ts), kind 'globe'.
 *
 *  - The relief of the PALEOMAP elevation maps, one every 5 Myr. In between, the ground moves with the rotations of
 *    the same plate model, and the ground itself is blended, not its picture (shaders.ts, docs/04 section 1.4).
 *  - If a map is late, its small version stands in and sharpens when the full one is here (slices.ts).
 *  - The caller owns time and camera (one motion clock, docs/04 section 6): setTime and setCamera are
 *    drawn as they come. The engine only adds what the reader does to the globe (controls.ts).
 *  - Draws on demand: idle = no frames, no GPU work.
 */
import * as THREE from 'three';
import type { SceneEngine, SceneState, EngineStatus, TimeUnit, GlobeCamera, TerrainCamera, LayerRef, ViewPadding } from '../scene-api';
import {
  globeVertexShader, globeFragmentShader, atmosphereVertexShader, atmosphereFragmentShader, MAX_LATITUDES,
} from './shaders';
import { SliceStore, type MotionIndex } from './slices';
import { Flow } from './flow';
import { Rotations } from './rotations';
import { GlobeControls, type GlobeView } from './controls';
import { createStars } from './stars';
import { Boundaries } from './boundaries';
import { Marker } from './marker';
import { Labels } from './labels';
import { paletteTexture } from './palette';
import { DEG } from './geo';
import { fetchData, fetchJson } from '../fetch-data';

export { BOUNDARY_STYLE, OLDEST_BOUNDARY_MA } from './boundaries';

export interface GlobeOptions {
  /** base URL of the data directory, default '/data' */
  dataBase?: string;
  /** prefers-reduced-motion: single flights (setCamera with a duration) jump, default false */
  reduceMotion?: boolean;
  /** flat UI strings; the globe uses play.marker, play.equator, play.handle and play.guess */
  strings?: Record<string, string>;
  /** expose internals as window.__globe (dev page and QA) */
  debug?: boolean;
}

export interface GlobeStats {
  frames: number;
  uploads: number;
  maxUploadMs: number;
  /** the two slices on screen, Ma */
  shown: [number, number] | null;
  textureMB: number;
  pixelRatio: number;
  loading: boolean;
}

export interface GlobeRuntime {
  stats(): GlobeStats;
  /** where the marker is on screen, CSS pixels (QA) */
  markerScreen(): { x: number; y: number } | null;
  /** middle and radius of the globe on screen, CSS pixels (QA) */
  frameOnScreen(): { x: number; y: number; r: number };
  /** the latitude toy's marker, moved by the slider in the card; no callback */
  setLatitudeGuess(lat: number): void;
  setLocked(v: boolean): void;
}

const SLICE_MA = 5;
const FOV_DEG = 45;
const HALF_TAN = Math.tan((FOV_DEG * Math.PI) / 360);
const MAX_RATIO = 1.5;
/** From this distance on, a chapter means "the whole Earth": it is then fitted into the free part of the stage. */
const WHOLE = 2.2;
const NEAREST = 1.25;
/** The reader's zoom stops where one texel of relief covers this many CSS pixels. The coast stays sharp (shaders.ts). */
const MAX_TEXEL_PX = 4;
const TEXEL_DEG = 360 / 2048;
/** From this age on the finer maps of the Alps are loaded, for the way down to them. */
const ALPS_MA = 40;
/** Full maps on the GPU at most, 11 MB each; and while the maps of the Alps are there too. */
const CAPACITY = 4;
const CAPACITY_ALPS = 3;
/** A late map sharpens over its small version in this time. */
const SHARPEN_MS = 400;
/** If not even the small maps are here, the last relief stays this long; then the globe is plain. */
const OUT_OF_REACH_MS = 1000;
const INK = 0x12151c;

const NO_PADDING: ViewPadding = { top: 0, right: 0, bottom: 0, left: 0 };

interface MotionMeta { attribution: Record<string, string>; labels: Record<string, string> }

export function createGlobeEngine(options: GlobeOptions = {}): SceneEngine & GlobeRuntime {
  const dataBase = (options.dataBase ?? '/data').replace(/\/+$/, '');
  const text = (k: string, fallback: string) => options.strings?.[`play.${k}`] ?? fallback;
  const phone = window.matchMedia('(pointer: coarse)').matches;

  let container: HTMLElement | null = null;
  let renderer: THREE.WebGLRenderer | null = null;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV_DEG, 1, 0.05, 200);
  const lightDir = new THREE.Vector3(0, 0, 1);
  const disposables: Array<{ dispose(): void }> = [];
  const blank = new THREE.DataTexture(new Uint8Array(4), 1, 1);
  let globe: THREE.ShaderMaterial | null = null;
  let stars: THREE.Points | null = null;
  let controls: GlobeControls | null = null;
  let boundaries: Boundaries | null = null;
  let marker: Marker | null = null;
  let labels: Labels | null = null;
  let nameLabel: ReturnType<Labels['add']> | null = null;
  let equatorLabel: ReturnType<Labels['add']> | null = null;
  let store: SliceStore | null = null;
  let rotations: Rotations | null = null;
  let flow: Flow | null = null;
  let index: MotionIndex | null = null;
  let meta: MotionMeta | null = null;
  let ro: ResizeObserver | null = null;
  let failed = false;
  let compiled = false;

  let width = 1;
  let height = 1;
  let padding = NO_PADDING;
  let storyView: GlobeCamera = { lat: 20, lon: 10, distance: 2.6 };
  let disc = { x: 0, y: 0, r: 1 };

  let ma = Number.NaN;
  let direction: 1 | -1 = -1;
  /** ages of the two maps on screen */
  let shown: [number, number] | null = null;
  let ready = 0;
  let plainTimer = 0;
  let wantedKey = '';
  let preloadMa: number | null = null;

  let raf = 0;
  let dirty = true;
  let paused = false;
  let lost = false;
  let disposed = false;
  let lastFrame = 0;
  let frames = 0;
  const pace: number[] = [];
  let ratioCap = MAX_RATIO;

  const statusListeners = new Set<(s: EngineStatus) => void>();
  const contextListeners = new Set<(s: 'lost' | 'failed' | 'restored') => void>();
  let status: EngineStatus = { loading: true, attributions: [] };
  let waiters: Array<() => void> = [];

  // toy
  let guess: number | null = null;
  let onGuess: ((lat: number) => void) | undefined;
  let guessGoal: number | null = null;
  let guessLabel: ReturnType<Labels['add']> | null = null;
  let answers: Array<{ lat: number; label: ReturnType<Labels['add']>; shown: number; target: number; slot: number }> = [];

  // ------------------------------------------------------------ frames

  function markDirty() {
    dirty = true;
    schedule();
  }

  function schedule() {
    if (raf || disposed || lost || !compiled || !renderer || (paused && !store?.pendingUploads())) return;
    raf = requestAnimationFrame(frame);
  }

  function frame(now: number) {
    raf = 0;
    if (!renderer || disposed || lost) return;
    const dt = lastFrame ? now - lastFrame : 16.7;
    if (lastFrame) watchPace(dt);
    lastFrame = now;
    const step = Math.min(64, dt);
    // one texture per frame, and never in the frame that starts to show it
    const uploading = !!store?.pendingUploads();
    if (uploading) store!.uploadOne(renderer);
    if (paused) {
      // preloading behind the terrain: draw the result once, so that the first visible frame has nothing left to set up
      lastFrame = 0;
      if (store?.pendingUploads()) schedule();
      else { bind(); draw(); }
      return;
    }
    if (!uploading) bind();
    const fading = stepFades(step);
    if (controls?.step(step, now)) dirty = true;
    if (dirty || fading) {
      dirty = false;
      draw();
      frames++;
    }
    if (dirty || fading || uploading || store?.pendingUploads() || controls?.isAnimating()) schedule();
    else lastFrame = 0;
  }

  function draw() {
    if (!renderer || !controls) return;
    controls.writeCamera(camera);
    camera.updateMatrixWorld();
    // The sun stays at the upper left of the view, so the middle of the globe is always lit and the
    // evening edge always falls on the lower right. Decoration: it makes no claim about a time of day.
    const e = camera.matrixWorld.elements;
    lightDir.set(
      -0.62 * e[0] + 0.42 * e[4] + 0.60 * e[8],
      -0.62 * e[1] + 0.42 * e[5] + 0.60 * e[9],
      -0.62 * e[2] + 0.42 * e[6] + 0.60 * e[10],
    ).normalize();
    marker?.frame(camera, (2 * HALF_TAN) / height);
    if (equatorLabel) Labels.onParallel(0, controls.view.lon - 52, equatorLabel.at);
    labels?.frame(camera, guess === null ? null : marker?.at ?? null);
    renderer.render(scene, camera);
  }

  /** Fades that belong to the engine: relief over the neutral sphere, full maps over their small version, and the lines of the toy. */
  function stepFades(dt: number): boolean {
    if (!globe) return false;
    const u = globe.uniforms;
    let moving = false;
    const alps = [0, 1, 2].map((n) => store?.getAlps(n));
    for (const s of shown ? [store?.get(shown[0]), store?.get(shown[1]), ...alps] : []) {
      if (!s || s.sharp === 1) continue;
      s.sharp = Math.min(1, s.sharp + dt / SHARPEN_MS);
      moving = true;
    }
    if (shown) {
      u.sharp.value.fromArray(shown.map((age) => store?.get(age)?.sharp ?? 0));
    }
    alps.forEach((s, n) => { u[`alps${n}`].value = s?.texture ?? blank; });
    u.alpsOn.value.fromArray(alps.map((s) => s?.sharp ?? 0));
    if (shown && ready < 1) {
      ready = Math.min(1, ready + dt / 500);
      u.ready.value = ready * ready * (3 - 2 * ready);
      moving = true;
      if (ready === 1) refreshStatus();
    }
    if (guess !== null && guessGoal !== null) {
      const d = guessGoal - guess;
      moveGuess(Math.abs(d) < 0.05 ? guessGoal : guess + d * (1 - Math.exp(-dt / 180)));
      if (guess === guessGoal) guessGoal = null;
      moving = true;
    }
    for (const a of answers) {
      if (a.shown === a.target) continue;
      a.shown = a.target > a.shown ? Math.min(a.target, a.shown + dt / 400) : a.target;
      u.latitudes.value[a.slot].z = Math.max(0, a.shown) * 0.95;
      a.label.el.style.visibility = a.shown > 0 ? 'visible' : 'hidden';
      moving = true;
    }
    return moving;
  }

  /** One step down to pixel ratio 1 if the median of 60 moving frames is slower than 24 ms. */
  function watchPace(dt: number) {
    if (ratioCap === 1 || dt > 250) return;
    pace.push(dt);
    if (pace.length < 60) return;
    const median = pace.sort((a, b) => a - b)[30];
    pace.length = 0;
    if (median > 24) { ratioCap = 1; resize(); }
  }

  // ------------------------------------------------------------ slices

  /** The younger map at or before t, the next older one, and how far t is on the way between them. */
  function slicePair(t: number): { a: number; b: number; share: number } {
    const a = Math.min(300 - SLICE_MA, Math.floor(t / SLICE_MA) * SLICE_MA);
    return { a, b: a + SLICE_MA, share: (t - a) / SLICE_MA };
  }

  /** The maps that are visible at t: one at a full 5 Myr, two in between. */
  function needed(t: number): number[] {
    const { a, b, share } = slicePair(t);
    return share === 0 ? [a] : share === 1 ? [b] : [a, b];
  }

  function updateWanted() {
    if (!store || !index || !(ma >= 0)) return;
    const { a, b } = slicePair(ma);
    const key = `${a},${b},${direction},${preloadMa}`;
    if (key === wantedKey) return;
    wantedKey = key;
    const ahead = direction < 0 ? [a - SLICE_MA, a - 2 * SLICE_MA, b + SLICE_MA] : [b + SLICE_MA, b + 2 * SLICE_MA, a - SLICE_MA];
    const list = [a, b, ...(preloadMa === null ? [] : needed(preloadMa)), ...ahead];
    const alps = Math.min(ma, preloadMa ?? ma) <= ALPS_MA;
    store.setAlps(alps);
    store.setWanted([...new Set(list)].filter((x) => index!.ages_ma.includes(x)).slice(0, alps ? CAPACITY_ALPS : CAPACITY));
  }

  /** Bind the two maps around the current time and the movement between them. */
  function bind() {
    if (!globe || !store || !index || !flow || !(ma >= 0)) return;
    const u = globe.uniforms;
    const { a, b, share } = slicePair(ma);
    if (!needed(ma).every((age) => store!.get(age) || store!.hasSmall(age))) {
      if (shown) plainTimer ||= window.setTimeout(goPlain, OUT_OF_REACH_MS);
      return;
    }
    clearTimeout(plainTimer);
    plainTimer = 0;
    shown = [a, b];
    store.setShown(shown);
    flow.show(a / SLICE_MA);
    u.mapA.value = store.get(a)?.texture ?? blank;
    u.mapB.value = store.get(b)?.texture ?? blank;
    u.layer.value.set(index.ages_ma.indexOf(a), index.ages_ma.indexOf(b));
    u.today.value = a === 0 ? 1 : 0;
    u.share.value = share;
  }

  /** Relief of another period is a wrong map: better none until the right one is here. */
  function goPlain() {
    plainTimer = 0;
    if (!globe || !store || !shown) return;
    shown = null;
    store.setShown([]);
    ready = globe.uniforms.ready.value = 0;
    markDirty();
    refreshStatus();
  }

  function applyTime(value: number) {
    const t = Math.min(300, Math.max(0, value));
    if (t === ma) return;
    if (ma >= 0) direction = t < ma ? -1 : 1;
    ma = t;
    updateWanted();
    marker?.setAge(t);
    if (guess !== null) moveGuess(guess);
    boundaries?.setAge(t, direction);
    markDirty();
    refreshStatus();
  }

  async function load() {
    const again = failed;
    failed = false;
    try {
      const base = `${dataBase}/globe/motion`;
      const [idx, info] = await Promise.all([fetchJson<MotionIndex>(`${base}/index.json`), fetchJson<MotionMeta>(`${base}/meta.json`)]);
      if (disposed || !renderer || !globe) return;
      index = idx;
      meta = info;
      startStore();
      const [rot] = await Promise.all([
        Rotations.load(`${dataBase}/${idx.rotations}`, idx.plate_ids),
        Flow.load(`${dataBase}/${idx.flow.path}`, idx.flow).then((f) => { flow = f; }),
        // only the ice cover of today's map: the globe can do without it
        loadIce().catch((err) => console.warn('[globe] ice cover unavailable', err)),
      ]);
      if (disposed) return;
      const c = idx.elevation_code;
      const palette = paletteTexture(c);
      disposables.push(palette);
      globe.uniforms.palette.value = palette;
      globe.uniforms.coastCode.value.set(c.sea_top / 255, c.coast / 255, c.land_low / 255);
      globe.uniforms.size.value.fromArray(idx.size);
      idx.alps.boxes.forEach(([w, s, e, n], i) => {
        globe!.uniforms.alpsBox.value[i].set((w + 180) / 360, (90 - n) / 180, 360 / (e - w), 180 / (n - s));
      });
      globe.uniforms.phiEps.value = idx.phi_eps;
      globe.uniforms.flow.value = flow!.texture;
      disposables.push(flow!);
      rotations = rot;
      marker = new Marker(rot, idx.plate_ids.indexOf(idx.dolomites.plate_id), idx.dolomites.lat, idx.dolomites.lon);
      scene.add(marker.group);
      nameLabel = labels!.add(text('marker', 'Dolomites'), 18, 0, '#fff6e8', 14);
      nameLabel.at = marker.at;
      if (guess !== null) nameLabel.el.style.visibility = 'hidden';
      equatorLabel = labels!.add(text('equator', 'Equator'), 0, -10, '#f0e8dc', 13);
      if (ma >= 0) marker.setAge(ma);
      if (guess !== null) moveGuess(guess);
    } catch (err) {
      if (disposed) return;
      console.warn('[globe] relief data unavailable', err);
      failed = true;
      store?.dispose();
      store = index = null;
    }
    markDirty();
    refreshStatus();
    if (failed) report();
    else if (again) void whenSettled().then(report);
  }

  function report() {
    if (disposed) return;
    for (const cb of contextListeners) cb(lost ? 'lost' : failed ? 'failed' : 'restored');
  }

  /** The network is back, or the reader comes back to the globe: what failed is tried again now. */
  function retry() {
    if (failed) void load();
    store?.retryNow();
    boundaries?.retryNow();
  }

  function startStore() {
    if (!index || !renderer) return;
    store = new SliceStore(dataBase, index, Math.min(8, renderer.capabilities.getMaxAnisotropy()), phone ? 'phone' : 'desktop', schedule, () => {
      markDirty();
      refreshStatus();
    });
    if (globe) globe.uniforms.overview.value = store.overview;
    wantedKey = '';
    updateWanted();
  }

  async function loadIce() {
    const blob = await fetchData(`${dataBase}/${index!.ice}`, (r) => r.blob());
    const tex = new THREE.Texture(await createImageBitmap(blob, { colorSpaceConversion: 'none' }));
    tex.flipY = false;
    tex.wrapS = THREE.RepeatWrapping;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.needsUpdate = true;
    disposables.push(tex);
    if (globe) globe.uniforms.iceMap.value = tex;
  }

  // ------------------------------------------------------------ status

  function isLoading(): boolean {
    if (failed || !(ma >= 0)) return false;
    if (!store || !rotations || !flow) return true;
    return needed(ma).some((x) => !store!.get(x)) || ready < 1;
  }

  function refreshStatus() {
    const loading = isLoading();
    const attributions: string[] = [];
    if (meta && ma >= 0) {
      if (ma < SLICE_MA) attributions.push(`${meta.attribution['0Ma']} (observed)`);
      if (ma < SLICE_MA && store?.getAlps(2)) attributions.push(`${meta.attribution.alps} (observed)`);
      if (ma > 0) attributions.push(`${meta.attribution['5..300Ma']} (relief interpreted, movement modeled)`);
    }
    if (loading !== status.loading || attributions.join() !== status.attributions.join()) {
      status = { loading, attributions };
      for (const cb of statusListeners) cb(status);
    }
    if (!loading) for (const w of waiters.splice(0)) w();
  }

  function whenSettled(): Promise<void> {
    refreshStatus();
    if (!status.loading || disposed) return Promise.resolve();
    return new Promise((resolve) => {
      waiters.push(resolve);
      setTimeout(resolve, 15000);
    });
  }

  // ------------------------------------------------------------ layout

  function resize() {
    if (!renderer || !container) return;
    const w = container.clientWidth;
    const h = container.clientHeight;
    if (w < 1 || h < 1) return;
    width = w;
    height = h;
    const pr = Math.min(window.devicePixelRatio || 1, ratioCap);
    if (renderer.getPixelRatio() !== pr) renderer.setPixelRatio(pr);
    renderer.setSize(w, h, false);
    boundaries?.setResolution(w, h);
    if (stars) (stars.material as THREE.ShaderMaterial).uniforms.pixelRatio.value = pr;
    labels?.resize(w, h);
    layout();
  }

  /** Where the globe sits: in the middle of the part no card covers, as large as fits with its glow. */
  function layout() {
    const p = padding;
    const w = width - p.left - p.right;
    const h = height - p.top - p.bottom;
    disc = { x: p.left + w / 2, y: p.top + h / 2, r: Math.min(w, h) * (width < height ? 0.48 : 0.45) };
    camera.aspect = width / height;
    camera.setViewOffset(width, height, width / 2 - disc.x, height / 2 - disc.y, width, height);
    camera.updateProjectionMatrix();
    if (controls) {
      controls.limits.min = 1 + (TEXEL_DEG * height) / (MAX_TEXEL_PX * FOV_DEG);
      controls.limits.max = Math.max(4, fitDistance() * 1.25);
      controls.place(frameView(storyView));
    }
    markDirty();
  }

  /** Distance at which the globe has the radius `disc.r` on screen. */
  function fitDistance(): number {
    return 1 / Math.sin(Math.atan((disc.r * 2 * HALF_TAN) / height));
  }

  /**
   * A chapter's `distance` means the same on every screen: from 2.2 on the whole Earth, as large as the
   * free part of the stage allows; below that proportionally closer, down to the surface.
   */
  function frameView(v: GlobeCamera): GlobeView {
    const fit = fitDistance();
    const distance = v.distance >= WHOLE ? Math.max(v.distance, fit) : 1 + ((fit - 1) * (v.distance - 1)) / (WHOLE - 1);
    return { lat: v.lat, lon: v.lon, distance: Math.max(NEAREST, distance) };
  }

  function applyLayers(layers: LayerRef[]) {
    const styles = layers.flatMap((l) => (l.style ?? '').split('+'));
    boundaries?.setVisible(styles.includes('boundaries'));
  }

  // ------------------------------------------------------------ latitude toy

  function moveGuess(lat: number) {
    guess = lat;
    marker?.setGuess(lat);
    if (guessLabel && marker) {
      guessLabel.at = marker.at;
      guessLabel.el.textContent = `${text('guess', 'Your guess')}: ${formatLat(lat)}`;
    }
    if (globe) globe.uniforms.latitudes.value[MAX_LATITUDES - 1].set(lat * DEG, 0, 0.8, 1.5);
    labels?.handle.setAttribute('aria-valuenow', String(Math.round(lat)));
    labels?.handle.setAttribute('aria-valuetext', formatLat(lat));
    markDirty();
  }

  function readerGuess(lat: number) {
    guessGoal = null;
    moveGuess(Math.min(80, Math.max(-60, lat)));
    onGuess?.(guess!);
  }

  function setupHandle(el: HTMLElement) {
    el.setAttribute('role', 'slider');
    el.setAttribute('tabindex', '0');
    el.setAttribute('aria-orientation', 'vertical');
    el.setAttribute('aria-valuemin', '-60');
    el.setAttribute('aria-valuemax', '80');
    el.setAttribute('aria-label', text('handle', 'Latitude of the Dolomites'));
    let grab = 0;
    el.addEventListener('pointerdown', (e) => {
      if (!marker || !labels) return;
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      el.focus({ preventScroll: true });
      const s = labels.project(marker.at, camera);
      grab = s ? e.clientY - s.y : e.clientY;
    });
    el.addEventListener('pointermove', (e) => {
      if (!el.hasPointerCapture(e.pointerId) || guess === null || !marker || !labels) return;
      // the marker follows the finger: solve for the latitude whose place on screen is at the pointer
      const want = e.clientY - grab;
      const lon = Math.atan2(-marker.at.z, marker.at.x) / DEG;
      let lo = Math.max(-60, storyView.lat - 80);
      let hi = Math.min(80, storyView.lat + 80);
      const v = new THREE.Vector3();
      for (let i = 0; i < 18; i++) {
        const mid = (lo + hi) / 2;
        v.copy(Labels.onParallel(mid, lon, v)).project(camera);
        if (((1 - v.y) / 2) * height > want) lo = mid;
        else hi = mid;
      }
      readerGuess((lo + hi) / 2);
    });
    el.addEventListener('keydown', (e) => {
      const step = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 5, PageDown: -5 }[e.key];
      if (!step || guess === null) return;
      e.preventDefault();
      e.stopPropagation();
      readerGuess(Math.round(guess) + step);
    });
  }

  // ------------------------------------------------------------ engine

  function onLost(e: Event) {
    e.preventDefault(); // allows the browser to restore it
    lost = true;
    cancelAnimationFrame(raf);
    raf = 0;
    report();
  }

  function onRestored() {
    lost = false;
    // the pixels of the slices are gone from the GPU and were not kept in memory: fetch them again
    store?.dispose();
    shown = null;
    ready = 0;
    if (globe) globe.uniforms.ready.value = 0;
    if (failed) void load(); else startStore();
    markDirty();
    void whenSettled().then(report);
  }

  const engine: SceneEngine & GlobeRuntime = {
    kind: 'globe',

    async mount(el) {
      container = el;
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', stencil: false });
      renderer.setClearColor(INK, 1);
      const canvas = renderer.domElement;
      canvas.style.cssText = 'display:block;width:100%;height:100%';
      canvas.addEventListener('webglcontextlost', onLost);
      canvas.addEventListener('webglcontextrestored', onRestored);
      el.append(canvas);
      // the context, the scene and the shaders take a slow phone 20 to 30 ms each: let a frame pass in between
      await new Promise((r) => setTimeout(r, 16));
      if (disposed) return;

      const still = new THREE.DataTexture(new Float32Array(8), 1, 2, THREE.RGBAFormat, THREE.FloatType);
      const none = new THREE.DataArrayTexture(new Uint8Array(4), 1, 1, 1);
      blank.needsUpdate = still.needsUpdate = none.needsUpdate = true;
      const v = (value: unknown) => ({ value });
      globe = new THREE.ShaderMaterial({
        vertexShader: globeVertexShader,
        fragmentShader: globeFragmentShader,
        uniforms: {
          mapA: v(blank), mapB: v(blank), overview: v(none), layer: v(new THREE.Vector2()), sharp: v(new THREE.Vector2()), size: v(new THREE.Vector2(1, 1)),
          flow: v(still), share: v(0), phiEps: v(0.02), palette: v(blank), iceMap: v(blank), today: v(0), ready: v(0), coastCode: v(new THREE.Vector3()),
          alps0: v(blank), alps1: v(blank), alps2: v(blank), alpsOn: v(new THREE.Vector3()), alpsBox: v([0, 1, 2].map(() => new THREE.Vector4())), alpsRow: v([1 / 1024, 1 / 5400, 1 / 10800]), lightDir: v(lightDir),
          latitudes: v(Array.from({ length: MAX_LATITUDES }, () => new THREE.Vector4())),
          latitudeColor: v(Array.from({ length: MAX_LATITUDES }, () => new THREE.Color())),
          equator: v(0.34),
        },
      });
      const ball = new THREE.SphereGeometry(1, 180, 90); // its vertices are the nodes of the flow grid
      scene.add(new THREE.Mesh(ball, globe));

      const air = new THREE.ShaderMaterial({
        vertexShader: atmosphereVertexShader,
        fragmentShader: atmosphereFragmentShader,
        uniforms: { outerRadius: v(1.07), lightDir: v(lightDir) },
        side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      });
      const shell = new THREE.SphereGeometry(1.08, 96, 48);
      scene.add(new THREE.Mesh(shell, air));

      stars = createStars();
      scene.add(stars);
      disposables.push(blank, still, none, globe, ball, air, shell, stars.geometry, stars.material as THREE.Material);

      boundaries = new Boundaries(dataBase, markDirty);
      scene.add(boundaries.group);
      labels = new Labels();
      setupHandle(labels.handle);
      if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
      el.append(labels.root);

      controls = new GlobeControls(canvas, markDirty, FOV_DEG, { min: 1.5, max: 4 });
      if (options.debug) (window as unknown as { __globe?: unknown }).__globe = { engine, camera, scene, renderer, getStore: () => store };

      ro = new ResizeObserver(resize);
      ro.observe(el);
      window.addEventListener('online', retry);
      resize();
      void load();
      await new Promise((r) => setTimeout(r, 16));
      if (disposed) return;
      // shaders compile in the driver's own threads; drawing starts when they are done
      await renderer.compileAsync(scene, camera);
      if (disposed) return;
      await new Promise((r) => setTimeout(r, 16));
      if (disposed) return;
      compiled = true;
      draw(); // the first use of a shader still waits for the GPU: do it now, while nothing moves
      schedule();
    },

    async setState(state: SceneState) {
      if (state.camera.globe) storyView = state.camera.globe;
      padding = state.padding ?? NO_PADDING;
      preloadMa = null;
      layout();
      applyLayers(state.layers);
      applyTime(state.time.unit === 'ka' ? state.time.value / 1000 : state.time.value);
      await whenSettled();
    },

    setTime(unit: TimeUnit, value: number) {
      applyTime(unit === 'ka' ? value / 1000 : value);
    },

    setCamera(cam: GlobeCamera | TerrainCamera, durationMs = 0) {
      if (!('distance' in cam)) return;
      storyView = cam;
      if (durationMs > 0 && !options.reduceMotion) controls?.fly(frameView(cam), durationMs, performance.now());
      else controls?.place(frameView(cam));
      markDirty();
    },

    async preload(state: SceneState) {
      preloadMa = state.time.unit === 'ka' ? state.time.value / 1000 : state.time.value;
      if (!(ma >= 0)) applyTime(preloadMa);
      wantedKey = '';
      updateWanted();
    },

    pause() {
      paused = true;
      cancelAnimationFrame(raf);
      raf = 0;
      lastFrame = 0;
      store?.release();
    },

    resume() {
      if (!paused) return;
      paused = false;
      wantedKey = '';
      updateWanted();
      retry();
      markDirty();
    },

    onStatus(cb) {
      statusListeners.add(cb);
      cb(status);
      return () => { statusListeners.delete(cb); };
    },

    onContext(cb) {
      contextListeners.add(cb);
      if (failed) cb('failed');
      return () => { contextListeners.delete(cb); };
    },

    resize,

    latitudeGuess(on, cb) {
      onGuess = cb;
      if (!on) {
        guess = guessGoal = null;
        marker?.setGuess(null);
        if (guessLabel) { labels?.remove(guessLabel); guessLabel = null; }
        if (globe) globe.uniforms.latitudes.value[MAX_LATITUDES - 1].z = 0;
        if (nameLabel) nameLabel.el.style.visibility = 'visible';
        markDirty();
        return;
      }
      if (guess !== null || !globe || !labels) return;
      globe.uniforms.latitudeColor.value[MAX_LATITUDES - 1].set('#f0a067');
      guessLabel = labels.add('', 20, -16, '#fff1e2', 14);
      if (nameLabel) nameLabel.el.style.visibility = 'hidden';
      // start where the Dolomites are today: a neutral place that gives no answer away
      moveGuess(marker ? Math.asin(marker.at.y) / DEG : TODAY_LAT);
      guessGoal = options.reduceMotion ? null : TODAY_LAT;
      if (options.reduceMotion) moveGuess(TODAY_LAT);
    },

    setLatitudeGuess(lat) {
      if (guess === null) return;
      guessGoal = null;
      moveGuess(lat);
    },

    showLatitudes(lines) {
      for (const a of answers) {
        labels?.remove(a.label);
        if (globe) globe.uniforms.latitudes.value[a.slot].z = 0;
      }
      answers = [];
      markDirty();
      if (!lines || !globe || !labels) return;
      const p = marker?.at ?? new THREE.Vector3(1, 0, 0);
      const lon = Math.atan2(-p.z, p.x) / DEG;
      lines.slice(0, MAX_LATITUDES - 1).forEach((l, slot) => {
        // a band with an error comes from measurements, a plain line from a model: the colours of the labels
        const color = l.err ? '#a9cf8c' : '#9dbcf5';
        globe!.uniforms.latitudes.value[slot].set(l.lat * DEG, (l.err ?? 0) * DEG, 0, 1.6);
        globe!.uniforms.latitudeColor.value[slot].set(color);
        const label = labels!.add(l.label, 0, 0, color, 12);
        label.el.style.background = 'rgba(18,21,28,.82)';
        label.el.style.padding = '0 6px';
        label.el.style.borderRadius = '8px';
        Labels.onParallel(l.lat, lon + 9, label.at);
        label.el.style.visibility = 'hidden';
        // one after the other, 250 ms apart
        answers.push({ lat: l.lat, label, shown: options.reduceMotion ? 0.99 : -slot * 0.65, target: 1, slot });
      });
    },

    stats: () => ({
      frames,
      uploads: store?.uploads ?? 0,
      maxUploadMs: store?.maxUploadMs ?? 0,
      shown,
      textureMB: (store?.textureBytes() ?? 0) / 1e6,
      pixelRatio: renderer?.getPixelRatio() ?? 0,
      loading: status.loading,
    }),
    markerScreen: () => (marker && labels ? labels.project(marker.at, camera) : null),
    frameOnScreen: () => ({ ...disc }),
    setLocked(v) { controls?.setLocked(v); },

    dispose() {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(raf);
      clearTimeout(plainTimer);
      ro?.disconnect();
      window.removeEventListener('online', retry);
      controls?.dispose();
      boundaries?.dispose();
      marker?.dispose();
      store?.dispose();
      for (const d of disposables) d.dispose();
      labels?.root.remove();
      scene.clear();
      if (renderer) {
        const canvas = renderer.domElement;
        canvas.removeEventListener('webglcontextlost', onLost);
        canvas.removeEventListener('webglcontextrestored', onRestored);
        renderer.dispose();
        renderer.forceContextLoss(); // frees the GPU memory now, not at the next garbage collection
        canvas.remove();
      }
      renderer = null;
      statusListeners.clear();
      contextListeners.clear();
      for (const w of waiters.splice(0)) w();
    },
  };
  return engine;
}

const TODAY_LAT = 46.5;

function formatLat(lat: number): string {
  const n = Math.round(Math.abs(lat));
  return n === 0 ? '0°' : `${n}° ${lat > 0 ? 'N' : 'S'}`;
}
