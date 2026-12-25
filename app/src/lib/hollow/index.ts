/**
 * The end of the flight: the face of a dark lava rock, a bubble in it, and the crystals that grow in the bubble.
 *
 *  - Illustrative. shape.ts says what is invented and what follows a source.
 *  - Drawn from what `frame` is given and from nothing else, so one place in the scroll is one picture, forwards and
 *    backwards. No loop of its own, no clock: idle = no frames, no GPU work.
 *  - The camera is the story's (story/track.ts): a point, the size of a pixel there, tilt and heading, with the same
 *    field of view as MapLibre. From far away the rock looks like the ground of the map by night, at the same scale,
 *    which is what the cross-fade between the two needs.
 *  - Its own small WebGL context. On phones the globe has given back its context before (controller.ts).
 */
import * as THREE from 'three';
import type { ViewPadding } from '../scene-api';
import {
  analcimeFragment, apophylliteFragment, bakeVertex, pillowHeight, bodyVertex, depthFragment, needleFragment, needleVertex, pitHeight, rockFragment, rockHeight, rockVertex, slopes,
} from './shaders';
import { analcimeBody, analcimeFaces, apophylliteBody, crystals, CUT, needleBody, rockGeometry, TARGET, type Body } from './shape';

export interface HollowCamera {
  /** size of a pixel in the middle of the picture, metres */
  scale: number;
  pitch: number;
  bearing: number;
  padding: ViewPadding;
  /** the reader's way through the growth, 0 to 1 */
  grow: number;
  /** how much of the picture the rock covers, 0 to 1: it comes from the middle, the rest is transparent */
  cover: number;
}

export interface Hollow {
  mount(el: HTMLElement): Promise<void>;
  frame(c: HollowCamera): void;
  resize(): void;
  onContext(cb: (s: 'lost' | 'restored') => void): void;
  dispose(): void;
}

const FOV_DEG = 36.86989764584402;
const CAMERA_HEIGHTS = 1.5;
/** Compass heading that is up in the hollow. */
export const HOLLOW_NORTH = 172;
/** cm */
const LAMP = new THREE.Vector3(-8.2, 7.9, 11.1);
const PLATES = [0.12, 0.18];

const breathe = () => new Promise((r) => setTimeout(r, 16));
/** Work in pieces of a few milliseconds, so that the reader's scroll never waits for it. */
const PIECE_MS = 5;
let pieceStart = 0;
async function rest() {
  if (performance.now() - pieceStart < PIECE_MS) return;
  await breathe();
  pieceStart = performance.now();
}

export function createHollow({ light }: { light: boolean }): Hollow {
  const taps = light ? 5 : 10;
  const maxRatio = 1.5;
  let ratioCap = maxRatio;
  let el: HTMLElement | null = null;
  let renderer: THREE.WebGLRenderer | null = null;
  let behind: THREE.FramebufferTexture | null = null;
  let ready = false;
  let disposed = false;
  let compiling: Promise<unknown> = Promise.resolve();
  let last: HollowCamera | null = null;
  let shadowOf = -1;
  let [width, height] = [1, 1];
  const contextListeners = new Set<(s: 'lost' | 'restored') => void>();

  const scene = new THREE.Scene();
  const plates = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV_DEG, 1, 1, 100);
  const lampView = new THREE.PerspectiveCamera(32, 1, 10, 26);
  const shadow = new THREE.WebGLRenderTarget(light ? 640 : 1280, light ? 640 : 1280);
  const depth = new THREE.DepthTexture(shadow.width, shadow.height, THREE.UnsignedIntType);
  depth.compareFunction = THREE.LessEqualCompare;
  depth.minFilter = depth.magFilter = THREE.LinearFilter;
  shadow.depthTexture = depth;
  const disposables: { dispose(): void }[] = [shadow, depth];
  /** meshes that throw a shadow, with their material for the lamp's view */
  const casters: { mesh: THREE.Mesh; seen: THREE.Material; dark: THREE.Material; from: number }[] = [];

  const shared = {
    lamp: { value: LAMP }, grow: { value: 0 }, eye: { value: new THREE.Vector3() }, rock: { value: null as THREE.Texture | null }, pillows: { value: null as THREE.Texture | null }, pits: { value: null as THREE.Texture | null },
    shadowMap: { value: depth }, shadowMatrix: { value: new THREE.Matrix4() }, shadowTexel: { value: 0.0075 },
    zoom: { value: 0 }, cover: { value: 1 }, night: { value: 1 }, finest: { value: 0.004 },
    behind: { value: null as THREE.Texture | null }, toScreen: { value: new THREE.Matrix4() },
  };
  function material(vertexShader: string, fragmentShader: string, own: Record<string, THREE.IUniform> = {}) {
    const m = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader, fragmentShader, uniforms: { ...shared, ...own },
      defines: { TAPS: taps, BOUNCES: light ? 2 : 4, CUT: CUT.toFixed(4) },
    });
    disposables.push(m);
    return m;
  }

  /** Compile in the driver's own threads. A program belongs to the kind of target it draws into. */
  async function compiled(target: THREE.WebGLRenderTarget | null, ...objects: THREE.Object3D[]) {
    renderer!.setRenderTarget(target);
    const jobs = objects.map((o) => renderer!.compileAsync(o, camera));
    renderer!.setRenderTarget(null);
    await (compiling = Promise.all(jobs));
    await breathe();
  }

  // ------------------------------------------------------------ textures

  async function bake(size: number, heightShader: string, steep: number): Promise<THREE.Texture> {
    const target = () => new THREE.WebGLRenderTarget(size, size, { depthBuffer: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    const raw = target();
    const out = target();
    out.texture.minFilter = THREE.LinearMipmapLinearFilter;
    out.texture.magFilter = THREE.LinearFilter;
    out.texture.generateMipmaps = true;
    out.texture.anisotropy = Math.min(light ? 2 : 6, renderer!.capabilities.getMaxAnisotropy());
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    quad.frustumCulled = false;
    const pass = async (fragmentShader: string, uniforms: Record<string, THREE.IUniform>, to: THREE.WebGLRenderTarget) => {
      const m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: bakeVertex, fragmentShader, uniforms, depthTest: false, depthWrite: false });
      quad.material = m;
      await compiled(to, quad);
      if (disposed) return;
      renderer!.setRenderTarget(to);
      renderer!.render(quad, camera);
      renderer!.setRenderTarget(null);
      m.dispose();
    };
    await pass(heightShader, {}, raw);
    await pass(slopes, { source: { value: raw.texture }, texel: { value: 1 / size }, steep: { value: steep * size / 1024 } }, out);
    raw.dispose();
    quad.geometry.dispose();
    disposables.push(out);
    return out.texture;
  }

  // ------------------------------------------------------------ meshes

  function instanced(body: THREE.BufferGeometry, columns: Record<string, { size: number; values: number[] }>, count: number) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', body.getAttribute('position'));
    g.setAttribute('normal', body.getAttribute('normal'));
    for (const [name, { size, values }] of Object.entries(columns)) g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(values), size));
    g.instanceCount = count;
    disposables.push(g);
    return g;
  }
  function add(to: THREE.Scene, g: THREE.BufferGeometry, seen: THREE.Material, vertex: string, from: number) {
    const mesh = new THREE.Mesh(g, seen);
    mesh.frustumCulled = false;
    to.add(mesh);
    casters.push({ mesh, seen, dark: material(vertex, depthFragment), from });
  }
  const bodies = (shape: THREE.BufferGeometry, list: Body[]) => instanced(shape, {
    root: { size: 3, values: list.flatMap((c) => c.root.toArray()) }, out_: { size: 3, values: list.flatMap((c) => c.out.toArray()) },
    spin: { size: 4, values: list.flatMap((c) => c.spin.toArray()) }, size: { size: 1, values: list.map((c) => c.size) },
    span: { size: 2, values: list.flatMap((c) => c.span) }, lift: { size: 1, values: list.map((c) => c.lift) }, seed: { size: 1, values: list.map((c) => c.seed) },
    near1: { size: 4, values: list.flatMap((c) => c.near?.slice(0, 4) ?? [0, 0, 9, 0]) }, near2: { size: 4, values: list.flatMap((c) => c.near?.slice(4) ?? [0, 0, 9, 0]) },
  }, list.length);
  const firstOf = (list: { span: [number, number] }[]) => Math.min(...list.map((c) => c.span[0]));

  // ------------------------------------------------------------ picture

  function resize() {
    if (!renderer || !el || el.clientWidth < 1) return;
    [width, height] = [el.clientWidth, el.clientHeight];
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, ratioCap));
    renderer.setSize(width, height, false);
    behind?.dispose();
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    behind = new THREE.FramebufferTexture(size.x, size.y);
    behind.minFilter = behind.magFilter = THREE.LinearFilter;
    shared.behind.value = behind;
    if (last) draw();
  }

  function drawShadow() {
    if (shadowOf === shared.grow.value) return;
    shadowOf = shared.grow.value;
    for (const c of casters) c.mesh.material = c.dark;
    renderer!.setRenderTarget(shadow);
    renderer!.clear();
    rockMesh!.visible = false;
    renderer!.render(scene, lampView);
    renderer!.render(plates, lampView);
    rockMesh!.visible = true;
    renderer!.setRenderTarget(null);
    for (const c of casters) c.mesh.material = c.seen;
  }

  let rockMesh: THREE.Mesh | null = null;
  function draw() {
    if (!renderer || !last || !ready || renderer.getContext().isContextLost()) return;
    const { scale, pitch, bearing, padding, grow, cover } = last;
    const pixel = scale * 100;
    const d = pixel * CAMERA_HEIGHTS * height;
    const [p, b] = [(pitch * Math.PI) / 180, ((bearing - HOLLOW_NORTH) * Math.PI) / 180];
    const [sp, cp, sb, cb] = [Math.sin(p), Math.cos(p), Math.sin(b), Math.cos(b)];
    camera.position.set(-sb * sp * d, -cb * sp * d, cp * d).add(TARGET);
    camera.up.set(sb * cp, cb * cp, sp);
    camera.lookAt(TARGET);
    camera.near = Math.max(0.25, d * 0.12);
    camera.far = d * 9 + 20;
    camera.aspect = width / height;
    camera.setViewOffset(width, height, (padding.right - padding.left) / 2, (padding.bottom - padding.top) / 2, width, height);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    shared.eye.value.copy(camera.position);
    shared.grow.value = grow;
    shared.cover.value = cover;
    shared.zoom.value = Math.log(pixel) / Math.log(4);
    shared.night.value = 0.3 + 0.7 * THREE.MathUtils.smoothstep(shared.zoom.value, -1, 3);
    shared.finest.value = (pixel * 0.46) / renderer.getPixelRatio();
    shared.toScreen.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    for (const c of casters) c.mesh.visible = grow > c.from;
    drawShadow();
    renderer.clear();
    renderer.render(scene, camera);
    if (casters.some((c) => c.mesh.parent === plates && c.mesh.visible)) {
      renderer.copyFramebufferToTexture(behind!);
      renderer.render(plates, camera);
    }
  }

  /** One step down in sharpness when 40 frames in a row take too long. */
  let lastDraw = 0;
  const pace: number[] = [];
  function watchPace() {
    const now = performance.now();
    const dt = now - lastDraw;
    lastDraw = now;
    if (ratioCap === 1 || dt > 200) return;
    if (pace.push(dt) < 40) return;
    const median = pace.sort((a, b) => a - b)[20];
    pace.length = 0;
    if (median > 24) { ratioCap = 1; resize(); }
  }

  async function build() {
    const size = light ? 512 : 1024;
    shared.rock.value = await bake(size, rockHeight, 26);
    await breathe();
    shared.pillows.value = await bake(size, pillowHeight, 62);
    await breathe();
    shared.pits.value = await bake(size, pitHeight, 15);
    if (disposed) return;
    const stone = await rockGeometry(light ? 144 : 240, light ? 56 : 96, light ? 40 : 56, rest);
    disposables.push(stone);
    rockMesh = new THREE.Mesh(stone, material(rockVertex, rockFragment));
    rockMesh.frustumCulled = false;
    rockMesh.renderOrder = 1;
    scene.add(rockMesh);
    await breathe();
    const all = await crystals(light, rest);
    await breathe();
    if (disposed) return;
    for (const [i, faces] of analcimeFaces.entries()) {
      const list = all.analcime.filter((_, k) => k % analcimeFaces.length === i);
      add(scene, bodies(await analcimeBody(faces, rest), list), material(bodyVertex, analcimeFragment, { faces: { value: faces } }), bodyVertex, firstOf(list));
    }
    const n = all.natrolite;
    add(scene, instanced(needleBody(), {
      root: { size: 3, values: n.flatMap((c) => c.root.toArray()) }, way: { size: 3, values: n.flatMap((c) => c.way.toArray()) },
      size: { size: 2, values: n.flatMap((c) => [c.length, c.width]) }, span: { size: 2, values: n.flatMap((c) => c.span) }, seed: { size: 1, values: n.map((c) => c.seed) },
    }, n.length), material(needleVertex, needleFragment), needleVertex, firstOf(n));
    await breathe();
    for (const [i, flatness] of PLATES.entries()) {
      const list = all.plates.filter((c) => c.flat === i);
      add(plates, bodies(await apophylliteBody(flatness, rest), list), material(bodyVertex, apophylliteFragment, { flatness: { value: flatness } }), bodyVertex, firstOf(list));
    }
    lampView.position.copy(LAMP);
    lampView.lookAt(TARGET);
    lampView.updateMatrixWorld();
    lampView.updateProjectionMatrix();
    shared.shadowMatrix.value.multiplyMatrices(lampView.projectionMatrix, lampView.matrixWorldInverse);
  }

  return {
    async mount(container) {
      el = container;
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, stencil: false, powerPreference: 'high-performance' });
      renderer.debug.checkShaderErrors = import.meta.env.DEV;
      renderer.autoClear = false;
      renderer.setClearColor(0x000000, 0);
      const canvas = renderer.domElement;
      canvas.style.cssText = 'display:block;width:100%;height:100%';
      canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); ready = false; contextListeners.forEach((cb) => cb('lost')); });
      canvas.addEventListener('webglcontextrestored', () => contextListeners.forEach((cb) => cb('restored')));
      el.append(canvas);
      await breathe();
      if (disposed) return;
      await build();
      if (disposed) return;
      resize();
      // then one tiny picture with everything in it, while nobody looks
      await compiled(null, scene, plates);
      if (disposed) return;
      for (const c of casters) c.mesh.material = c.dark;
      await compiled(shadow, scene, plates);
      if (disposed) return;
      for (const c of casters) c.mesh.material = c.seen;
      ready = true;
      shadowOf = -1;
      const wanted = last;
      last = { scale: 6e-5, pitch: 5, bearing: HOLLOW_NORTH, padding: { top: 0, right: 0, bottom: 0, left: 0 }, grow: 1, cover: 1 };
      renderer.setViewport(0, 0, 64, 64);
      draw();
      renderer.setViewport(0, 0, width, height);
      last = wanted;
      await breathe();
      if (last) draw();
    },
    frame(c) {
      const same = last && c.scale === last.scale && c.pitch === last.pitch && c.bearing === last.bearing && c.grow === last.grow && c.cover === last.cover && c.padding.left === last.padding.left && c.padding.bottom === last.padding.bottom;
      last = c;
      if (same || !ready) return;
      watchPace();
      draw();
    },
    resize,
    onContext(cb) { contextListeners.add(cb); },
    dispose() {
      if (disposed) return;
      disposed = true;
      ready = false;
      renderer?.domElement.remove();
      contextListeners.clear();
      // three asks a material for its program until that is compiled: free nothing before
      void compiling.then(() => {
        behind?.dispose();
        for (const d of disposables) d.dispose();
        scene.clear();
        plates.clear();
        renderer?.dispose();
        renderer?.forceContextLoss();
        renderer = null;
      });
    },
  };
}
