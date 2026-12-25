/**
 * The lava: in the dark over the buried animal a crack runs towards us, one flow of pillows comes out of it, bursting
 * and swelling, up to the lens; the last pillow fills the picture, goes out, and leaves the ink of space.
 *
 *  - Illustrative. Real: lava ran out over this sea floor under water and lies there as pillows today, over the beds that
 *    hold the animal. Invented: that we stand there, the crack, the pace and the size of the flow.
 *  - One place in the scroll is one picture; the clock only stirs the glow and what drifts.
 *  - Everything stands in the space of the flow: the eye over the origin, the lava ahead at -z. So it is the same flow on
 *    an upright screen, where grave.ts ends with another view of the animal.
 */
import * as THREE from 'three';
import { random } from '../hollow/shape';
import { crustFragment, floorFragment, LIGHTS, pillowFragment, pillowVertex } from './lavaShaders';
import type { MakePart } from './part';
import { clamp, LOW, rest, smooth } from './shared';

/** Where the flow starts, m ahead, and how far each layer of the heap stays behind the one below. */
const SOURCE = 5.4;
const LAG = 0.95;
/** Travel at which the last pillow comes, and with which everything is over. */
const LAST = 6.2;

const { lerp } = THREE.MathUtils;

interface Pillow { spot: number[]; own: number[]; start: number[] }
/** The middle of the crack, as `way` in lavaShaders.ts. */
const crackAt = (s: number) => {
  const zigzag = (x: number) => Math.abs(x - Math.floor(x) - 0.5) - 0.25;
  return 0.16 * (s - 3) + (0.55 * zigzag(s * 0.43 + 0.12) + 0.16 * zigzag(s * 1.37)) / (1 + 0.5 * Math.max(s - 2.6, 0) ** 1.5);
};
/**
 * [x, height, z, size], [travel at birth, heading, number, travel to swell] and [x, height, z] of the beginning of every
 * pillow, near ones first. Each comes out of an older one next to it or below it, the first ones out of the crack; one
 * that would hang in the water is left out.
 */
async function heap(light: boolean) {
  const r = random(19);
  const wanted: { x: number; y: number; s: number; size: number; layer: number; born: number }[] = [];
  const wobble = (x: number, s: number) => 0.36 * Math.sin(x * 1.7 + s * 0.6) + 0.24 * Math.sin(x * 3.9 + 1.3);
  for (let layer = 0; layer < 5; layer++) {
    for (let s = 0.9 + layer * 0.6; s < (light ? 7.2 : 8.4); s += 0.5) {
      const half = 1.7 + s * (light ? 0.42 : 0.72);
      for (let x = -half; x < half; x += 0.52) {
        const [px, ps] = [x + (r() - 0.5) * 0.4, s + (r() - 0.5) * 0.36];
        const size = (0.27 + 0.14 * r()) * (1 + 0.04 * (s - 2));
        const ahead = ps < SOURCE ? SOURCE - ps : (ps - SOURCE) * 0.7;
        const born = 0.1 + ahead + layer * LAG + Math.abs(px - crackAt(ps)) * 0.5 + wobble(px, ps) * Math.min(1, 0.15 + ahead * 0.6) + 0.25 * r();
        wanted.push({ x: px, y: LOW.mud + 0.05 + layer * 0.27 + (r() - 0.5) * 0.10, s: ps, size, layer, born });
      }
    }
  }
  const list: (Pillow & { layer: number })[] = [];
  for (const p of wanted.sort((a, b) => a.born - b.born)) {
    await rest();
    const older = list.filter((o) => o.layer <= p.layer && o.layer >= p.layer - 1)
      .map((o) => ({ o, off: Math.hypot(o.spot[0] - p.x, (o.spot[2] + p.s) * 0.9, (o.spot[1] - p.y) * 0.8) / (o.spot[3] + p.size) })).sort((a, b) => a.off - b.off);
    const under = p.layer ? older.find(({ o, off }) => o.layer < p.layer && off < 0.9) : undefined;
    const parent = (under ?? older[0]);
    const swell = 1.0 + 0.45 * r();
    const crack = p.layer === 0 && Math.abs(p.x - crackAt(p.s)) < 0.4 && p.s > 3.4;
    if (!crack && (!parent || parent.off > 1.15 || (p.layer && !under))) continue;
    const start = crack ? [crackAt(p.s), LOW.mud - 0.12, -p.s] : parent!.o.spot.slice(0, 3);
    const born = crack ? p.born : Math.max(p.born, parent!.o.own[0] + 0.4 * parent!.o.own[3]);
    if (born > LAST + 0.6) continue;
    const heading = Math.atan2(Math.max(0, -p.s - start[2]) + 0.35, p.x - start[0]);
    list.push({ spot: [p.x, p.y, -p.s, p.size], own: [born, heading + (r() - 0.5) * 0.7, list.length + 1, swell], start, layer: p.layer });
  }
  return list.sort((a, b) => b.spot[2] - a.spot[2]);
}
/** The last pillow swells up right in front of the lens. */
const CLOSING: Pillow = { spot: [0.0, 0.72, -1.8, 1.55], own: [LAST - 1.1, Math.PI / 2 - 0.06, 82, 2.8], start: [0.0, LOW.mud + 0.3, -3.7] };

export const createLava: MakePart = ({ gl, light, shared }) => {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(44, 1, 0.03, 40);
  const geometries: THREE.BufferGeometry[] = [];
  const own = {
    flesh: { value: null as THREE.Texture | null }, crust: { value: null as THREE.Texture | null }, lamp: { value: new THREE.Vector4(-2.1, 1.75, -2.6, 0.14) }, spot: { value: new THREE.Vector2(0.3, 0.1) },
    mud: { value: LOW.mud }, crack: { value: new THREE.Vector2() }, travel: { value: 0 }, lens: { value: new THREE.Vector3() }, black: { value: new THREE.Vector2() }, aside: { value: 0 }, ember: { value: 1 },
    lights: { value: Array.from({ length: LIGHTS }, () => new THREE.Vector4()) }, from: { value: new THREE.Matrix4() }, into: { value: new THREE.Matrix4() },
  };
  let u: Awaited<ReturnType<typeof shared.water>>;
  const look = new THREE.Vector3();

  function pillows(list: Pillow[], round: number, m: THREE.Material) {
    const ball = new THREE.SphereGeometry(1, round, Math.round(round * 0.62)).rotateZ(Math.PI / 2);
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', ball.getAttribute('position'));
    g.setIndex(ball.getIndex());
    g.setAttribute('spot', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((p) => p.spot)), 4));
    g.setAttribute('start', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((p) => p.start)), 3));
    g.setAttribute('own', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((p) => p.own)), 4));
    g.instanceCount = list.length;
    geometries.push(g);
    return shared.mesh(g, m);
  }

  return {
    async warm() {
      u = await shared.water();
      own.flesh.value = await shared.flesh();
      own.crust.value = (await shared.bake(light ? 512 : 768, light ? 512 : 768, [shared.quad(crustFragment, {})], { type: THREE.UnsignedByteType })).texture;
      const all = { ...u, ...own };
      const list = await heap(light);
      const near = list.findIndex((p) => p.spot[2] < -3.2);
      const m = shared.material(pillowVertex, pillowFragment, all);
      const heaps = [];
      for (const [some, round] of [[[CLOSING], 72], [list.slice(0, near), light ? 28 : 38], [list.slice(near), light ? 16 : 20]] as const) {
        heaps.push(pillows([...some], round, m));
        await rest();
      }
      const meshes = [
        shared.quad(floorFragment, all, { defines: { WALK: light ? 10 : 18 } }), ...heaps,
        shared.drift(light ? 400 : 1000, u),
      ];
      meshes.forEach((o, i) => { o.renderOrder = i; });
      scene.add(...meshes);
      await shared.compiled(scene);
    },
    draw(t, clock, view) {
      const low = LOW[view.tall ? 'tall' : 'wide'];
      const [x, y, z] = low.eye;
      const turn = Math.atan2(x - low.look[0], z - low.look[2]);
      const from = own.from.value.makeRotationY(turn).setPosition(x, 0, z);
      own.into.value.copy(from).invert();
      for (const o of scene.children) if (o instanceof THREE.Mesh && o.geometry.isInstancedBufferGeometry) { o.matrixAutoUpdate = false; o.matrix.copy(from); }

      // the heap grows over us: the eye gives way a little and looks up
      const up = smooth(0.25, 0.85, t);
      camera.position.set(x, y, z).add(look.set(0, 0.16 * up, 0.35 * up).applyAxisAngle(THREE.Object3D.DEFAULT_UP, turn));
      camera.fov = low.fov;
      camera.lookAt(look.set(low.look[0], low.look[1] + 0.36 * up, low.look[2]));
      shared.aim(camera, view, u);
      own.lens.value.copy(camera.position).applyMatrix4(own.into.value);

      const travel = own.travel.value = (LAST + 1.9) * clamp((t - 0.2) / 0.72);
      const open = smooth(0.0, 0.19, t);
      own.crack.value.set(smooth(0.0, 0.22, t), 0.075 * open);
      const out = smooth(0.85, 0.98, t);
      // the ink is there before the last ember has gone: it is never darker than space
      own.black.value.set(smooth(0.76, 0.90, t), smooth(0.90, 0.99, t));
      own.aside.value = smooth(0.03, 0.3, t);
      own.ember.value = 1 - 0.9 * out;
      u.clock.value = clock;
      u.bright.value = 0;
      // first the crack shines, then the front of the flow
      const flow = smooth(0.25, 1.1, travel);
      own.lights.value.forEach((l, i) => {
        const k = i / (LIGHTS - 1);
        const s = lerp(2.6, 7, k);
        const side = (k - 0.5) * 2;
        const front = Math.max(1.0, SOURCE - travel * 0.92 + Math.abs(side) * 1.1);
        const flicker = 1 + 0.05 * Math.sin(clock * (1.1 + i * 0.37) + i * 2);
        l.set(lerp(0.16 * (s - 3), side * 2.3, flow), LOW.mud + lerp(0.10, 0.5 + 0.2 * smooth(1, 4, travel), flow), -lerp(s, front, flow), lerp(0.16 * open * smooth(k * -0.6, 0.4 - k * 0.3, t), 0.95, flow) * flicker * (1 - out));
      });
      u.near.value = 0.75;
      u.fall.value = 3.2 + 1.2 * t;
      u.much.value = 1.1;
      u.tint.value.set(0.21, 0.24, 0.22).lerp(look.set(0.62, 0.27, 0.10), smooth(0.05, 0.3, t)).multiplyScalar(1 - own.black.value.y);
      gl.render(scene, camera);
    },
    dispose() { for (const g of geometries) g.dispose(); },
  };
};
