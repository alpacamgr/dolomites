/**
 * The Dolomites on the globe: a dot in a ring, and a ribbon that shows where the last 30 million years
 * of drift brought it from. Both come from the rotation of the plate the region rides on, the same one
 * that moves the ground under them, so they never lag or slide.
 */
import * as THREE from 'three';
import { rotate, type Rotations } from './rotations';
import { lonLatToVec3 } from './geo';

/** The full 300 Myr path is in an absolute frame and would run across continents of a young globe (ADR 0005). */
const TRAIL_MA = 30;
const POINTS = 61;
const TRAIL_RADIUS = 1.004;
const MARKER_RADIUS = 1.006;
const PAPER = 0xfff6e8;
const GLOW = 0xf0a067;

const vertexShader = /* glsl */ `
  attribute float age;
  varying float vAge;
  void main() { vAge = age; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const fragmentShader = /* glsl */ `
  uniform vec3 color;
  uniform float opacity;
  varying float vAge;
  void main() {
    gl_FragColor = vec4(color, opacity * pow(1.0 - vAge, 1.4));
    #include <colorspace_fragment>
  }
`;

export class Marker {
  readonly group = new THREE.Group();
  /** unit vector of the marker */
  readonly at = new THREE.Vector3(1, 0, 0);
  private readonly today: THREE.Vector3;
  private readonly q = new Float32Array(4);
  private readonly spot = new THREE.Group();
  private readonly tint: THREE.MeshBasicMaterial[] = [];
  private readonly path = Array.from({ length: POINTS }, () => new THREE.Vector3());
  private readonly side = new THREE.Vector3();
  private readonly trail: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private ma = -1;
  /** on the near side of the globe */
  visible = false;

  constructor(private readonly rotations: Rotations, private readonly plate: number, lat: number, lon: number) {
    this.today = lonLatToVec3(lon, lat, 1, new THREE.Vector3());
    const mesh = (g: THREE.BufferGeometry, color: number, opacity: number, order: number) => {
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, depthTest: false }));
      m.renderOrder = order;
      this.spot.add(m);
      return m.material;
    };
    // in CSS pixels; frame() scales them to the screen
    mesh(new THREE.CircleGeometry(12, 48), 0x0a0d14, 0.42, 5);
    this.tint.push(mesh(new THREE.RingGeometry(7.4, 9.2, 48), PAPER, 1, 6));
    this.tint.push(mesh(new THREE.CircleGeometry(3.4, 32), PAPER, 1, 6));

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(new Float32Array(POINTS * 6), 3).setUsage(THREE.DynamicDrawUsage));
    geom.setAttribute('age', new THREE.BufferAttribute(Float32Array.from({ length: POINTS * 2 }, (_, i) => (i >> 1) / (POINTS - 1)), 1));
    geom.setIndex(Array.from({ length: POINTS - 1 }, (_, i) => [2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 2, 2 * i + 1, 2 * i + 3]).flat());
    this.trail = new THREE.Mesh(geom, new THREE.ShaderMaterial({
      vertexShader, fragmentShader, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { color: { value: new THREE.Color(PAPER) }, opacity: { value: 0.95 } },
    }));
    this.trail.frustumCulled = false;
    this.trail.renderOrder = 4;
    this.group.add(this.trail, this.spot);
  }

  private place(ma: number, out: THREE.Vector3) {
    this.rotations.at(this.plate, ma, this.q);
    rotate(this.q, out.copy(this.today));
  }

  setAge(ma: number) {
    if (ma === this.ma) return;
    this.ma = ma;
    for (let i = 0; i < POINTS; i++) this.place(ma + (i / (POINTS - 1)) * TRAIL_MA, this.path[i]);
    this.at.copy(this.path[0]);
  }

  /** The latitude toy moves the marker along its meridian; null puts it back on its plate. */
  setGuess(lat: number | null) {
    this.trail.visible = lat === null;
    for (const m of this.tint) m.color.setHex(lat === null ? PAPER : GLOW);
    const p = this.path[0];
    if (lat === null) this.at.copy(p);
    else lonLatToVec3(Math.atan2(-p.z, p.x) / (Math.PI / 180), lat, 1, this.at);
  }

  /** Keep dot and ribbon at a constant size on screen. `perPx`: radius units per CSS pixel at distance 1. */
  frame(camera: THREE.Camera, perPx: number) {
    this.spot.position.copy(this.at).multiplyScalar(MARKER_RADIUS);
    this.spot.quaternion.copy(camera.quaternion);
    this.visible = this.spot.visible = this.at.dot(camera.position) > 1.02;
    const d = this.spot.position.distanceTo(camera.position);
    this.spot.scale.setScalar(d * perPx);

    const pos = this.trail.geometry.attributes.position as THREE.BufferAttribute;
    const n = this.path.length;
    for (let i = 0; i < n; i++) {
      const p = this.path[i];
      this.side.subVectors(this.path[Math.max(0, i - 1)], this.path[Math.min(n - 1, i + 1)]).cross(p);
      const w = (3.6 - 2.6 * (i / (n - 1))) * 0.5 * d * perPx;
      const len = this.side.length();
      this.side.multiplyScalar(len > 1e-9 ? w / len : 0);
      pos.setXYZ(2 * i, p.x * TRAIL_RADIUS + this.side.x, p.y * TRAIL_RADIUS + this.side.y, p.z * TRAIL_RADIUS + this.side.z);
      pos.setXYZ(2 * i + 1, p.x * TRAIL_RADIUS - this.side.x, p.y * TRAIL_RADIUS - this.side.y, p.z * TRAIL_RADIUS - this.side.z);
    }
    pos.needsUpdate = true;
  }

  dispose() {
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); }
    });
  }
}
