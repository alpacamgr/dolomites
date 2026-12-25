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
  globeVertexShader, globeFragmentShader, atmosphereVertexShader, atmosphereFragmentShader,
} from './shaders';
import { SliceStore, type MotionIndex } from './slices';
import { Flow } from './flow';
import { Rotations } from './rotations';
import { GlobeControls, type GlobeView } from './controls';
import { createStars } from './stars';
import { Boundaries } from './boundaries';
import { Marker } from './marker';
import { paletteTexture } from './palette';
import { fetchData, fetchJson } from '../fetch-data';

export { BOUNDARY_STYLE, OLDEST_BOUNDARY_MA } from './boundaries';

export interface GlobeOptions {
  /** base URL of the data directory, default '/data' */
  dataBase?: string;
  /** prefers-reduced-motion: single flights (setCamera with a duration) jump, default false */
  reduceMotion?: boolean;
  /** true while nothing long may be done: the page takes its first movement */
  busy?: () => boolean;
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
  setLocked(v: boolean): void;
}

const SLICE_MA = 5;
/** the field of view of MapLibre, so that both engines draw the same picture from the same place (story/track.ts) */
const FOV_DEG = 36.86989764584402;
const HALF_TAN = Math.tan((FOV_DEG * Math.PI) / 360);
const MAX_RATIO = 1.5;
/** The reader's zoom stops where one texel of relief covers this many CSS pixels. The coast stays sharp (shaders.ts). */
const MAX_TEXEL_PX = 4;
const TEXEL_DEG = 360 / 2048;
/** From this age on the finer maps of the Alps are loaded, for the way down to them. */
const ALPS_MA = 100;
/** Between these distances from the centre (radius 1) the lines of the plate model fade. */
const LINES_GONE = 1.2;
const LINES_FULL = 1.6;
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
  /** the dark of space over the globe: only its point of light shines through */
  let night: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> | null = null;
  let store: SliceStore | null = null;
  let rotations: Rotations | null = null;
  let flow: Flow | null = null;
  let index: MotionIndex | null = null;
  let meta: MotionMeta | null = null;
  let ro: ResizeObserver | null = null;
  let failed = false;
  let compiled = false;
  /** how far the sea has come over the land from the light point on, 0 to 1 */
  let flood = 0;

  let width = 1;
  let height = 1;
  let padding = NO_PADDING;
  let storyView: GlobeCamera = { lat: 20, lon: 10, distance: 2.6 };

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

  // ------------------------------------------------------------ frames

  function markDirty() {
    dirty = true;
    schedule();
  }

  function schedule() {
    if (raf || disposed || lost || !compiled || !renderer || (paused && !store?.pendingUploads())) return;
    raf = requestAnimationFrame(frame);
  }

  /** Lets a frame pass between two pieces of work, and the reader's first movement. */
  async function breathe() { do await new Promise((r) => setTimeout(r, 16)); while (options.busy?.() && !disposed); }

  function frame(now: number) {
    raf = 0;
    if (!renderer || disposed || lost) return;
    if (paused && options.busy?.()) { schedule(); return; }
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
      else {
        bind();
        // nobody sees it: all fades are over when the globe comes on screen
        stepFades(Infinity);
        draw();
      }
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
    const near = (controls.view.distance - 1) * 0.2;
    if (Math.abs(near / camera.near - 1) > 0.05) { camera.near = near; camera.updateProjectionMatrix(); }
    camera.updateMatrixWorld();
    // The sun stays at the upper left of the view, so the middle of the globe is always lit and the
    // evening edge always falls on the lower right. Decoration: it makes no claim about a time of day.
    const e = camera.matrixWorld.elements;
    lightDir.set(
      -0.62 * e[0] + 0.42 * e[4] + 0.60 * e[8],
      -0.62 * e[1] + 0.42 * e[5] + 0.60 * e[9],
      -0.62 * e[2] + 0.42 * e[6] + 0.60 * e[10],
    ).normalize();
    // plate boundaries are drawn for a whole globe: close to the Alps they would be ruled across the plain
    boundaries?.setStrength(THREE.MathUtils.smoothstep(controls.view.distance, LINES_GONE, LINES_FULL) * (1 - flood));
    marker?.frame(camera, (2 * HALF_TAN) / height);
    if (marker && globe) {
      // from the light point to the furthest corner of the screen, on the ground
      const { left, right, top, bottom } = storyView.padding ?? padding;
      const corner = (Math.hypot(width + Math.abs(left - right), height + Math.abs(top - bottom)) / height) * HALF_TAN * (controls.view.distance - 1);
      globe.uniforms.flood.value.set(...marker.at.toArray(), flood);
      globe.uniforms.reach.value = 1.1 * corner;
    }
    renderer.render(scene, camera);
  }

  /** Fades that belong to the engine: relief over the neutral sphere, full maps over their small version. */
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
      await breathe();
      startStore();
      const [rot] = await Promise.all([
        Rotations.load(`${dataBase}/${idx.rotations}`, idx.plate_ids),
        Flow.load(`${dataBase}/${idx.flow.path}`, idx.flow).then((f) => { flow = f; }),
        // only the ice cover of today's map: the globe can do without it
        loadIce().catch((err) => console.warn('[globe] ice cover unavailable', err)),
      ]);
      await breathe();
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
      scene.add(marker.mesh);
      if (ma >= 0) marker.setAge(ma);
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
    layout();
  }

  /** The camera looks at the middle of the part no card covers. */
  function layout() {
    const { top, right, bottom, left } = storyView.padding ?? padding;
    camera.aspect = width / height;
    camera.setViewOffset(width, height, (right - left) / 2, (bottom - top) / 2, width, height);
    camera.updateProjectionMatrix();
    if (controls) {
      controls.limits.min = 1 + (TEXEL_DEG * height) / (MAX_TEXEL_PX * FOV_DEG);
      controls.place(viewOf(storyView));
    }
    markDirty();
  }

  const viewOf = ({ lat, lon, distance, pitch = 0, bearing = 0 }: GlobeCamera): GlobeView => ({ lat, lon, distance, pitch, bearing });

  function applyLayers(layers: LayerRef[]) {
    const styles = layers.flatMap((l) => (l.style ?? '').split('+'));
    boundaries?.setVisible(styles.includes('boundaries'));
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
      await breathe();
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
          flood: v(new THREE.Vector4()), reach: v(1),
        },
      });
      const ball = new THREE.SphereGeometry(1, 180, 90); // its vertices are the nodes of the flow grid
      disposables.push(blank, still, none, globe, ball);
      scene.add(new THREE.Mesh(ball, globe));
      await breathe();
      if (disposed) return;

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
      disposables.push(air, shell, stars.geometry, stars.material as THREE.Material);

      boundaries = new Boundaries(dataBase, markDirty);
      scene.add(boundaries.group);
      night = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
        vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
        fragmentShader: 'uniform vec3 ink; uniform float opacity; void main() { gl_FragColor = vec4(ink, opacity);\n#include <colorspace_fragment>\n}',
        uniforms: { ink: v(new THREE.Color(INK)), opacity: v(0) }, transparent: true, depthWrite: false, depthTest: false,
      }));
      night.frustumCulled = false;
      night.renderOrder = 5;
      scene.add(night);
      disposables.push(night.geometry, night.material);

      controls = new GlobeControls(canvas, markDirty, FOV_DEG, { min: 1.5, max: 6 });
      if (options.debug) (window as unknown as { __globe?: unknown }).__globe = { engine, camera, scene, renderer, getStore: () => store };

      await breathe();
      if (disposed) return;
      ro = new ResizeObserver(resize);
      ro.observe(el);
      window.addEventListener('online', retry);
      resize();
      void load();
      await breathe();
      if (disposed) return;
      // Shaders compile in the driver's own threads, and the first use of one still waits for the GPU: each is used
      // once here, one after the other, while nobody sees the globe. A read back of its messages would wait as well.
      renderer.debug.checkShaderErrors = !!options.debug;
      for (const part of [...scene.children]) {
        await renderer.compileAsync(part, camera, scene);
        await breathe();
        if (disposed) return;
        renderer.render(part as THREE.Scene, camera);
        await breathe();
        if (disposed) return;
      }
      compiled = true;
      markDirty();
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
      if (durationMs > 0 && !options.reduceMotion) controls?.fly(viewOf(cam), durationMs, performance.now());
      else layout();
      markDirty();
    },

    /** 'night' and 'flood', 0 to 1 */
    setLayerProgress(id, value) {
      if (id === 'flood' && value !== null && value !== flood) { flood = value; markDirty(); }
      if (id !== 'night' || !night || night.material.uniforms.opacity.value === value) return;
      night.material.uniforms.opacity.value = value ?? 0;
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

    stats: () => ({
      frames,
      uploads: store?.uploads ?? 0,
      maxUploadMs: store?.maxUploadMs ?? 0,
      shown,
      textureMB: (store?.textureBytes() ?? 0) / 1e6,
      pixelRatio: renderer?.getPixelRatio() ?? 0,
      loading: status.loading,
    }),
    markerScreen: () => {
      if (!marker || marker.at.dot(camera.position) < 1.02) return null;
      const p = marker.at.clone().project(camera);
      return { x: ((p.x + 1) / 2) * width, y: ((1 - p.y) / 2) * height };
    },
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
