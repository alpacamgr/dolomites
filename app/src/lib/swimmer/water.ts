/** Under water beside the reefs: the animal alive, a dark shape against the light, and its death. */
import * as THREE from 'three';
import type { MakePart } from './part';
import { WATER } from './shared';

const waterFragment = WATER + /* glsl */`
in vec2 at;
out vec4 color;
uniform mat4 unproject;
void main() {
  vec4 w = unproject * vec4(at, 1.0, 1.0);
  vec3 d = normalize(w.xyz / w.w - eye);
  color = vec4(finish(open(d) + SHAFT * shafts(d, 60.0, 12) * 0.9), 1.0);
}`;

export const createWater: MakePart = ({ gl, shared }) => {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(52);
  let u: Awaited<ReturnType<typeof shared.water>>;
  return {
    async warm() {
      u = await shared.water();
      scene.add(shared.quad(waterFragment, u));
      await shared.compiled(scene);
    },
    draw(t, clock, view) {
      u.clock.value = clock;
      u.bright.value = Math.exp(-3 * t);
      camera.position.set(0, -18.5, 6);
      shared.aim(camera, new THREE.Vector3(-0.6, -17.9, 3), view, u);
      gl.render(scene, camera);
    },
    dispose() {},
  };
};
