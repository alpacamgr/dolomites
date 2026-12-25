/**
 * The animal of the Seceda, seen from close: alive in the sea between the reefs, as bones on the sea floor, under mud and
 * lava, and as the find of 1968. Three acts on one small WebGL context, each made of parts (part.ts).
 *
 *  - Illustrative. shared.ts and animal.ts say what is invented and what follows a source.
 *  - Drawn from the scroll position and a clock for the water. The clock runs while the reader moves and glides to rest
 *    within 3 s after that; then nothing is drawn any more. With reduced motion it stands still.
 *  - Made late, given back early, like lib/hollow. `warm(act)` makes textures and programs before the act is near.
 */
import * as THREE from 'three';
import type { ViewPadding } from '../scene-api';
import { createDying } from './dying';
import { createFind } from './find';
import { createGrave } from './grave';
import { createLava } from './lava';
import type { MakePart, Part, View } from './part';
import { createShared, rest, type Shared } from './shared';
import { createWater } from './water';

export type Act = 'dying' | 'sea' | 'find';

/** at: 0 to 1 through the act, from the scroll. cover: 0 to 1, how much of the picture behind is covered. */
export interface SwimmerFrame { act: Act; at: number; cover: number; padding: ViewPadding }

export interface Swimmer {
  mount(el: HTMLElement): Promise<void>;
  frame(f: SwimmerFrame): void;
  /** Resolves when the act can be drawn without a stop. */
  warm(act: Act): Promise<void>;
  resize(): void;
  onContext(cb: (s: 'lost' | 'restored') => void): void;
  dispose(): void;
}

/** The parts of each act and where they start. Two neighbours show the same picture where they meet. */
export const ACTS: Record<Act, [MakePart, number][]> = {
  dying: [[createDying, 0]],
  sea: [[createWater, 0], [createGrave, 0.42], [createLava, 0.722]],
  find: [[createFind, 0]],
};

const MAX_RATIO = 1.5;
/** seconds that the water still moves after the last input */
const GLIDE = 3;

export function createSwimmer({ light, reduced = false }: { light: boolean; reduced?: boolean }): Swimmer {
  let el: HTMLElement | null = null;
  let renderer: THREE.WebGLRenderer | null = null;
  let shared: Shared | null = null;
  /** a small unseen picture of the same kind as the canvas, for the first draw of every part */
  let small: THREE.WebGLRenderTarget | null = null;
  let last: SwimmerFrame | null = null;
  let disposed = false;
  let ratioCap = MAX_RATIO;
  let [width, height] = [1, 1];
  const parts = new Map<MakePart, Part>();
  const warming = new Map<Act, Promise<void>>();
  const warm = new Set<Act>();
  const contextListeners = new Set<(s: 'lost' | 'restored') => void>();

  // ------------------------------------------------------------ clock

  let clock = 0;
  let pace = 0;
  let left = 0;
  let now = 0;
  let ticking = 0;
  /** `frame` has drawn since the last tick: the tick draws only what nobody asked for */
  let drawn = false;
  function tick() {
    ticking = 0;
    if (!drawn) draw();
    drawn = false;
    if (left > 0) ticking = requestAnimationFrame(tick);
  }
  function advance() {
    const t = performance.now();
    const dt = Math.min(0.05, (t - now) / 1000);
    now = t;
    left = Math.max(0, left - dt);
    const goal = Math.min(1, left / (GLIDE / 2));
    pace = Math.min(goal, pace + (goal - pace) * Math.min(1, dt * 5));
    clock += dt * pace;
  }

  // ------------------------------------------------------------ picture

  const same = (a: SwimmerFrame, b: SwimmerFrame) => a.act === b.act && a.at === b.at && a.cover === b.cover
    && a.padding.left === b.padding.left && a.padding.right === b.padding.right && a.padding.top === b.padding.top && a.padding.bottom === b.padding.bottom;

  function partAt(act: Act, at: number): [Part | undefined, number] {
    const list = ACTS[act];
    let i = list.length - 1;
    while (i > 0 && at < list[i][1]) i--;
    const [from, to] = [list[i][1], list[i + 1]?.[1] ?? 1];
    return [parts.get(list[i][0]), THREE.MathUtils.clamp((at - from) / (to - from), 0, 1)];
  }
  function draw() {
    if (!renderer || !last?.cover || !warm.has(last.act) || renderer.getContext().isContextLost()) return;
    advance();
    const [part, t] = partAt(last.act, last.at);
    const view: View = { width, height, tall: height > width, padding: last.padding, cover: last.cover };
    renderer.domElement.style.opacity = String(last.act === 'find' ? 1 : last.cover);
    renderer.clear();
    part?.draw(t, clock, view);
  }
  function resize() {
    if (!renderer || !el || el.clientWidth < 1) return;
    [width, height] = [el.clientWidth, el.clientHeight];
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, ratioCap));
    renderer.setSize(width, height, false);
    draw();
  }

  /** One step down in sharpness when 40 frames in a row take too long. */
  let lastFrame = 0;
  const paces: number[] = [];
  function watchPace() {
    const t = performance.now();
    const dt = t - lastFrame;
    lastFrame = t;
    if (ratioCap === 1 || dt > 200 || paces.push(dt) < 40) return;
    const median = paces.sort((a, b) => a - b)[20];
    paces.length = 0;
    if (median > 24) { ratioCap = 1; resize(); }
  }

  async function prepare(act: Act) {
    for (const [make] of ACTS[act]) {
      if (disposed) return;
      if (parts.has(make)) continue;
      const part = make({ gl: renderer!, light, shared: shared! });
      parts.set(make, part);
      await part.warm();
      // the driver finishes a program and moves textures at the first draw: do that small and unseen, in turns
      for (const t of [0, 0.25, 0.5, 0.75, 1]) {
        await rest(true);
        if (disposed) return;
        renderer!.setRenderTarget(small);
        renderer!.clear();
        part.draw(t, 0, { width: small!.width, height: small!.height, tall: false, padding: { top: 0, right: 0, bottom: 0, left: 0 }, cover: 1 });
        renderer!.setRenderTarget(null);
      }
    }
    warm.add(act);
    if (last?.act === act) draw();
  }

  return {
    async mount(container) {
      el = container;
      // the browser needs its time for a new context, three for its first questions to it, and both for the size: one after the other
      const canvas = document.createElement('canvas');
      const context = canvas.getContext('webgl2', { antialias: true, alpha: true, stencil: false, powerPreference: 'high-performance' });
      await rest(true);
      if (disposed) return context?.getExtension('WEBGL_lose_context')?.loseContext();
      renderer = new THREE.WebGLRenderer({ canvas, context: context ?? undefined });
      // asking the graphics card for errors makes it wait at each program
      renderer.debug.checkShaderErrors = import.meta.env.DEV;
      renderer.autoClear = false;
      renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
      renderer.setClearColor(0x000000, 0);
      canvas.style.cssText = 'display:block;width:100%;height:100%';
      canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); warm.clear(); contextListeners.forEach((cb) => cb('lost')); });
      canvas.addEventListener('webglcontextrestored', () => contextListeners.forEach((cb) => cb('restored')));
      el.append(canvas);
      small = new THREE.WebGLRenderTarget(64, 40, { samples: 4 });
      shared = createShared(renderer, light);
      await rest(true);
      resize();
    },
    frame(f) {
      if (last && same(last, f)) return;
      last = f;
      left = reduced ? 0 : GLIDE;
      watchPace();
      draw();
      drawn = true;
      ticking ||= requestAnimationFrame(tick);
    },
    warm(act) {
      if (!warming.has(act)) warming.set(act, prepare(act));
      return warming.get(act)!;
    },
    resize,
    onContext(cb) { contextListeners.add(cb); },
    dispose() {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(ticking);
      warm.clear();
      renderer?.domElement.remove();
      contextListeners.clear();
      // three asks a material for its program until that is compiled: free nothing before
      void (shared?.idle() ?? Promise.resolve()).then(() => {
        for (const p of parts.values()) p.dispose();
        small?.dispose();
        shared?.dispose();
        renderer?.dispose();
        renderer?.forceContextLoss();
        renderer = null;
      });
    },
  };
}
