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
import { bodyFragment, FOUND, foundHeight, foundLight, netFragment, netVertex, shadeFragment, SLAB, SLAB_AT, slabHeight, slabLight, stoneFragment, stoneVertex } from './findShaders';
import { findCamera, wayOf } from './findWay';
import type { MakePart, View } from './part';
import { animalVertex, rest, smooth, way } from './shared';

const FOV_DEG = 36.86989764584402;
const CAMERA_HEIGHTS = 1.5;
/** The evening sun of the map stands in the west-south-west (terrain/palette.ts), and low. */
const SUN = { azimuth: 255, height: 17 };
/** Compass heading of the slab's y axis: on an upright screen the animal lies with its head up. */
const NORTH = { wide: 201, upright: 291 };
/** Where the sunlight comes from in the water, seen from the stone. */
const FALL = new THREE.Vector3(-0.28, 0.34, 0.9);
/** The part of the ground on which the shadow can fall, metres. */
const SHADE = [9, 6.75];

const { lerp, degToRad: rad } = THREE.MathUtils;

const LAID = new THREE.Matrix4().makeRotationY(Math.PI);

/**
 * When what happens, by the way through the scroll (`wayOf`). On a phone the card needs longer to leave, and the water
 * waits for it. The shadow is whole and lies still for two turns of the wheel before it stirs. The water sinks (`ebb`)
 * when the tail has left the picture.
 */
const TIMES = {
  wide: { water: 0.085, body: [0.165, 0.315], ebb: 0.62 },
  upright: { water: 0.14, body: [0.21, 0.335], ebb: 0.59 },
  stirs: 0.385, gone: 0.64, dry: 0.69,
};
/**
 * The way of the animal once it is free: x and y in metres, how far up to the lens (1), heading, roll, pitch (degrees).
 * Heading 0 = as it lay. It turns its back to us, comes up, passes under the lens and leaves over the upper edge.
 */
const FLIGHT = {
  wide: way([
    [0.385, 0, 0, 0.006, 0, 0, 0],
    [0.43, -0.15, 0.05, 0.07, -5, 42, 3],
    [0.475, -0.40, 0.08, 0.24, -24, 80, 16],
    [0.514, -0.18, -0.30, 0.50, -52, 90, 27],
    [0.548, 0.20, -0.80, 0.73, -80, 92, 24],
    [0.581, 0.50, -0.55, 0.85, -100, 95, 10],
    [0.609, 0.85, 0.45, 0.88, -110, 97, 3],
    [0.63, 1.55, 2.25, 0.88, -115, 98, 0],
    [0.65, 2.75, 4.9, 0.88, -118, 98, 0],
  ]),
  upright: way([
    [0.385, 0, 0, 0.003, 0, 0, 0],
    [0.43, -0.12, 0.03, 0.05, -3, 42, 3],
    [0.475, -0.30, 0.02, 0.20, -8, 80, 16],
    [0.514, 0.25, -0.15, 0.47, -14, 90, 27],
    [0.548, 0.95, -0.40, 0.70, -19, 92, 24],
    [0.581, 1.25, -0.52, 0.835, -23, 95, 10],
    [0.609, 0.95, -0.42, 0.875, -25, 97, 3],
    [0.63, -0.4, 0.15, 0.88, -26, 98, 0],
    [0.65, -3.3, 1.35, 0.88, -26, 98, 0],
  ]),
};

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

  const size = light ? [832, 520] : [1088, 680];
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
  const found = texture(light ? 896 : 1408, light ? 416 : 640, THREE.RGBAFormat, true);
  const rock = texture(512, 512, THREE.RGBAFormat, true, THREE.RepeatWrapping);
  const net = texture(light ? 256 : 512, light ? 256 : 512, THREE.RedFormat, true, THREE.RepeatWrapping);
  const shade = texture(512, 384, THREE.RedFormat, true);
  shade.samples = 4;

  const uniforms = {
    eye: { value: camera.position }, sun: { value: sun }, clock: { value: 0 }, reach: { value: 0 }, sea: { value: 0 }, net: { value: net.texture },
    slab: { value: slab.texture }, light: { value: lit.texture }, found: { value: found.texture }, rock: { value: rock.texture }, shade: { value: shade.texture },
    zoom: { value: 0 }, cover: { value: 1 }, dark: { value: new THREE.Vector2() }, spot: { value: new THREE.Vector3() }, shadeAt: { value: new THREE.Vector4(0.42, -0.3, SHADE[0], SHADE[1]) },
    swim: { value: new THREE.Vector3(0, 0, 1) }, filled: { value: 1 }, solid: { value: 1 }, aside: { value: 1 }, drain: { value: 0 },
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
  const boneRaised = material(bakeVertex, foundHeight(bones.length), { uniforms: {
    bones: { value: bones.flatMap((b) => [new THREE.Vector4(b.x, b.y, b.turn, b.kind), new THREE.Vector4(b.long, b.wide, b.deep, b.seed)]) },
  } });
  const boneLit = material(bakeVertex, foundLight, { uniforms: { source: { value: null }, sun: { value: sun } } });
  async function light_(strips: number) {
    const a = rad(SUN.azimuth - (upright ? NORTH.upright : NORTH.wide));
    sun.set(Math.sin(a), Math.cos(a), Math.tan(rad(SUN.height))).normalize();
    await bake(lit, slabLit, strips);
    const raised = new THREE.WebGLRenderTarget(found.width, found.height, { type: THREE.HalfFloatType, depthBuffer: false });
    await bake(raised, boneRaised, strips);
    boneLit.uniforms.source.value = raised.texture;
    await bake(found, boneLit, 2);
    raised.dispose();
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
      const s = wayOf(t);
      const { water, body: [from, whole], ebb } = TIMES[upright ? 'upright' : 'wide'];
      const { stirs, gone, dry } = TIMES;
      const [rise, sink] = [smooth(water, water + 0.17, s), smooth(ebb, dry, s)];
      uniforms.reach.value = (6.6 * rise ** 1.6 + 14 * smooth(stirs, 0.6, s)) * (1 - sink);
      uniforms.drain.value = smooth(ebb - 0.04, ebb + 0.02, s);
      uniforms.sea.value = smooth(water + 0.03, water + 0.15, s) * (1 - smooth(ebb, dry, s));
      uniforms.aside.value = 1 - 0.75 * uniforms.sea.value;

      // it fills in from the bones, lies still, stirs, turns its back up and swims off
      const [x, y, up, heading, roll, pitch] = FLIGHT[upright ? 'upright' : 'wide'](s);
      const z = up * camera.position.z;
      const free = smooth(stirs + 0.01, stirs + 0.09, s);
      uniforms.filled.value = lerp(0.05, 0.72, THREE.MathUtils.clamp((s - from) / (whole - from), 0, 1));
      uniforms.solid.value = smooth(stirs - 0.005, stirs + 0.035, s);
      uniforms.swim.value.set(clock * 2.6 + s * 80, 0.2 * smooth(stirs, stirs + 0.03, s) + 0.8 * free, 1 - free);
      turn.set(rad(roll), -rad(pitch), rad(heading), 'ZYX');
      // its snout points to +x in its own space, and to -x on the slab
      body.matrixWorld.compose(place.set(x, y, z), turned.setFromEuler(turn), one).multiply(LAID);
      cast.matrixWorld.copy(body.matrixWorld);
      const alive = s > from && s < gone;
      uniforms.dark.value.set(alive ? 0.9 * (1 - smooth(0.2, 0.75, up)) : 0, 1.7 * Math.min(2.6, z));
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
