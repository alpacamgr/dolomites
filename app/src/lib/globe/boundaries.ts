/**
 * Plate boundaries of the PALEOMAP model on the globe: one set of lines per full Myr. The model has none
 * before 100 Ma, so nothing is loaded or drawn there, and the key says so. Between two full Myr both sets
 * are drawn where the ground has carried them, and one fades into the other, so the lines glide and do not double.
 * Fetching, parsing and the conversion to the sphere run in a worker.
 */
import * as THREE from 'three';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { BOUNDARY_KINDS, type BoundaryKind, type BoundaryRequest, type BoundaryResponse } from './boundaries.worker';

/** Oldest age with boundaries in the model (ADR 0005). */
export const OLDEST_BOUNDARY_MA = 100;

/** Line colours for the key. "other" = edges the model does not type, drawn faint. */
export const BOUNDARY_STYLE: Record<BoundaryKind, { color: string; width: number; opacity: number }> = {
  subduction: { color: '#f3a58f', width: 1.8, opacity: 0.9 },
  ridge: { color: '#a9cbe6', width: 1.4, opacity: 0.8 },
  transform: { color: '#e3d3a0', width: 1.2, opacity: 0.75 },
  other: { color: '#d8d2e6', width: 0.9, opacity: 0.22 },
};

const RADIUS = 1.002;
const KEEP = 6;       // Myr around the current age
const PREFETCH = 4;
const RETRY_MS = 10_000;

interface Entry { group: THREE.Group | null; geoms: LineSegmentsGeometry[] }

export class Boundaries {
  readonly group = new THREE.Group();
  private readonly entries = new Map<number, Entry>();
  /** full Myr are even or odd: two sets of materials are enough for the cross-fade */
  private readonly materials: Array<Record<BoundaryKind, LineMaterial>>;
  private readonly worker = new Worker(new URL('./boundaries.worker.ts', import.meta.url), { type: 'module' });
  private loading = 0;
  private retryTimer = 0;
  private ma = Number.NaN;
  private direction: 1 | -1 = -1;
  private on = false;
  private strength = 1;
  private readonly fade = [0, 0];
  /** Myr from the age of each set to the age shown */
  private readonly elapsed = [{ value: 0 }, { value: 0 }];

  constructor(private readonly dataBase: string, private readonly onChanged: () => void) {
    this.materials = [0, 1].map((i) => Object.fromEntries(BOUNDARY_KINDS.map((k) => {
      const s = BOUNDARY_STYLE[k];
      const m = new LineMaterial({ color: s.color, linewidth: s.width, transparent: true, depthWrite: false });
      m.onBeforeCompile = (shader) => {
        shader.uniforms.elapsed = this.elapsed[i];
        shader.vertexShader = shader.vertexShader
          .replace('attribute vec3 instanceStart;', 'uniform float elapsed;\nattribute vec3 driftStart;\nattribute vec3 driftEnd;\nattribute vec3 instanceStart;')
          .replace('vec4( instanceStart, 1.0 )', 'vec4( instanceStart + elapsed * driftStart, 1.0 )')
          .replace('vec4( instanceEnd, 1.0 )', 'vec4( instanceEnd + elapsed * driftEnd, 1.0 )');
      };
      return [k, m];
    })) as Record<BoundaryKind, LineMaterial>);
    // an invisible line, so that the line shader is compiled with the globe and not in the middle of the story
    const first = new LineSegments2(new LineSegmentsGeometry().setPositions([0, 0, 0, 0, 0, 0]), this.materials[0].subduction);
    first.visible = false;
    this.group.add(first);
    this.worker.onmessage = (e: MessageEvent<BoundaryResponse>) => this.receive(e.data);
  }

  get visible(): boolean { return this.on; }

  setVisible(on: boolean) {
    this.on = on;
    this.group.visible = on;
    this.pump();
  }

  setAge(ma: number, direction: 1 | -1) {
    this.ma = ma;
    this.direction = direction;
    this.pump();
    this.show();
  }

  /** 0 to 1: how much of the lines the view can bear. */
  setStrength(value: number) {
    if (value === this.strength) return;
    this.strength = value;
    this.show();
  }

  setResolution(w: number, h: number) {
    for (const set of this.materials) for (const k of BOUNDARY_KINDS) set[k].resolution.set(w, h);
  }

  /** The network is back: do not wait for the next retry. */
  retryNow() {
    if (!this.retryTimer) return;
    clearTimeout(this.retryTimer);
    this.retryTimer = 0;
    this.pump();
  }

  dispose() {
    clearTimeout(this.retryTimer);
    this.worker.terminate();
    for (const age of [...this.entries.keys()]) this.drop(age);
    for (const set of this.materials) for (const k of BOUNDARY_KINDS) set[k].dispose();
  }

  private show() {
    const young = Math.floor(this.ma);
    const w = this.ma - young;
    const has = (age: number) => (this.entries.get(age)?.group ? 1 : 0);
    const a = has(young) * (has(young + 1) ? 1 - w : 1);
    const b = has(young + 1) * (has(young) ? w : 1);
    for (const [age, e] of this.entries) if (e.group) e.group.visible = age === young || age === young + 1;
    // the model stops at 100 Ma: fade out over the last Myr instead of cutting
    const end = Math.min(1, Math.max(0, OLDEST_BOUNDARY_MA - this.ma));
    this.elapsed[young & 1].value = w;
    this.elapsed[(young + 1) & 1].value = w - 1;
    this.fade[young & 1] = a * end;
    this.fade[(young + 1) & 1] = b * end;
    for (const i of [0, 1]) for (const k of BOUNDARY_KINDS) this.materials[i][k].opacity = this.strength * this.fade[i] * BOUNDARY_STYLE[k].opacity;
  }

  private pump() {
    if (!this.on || this.retryTimer || !(this.ma <= OLDEST_BOUNDARY_MA + PREFETCH)) return;
    const young = Math.floor(this.ma);
    for (const age of [...this.entries.keys()]) if (Math.abs(age - this.ma) > KEEP && this.entries.get(age)!.group) this.drop(age);
    for (let k = 0; k <= PREFETCH && this.loading < 2; k++) {
      for (const age of k === 0 ? [young, young + 1] : [this.direction < 0 ? young - k : young + 1 + k]) {
        if (age < 0 || age > OLDEST_BOUNDARY_MA || this.entries.has(age)) continue;
        this.entries.set(age, { group: null, geoms: [] });
        this.loading++;
        const url = new URL(`${this.dataBase}/globe/motion/boundaries.bin`, location.href).href;
        this.worker.postMessage({ age, url, radius: RADIUS } satisfies BoundaryRequest);
      }
    }
  }

  private receive(r: BoundaryResponse) {
    this.loading--;
    const e = this.entries.get(r.age);
    if (e && r.segments) {
      e.group = new THREE.Group();
      for (const k of BOUNDARY_KINDS) {
        if (!r.segments[k].at.length) continue;
        const g = new LineSegmentsGeometry();
        // three works them out for thousands of points at once, and only the order of drawing asks for them, which is fixed
        g.boundingSphere = new THREE.Sphere();
        g.computeBoundingBox = g.computeBoundingSphere = () => {};
        g.setPositions(r.segments[k].at);
        const drift = new THREE.InstancedInterleavedBuffer(r.segments[k].drift, 6, 1);
        g.setAttribute('driftStart', new THREE.InterleavedBufferAttribute(drift, 3, 0));
        g.setAttribute('driftEnd', new THREE.InterleavedBufferAttribute(drift, 3, 3));
        e.geoms.push(g);
        const line = new LineSegments2(g, this.materials[r.age & 1][k]);
        line.frustumCulled = false;
        line.renderOrder = 3;
        e.group.add(line);
      }
      this.group.add(e.group);
    } else if (r.error) {
      console.warn(`[globe] plate boundaries ${r.age} Ma unavailable: ${r.error}`);
      this.entries.delete(r.age);
      this.retryTimer ||= window.setTimeout(() => this.retryNow(), RETRY_MS);
    }
    this.pump();
    this.show();
    this.onChanged();
  }

  private drop(age: number) {
    const e = this.entries.get(age);
    if (e?.group) this.group.remove(e.group);
    for (const g of e?.geoms ?? []) g.dispose();
    this.entries.delete(age);
  }
}
