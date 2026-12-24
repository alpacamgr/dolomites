/**
 * The great dying: the floor of a warm shallow sea at the end of the Permian, full of life. In clear water one after the
 * other goes out, until a single sea lily stands. Then one cloud of mud covers what is already dead, and it with it, and
 * out of the bare mud comes one kind of flat shell.
 *
 *  - Illustrative. dying-shapes.ts says what is invented and what follows a source.
 *  - Starts in even water of BLUE and ends in even water of DARK: the pictures that the neighbours show too.
 *  - Drawn from t and the clock and from nothing else, so it runs backwards as well.
 */
import * as THREE from 'three';
import type { MakePart, View } from './part';
import {
  aboveFragment, bodyFragment, driftFragment, driftVertex, floorFragment, floorVertex, noiseFragment, plantVertex, shadowFragment, shellVertex, waterFragment, waterVertex,
} from './dying-shaders';
import { AVICULOPECTEN, beings, bellerophon, CLARAIA, COMELICANIA, crinoid, grain, LAST, mizzia, ORTHOTHETINA, valves, type Being, type Kind } from './dying-shapes';

const FOV_DEG = 36.86989764584402;
const BLUE = [0x4f, 0x93, 0xa8];
const DARK = [0x0f, 0x3a, 0x4e];
/** Height of the mud when the last one is alone, and after the storm, cm. */
const MUD = [1.1, 8.6];
/** The storm: when its front stands as far to the right as this, cm, and how fast it crosses, cm per act. It rises out of the distance just before. */
const FRONT = { at: 0.536, x: 70, pace: 950 };
/** Nothing of the old life can be seen from here on. */
const BURIED = 0.68;
const SUN = new THREE.Vector3(0.66, 0.68, -0.32).normalize();

const { smoothstep } = THREE.MathUtils;

export const createDying: MakePart = ({ gl, light, shared }) => {
  const camera = new THREE.PerspectiveCamera(FOV_DEG, 1, 2, 1200);
  /** the sun's view, and the view from above that tells the mud what stands in it */
  const sunView = new THREE.OrthographicCamera(-95, 95, 85, -85, 1, 420);
  const aboveBox = new THREE.Vector4(0, -28, 1 / 190, 1 / 190);
  const scene = new THREE.Scene();
  const disposables: { dispose(): void }[] = [];
  let disposed = false;
  let mudOf = -1;

  const shadow = new THREE.WebGLRenderTarget(light ? 1024 : 1536, light ? 1024 : 1536, { format: THREE.RedFormat });
  const depth = new THREE.DepthTexture(shadow.width, shadow.height, THREE.UnsignedShortType);
  depth.compareFunction = THREE.LessEqualCompare;
  depth.minFilter = depth.magFilter = THREE.LinearFilter;
  shadow.depthTexture = depth;
  const above = new THREE.WebGLRenderTarget(light ? 384 : 768, light ? 384 : 768, { type: THREE.HalfFloatType, format: THREE.RedFormat, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
  const noise = new THREE.WebGLRenderTarget(512, 512, { depthBuffer: false, generateMipmaps: true, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: 4 });
  disposables.push(shadow, depth, above, noise);

  const srgb = (c: number[]) => new THREE.Vector3(...c).divideScalar(255);
  const u = {
    noise: { value: noise.texture as THREE.Texture | null }, clock: { value: 0 }, eye: { value: new THREE.Vector3() }, sun: { value: SUN }, day: { value: 1 }, dead: { value: 0 },
    storm: { value: new THREE.Vector3() }, level: { value: 0 }, slow: { value: MUD[0] }, haze: { value: 1 }, at: { value: 0 }, gap: { value: new THREE.Vector4() },
    joinLow: { value: srgb(BLUE) }, joinHigh: { value: srgb(BLUE) }, join: { value: 0 }, arrive: { value: 0 }, screen: { value: new THREE.Vector2(1, 1) }, blow: { value: 0 },
    shadowMap: { value: depth }, shadowMatrix: { value: new THREE.Matrix4() }, above: { value: above.texture }, aboveBox: { value: aboveBox }, unproject: { value: new THREE.Matrix4() }, pixels: { value: 900 }, card: { value: new THREE.Vector2() },
  };
  function material(vertexShader: string, fragmentShader: string, own: Record<string, THREE.IUniform> = {}, defines: Record<string, number> = {}, options: THREE.ShaderMaterialParameters = {}) {
    const m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader, fragmentShader, uniforms: { ...u, ...own }, defines: { STEPS: light ? 22 : 30, TAPS: light ? 6 : 12, ...defines }, ...options });
    disposables.push(m);
    return m;
  }

  /** everything that stands on the floor, with its materials for the picture, for the sun and from above */
  const bodies: { mesh: THREE.Mesh; seen: THREE.Material; dark: THREE.Material; high: THREE.Material; late: boolean; tiny: boolean }[] = [];
  function add(shape: THREE.BufferGeometry, list: Being[], kind: number, own: { lift: number; takes: number; gape?: [number, number]; supple?: [number, number] }) {
    const g = new THREE.InstancedBufferGeometry();
    for (const name of ['position', 'normal', 'skin']) g.setAttribute(name, shape.getAttribute(name));
    g.setIndex(shape.getIndex());
    // the nearest first: what they hide is then not computed
    const near = [...list].sort((a, b) => b.z - a.z);
    const column = (name: string, size: number, f: (b: Being) => number[]) => g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(near.flatMap(f)), size));
    column('root', 4, (b) => [b.x, b.z, b.size, b.seed]);
    column('spin', 4, (b) => b.turn.toArray());
    column('fate', 2, (b) => [b.when, own.takes]);
    g.instanceCount = near.length;
    disposables.push(g);
    const vertex = own.supple ? plantVertex : shellVertex;
    const uniforms = { lift: { value: own.lift }, gape: { value: new THREE.Vector2(...(own.gape ?? [0, 0])) }, supple: { value: new THREE.Vector2(...(own.supple ?? [1, 0])) }, most: { value: kind === 5 ? 3 : own.supple ? 0.8 : 30 } };
    const seen = material(vertex, bodyFragment, uniforms, { KIND: kind }, { side: THREE.DoubleSide, alphaToCoverage: kind === 5 });
    const mesh = new THREE.Mesh(g, seen);
    mesh.frustumCulled = false;
    scene.add(mesh);
    bodies.push({ mesh, seen, dark: material(vertex, shadowFragment, uniforms, { KIND: kind }, { side: THREE.DoubleSide }), high: material(vertex, aboveFragment, uniforms, { KIND: kind, FROM_ABOVE: 1 }, { side: THREE.DoubleSide }), late: kind === 7, tiny: kind === 6 });
  }
  const shown = (b: { late: boolean }, t: number) => (b.late ? t > BURIED : t < BURIED);
  const drawn = (which: 'seen' | 'dark' | 'high') => { for (const b of bodies) b.mesh.material = b[which]; };

  let floor: THREE.Mesh, water: THREE.Mesh, drift: THREE.Points;
  /** A net over the floor, finer where it is near: rows from the reader to the distance, as wide as the picture is there. */
  function floorGeometry() {
    const [across, rows] = light ? [140, 180] : [220, 280];
    const position = new Float32Array((across + 1) * (rows + 1) * 3);
    const index: number[] = [];
    for (let j = 0; j <= rows; j++) {
      // the outermost row and columns reach far out, for the reader who still looks down from high above
      const z = j ? 95 - 150 * (j / rows) - 620 * (j / rows) ** 4 : 330;
      const wide = 80 + 0.95 * (95 - Math.min(z, 95));
      for (let i = 0; i <= across; i++) position.set([((i / across) * 2 - 1) * wide + (i ? i === across ? 300 : 0 : -300), 0, z], (j * (across + 1) + i) * 3);
    }
    for (let j = rows - 1; j >= 0; j--) for (let i = 0; i < across; i++) {
      const a = (rows - 1 - j) * (across + 1) + i;
      index.push(a, a + 1, a + across + 1, a + 1, a + across + 2, a + across + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(position, 3));
    g.setIndex(index);
    return g;
  }

  async function build() {
    const { rest, compiled } = shared;
    const quad = new THREE.PlaneGeometry(2, 2);
    disposables.push(quad);
    const made = new THREE.Mesh(quad, material(waterVertex, noiseFragment, { noise: { value: null } }, {}, { depthTest: false, depthWrite: false }));
    made.frustumCulled = false;
    await compiled(made, noise);
    if (disposed) return;
    gl.setRenderTarget(noise);
    gl.render(made, camera);
    gl.setRenderTarget(null);
    await rest(true);

    const all = await beings(light, rest);
    const shell = async (kind: Kind, number: number, shape: THREE.BufferGeometry, own: Parameters<typeof add>[3]) => { add(shape, all[kind], number, own); await rest(); };
    const fine = light ? 0.7 : 1;
    const n = (k: number) => Math.round(k * fine);
    await shell('comelicania', 0, valves(COMELICANIA, n(42), n(18)), { lift: 0.12, takes: 0.06, gape: [0.035, 0.3] });
    await shell('orthothetina', 1, valves(ORTHOTHETINA, n(18), n(8)), { lift: 0.16, takes: 0.045, gape: [0.05, 0.7] });
    await shell('aviculopecten', 2, valves(AVICULOPECTEN, n(28), n(9)), { lift: 0.08, takes: 0.045, gape: [0.16, 1.5] });
    await shell('bellerophon', 3, bellerophon(n(38), n(18)), { lift: 0.4, takes: 0.05 });
    // three tufts and three sea lilies, each used many times at different sizes and turns
    for (let i = 0; i < 3; i++) {
      add(mizzia(5 + i, n(14), 16), all.mizzia.filter((_, k) => k % 3 === i), 4, { lift: 0, takes: 0.09, supple: [1, 0.7] });
      await rest();
      add(crinoid(8 + i, light ? 14 : 20, i / 2), all.crinoid.filter((_, k) => k % 3 === i), 5, { lift: 0, takes: 0.075, supple: [0.66, 0.75] });
      await rest();
    }
    add(grain(), all.grain, 6, { lift: 0.25, takes: 0.05 });
    add(valves(ORTHOTHETINA, 9, 3), all.chip, 6, { lift: 0.1, takes: 0.05, gape: [1, 1] });
    await shell('claraia', 7, valves(CLARAIA, n(30), n(14)), { lift: 0.05, takes: 0.03 });
    if (disposed) return;

    const ground = floorGeometry();
    disposables.push(ground);
    floor = new THREE.Mesh(ground, material(floorVertex, floorFragment));
    water = new THREE.Mesh(quad, material(waterVertex, waterFragment));
    const count = light ? 260 : 620;
    let s = 7;
    const chance = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const dots = new THREE.BufferGeometry();
    for (const name of ['position', 'seed']) dots.setAttribute(name, new THREE.BufferAttribute(Float32Array.from({ length: count * 3 }, chance), 3));
    disposables.push(dots);
    drift = new THREE.Points(dots, material(driftVertex, driftFragment, {}, {}, { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }));
    for (const [i, o] of [floor, water, drift].entries()) { o.frustumCulled = false; o.renderOrder = 1 + i; scene.add(o); }
  }

  /** The way of the camera: down through the blue, along the floor to the last one, back over the bare mud, up into the dark. */
  function look(t: number, view: View) {
    const phone = view.tall;
    const down = 1 - smoothstep(t, 0, 0.155);
    const up = smoothstep(t, 0.9, 1.03);
    const near = smoothstep(t, 0.24, 0.54) * (1 - smoothstep(t, 0.62, 0.78));
    const slow = smoothstep(t, 0.1, 0.9);
    const to = (floor: number, last: number) => floor + (last - floor) * near;
    const far = to((phone ? 96 : 68) - 5 * slow, phone ? 72 : 46) + 260 * down * down + 25 * down;
    const pitch = (to((phone ? 38 : 28) - 3 * slow, phone ? 20 : 15) + 38 * down - 46 * up * up) * Math.PI / 180;
    const aim = new THREE.Vector3(to(phone ? 5 : 4, LAST.x - 2), u.level.value + to(3, phone ? 8.5 : 7.5) + 70 * up, to(phone ? -15 : -4, LAST.z));
    camera.position.set(aim.x - 3 + 3 * slow, aim.y + Math.sin(pitch) * far, aim.z + Math.cos(pitch) * far);
    camera.lookAt(aim);
    camera.aspect = view.width / view.height;
    camera.setViewOffset(view.width, view.height, (view.padding.right - view.padding.left) / 2, (view.padding.bottom - view.padding.top) / 2, view.width, view.height);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }

  function drawMaps(t: number) {
    const target = gl.getRenderTarget();
    floor.visible = water.visible = drift.visible = false;
    for (const b of bodies) if (b.tiny) b.mesh.visible = false;
    // the view from above is that of still water, so it changes only while something dies or comes
    const state = THREE.MathUtils.clamp(t, 0.15, 0.88);
    if (mudOf !== state) {
      mudOf = state;
      drawn('high');
      gl.setRenderTarget(above);
      gl.setClearColor(0x000000, 0);
      gl.clear();
      const [clock, blow] = [u.clock.value, u.blow.value];
      u.clock.value = u.blow.value = 0;
      gl.render(scene, camera);
      [u.clock.value, u.blow.value] = [clock, blow];
    }
    sunView.position.copy(SUN).multiplyScalar(200).add(new THREE.Vector3(2, u.level.value, -24));
    sunView.lookAt(2, u.level.value, -24);
    sunView.updateMatrixWorld();
    u.shadowMatrix.value.multiplyMatrices(sunView.projectionMatrix, sunView.matrixWorldInverse);
    drawn('dark');
    gl.setRenderTarget(shadow);
    gl.clear();
    gl.render(scene, sunView);
    drawn('seen');
    for (const b of bodies) if (b.tiny) b.mesh.visible = shown(b, t);
    floor.visible = water.visible = drift.visible = true;
    gl.setRenderTarget(target);
  }

  return {
    async warm() {
      await build();
      if (disposed) return;
      await shared.compiled(scene);
      drawn('dark');
      await shared.compiled(scene, shadow);
      drawn('high');
      await shared.compiled(scene, above);
      // the first draw of a mesh and of a program takes its time: one at a time
      const small = new THREE.WebGLRenderTarget(8, 8);
      disposables.push(small);
      for (const o of scene.children) o.visible = false;
      for (const o of scene.children) for (const which of ['high', 'dark', 'seen'] as const) {
        if (disposed) return;
        drawn(which);
        o.visible = true;
        gl.setRenderTarget(small);
        gl.render(scene, camera);
        gl.setRenderTarget(null);
        o.visible = false;
        await shared.rest();
      }
      drawn('seen');
    },
    draw(t, clock, view) {
      const gone = smoothstep(t, 0.2, 0.5), storm = smoothstep(t, 0.6, BURIED);
      u.at.value = t;
      u.clock.value = clock;
      u.level.value = MUD[0] * smoothstep(t, 0.2, 0.54) + (MUD[1] - MUD[0]) * smoothstep(t, 0.615, 0.67);
      u.blow.value = smoothstep(t, 0.575, 0.62) * (1 - smoothstep(t, 0.65, 0.72));
      const way = FRONT.pace * THREE.MathUtils.clamp(t - FRONT.at, -0.04, 0.23);
      u.storm.value.set(FRONT.x - way, 90 * t + 0.8 * way + clock * 3, smoothstep(t, FRONT.at - 0.036, FRONT.at + 0.024) * (1 - smoothstep(t, 0.625, 0.71)));
      u.dead.value = 0.55 * gone + 0.45 * storm;
      u.day.value = 1 - 0.12 * gone - 0.3 * storm - 0.2 * smoothstep(t, 0.76, 0.95);
      u.haze.value = 1 + 1.6 * (1 - smoothstep(t, 0.02, 0.16)) + 0.7 * u.dead.value;
      const near = smoothstep(t, 0.3, 0.54) * (1 - storm);
      u.gap.value.set(9, -10, 38, 40).lerp(new THREE.Vector4(LAST.x - 2, LAST.z + 2, 24, 22), near);
      u.arrive.value = 1 - smoothstep(t, 0.04, 0.15);
      const target = gl.getRenderTarget();
      if (target) u.screen.value.set(target.width, target.height); else gl.getDrawingBufferSize(u.screen.value);
      const end = t > 0.5;
      u.join.value = end ? smoothstep(t, 0.965, 1) : 1 - smoothstep(t, 0.05, 0.1);
      u.joinLow.value.copy(srgb(end ? DARK : BLUE));
      u.joinHigh.value.copy(srgb(end ? DARK.map((c) => c * 1.3) : BLUE));
      // on a wide screen the bar at the bottom is no card
      u.card.value.set(view.padding.left / view.width, view.tall ? view.padding.bottom / view.height : 0);
      look(t, view);
      u.eye.value.copy(camera.position);
      u.unproject.value.copy(camera.matrixWorld).multiply(camera.projectionMatrixInverse);
      u.pixels.value = u.screen.value.y / (2 * Math.tan(FOV_DEG * Math.PI / 360));
      for (const b of bodies) b.mesh.visible = shown(b, t);
      drawMaps(t);
      gl.render(scene, camera);
      // the thin arms of the sea lilies leave their alpha behind, and the globe would shine through them
      const c = gl.getContext();
      c.colorMask(false, false, false, true);
      c.clearColor(0, 0, 0, 1);
      c.clear(c.COLOR_BUFFER_BIT);
      c.clearColor(0, 0, 0, 0);
      c.colorMask(true, true, true, true);
    },
    dispose() {
      disposed = true;
      for (const d of disposables) d.dispose();
      scene.clear();
    },
  };
};
