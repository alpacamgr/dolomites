/**
 * The grave: the dark shape from water.ts comes to rest on the sea floor, becomes bones from the head to the tail, the bones
 * come loose (bones.ts says after which study), and mud covers them, the eye of the skull last. Then the eye goes down to
 * the floor and the light goes out. The last picture is LOW in shared.ts: nearly black mud seen low along the floor, where
 * lava.ts goes on.
 *
 * Here the floor is y = 0. The floor is a field of heights that is walked through in the shader. Body and bones are
 * meshes from the first to the last picture, so that nothing changes its shape; a map of their heights throws the shadows.
 */
import * as THREE from 'three';
import { random } from '../hollow/shape';
import { lie } from './animal';
import { boneFragment, boneVertex, flakeFragment, flakeVertex, fleshFragment, floorFragment, skullFragment, skullVertex } from './graveShaders';
import type { MakePart } from './part';
import { animalVertex, clamp, limp, LOW, smooth, way } from './shared';

/** What happens when, in shares of the part: the body lands, the flesh goes, the bones lie still and clean, come loose, the mud comes, the eye goes down. */
const LANDS = 0.12;
const FLESH = [0.12, 0.44];
const LOOSE = [0.61, 0.75];
const COVERS = [0.69, 0.945];
const SINKS = [0.90, 1];

/** The eye goes round a point: t, point, distance, height as an angle, direction as an angle (0 = from the belly side). */
const orbit = ({ eye, look }: { eye: readonly number[]; look: readonly number[] }, turn: number): number[] => {
  const [x, y, z] = eye.map((v, i) => v - look[i]);
  const l = Math.hypot(x, y, z);
  return [...look, l, Math.asin(y / l), Math.atan2(x, z) || turn];
};
const HALF = Math.PI / 2;
/** t, point, distance, height, direction. It follows the flesh to the tail, stands back, looks at the hips, and stays with the skull; on a tall screen below the card, which goes up past it. */
const VIEW = {
  wide: way([[0, 0.1, 0.4, 0.05, 8.6, 1.30, 0], [LANDS, 0.35, 0.1, 0.1, 6.2, 1.30, 0], [0.20, -0.75, 0.05, 0.12, 3.9, 1.27, 0], [0.31, 0.35, 0.05, 0.12, 4.0, 1.26, 0], [0.42, 0.75, 0.05, 0.10, 5.6, 1.25, 0], [0.46, 0.55, 0.05, 0.10, 6.1, 1.25, 0], [0.61, 0.50, 0.05, 0.10, 6.0, 1.24, 0],
    [0.71, -0.35, 0.05, 0.10, 4.8, 1.20, 0], [0.81, -0.65, 0.05, 0.08, 3.6, 1.14, 0], [0.91, -1.10, 0.05, 0.02, 2.5, 1.02, 0], [1, ...orbit(LOW.wide, 0)]]),
  tall: way([[0, 0.3, 0.4, 0, 9.4, 1.40, HALF], [LANDS, 0.0, 0.1, 0, 7.9, 1.40, HALF], [0.20, -1.0, 0.05, 0.05, 4.4, 1.38, HALF], [0.31, -0.35, 0.05, 0.05, 5.0, 1.36, HALF], [0.42, 0.15, 0.05, 0.05, 6.9, 1.36, HALF], [0.46, -0.05, 0.05, 0.05, 7.4, 1.36, HALF], [0.61, -0.05, 0.05, 0.05, 7.1, 1.34, HALF],
    [0.71, -1.60, 0.05, 0, 5.5, 1.30, HALF], [0.80, -2.75, 0.05, 0, 3.9, 1.22, HALF], [0.90, -2.75, 0.05, 0, 3.2, 1.14, HALF], [1, ...orbit(LOW.tall, HALF)]]),
};
/** The dead animal on its side on the floor, head to -x. */
const LYING = new THREE.Matrix4().makeBasis(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, -1, 0));

export const createGrave: MakePart = ({ gl, light, shared }) => {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(44, 1, 0.05, 60);
  let u: Awaited<ReturnType<typeof shared.water>>;
  const own = {
    bones: { value: null as THREE.Texture | null }, flesh: { value: null as THREE.Texture | null }, skull: { value: null as THREE.Texture | null }, lamp: { value: new THREE.Vector4() }, spot: { value: new THREE.Vector2() },
    mud: { value: 0 }, front: { value: 0 }, lift: { value: 0 }, loose: { value: 0 },
  };
  let laid: Awaited<ReturnType<typeof shared.bones>>;
  let bare: THREE.Mesh[] = [];
  let animal: THREE.Mesh;
  let flakes: THREE.Points;
  const [p, p2, one] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const [q, q2] = [new THREE.Quaternion(), new THREE.Quaternion()];
  const m = new THREE.Matrix4();
  const place = (t: number, tall: boolean) => {
    const [x, y, z, far, high, side] = VIEW[tall ? 'tall' : 'wide'](t);
    camera.position.set(x + far * Math.cos(high) * Math.sin(side), y + far * Math.sin(high), z + far * Math.cos(high) * Math.cos(side));
    camera.fov = LOW[tall ? 'tall' : 'wide'].fov;
    camera.lookAt(p.set(x, y, z));
  };

  /** Flakes start on the body: along the back and belly of the resting animal. */
  function flakeGeometry(count: number) {
    const r = random(31);
    const g = new THREE.BufferGeometry();
    const position = Array.from({ length: count }, () => {
      const s = 0.02 + 0.9 * r();
      const [x, y] = lie(s, (r() - 0.55) * 0.34 * Math.sin(Math.min(1, s * 2.4) * Math.PI * 0.85) + 0.02 * (r() - 0.5));
      return [x, 0.12, -y];
    }).flat();
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    g.setAttribute('seed', new THREE.Float32BufferAttribute(position.map(() => r()), 3));
    return g;
  }

  return {
    async warm() {
      u = await shared.water();
      laid = await shared.bones();
      own.flesh.value = await shared.flesh();
      own.bones.value = laid.map;
      own.skull.value = laid.skull;
      const all = { ...u, ...own };
      const defines = { WALK: light ? 10 : 20, SHADE: light ? 10 : 22 };
      const over = { transparent: true, depthWrite: false, depthTest: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } as const;
      // where a bone goes under the mud its rim is smoothed by the samples of a pixel; the picture stays opaque
      const solid = { defines, side: THREE.DoubleSide, alphaToCoverage: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor } as const;
      const floor = shared.quad(floorFragment, all, { defines });
      bare = [shared.mesh(laid.geometry, shared.material(boneVertex, boneFragment, all, solid)), shared.mesh(new THREE.PlaneGeometry(2, 2), shared.material(skullVertex, skullFragment, all, solid))];
      animal = shared.mesh(await shared.body(), shared.material(animalVertex, fleshFragment, all, over));
      flakes = new THREE.Points(flakeGeometry(light ? 220 : 500), shared.material(flakeVertex, flakeFragment, all, over));
      flakes.frustumCulled = false;
      const list = [floor, ...bare, animal, flakes, shared.drift(light ? 400 : 1000, u)];
      list.forEach((o, i) => { o.renderOrder = i; });
      scene.add(...list);
      await shared.compiled(scene);
    },
    draw(t, clock, view) {
      const lands = smooth(0, LANDS, t);
      // where the body comes from: the hand-over pose, seen with the first camera
      place(0, view.tall);
      shared.aim(camera, view, u);
      m.multiplyMatrices(camera.matrixWorld, limp(view.tall)).decompose(p, q, one);
      m.copy(LYING).setPosition(0, 0.1, 0).decompose(p2, q2, one);
      animal.position.lerpVectors(p, p2, lands);
      animal.quaternion.slerpQuaternions(q, q2, lands);
      animal.updateMatrixWorld();
      own.lift.value = Math.max(0, animal.position.y - 0.1);
      own.front.value = -0.20 + 1.42 * clamp((t - FLESH[0]) / (FLESH[1] - FLESH[0])) + (t > FLESH[1] ? 1 : 0);
      animal.visible = t < FLESH[1];
      for (const b of bare) b.visible = t > LANDS && t < 1;
      own.loose.value = clamp((t - LOOSE[0]) / (LOOSE[1] - LOOSE[0]));
      laid.lay(own.loose.value);

      place(t, view.tall);
      shared.aim(camera, view, u);
      u.clock.value = clock;
      u.bright.value = 0;
      u.join.value = 1 - smooth(0, 0.11, t);
      u.swim.value.set(0, 0, 0.92 + 0.08 * lands);
      own.mud.value = clamp((t - COVERS[0]) / (COVERS[1] - COVERS[0]));
      const gone = smooth(SINKS[0], SINKS[1], t);
      own.lamp.value.set(-1.2 - 0.9 * gone, 1.75, -3.2 + 0.6 * gone, smooth(-0.06, 0.11, t) * (1 - 0.86 * gone));
      own.spot.value.set(-0.5 + smooth(0.2, 0.45, t) - 1.1 * smooth(0.65, 0.88, t) + 0.9 * gone, 0.1);
      flakes.visible = t > FLESH[0] && t < 0.62;
      const falling = smooth(COVERS[0] - 0.08, COVERS[0] + 0.05, t);
      u.near.value = 0.75;
      u.fall.value = 3.2 * t;
      u.much.value = 0.35 + 0.75 * falling;
      u.tint.value.set(0.55, 0.62, 0.58).multiplyScalar((0.35 + 0.65 * falling) * (0.3 + 0.7 * own.lamp.value.w));
      gl.render(scene, camera);
    },
    dispose() { flakes?.geometry.dispose(); bare[1]?.geometry.dispose(); },
  };
};
