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
import { clamp, LOW, smooth } from './shared';

/** Where the flow starts, m ahead, and how far each layer of the heap stays behind the one below. */
const SOURCE = 5.4;
const LAG = 0.95;
/** Travel at which the last pillow comes, and with which everything is over. */
const LAST = 6.2;

const { lerp } = THREE.MathUtils;

/** [x, height, z, size], [travel at birth, heading, number, travel to swell] of every pillow, near ones first */
function heap(light: boolean) {
  const r = random(19);
  const list: { spot: number[]; own: number[] }[] = [];
  const wobble = (x: number, s: number) => 0.36 * Math.sin(x * 1.7 + s * 0.6) + 0.24 * Math.sin(x * 3.9 + 1.3);
  for (let layer = 0; layer < 5; layer++) {
    for (let s = 0.9 + layer * 0.6; s < (light ? 7.2 : 8.4); s += 0.5) {
      const half = 1.7 + s * (light ? 0.42 : 0.72);
      for (let x = -half; x < half; x += 0.52) {
        const [px, ps] = [x + (r() - 0.5) * 0.4, s + (r() - 0.5) * 0.36];
        const size = (0.27 + 0.14 * r()) * (1 + 0.04 * (s - 2));
        const ahead = ps < SOURCE ? SOURCE - ps : (ps - SOURCE) * 0.7;
        const born = 0.25 + ahead + layer * LAG + Math.abs(px - 0.2) * 0.5 + wobble(px, ps) * Math.min(1, 0.15 + ahead * 0.6) + 0.25 * r();
        if (born > LAST + 0.6) continue;
        list.push({
          spot: [px, LOW.mud + 0.05 + layer * 0.27 + (r() - 0.5) * 0.10, -ps, size],
          own: [born, Math.PI / 2 + (r() - 0.5) * 1.5 + 0.10 * px, list.length + 1, 0.75 + 0.35 * r()],
        });
      }
    }
  }
  return list.sort((a, b) => b.spot[2] - a.spot[2]);
}
/** The last pillow swells up right in front of the lens. */
const CLOSING = { spot: [0.0, 0.72, -1.8, 1.55], own: [LAST - 1.1, Math.PI / 2 - 0.06, 82, 2.8] };

export const createLava: MakePart = ({ gl, light, shared }) => {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(44, 1, 0.03, 40);
  const geometries: THREE.BufferGeometry[] = [];
  const own = {
    flesh: { value: null as THREE.Texture | null }, crust: { value: null as THREE.Texture | null }, lamp: { value: new THREE.Vector4(-2.1, 1.75, -2.6, 0.14) }, spot: { value: new THREE.Vector2(0.3, 0.1) },
    mud: { value: LOW.mud }, crack: { value: new THREE.Vector2() }, travel: { value: 0 }, lens: { value: new THREE.Vector3() }, black: { value: 0 }, aside: { value: 0 }, ember: { value: 1 },
    lights: { value: Array.from({ length: LIGHTS }, () => new THREE.Vector4()) }, from: { value: new THREE.Matrix4() }, into: { value: new THREE.Matrix4() },
  };
  let u: Awaited<ReturnType<typeof shared.water>>;
  const look = new THREE.Vector3();

  function pillows(list: { spot: number[]; own: number[] }[], round: number, m: THREE.Material) {
    const ball = new THREE.SphereGeometry(1, round, Math.round(round * 0.62)).rotateZ(Math.PI / 2);
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', ball.getAttribute('position'));
    g.setIndex(ball.getIndex());
    g.setAttribute('spot', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((p) => p.spot)), 4));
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
      const list = heap(light);
      const near = list.findIndex((p) => p.spot[2] < -3.2);
      const m = shared.material(pillowVertex, pillowFragment, all);
      const meshes = [
        shared.quad(floorFragment, all, { defines: { WALK: light ? 10 : 18 } }),
        pillows([CLOSING], 72, m), pillows(list.slice(0, near), light ? 28 : 38, m), pillows(list.slice(near), light ? 16 : 20, m),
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
      const open = smooth(0.03, 0.24, t);
      own.crack.value.set(smooth(0.0, 0.22, t), 0.075 * open);
      const out = smooth(0.84, 0.97, t);
      own.black.value = smooth(0.92, 0.99, t);
=      own.aside.value = 0.8 * smooth(0.03, 0.3, t);
      own.ember.value == 1 - 0.9 * out;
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
      u.tint.value.set(0.21, 0.24, 0.22).lerp(look.set(0.62, 0.27, 0.10), smooth(0.05, 0.3, t)).multiplyScalar(1 - own.black.value);
      gl.render(scene, camera);
    },
    dispose() { for (const g of geometries) g.dispose(); },
  };
};
