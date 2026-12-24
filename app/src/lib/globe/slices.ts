/**
 * The 5 Myr slices on the GPU: relief (elevation code and shading) plus the plate map of each slice.
 * Files are fetched and decoded in a worker, uploaded one texture per frame, and kept in a small LRU.
 */
import * as THREE from 'three';
import type { SliceRequest, SliceResponse } from './slices.worker';

export interface MotionIndex {
  ages_ma: number[];
  size: [number, number];
  relief_pattern: string;
  plates_pattern: string;
  rotations: string;
  ice: string;
  plate_ids: number[];
  dolomites: { lat: number; lon: number; plate_id: number };
  elevation_code: { sea_top: number; coast: number; land_low: number; deepest_m: number; highest_m: number };
}

export interface Slice {
  age: number;
  /** 'half': the relief is on the GPU, the plate map is not */
  state: 'loading' | 'decoded' | 'half' | 'ready' | 'error';
  relief: THREE.DataTexture | null;
  plates: THREE.DataTexture | null;
  bytes: number;
  lastUsed: number;
  attempts: number;
  retryAt: number;
  job: number;
}

const MAX_ACTIVE = 3;
/** pause after the first, the second and every further failure of a slice: it is never given up */
const RETRY_MS = [700, 1400, 10_000];

export class SliceStore {
  private readonly slices = new Map<number, Slice>();
  private wanted: number[] = [];
  private shown: number[] = [];
  private readonly queue: Slice[] = [];
  private readonly jobs = new Map<number, Slice>();
  private readonly worker = new Worker(new URL('./slices.worker.ts', import.meta.url), { type: 'module' });
  private jobId = 0;
  private clock = 0;
  private retryTimer = 0;
  uploads = 0;
  maxUploadMs = 0;

  constructor(
    private readonly dataBase: string,
    private readonly index: MotionIndex,
    private readonly capacity: number,
    private readonly anisotropy: number,
    /** a decoded slice waits for its upload: draw a frame */
    private readonly onDecoded: () => void,
    /** a slice became usable */
    private readonly onSettled: () => void,
  ) {
    this.worker.onmessage = (e: MessageEvent<SliceResponse>) => this.receive(e.data);
  }

  get(age: number): Slice | null {
    const s = this.slices.get(age);
    return s?.state === 'ready' ? s : null;
  }

  /** The nearest usable slice at or on one side of `ma`, null if there is none within `reach` Myr. */
  nearest(ma: number, side: 1 | -1, reach: number): Slice | null {
    let best: Slice | null = null;
    for (const s of this.slices.values()) {
      const d = (s.age - ma) * side;
      if (s.state === 'ready' && d >= 0 && d <= reach && (!best || d < (best.age - ma) * side)) best = s;
    }
    return best;
  }

  pendingUploads(): number { return this.queue.length; }

  textureBytes(): number {
    let n = 0;
    for (const s of this.slices.values()) if (s.state === 'ready') n += s.bytes;
    return n;
  }

  /** Slices the engine wants, most important first. Downloads and retries that dropped off the list stop. */
  setWanted(ages: number[]): void {
    this.wanted = ages;
    for (let i = ages.length - 1; i >= 0; i--) {
      const s = this.slices.get(ages[i]);
      if (s) s.lastUsed = ++this.clock;
    }
    for (const s of this.slices.values()) {
      if ((s.state === 'loading' || s.state === 'error') && !ages.includes(s.age)) this.drop(s);
    }
    this.pump();
    this.evict();
  }

  /** The slices on screen are never evicted. */
  setShown(ages: number[]): void {
    this.shown = ages;
  }

  /** The network is back: do not wait for the next retry. */
  retryNow(): void {
    for (const s of this.slices.values()) if (s.state === 'error') s.retryAt = 0;
    this.retryLater();
  }

  uploadOne(renderer: THREE.WebGLRenderer): void {
    const s = this.queue[0];
    if (!s) return;
    const t0 = performance.now();
    const tex = s.state === 'decoded' ? s.relief! : s.plates!;
    renderer.initTexture(tex);
    const { width, height } = tex.image;
    tex.image = { data: null, width, height } as unknown as typeof tex.image; // the GPU has it now
    this.maxUploadMs = Math.max(this.maxUploadMs, performance.now() - t0);
    if (s.state === 'decoded') { s.state = 'half'; return; }
    this.queue.shift();
    this.uploads++;
    s.state = 'ready';
    s.lastUsed = ++this.clock;
    this.evict();
    this.onSettled();
  }

  /** Free everything that is not on screen; with `all`, that too (lost context, dispose). */
  release(all = false): void {
    for (const s of [...this.slices.values()]) if (all || !this.shown.includes(s.age)) this.drop(s);
    this.retryLater();
  }

  dispose(): void {
    this.release(true);
    this.worker.terminate();
  }

  private pump(): void {
    const now = performance.now();
    for (const age of this.wanted) {
      if (this.jobs.size >= MAX_ACTIVE) break;
      const s = this.slices.get(age);
      if (s && (s.state !== 'error' || now < s.retryAt)) continue;
      const next: Slice = s ?? {
        age, state: 'loading', relief: null, plates: null, bytes: 0, lastUsed: ++this.clock, attempts: 0, retryAt: 0, job: 0,
      };
      next.state = 'loading';
      next.job = ++this.jobId;
      this.slices.set(age, next);
      this.jobs.set(next.job, next);
      const url = (p: string) => new URL(`${this.dataBase}/${p.replace('{age}', String(age))}`, location.href).href;
      const req: SliceRequest = { id: next.job, relief: url(this.index.relief_pattern), plates: url(this.index.plates_pattern) };
      this.worker.postMessage(req);
    }
    this.retryLater();
  }

  /** One timer, for the slice whose retry comes first. While all places are taken, the next answer calls pump(). */
  private retryLater(): void {
    clearTimeout(this.retryTimer);
    if (this.jobs.size >= MAX_ACTIVE) return;
    const next = Math.min(...[...this.slices.values()].filter((s) => s.state === 'error').map((s) => s.retryAt));
    if (next < Infinity) this.retryTimer = window.setTimeout(() => this.pump(), Math.max(0, next - performance.now()) + 1);
  }

  private receive(r: SliceResponse): void {
    const s = this.jobs.get(r.id);
    if (!s) return; // cancelled
    this.jobs.delete(r.id);
    if (r.ok) {
      s.relief = new THREE.DataTexture(r.relief, r.width, r.height, THREE.RGFormat, THREE.UnsignedByteType,
        THREE.UVMapping, THREE.RepeatWrapping, THREE.ClampToEdgeWrapping, THREE.LinearFilter, THREE.LinearMipmapLinearFilter, this.anisotropy);
      s.relief.generateMipmaps = true;
      const [w, h] = this.index.size;
      s.plates = new THREE.DataTexture(r.plates, w, h, THREE.RedFormat, THREE.UnsignedByteType);
      s.relief.needsUpdate = s.plates.needsUpdate = true;
      s.bytes = Math.round((r.relief.length * 4) / 3) + r.plates.length;
      s.state = 'decoded';
      this.queue.push(s);
      this.onDecoded();
    } else {
      s.state = 'error';
      s.retryAt = performance.now() + RETRY_MS[Math.min(s.attempts++, RETRY_MS.length - 1)];
      if (s.attempts === RETRY_MS.length) console.warn(`[globe] slice ${s.age} Ma still unavailable: ${r.error}`);
    }
    this.pump();
  }

  private evict(): void {
    const held = [...this.slices.values()].filter((s) => s.relief && !this.shown.includes(s.age)).sort((a, b) => a.lastUsed - b.lastUsed);
    let excess = held.length + this.shown.length - this.capacity;
    for (const s of held) {
      if (excess-- <= 0) return;
      this.drop(s);
    }
  }

  private drop(s: Slice): void {
    if (s.state === 'loading') {
      this.worker.postMessage({ cancel: s.job });
      this.jobs.delete(s.job);
    }
    const q = this.queue.indexOf(s);
    if (q >= 0) this.queue.splice(q, 1);
    s.relief?.dispose();
    s.plates?.dispose();
    this.slices.delete(s.age);
  }
}
