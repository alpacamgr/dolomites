/**
 * The 5 Myr maps on the GPU, one RGBA texture each (slices.worker.ts), and a small version of all of them in one
 * texture array. The small ones are loaded once, nearest first, and stay: a reader who scrolls faster than
 * the full maps come sees the right ground, only softer. Of the full maps only those around the reader are kept.
 * Files are fetched and decoded in a worker; one piece of a texture is uploaded per frame.
 */
import * as THREE from 'three';
import type { MapRequest, MapResponse } from './slices.worker';

export interface MotionIndex {
  ages_ma: number[];
  size: [number, number];
  relief_pattern: string;
  overview: { pattern: string; size: [number, number]; ages_per_file: number };
  flow: { path: string; size: [number, number]; unit: number };
  phi_eps: number;
  rotations: string;
  ice: string;
  plate_ids: number[];
  /** finer maps of today inside one another; west, south, east, north in degrees */
  alps: { pattern: string; boxes: [number, number, number, number][] };
  dolomites: { lat: number; lon: number; plate_id: number };
  elevation_code: { sea_top: number; coast: number; land_low: number; deepest_m: number; highest_m: number };
}

interface Item {
  /** a full map: its age; a file of small maps: -1 - its number; a map of the Alps: ALPS + its number */
  key: number;
  state: 'loading' | 'decoded' | 'ready' | 'error';
  texture: THREE.DataTexture | null;
  /** 0 = the coarser map is drawn, 1 = this one */
  sharp: number;
  bytes: number;
  attempts: number;
  retryAt: number;
  job: number;
}
export type Slice = Item & { texture: THREE.DataTexture };

const ALPS = 1000;
const MAX_ACTIVE = 3;
/** A full map is 8 MB: too much for one frame of a phone. */
const PIECES = 4;
/** pause after the first, the second and every further failure of a file: it is never given up */
const RETRY_MS = [700, 1400, 10_000];

const isFull = (s: Item) => s.key >= 0 && s.key < ALPS;

export class SliceStore {
  private readonly items = new Map<number, Item>();
  private wanted: number[] = [];
  private shown: number[] = [];
  private alps = false;
  private readonly queue: Array<{ item: Item; data: Uint8Array; width: number; height: number; pieces: number }> = [];
  private readonly jobs = new Map<number, Item>();
  private readonly worker = new Worker(new URL('./slices.worker.ts', import.meta.url), { type: 'module' });
  /** all maps, small: layer = position in ages_ma */
  readonly overview: THREE.DataArrayTexture;
  private readonly small: number[];
  private jobId = 0;
  private retryTimer = 0;
  uploads = 0;
  maxUploadMs = 0;

  constructor(
    private readonly dataBase: string,
    private readonly index: MotionIndex,
    private readonly anisotropy: number,
    private readonly alpsSize: 'desktop' | 'phone',
    /** a decoded map waits for its upload: draw a frame */
    private readonly onDecoded: () => void,
    /** a map became usable */
    private readonly onSettled: () => void,
  ) {
    const { size: [w, h], ages_per_file } = index.overview;
    this.overview = new THREE.DataArrayTexture(null, w, h, index.ages_ma.length);
    this.overview.wrapS = THREE.RepeatWrapping;
    this.overview.minFilter = this.overview.magFilter = THREE.LinearFilter;
    this.overview.source.dataReady = false; // only the memory; the layers follow in uploadOne()
    this.overview.needsUpdate = true;
    this.small = Array.from({ length: Math.ceil(index.ages_ma.length / ages_per_file) }, (_, n) => -1 - n);
    this.worker.onmessage = (e: MessageEvent<MapResponse>) => this.receive(e.data);
  }

  /** The full map of an age, if it is here. */
  get(age: number): Slice | null {
    const s = this.items.get(age);
    return s?.state === 'ready' ? (s as Slice) : null;
  }

  /** Finer map number n of the Alps today, if it is here. */
  getAlps(n: number): Slice | null { return this.get(ALPS + n); }

  /** Load the finer maps of the Alps, or give them back. */
  setAlps(on: boolean): void {
    if (on === this.alps) return;
    this.alps = on;
    if (!on) for (const s of [...this.items.values()]) if (s.key >= ALPS) this.drop(s);
    this.pump();
  }

  /** The small map of an age is here. */
  hasSmall(age: number): boolean {
    return this.items.get(this.fileOf(age))?.state === 'ready';
  }

  pendingUploads(): number { return this.queue.length; }

  textureBytes(): number {
    let n = 0;
    for (const s of this.items.values()) if (s.state === 'ready') n += s.bytes;
    return n;
  }

  /** Full maps the engine wants, most important first. The others go, and so do their downloads and retries. */
  setWanted(ages: number[]): void {
    this.wanted = ages;
    this.evict();
    this.pump();
  }

  /** The maps on screen are never evicted. */
  setShown(ages: number[]): void {
    this.shown = ages;
  }

  /** The network is back: do not wait for the next retry. */
  retryNow(): void {
    for (const s of this.items.values()) if (s.state === 'error') s.retryAt = 0;
    this.retryLater();
  }

  uploadOne(renderer: THREE.WebGLRenderer): void {
    const next = this.queue[0];
    if (!next) return;
    const { item, data, width, height } = next;
    const t0 = performance.now();
    if (item.key >= 0) {
      const tex = item.texture ??= new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.UnsignedByteType,
        THREE.UVMapping, isFull(item) ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping, THREE.ClampToEdgeWrapping, THREE.LinearFilter, THREE.LinearMipmapLinearFilter, this.anisotropy);
      if (!next.pieces) {
        // the memory for all of it
        tex.generateMipmaps = tex.needsUpdate = true;
        tex.source.dataReady = false;
        renderer.initTexture(tex);
      }
      const from = Math.round((next.pieces / PIECES) * height);
      const to = Math.round((++next.pieces / PIECES) * height);
      const last = to === height;
      tex.generateMipmaps = last;
      const strip = new THREE.DataTexture(data.subarray(from * width * 4, to * width * 4), width, to - from);
      renderer.copyTextureToTexture(strip, tex, null, new THREE.Vector2(0, from));
      if (!last) { this.maxUploadMs = Math.max(this.maxUploadMs, performance.now() - t0); return; }
      tex.image = { data: null, width, height } as unknown as typeof tex.image; // the GPU has it now
      // on screen already, but coarser: sharpen it in place instead of switching
      item.sharp = isFull(item) ? (this.shown.includes(item.key) && this.hasSmall(item.key) ? 0 : 1) : this.shown.includes(0) ? 0 : 1;
      item.bytes = Math.round((data.length * 4) / 3);
    } else {
      const { size: [w, h], ages_per_file } = this.index.overview;
      const first = (-1 - item.key) * ages_per_file;
      // not a DataArrayTexture: as a source, copyTextureToTexture (three 0.185) does not read its data
      const src = new THREE.Data3DTexture(data, w, h, data.length / (w * h * 4));
      renderer.copyTextureToTexture(src, this.overview, null, new THREE.Vector3(0, 0, first));
      src.dispose();
      item.bytes = data.length;
    }
    this.queue.shift();
    this.maxUploadMs = Math.max(this.maxUploadMs, performance.now() - t0);
    this.uploads++;
    item.state = 'ready';
    this.evict();
    this.onSettled();
  }

  /** Free the maps that are not on screen; with `all`, everything (lost context, dispose). The maps of the Alps stay
   *  with today's map: the way back up from the terrain starts there and must not sharpen under the reader's eyes. */
  release(all = false): void {
    if (all || !this.shown.includes(0)) this.setAlps(false);
    for (const s of [...this.items.values()]) if (all || (isFull(s) && !this.shown.includes(s.key))) this.drop(s);
    if (all) this.overview.dispose();
    this.retryLater();
  }

  dispose(): void {
    this.release(true);
    this.worker.terminate();
  }

  private fileOf(age: number): number {
    return -1 - Math.floor(this.index.ages_ma.indexOf(age) / this.index.overview.ages_per_file);
  }

  /** The two maps around the reader first, the Alps when they are near, then the small ones from near to far, then the full maps ahead. */
  private order(): number[] {
    const here = this.wanted.length ? this.fileOf(this.wanted[0]) : -1;
    const alps = this.alps ? this.index.alps.boxes.map((_, n) => ALPS + n) : [];
    return [...this.wanted.slice(0, 2), ...alps, ...[...this.small].sort((a, b) => Math.abs(a - here) - Math.abs(b - here)), ...this.wanted.slice(2)];
  }

  private pump(): void {
    const now = performance.now();
    for (const key of this.order()) {
      if (this.jobs.size >= MAX_ACTIVE) break;
      const s = this.items.get(key);
      if (s && (s.state !== 'error' || now < s.retryAt)) continue;
      const next: Item = s ?? {
        key, state: 'loading', texture: null, sharp: 1, bytes: 0, attempts: 0, retryAt: 0, job: 0,
      };
      next.state = 'loading';
      next.job = ++this.jobId;
      this.items.set(key, next);
      this.jobs.set(next.job, next);
      const path = key >= ALPS ? this.index.alps.pattern.replace('{size}', this.alpsSize).replace('{n}', String(key - ALPS))
        : key >= 0 ? this.index.relief_pattern.replace('{age}', String(key)) : this.index.overview.pattern.replace('{n}', String(-1 - key));
      this.worker.postMessage({
        id: next.job, url: new URL(`${this.dataBase}/${path}`, location.href).href, planes: key >= 0 ? 'below' : 'beside',
      } satisfies MapRequest);
    }
    this.retryLater();
  }

  /** One timer, for the file whose retry comes first. While all places are taken, the next answer calls pump(). */
  private retryLater(): void {
    clearTimeout(this.retryTimer);
    if (this.jobs.size >= MAX_ACTIVE) return;
    const next = Math.min(...[...this.items.values()].filter((s) => s.state === 'error').map((s) => s.retryAt));
    if (next < Infinity) this.retryTimer = window.setTimeout(() => this.pump(), Math.max(0, next - performance.now()) + 1);
  }

  private receive(r: MapResponse): void {
    const s = this.jobs.get(r.id);
    if (!s) return; // cancelled
    this.jobs.delete(r.id);
    if (r.ok) {
      s.state = 'decoded';
      this.queue.push({ item: s, data: r.data, width: r.width, height: r.height, pieces: 0 });
      this.onDecoded();
    } else {
      s.state = 'error';
      s.retryAt = performance.now() + RETRY_MS[Math.min(s.attempts++, RETRY_MS.length - 1)];
      if (s.attempts === RETRY_MS.length) console.warn(`[globe] map still unavailable: ${r.error}`);
    }
    this.pump();
  }

  /** Only what is wanted or on screen stays. */
  private evict(): void {
    for (const s of [...this.items.values()]) if (isFull(s) && !this.wanted.includes(s.key) && !this.shown.includes(s.key)) this.drop(s);
  }

  private drop(s: Item): void {
    if (s.state === 'loading') {
      this.worker.postMessage({ cancel: s.job });
      this.jobs.delete(s.job);
    }
    const q = this.queue.findIndex((x) => x.item === s);
    if (q >= 0) this.queue.splice(q, 1);
    s.texture?.dispose();
    this.items.delete(s.key);
  }
}
