/**
 * Camera of the globe. The story places it (`place`, once per frame while the reader scrolls); the
 * reader can turn and zoom it on top of that: drag with the mouse, two fingers on touch, Ctrl/⌘ +
 * wheel. One finger and a plain wheel always scroll the page. What the reader added glides back to
 * the story's view as soon as the story moves on, so the two never fight.
 */
import type { PerspectiveCamera } from 'three';
import { DEG, lonLatToVec3 } from './geo';

/** `pitch` and `bearing` in degrees, as in MapLibre: they turn the camera around the point in the middle. */
export interface GlobeView { lat: number; lon: number; distance: number; pitch: number; bearing: number }

const INERTIA_MS = 240;  // velocity e-folding time after release
const RETURN_MS = 260;   // the reader's turn fades out with this time constant
const MAX_LAT = 85;

const wrapLon = (v: number) => ((((v + 180) % 360) + 360) % 360) - 180;
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

export class GlobeControls {
  /** what is drawn: story view plus the reader's own turn */
  readonly view: GlobeView = { lat: 20, lon: 10, distance: 2.6, pitch: 0, bearing: 0 };
  private readonly story: GlobeView = { ...this.view };
  /** the reader's turn: degrees, and the logarithm of the change in altitude */
  private readonly own = { lat: 0, lon: 0, zoom: 0 };
  private returning = false;
  private vLat = 0; // deg per ms
  private vLon = 0;
  private locked = false;
  private changed = true;
  private flight: { from: GlobeView; to: GlobeView; start: number; ms: number } | null = null;
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private grip = { x: 0, y: 0, d: 0 };
  private lastMove = 0;
  private readonly off: Array<() => void> = [];

  constructor(
    private readonly el: HTMLElement,
    private readonly onInput: () => void,
    private readonly fovDeg: number,
    /** limits for the reader's zoom; the story may go closer */
    readonly limits: { min: number; max: number },
  ) {
    const on = <K extends keyof HTMLElementEventMap>(type: K, fn: (e: HTMLElementEventMap[K]) => void, o?: AddEventListenerOptions) => {
      el.addEventListener(type, fn, o);
      this.off.push(() => el.removeEventListener(type, fn, o));
    };
    on('pointerdown', (e) => this.down(e));
    on('pointermove', (e) => this.move(e));
    on('pointerup', (e) => this.up(e));
    on('pointercancel', (e) => this.up(e));
    on('wheel', (e) => this.wheel(e), { passive: false });
    // two fingers belong to the globe: keep the browser from panning the page with them
    on('touchmove', (e) => { if (!this.locked && e.touches.length > 1 && e.cancelable) e.preventDefault(); }, { passive: false });
    this.setLocked(false);
  }

  setLocked(v: boolean) {
    this.locked = v;
    this.el.style.touchAction = v ? 'auto' : 'pan-x pan-y';
    this.el.style.cursor = v ? '' : 'grab';
    if (v) { this.vLat = this.vLon = 0; this.pointers.clear(); }
  }

  /** The story's view for this moment. */
  place(v: GlobeView) {
    this.flight = null;
    this.setStory(v);
  }

  fly(v: GlobeView, ms: number, now: number) {
    this.flight = { from: { ...this.story }, to: { ...v, lon: this.story.lon + wrapLon(v.lon - this.story.lon) }, start: now, ms };
  }

  private setStory(v: GlobeView) {
    const s = this.story;
    if (Math.abs(s.lat - v.lat) + Math.abs(wrapLon(s.lon - v.lon)) + Math.abs(s.distance - v.distance) + Math.abs(s.pitch - v.pitch) + Math.abs(s.bearing - v.bearing) < 1e-6) return;
    Object.assign(s, v);
    if (this.pointers.size === 0) { this.returning = true; this.vLat = this.vLon = 0; }
    this.changed = true;
  }

  /** Advance by dt. Returns true when the view changed. */
  step(dt: number, now: number): boolean {
    const o = this.own;
    if (this.flight) {
      const { from, to, start, ms } = this.flight;
      const t = clamp((now - start) / ms, 0, 1);
      const k = easeInOut(t);
      this.setStory({
        lat: from.lat + (to.lat - from.lat) * k,
        lon: from.lon + (to.lon - from.lon) * k,
        distance: 1 + (from.distance - 1) * ((to.distance - 1) / (from.distance - 1)) ** k,
        pitch: from.pitch + (to.pitch - from.pitch) * k,
        bearing: from.bearing + wrapLon(to.bearing - from.bearing) * k,
      });
      if (t >= 1) this.flight = null;
    }
    if (this.returning) {
      const k = Math.exp(-dt / RETURN_MS);
      o.lat *= k; o.lon *= k; o.zoom *= k;
      if (Math.abs(o.lat) + Math.abs(o.lon) < 0.01 && Math.abs(o.zoom) < 0.001) { o.lat = o.lon = o.zoom = 0; this.returning = false; }
      this.changed = true;
    } else if (this.pointers.size === 0 && (this.vLat || this.vLon)) {
      this.turn(this.vLat * dt, this.vLon * dt);
      const k = Math.exp(-dt / INERTIA_MS);
      this.vLat *= k; this.vLon *= k;
      if (Math.abs(this.vLat) + Math.abs(this.vLon) < 2e-4) this.vLat = this.vLon = 0;
    }
    if (!this.changed) return false;
    this.changed = false;
    const v = this.view;
    v.lat = clamp(this.story.lat + o.lat, -MAX_LAT, MAX_LAT);
    v.lon = wrapLon(this.story.lon + o.lon);
    v.distance = 1 + (this.story.distance - 1) * Math.exp(o.zoom);
    v.pitch = this.story.pitch;
    v.bearing = this.story.bearing;
    return true;
  }

  isAnimating(): boolean {
    return this.flight !== null || this.returning || this.vLat !== 0 || this.vLon !== 0;
  }

  writeCamera(camera: PerspectiveCamera) {
    const { lat, lon, distance, pitch, bearing } = this.view;
    const at = lonLatToVec3(lon, lat, 1, camera.position).clone();
    const [b, p] = [bearing * DEG, pitch * DEG];
    // the heading on the ground: north turned clockwise by the bearing
    const north = lonLatToVec3(lon, lat + 90, 1, at.clone());
    const east = north.clone().cross(at);
    const ahead = north.multiplyScalar(Math.cos(b)).addScaledVector(east, Math.sin(b));
    camera.position.copy(at).multiplyScalar(1 + (distance - 1) * Math.cos(p)).addScaledVector(ahead, -(distance - 1) * Math.sin(p));
    camera.up.copy(ahead).multiplyScalar(Math.cos(p)).addScaledVector(at, Math.sin(p));
    camera.lookAt(at);
  }

  dispose() {
    for (const f of this.off) f();
    this.off.length = 0;
    this.pointers.clear();
  }

  private turn(dLat: number, dLon: number) {
    const o = this.own;
    o.lat = clamp(this.story.lat + o.lat + dLat, -MAX_LAT, MAX_LAT) - this.story.lat;
    o.lon = wrapLon(o.lon + dLon);
    this.changed = true;
  }

  private zoomBy(d: number) {
    const s = this.story.distance;
    const { min, max } = this.limits;
    const alt = clamp(1 + (s - 1) * Math.exp(this.own.zoom + d), Math.min(min, s), Math.max(max, s)) - 1;
    this.own.zoom = Math.log(alt / (s - 1));
    this.changed = true;
  }

  private take() { this.flight = null; this.returning = false; }

  /** Middle of the pointers and, with two of them, their distance. */
  private measure() {
    const p = [...this.pointers.values()];
    this.grip = {
      x: p.reduce((s, q) => s + q.x, 0) / p.length,
      y: p.reduce((s, q) => s + q.y, 0) / p.length,
      d: p.length > 1 ? Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) : 0,
    };
  }

  private down(e: PointerEvent) {
    if (this.locked || (e.pointerType === 'mouse' && e.button !== 0)) return;
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    this.measure();
    if (e.pointerType === 'touch' && this.pointers.size < 2) return; // one finger belongs to the page
    this.take();
    this.el.setPointerCapture?.(e.pointerId);
    this.vLat = this.vLon = 0;
    this.lastMove = e.timeStamp;
    this.el.style.cursor = 'grabbing';
  }

  private move(e: PointerEvent) {
    const p = this.pointers.get(e.pointerId);
    if (this.locked || !p) return;
    p.x = e.clientX;
    p.y = e.clientY;
    const { x, y, d } = this.grip;
    this.measure();
    if (e.pointerType === 'touch' && this.pointers.size < 2) return;
    this.take();
    if (d > 0 && this.grip.d > 0) this.zoomBy(Math.log(d / this.grip.d));
    // the surface follows the pointer at the middle of the globe
    const k = (this.fovDeg / Math.max(1, this.el.clientHeight)) * Math.max(0.2, this.view.distance - 1);
    const dLon = (-(this.grip.x - x) * k) / Math.max(0.5, Math.cos((this.view.lat * Math.PI) / 180));
    const dLat = (this.grip.y - y) * k;
    this.turn(dLat, dLon);
    const dt = Math.max(1, e.timeStamp - this.lastMove);
    this.vLon = this.vLon * 0.5 + (dLon / dt) * 0.5;
    this.vLat = this.vLat * 0.5 + (dLat / dt) * 0.5;
    this.lastMove = e.timeStamp;
    this.onInput();
  }

  private up(e: PointerEvent) {
    if (!this.pointers.delete(e.pointerId)) return;
    if (this.pointers.size) { this.measure(); return; }
    this.el.style.cursor = this.locked ? '' : 'grab';
    if (e.timeStamp - this.lastMove > 60) this.vLat = this.vLon = 0; // a pause before release: no fling
    this.onInput();
  }

  private wheel(e: WheelEvent) {
    // a trackpad pinch reports ctrlKey too
    if (this.locked || !(e.ctrlKey || e.metaKey)) return;
    e.preventDefault();
    this.take();
    const delta = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY;
    this.zoomBy(clamp(delta, -120, 120) * 0.0025);
    this.onInput();
  }
}
