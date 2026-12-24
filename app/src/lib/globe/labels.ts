/**
 * Words on the globe, as HTML over the canvas: the marker's name, the equator, the labelled parallels
 * of the latitude toy and the handle that drags the marker. Real text stays sharp, uses the page's
 * fonts and can be read by a screen reader; only `transform` changes while the globe moves.
 */
import * as THREE from 'three';
import { lonLatToVec3 } from './geo';

/** A dark edge drawn under the letters. Not a blurred shadow: that costs the first frame it appears in about 150 ms. */
const EDGE = '-webkit-text-stroke:4px rgba(14,17,24,.72);paint-order:stroke fill;stroke-linejoin:round';

export class Labels {
  readonly root = document.createElement('div');
  readonly handle = document.createElement('div');
  private readonly items = new Set<{ el: HTMLElement; at: THREE.Vector3; dx: number; dy: number }>();
  private readonly v = new THREE.Vector3();
  private w = 1;
  private h = 1;

  constructor() {
    this.root.style.cssText = 'position:absolute;inset:0;overflow:hidden;pointer-events:none';
    this.handle.style.cssText = 'position:absolute;left:0;top:0;width:52px;height:52px;margin:-26px 0 0 -26px;border-radius:50%;'
      + 'cursor:ns-resize;pointer-events:auto;touch-action:none;display:none';
    this.root.append(this.handle);
  }

  /** `dx`, `dy`: pixels from the point to the middle of the left edge of the text. */
  add(text: string, dx: number, dy: number, color: string, size = 13) {
    const el = document.createElement('span');
    el.textContent = text;
    el.style.cssText = `position:absolute;left:0;top:0;white-space:nowrap;font:600 ${size}px/16px var(--font-sans,system-ui,sans-serif);`
      + `color:${color};${EDGE};transition:opacity .2s`;
    this.root.append(el);
    const item = { el, at: new THREE.Vector3(), dx, dy };
    this.items.add(item);
    return item;
  }

  remove(item: { el: HTMLElement }) {
    item.el.remove();
    this.items.delete(item as never);
  }

  resize(w: number, h: number) { this.w = w; this.h = h; }

  /** Screen position of a point on the globe, in CSS pixels; null behind the limb. */
  project(p: THREE.Vector3, camera: THREE.PerspectiveCamera, limit = 1.02): { x: number; y: number } | null {
    if (p.dot(camera.position) < limit) return null;
    this.v.copy(p).project(camera);
    return { x: ((this.v.x + 1) / 2) * this.w, y: ((1 - this.v.y) / 2) * this.h };
  }

  frame(camera: THREE.PerspectiveCamera, handleAt: THREE.Vector3 | null) {
    for (const i of this.items) {
      const s = this.project(i.at, camera, 1.12);
      i.el.style.opacity = s ? '1' : '0';
      if (s) i.el.style.transform = `translate(${(s.x + i.dx).toFixed(1)}px,${(s.y + i.dy - 8).toFixed(1)}px)`;
    }
    const s = handleAt && this.project(handleAt, camera);
    this.handle.style.display = s ? 'block' : 'none';
    if (s) this.handle.style.transform = `translate(${s.x.toFixed(1)}px,${s.y.toFixed(1)}px)`;
  }

  static onParallel(latDeg: number, lonDeg: number, out: THREE.Vector3): THREE.Vector3 {
    return lonLatToVec3(lonDeg, latDeg, 1, out);
  }
}
