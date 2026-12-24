/**
 * The Dolomites on the globe: a point of light on the plate they ride on. Its place comes from the same rotation that
 * moves the ground under it, so it never lags or slides. Out of the dark of `night` it shines first, before the globe.
 */
import * as THREE from 'three';
import { rotate, type Rotations } from './rotations';
import { lonLatToVec3 } from './geo';

const MARKER_RADIUS = 1.006;
/** Half the size of the glow, CSS pixels. */
const REACH = 44;
/** Above the sea the eye goes down into the light: between these distances from the centre it is gone. */
const NEAR = [1.03, 1.14];

const vertexShader = /* glsl */ `
  varying vec2 at;
  void main() { at = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const fragmentShader = /* glsl */ `
  uniform float opacity;
  varying vec2 at;
  void main() {
    float d = length(at);
    float core = 1.0 - smoothstep(3.2, 5.0, d), edge = 1.0 - smoothstep(${REACH - 14}.0, ${REACH}.0, d);
    float glow = 0.80 * exp(-d * d / 90.0) + 0.42 * exp(-d * d / 420.0);
    // a little shade round the light lifts it from bright land and shallow sea
    float shade = 0.34 * exp(-d * d / 640.0) * edge;
    vec3 light = mix(vec3(1.0, 0.80, 0.52), vec3(1.0, 0.98, 0.93), max(core, exp(-d * d / 60.0)));
    float a = max(core, glow * edge);
    gl_FragColor = vec4(light * a, a + shade * (1.0 - a)) * opacity;
  }
`;

export class Marker {
  /** unit vector of the point */
  readonly at = new THREE.Vector3(1, 0, 0);
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly today: THREE.Vector3;
  private readonly q = new Float32Array(4);

  constructor(private readonly rotations: Rotations, private readonly plate: number, lat: number, lon: number) {
    this.today = lonLatToVec3(lon, lat, 1, new THREE.Vector3());
    // in CSS pixels; frame() scales it to the screen
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2 * REACH, 2 * REACH), new THREE.ShaderMaterial({
      vertexShader, fragmentShader, uniforms: { opacity: { value: 1 } }, transparent: true, premultipliedAlpha: true, depthWrite: false, depthTest: false,
    }));
    this.mesh.renderOrder = 6;
  }

  setAge(ma: number) {
    this.rotations.at(this.plate, ma, this.q);
    rotate(this.q, this.at.copy(this.today));
  }

  /** Keep the point at a constant size on screen. `perPx`: radius units per CSS pixel at distance 1. */
  frame(camera: THREE.Camera, perPx: number) {
    this.mesh.position.copy(this.at).multiplyScalar(MARKER_RADIUS);
    this.mesh.quaternion.copy(camera.quaternion);
    // it sets softly behind the edge of the globe
    const over = this.at.dot(camera.position);
    const near = THREE.MathUtils.smoothstep(camera.position.length(), NEAR[0], NEAR[1]);
    this.mesh.material.uniforms.opacity.value = Math.min(near, THREE.MathUtils.smoothstep(over, 1.0, 1.0 + 0.12 * (camera.position.length() - 1)));
    this.mesh.visible = this.mesh.material.uniforms.opacity.value > 0;
    this.mesh.scale.setScalar(this.mesh.position.distanceTo(camera.position) * perPx);
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
