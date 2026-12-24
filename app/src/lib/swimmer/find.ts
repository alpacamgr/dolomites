/**
 * The find: down onto the rock of the Seceda, the few real bones in it, the sea that wells out of the stone round them
 * with the animal, alive for one moment, and back out of the rock.
 *
 *  - Illustrative. findBones.ts says what follows a source and what is invented. Only the bones lie in the stone;
 *    everything else of the animal is light, water and shadow.
 *  - One place in the scroll is one picture. The clock moves only the water and the beat of the tail.
 *  - The camera is findWay.ts; the story puts the relief under the same camera while the rock comes in over it.
 */
import * as THREE from 'three';
import { bakeVertex, rockHeight, slopes } from '../hollow/shaders';
import { foundBones } from './findBones';
import { bodyFragment, FOUND, foundFragment, netFragment, netVertex, shadeFragment, SLAB, SLAB_AT, slabHeight, slabLight, stoneFragment, stoneVertex } from './findShaders';
import { findCamera } from './findWay';
import type { MakePart, View } from './part';
import { animalVertex, rest, smooth } from './shared';

const FOV_DEG = 36.86989764584402;
const CAMERA_HEIGHTS = 1.5;
/** The evening sun of the map stands in the west-south-west (terrain/palette.ts), and low. */
const SUN = { azimuth: 255, height: 17 };
/** Compass heading of the slab's y axis: on an upright screen the animal lies with its head up. */
const NORTH = { wide: 201, upright: 111 };
/** Where the sunlight comes from in the water, seen from the stone. */
const FALL = new THREE.Vector3(-0.28, 0.34, 0.9);
/** The part of the ground on which the shadow can fall, metres. */
const SHADE = [9, 6.75];

const { lerp, degToRad: rad } = THREE.MathUtils;

const LAID = new THREE.Matrix4().makeRotationY(Math.PI);

/** The way of the animal once it is free: t, place, heading, roll, pitch (degrees). Heading 0 = as it lay. */
const FLIGHT = [
  [0.555, 0, 0, 0.05, 0, 0, 0],
  [0.6, -0.12, 0.05, 0.55, 0, 40, 3],
  [0.64, -0.75, 0.1, 1.5, -6, 78, 9],
  [0.675, -2.1, 0.0, 3.1, -14, 88, 17],
  [0.71, -4.2, -0.5, 5.2, -22, 92, 24],
  [0.745, -8.2, -1.8, 8.4, -26, 92, 28],
];
function flight(t: number) {
  const n = FLIGHT.length - 1;
  let i = 0;
  while (i < n - 1 && t > FLIGHT[i + 1][0]) i++;
  const [a, b] = [FLIGHT[i], FLIGHT[i + 1]];
  const h = b[0] - a[0];
  const s = Math.min(1, Math.max(0, (t - a[0]) / h));
  const slope = (j: number, k: number) => (j === 0 ? 0 : j === n ? (FLIGHT[n][k] - FLIGHT[n - 1][k]) / (FLIGHT[n][0] - FLIGHT[n - 1][0]) : (FLIGHT[j + 1][k] - FLIGHT[j - 1][k]) / (FLIGHT[j + 1][0] - FLIGHT[j - 1][0]));
  return [1, 2, 3, 4, 5, 6].map((k) => {
    const [ma, mb] = [slope(i, k) * h, slope(i + 1, k) * h];
    return a[k] + ma * s + (3 * (b[k] - a[k]) - 2 * ma - mb) * s * s + (ma + mb - 2 * (b[k] - a[k])) * s ** 3;
  });
}

export const createFind: MakePart = ({ gl, light, shared }) => {
  const scene = new THREE.Scene();
  const animal = new THREE.Scene();
  const shadow = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV_DEG, 1, 1, 100);
  const above = new THREE.Camera();
  const disposables: { dispose(): void }[] = [];
  const sun = new THREE.Vector3();
  const target = new THREE.Vector3();
  let upright = false;
  let disposed = false;

  const size = light ? [896, 560] : [1280, 800];
  const texture = (w: number, h: number, format: THREE.PixelFormat, mips: boolean, wrap: THREE.Wrapping = THREE.ClampToEdgeWrapping, type: THREE.TextureDataType = THREE.UnsignedByteType) => {
    const t = new THREE.WebGLRenderTarget(w, h, {
      format, type, depthBuffer: false, wrapS: wrap, wrapT: wrap, generateMipmaps: mips, magFilter: THREE.LinearFilter,
      minFilter: mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter, anisotropy: mips ? (light ? 2 : 4) : 1,
    });
    disposables.push(t);
    return t;
  };
  const slab = texture(size[0], size[1], THREE.RGFormat, false, THREE.ClampToEdgeWrapping, THREE.HalfFloatType);
  const lit = texture(size[0], size[1], THREE.RGBAFormat, true);
  const found = texture(light ? 768 : 1024, light ? 384 : 512, THREE.RGBAFormat, true);
  const rock = texture(512, 512, THREE.RGBAFormat, true, THREE.RepeatWrapping);
  const net = texture(light ? 256 : 512, light ? 256 : 512, THREE.RedFormat, true, THREE.RepeatWrapping);
  const shade = texture(light ? 256 : 512, light ? 192 : 384, THREE.RedFormat, true);

  const uniforms = {
    eye: { value: camera.position }, sun: { value: sun }, clock: { value: 0 }, reach: { value: 0 }, sea: { value: 0 }, net: { value: net.texture },
    slab: { value: slab.texture }, light: { value: lit.texture }, found: { value: found.texture }, rock: { value: rock.texture }, shade: { value: shade.texture },
    zoom: { value: 0 }, cover: { value: 1 }, dark: { value: new THREE.Vector2() }, spot: { value: new THREE.Vector3() }, shadeAt: { value: new THREE.Vector4(0.42, -0.3, SHADE[0], SHADE[1]) },
    swim: { value: new THREE.Vector3(0, 0, 1) }, filled: { value: 1 }, solid: { value: 1 },
  };
  const material = (vertexShader: string, fragmentShader: string, more: THREE.ShaderMaterialParameters = {}) => {
    const m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader, fragmentShader, uniforms, ...more });
    disposables.push(m);
    return m;
  };
  const mesh = (to: THREE.Scene, g: THREE.BufferGeometry, m: THREE.Material) => {
    const o = new THREE.Mesh(g, m);
    o.frustumCulled = false;
    to.add(o);
    return o;
  };

  /** even squares on the slab, and beyond it squares that grow to the size of a mountainside */
  function ground() {
    const [nx, ny] = light ? [120, 90] : [220, 150];
    const g = new THREE.PlaneGeometry(2, 2, nx, ny);
    const p = g.getAttribute('position');
    const out = (s: number, half: number) => Math.sign(s) * half * (Math.abs(s) < 0.86 ? Math.abs(s) / 0.86 : 1.02 * Math.exp((Math.abs(s) - 0.86) * 64));
    for (let i = 0; i < p.count; i++) p.setXYZ(i, SLAB_AT[0] + out(p.getX(i), SLAB[0] / 2), SLAB_AT[1] + out(p.getY(i), SLAB[1] / 2), 0);
    disposables.push(g);
    return g;
  }

  /** Draw a texture in strips, so that no frame of the reader's scroll waits for it. */
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  quad.frustumCulled = false;
  disposables.push(quad.geometry);
  async function bake(to: THREE.WebGLRenderTarget, m: THREE.Material, strips: number) {
    quad.material = m;
    await shared.compiled(quad, to);
    for (let i = 0; i < strips && !disposed; i++) {
      const from = Math.floor((to.height * i) / strips);
      to.scissorTest = true;
      to.scissor.set(0, from, to.width, Math.floor((to.height * (i + 1)) / strips) - from);
      // the smaller sizes are made once, with the last strip
      to.texture.generateMipmaps = i === strips - 1 && to.texture.minFilter === THREE.LinearMipmapLinearFilter;
      gl.setRenderTarget(to);
      gl.render(quad, camera);
      gl.setRenderTarget(null);
      await rest(true);
    }
  }
  const bones = foundBones();
  const slabLit = material(bakeVertex, slabLight, { uniforms: { source: { value: slab.texture }, sun: { value: sun } } });
  const boneMap = material(bakeVertex, foundFragment(bones.length), { uniforms: {
    sun: { value: sun },
    bones: { value: bones.flatMap((b) => [new THREE.Vector4(b.x, b.y, b.turn, b.kind), new THREE.Vector4(b.long, b.wide, b.left, b.seed)]) },
  } });
  async function light_(strips: number) {
    const a = rad(SUN.azimuth - (upright ? NORTH.upright : NORTH.wide));
    sun.set(Math.sin(a), Math.cos(a), Math.tan(rad(SUN.height))).normalize();
    await bake(lit, slabLit, strips);
    await bake(found, boneMap, strips);
  }

  mesh(scene, ground(), material(stoneVertex, stoneFragment));
  const seen = material(animalVertex, bodyFragment, { transparent: true, premultipliedAlpha: true, side: THREE.DoubleSide, depthFunc: THREE.LessEqualDepth });
  const first = material(animalVertex, bodyFragment, { colorWrite: false, side: THREE.DoubleSide });
  const body = mesh(animal, new THREE.BufferGeometry(), seen);
  const cast = mesh(shadow, new THREE.BufferGeometry(), material(animalVertex, shadeFragment, { side: THREE.DoubleSide, depthTest: false }));
  body.matrixAutoUpdate = cast.matrixAutoUpdate = body.matrixWorldAutoUpdate = cast.matrixWorldAutoUpdate = false;

  // seen from the sun in the water: straight down, and moved sideways with the height
  above.projectionMatrix.set(
    2 / SHADE[0], 0, (-2 * FALL.x) / FALL.z / SHADE[0], (-2 * 0.42) / SHADE[0],
    0, 2 / SHADE[1], (-2 * FALL.y) / FALL.z / SHADE[1], (2 * 0.3) / SHADE[1],
    0, 0, -0.05, 0, 0, 0, 0, 1,
  );

  const turn = new THREE.Euler();
  const turned = new THREE.Quaternion();
  const place = new THREE.Vector3();
  const one = new THREE.Vector3(1, 1, 1);

  return {
    async warm() {
      await rest(true);

      const raw = new THREE.WebGLRenderTarget(512, 512, { depthBuffer: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
      await bake(raw, material(bakeVertex, rockHeight, { uniforms: {} }), 1);
      await bake(rock, material(bakeVertex, slopes, { uniforms: { source: { value: raw.texture }, texel: { value: 1 / 512 }, steep: { value: 13 } } }), 1);
      raw.dispose();
      await bake(slab, material(bakeVertex, slabHeight, { uniforms: {} }), light ? 4 : 6);
      const sheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2, 300, 300), material(netVertex, netFragment, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, depthTest: false, side: THREE.DoubleSide }));
      sheet.frustumCulled = false;
      await shared.compiled(sheet, net);
      gl.setRenderTarget(net);
      gl.clear();
      gl.render(sheet, camera);
      gl.setRenderTarget(null);
      sheet.geometry.dispose();
      const box = gl.getSize(new THREE.Vector2());
      upright = box.y > box.x;
      await light_(light ? 4 : 6);
      body.geometry = cast.geometry = await shared.body();
      await shared.compiled(scene);
      await shared.compiled(animal);
      body.material = first;
      await shared.compiled(animal);
      body.material = seen;
      await shared.compiled(shadow, shade);
    },
    draw(t: number, clock: number, view: View) {
      const { width, height, cover, padding } = view;
      const to = gl.getRenderTarget();
      if (view.tall !== upright && !to) {
        upright = view.tall;
        void light_(1);
      }
      const c = findCamera(t, view);
      const d = c.scale * CAMERA_HEIGHTS * height;
      const [p, b] = [rad(c.pitch), rad(c.bearing - (upright ? NORTH.upright : NORTH.wide))];
      const [sp, cp, sb, cb] = [Math.sin(p), Math.cos(p), Math.sin(b), Math.cos(b)];
      target.set(c.at[0], c.at[1], 0);
      camera.position.set(-sb * sp * d, -cb * sp * d, cp * d).add(target);
      camera.up.set(sb * cp, cb * cp, sp);
      camera.lookAt(target);
      camera.near = Math.max(0.05, d * 0.02);
      camera.far = d * 6 + 20;
      camera.aspect = width / height;
      camera.setViewOffset(width, height, (padding.right - padding.left) / 2, (padding.bottom - padding.top) / 2, width, height);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();

      uniforms.clock.value = clock;
      uniforms.cover.value = cover;
      uniforms.spot.value.set(c.at[0], c.at[1], c.scale * Math.max(width - padding.left - padding.right, height - padding.top - padding.bottom) * 0.5);
      uniforms.zoom.value = Math.log(c.scale * 100) / Math.log(4);
      const [rise, sink] = [smooth(0.41, 0.56, t), smooth(0.70, 0.80, t)];
      uniforms.reach.value = 6.6 * rise ** 1.4 * (1 - sink) ** 1.4;
      uniforms.sea.value = smooth(0.44, 0.56, t) * (1 - smooth(0.72, 0.79, t));

      // it fills in from the bones, stirs, turns its back up and swims off
      const [x, y, z, heading, roll, pitch] = flight(t);
      const free = smooth(0.555, 0.64, t);
      uniforms.filled.value = lerp(-0.05, 0.72, smooth(0.465, 0.56, t));
      // it goes with the water light: never a body over dry stone
      uniforms.solid.value = smooth(0.545, 0.6, t) * (1 - smooth(0.71, 0.745, t));
      uniforms.swim.value.set(clock * 2.6 + t * 95, 0.25 * smooth(0.535, 0.57, t) + 0.75 * free, 1 - free);
      turn.set(rad(roll), -rad(pitch), rad(heading), 'ZYX');
      // its snout points to +x in its own space, and to -x on the slab
      body.matrixWorld.compose(place.set(x, y, z), turned.setFromEuler(turn), one).multiply(LAID);
      cast.matrixWorld.copy(body.matrixWorld);
      const alive = t > 0.465 && t < 0.77;
      uniforms.dark.value.set(alive ? 0.9 * (1 - smooth(3, 8, z)) : 0, 1.2 + 1.3 * Math.min(2.6, z));
      if (alive) {
        gl.setRenderTarget(shade);
        gl.setClearColor(0x000000, 0);
        gl.clear();
        gl.render(shadow, above);
        gl.setRenderTarget(to);
      }
      gl.render(scene, camera);
      if (alive && uniforms.solid.value > 0) {
        body.material = first;
        gl.render(animal, camera);
        body.material = seen;
        gl.render(animal, camera);
      }
    },
    dispose() {
      disposed = true;
      for (const x of disposables) x.dispose();
    },
  };
};
