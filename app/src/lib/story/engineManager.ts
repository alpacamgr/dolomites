/**
 * The two engines on the stage, one slot each.
 *
 *  - Engines load by dynamic import, so neither three.js nor MapLibre is in the first bundle, and are
 *    mounted when a chapter needs them or when the controller asks for it in an idle moment (`warm`).
 *  - A change of view fades through ink: the outgoing slot fades out first, the incoming one fades in once
 *    its engine is mounted and holds its camera. Both engines are never visible together. A slot the reader
 *    returns to while it is still fading comes back from its current opacity.
 *  - The first picture of the page fades in over the poster, so it waits until its tiles are there.
 *  - There is no stand-in engine: a failed start or a lost context is reported through `onHealth`, and the
 *    stage shows the chapter's still picture instead. Health and status are kept per engine, and the page hears
 *    those of the engine in view.
 */
import type { EngineStatus, GlobeCamera, SceneEngine, SceneState, TerrainCamera, TimeUnit } from '../scene-api';
import { importWithReload } from './chunkReload';

export type EngineKind = SceneEngine['kind'];
export type Health = 'ok' | 'lost' | 'failed';

const FADE_OUT_MS = 260;
const FADE_IN_MS = 380;
const FADE_REDUCED_MS = 150;
const FIRST_FADE_MS = 900;
/** the first picture is shown after this long even if a tile is still missing */
const FIRST_WAIT_MS = 6000;
const FADE_EASING = 'cubic-bezier(0.4, 0, 0.2, 1)';

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

interface Slot {
  el: HTMLElement;
  engine: SceneEngine | null;
  mounting: Promise<SceneEngine> | null;
  offs: (() => void)[];
  pauseTimer: number;
  health: Health;
  status: EngineStatus | null;
}

export interface EngineManager {
  /** Show this state. Resolves when the engine has everything it needs for it. */
  apply(state: SceneState, instant?: boolean): Promise<void>;
  /** Camera and time of this animation frame, for every view that is mounted. */
  frame(cameras: { globe?: GlobeCamera; terrain?: TerrainCamera }, time: { unit: TimeUnit; value: number }): void;
  /** Mount an engine without showing it. */
  warm(kind: EngineKind): Promise<unknown>;
  preload(state: SceneState): void;
  /** Give back all memory of an engine that is not on screen. */
  release(kind: EngineKind): void;
  /** Start again after a lost context or a failed start. */
  restart(): Promise<void>;
  isMounted(kind: EngineKind): boolean;
  /** Called with the engine each time one is mounted, and with null when it is gone. */
  onEngine(kind: EngineKind, cb: (engine: SceneEngine | null) => void): void;
  onStatus(cb: (status: EngineStatus) => void): void;
  onHealth(cb: (health: Health) => void): void;
  resize(): void;
  destroy(): void;
}

async function createEngine(kind: EngineKind, options: Record<string, unknown>): Promise<SceneEngine> {
  // a chunk that is missing after a deploy reloads the page once
  if (kind === 'globe') return (await importWithReload(() => import('@/lib/globe'))).createGlobeEngine(options);
  return (await importWithReload(() => import('@/lib/terrain'))).createTerrainEngine(options);
}

export function createEngineManager(
  els: Record<EngineKind, HTMLElement>,
  options: { reduceMotion: boolean; engineOptions: Record<string, unknown> },
): EngineManager {
  const { reduceMotion } = options;
  const slots = Object.fromEntries((['globe', 'terrain'] as const).map((k) =>
    [k, { el: els[k], engine: null, mounting: null, offs: [], pauseTimer: 0, health: 'ok', status: null }])) as unknown as Record<EngineKind, Slot>;
  let active: EngineKind | null = null;
  let current: SceneState | null = null;
  /** nothing but the poster has been on screen */
  let first = true;
  let fadedOutAt = 0;
  let revealTimer = 0;
  const engineCbs: Record<EngineKind, ((e: SceneEngine | null) => void)[]> = { globe: [], terrain: [] };
  const statusCbs: ((s: EngineStatus) => void)[] = [];
  const healthCbs: ((h: Health) => void)[] = [];
  /** Tell the page about the engine in view. */
  function sendHealth() { if (active) for (const cb of healthCbs) cb(slots[active].health); }
  function sendStatus() { const s = active && slots[active].status; if (s) for (const cb of statusCbs) cb(s); }
  function setHealth(kind: EngineKind, health: Health) {
    slots[kind].health = health;
    if (kind === active) sendHealth();
  }

  function fade(kind: EngineKind, opacity: 0 | 1, ms: number) {
    const { style } = slots[kind].el;
    style.transition = `opacity ${ms}ms ${FADE_EASING}`;
    style.opacity = String(opacity);
    style.pointerEvents = opacity ? 'auto' : 'none';
  }

  function mount(kind: EngineKind): Promise<SceneEngine> {
    const slot = slots[kind];
    slot.mounting ??= (async () => {
      const host = document.createElement('div');
      host.className = 'engine';
      slot.el.append(host);
      const engine = await createEngine(kind, { dataBase: '/data', reduceMotion, ...options.engineOptions });
      await engine.mount(host);
      slot.engine = engine;
      setHealth(kind, 'ok');
      slot.offs = [
        engine.onStatus((s) => { slot.status = s; if (kind === active) sendStatus(); }),
        engine.onContext?.((s) => setHealth(kind, s === 'restored' ? 'ok' : s)) ?? (() => {}),
      ];
      if (active !== kind) engine.pause();
      engineCbs[kind].forEach((cb) => cb(engine));
      return engine;
    })().catch((err) => {
      unmount(kind); // so that the next call starts again
      throw err;
    });
    return slot.mounting;
  }

  function unmount(kind: EngineKind) {
    const slot = slots[kind];
    window.clearTimeout(slot.pauseTimer);
    slot.offs.forEach((off) => off());
    slot.offs = [];
    if (slot.engine) engineCbs[kind].forEach((cb) => cb(null));
    slot.engine?.dispose();
    slot.engine = null;
    slot.mounting = null;
    slot.health = 'ok';
    slot.status = null;
    slot.el.replaceChildren();
  }

  /** The outgoing view leaves at once, however long the incoming one takes to start. */
  function leave(prev: EngineKind, instant: boolean) {
    const ms = instant || reduceMotion ? 0 : FADE_OUT_MS;
    first = false;
    fade(prev, 0, ms);
    fadedOutAt = performance.now() + ms;
    window.clearTimeout(slots[prev].pauseTimer);
    slots[prev].pauseTimer = window.setTimeout(() => { if (active !== prev) slots[prev].engine?.pause(); }, ms + 40);
  }

  function reveal(kind: EngineKind, instant: boolean) {
    window.clearTimeout(revealTimer);
    const shown = Number(getComputedStyle(slots[kind].el).opacity);
    const ms = instant ? 0 : reduceMotion ? FADE_REDUCED_MS : first ? FIRST_FADE_MS : FADE_IN_MS;
    const run = () => { if (active === kind) fade(kind, 1, ms * (1 - shown)); };
    const delay = instant || shown > 0 ? 0 : fadedOutAt - performance.now();
    if (delay > 0) revealTimer = window.setTimeout(run, delay);
    else run();
    first = false;
  }

  async function apply(state: SceneState, instant = false): Promise<void> {
    current = state;
    const kind = state.view;
    if (active !== kind) {
      if (active) leave(active, instant);
      active = kind;
      window.clearTimeout(slots[kind].pauseTimer);
      sendHealth();
      sendStatus();
    }
    let engine: SceneEngine;
    try {
      engine = slots[kind].engine ?? (await mount(kind));
    } catch (err) {
      console.error(`[stage] the ${kind} engine did not start`, err);
      setHealth(kind, 'failed');
      return;
    }
    if (current !== state) return; // the reader moved on while it was loading
    engine.resume();
    const settled = engine.setState(state);
    engine.setCamera(state.camera[kind]!, 0);
    if (first) await Promise.race([settled, wait(FIRST_WAIT_MS)]);
    if (active === kind) reveal(kind, instant);
    await settled;
  }

  return {
    apply,
    frame(cameras, time) {
      for (const kind of ['globe', 'terrain'] as const) {
        const engine = slots[kind].engine;
        const camera = cameras[kind];
        if (!engine || !camera) continue;
        engine.setCamera(camera, 0);
        if (kind === active) engine.setTime(time.unit, time.value);
      }
    },
    warm: (kind) => mount(kind).catch(() => {}),
    preload(state) { slots[state.view].engine?.preload(state).catch(() => {}); },
    release(kind) { if (kind !== active && slots[kind].engine) unmount(kind); },
    async restart() {
      if (!current) return;
      const state = current;
      unmount(state.view);
      sendHealth();
      await apply({ ...state });
    },
    isMounted: (kind) => slots[kind].mounting !== null,
    onEngine(kind, cb) { engineCbs[kind].push(cb); },
    onStatus(cb) { statusCbs.push(cb); },
    onHealth(cb) { healthCbs.push(cb); },
    resize() {
      slots.globe.engine?.resize();
      slots.terrain.engine?.resize();
    },
    destroy() {
      window.clearTimeout(revealTimer);
      unmount('globe');
      unmount('terrain');
    },
  };
}
