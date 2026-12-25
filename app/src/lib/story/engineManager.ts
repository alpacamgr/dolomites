/**
 * The two engines on the stage, one slot each, the terrain above the globe.
 *
 *  - Engines load by dynamic import, so neither three.js nor MapLibre is in the first bundle, and are
 *    mounted when a chapter needs them or when the controller asks for it in an idle moment (`warm`).
 *  - A flight between the views is a cross-fade: the story says how opaque the terrain is, the globe lies opaque under
 *    it, so the brightness never dips. An engine works only while something of it can be seen.
 *  - An engine that is late does not leave a hole: the other one stays, where it is, until the picture is there.
 *    After a jump behind ink there is nothing to stay for (`cut`).
 *  - The first picture of the page fades in over the poster, so it waits until its tiles are there.
 *  - There is no stand-in engine: a failed start or a lost context is reported through `onHealth`, and the
 *    stage shows the chapter's still picture instead. Health and status are kept per engine, and the page hears
 *    those of the engine in view.
 */
import type { EngineStatus, SceneEngine, SceneState } from '../scene-api';
import { importWithReload } from './chunkReload';
import type { TerrainEngine } from '../terrain';
import type { CardArea } from '../terrain/labels';
import type { Frame } from './track';

export type EngineKind = SceneEngine['kind'];
export type Health = 'ok' | 'lost' | 'failed';

/** for a picture that comes late, and for the changes of the calm version of the page */
const LATE_FADE_MS = 500;
const FADE_REDUCED_MS = 150;
const FIRST_FADE_MS = 900;
/** an engine that is out of sight rests after this long, so that turning round costs nothing */
const REST_MS = 400;
/** the first picture is shown after this long even if a tile is still missing */
const FIRST_WAIT_MS = 6000;
/** a picture that another engine stands in for is shown after this long: coarse is better than the wrong place */
const STAND_IN_MS = 300;
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

interface Slot {
  el: HTMLElement;
  engine: SceneEngine | null;
  mounting: Promise<SceneEngine> | null;
  /** the state asked for last */
  state: SceneState | null;
  /** it has a picture to show */
  ready: boolean;
  shown: boolean;
  offs: (() => void)[];
  pauseTimer: number;
  health: Health;
  status: EngineStatus | null;
}

export interface EngineManager {
  /** Give the engine of `state.view` this state. Resolves when it has everything it needs for it. */
  apply(state: SceneState): Promise<void>;
  /** Cameras, time, light and the share of both pictures in this animation frame. `covered`: a close scene hides them all. */
  frame(f: Pick<Frame, 'cameras' | 'stops' | 'time' | 'strengths' | 'sea' | 'night' | 'flood' | 'alpha' | 'view'>, covered: boolean): void;
  /** Where a card lies, for the names. */
  card(at: CardArea | null): void;
  /** The next frame is a jump: what is on screen does not stand in for a picture that is late. */
  cut(): void;
  /** Mount an engine without showing it. */
  warm(kind: EngineKind): Promise<unknown>;
  preload(state: SceneState): void;
  /** Resolves when the terrain has drawn everything of the story once. */
  rehearsal(): Promise<void> | undefined;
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
  /** `busy`: nothing long may be done now */
  options: { reduceMotion: boolean; busy: () => boolean; engineOptions: Record<string, unknown> },
): EngineManager {
  const { reduceMotion, busy } = options;
  const slots = Object.fromEntries((['globe', 'terrain'] as const).map((k) =>
    [k, { el: els[k], engine: null, mounting: null, state: null, ready: false, shown: false, offs: [], pauseTimer: 0, health: 'ok', status: null }])) as unknown as Record<EngineKind, Slot>;
  let active: EngineKind | null = null;
  /** opacity of the terrain that the story asks for */
  let alpha = 1;
  /** nothing but the poster has been on screen */
  let first = true;
  let standIn = false;
  let jumped = true;
  /** what the engines were given last behind a scene that covers them */
  let behind = '';
  let strengths: Frame['strengths'] = {};
  let sea: Frame['sea'] | null = null;
  function setStrengths() {
    if (sea) slots.terrain.engine?.setSea?.(sea);
    for (const [id, v] of Object.entries(strengths)) slots.terrain.engine?.setLayerProgress?.(id, v);
  }
  /** until then changes of opacity are eased by CSS and do not follow the scroll */
  let easeUntil = 0;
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

  /** Bring both slots to what can be shown now. */
  function show() {
    const [g, t] = [slots.globe, slots.terrain];
    const over = !t.ready ? 0 : alpha === 0 ? (g.ready || !standIn ? 0 : 1) : g.ready ? alpha : 1;
    const under = g.ready && (alpha < 1 || (!t.ready && standIn)) ? 1 : 0;
    const ms = Math.max(0, easeUntil - performance.now());
    t.el.style.transition = ms ? `opacity ${Math.round(ms)}ms` : 'none';
    // the globe lies under the terrain: it comes at once and leaves when it is covered
    g.el.style.transition = !ms ? 'none' : under && !t.shown ? `opacity ${Math.round(ms)}ms` : `opacity 0s ${under ? 0 : Math.round(ms)}ms`;
    t.el.style.opacity = String(over);
    g.el.style.opacity = String(under);
    t.el.style.pointerEvents = alpha > 0.5 ? 'auto' : 'none';
    g.el.style.pointerEvents = alpha > 0.5 ? 'none' : 'auto';
    for (const [slot, visible] of [[g, under > 0], [t, over > 0]] as const) {
      if (visible === slot.shown) continue;
      slot.shown = visible;
      window.clearTimeout(slot.pauseTimer);
      if (visible) slot.engine?.resume();
      else slot.pauseTimer = window.setTimeout(() => slot.engine?.pause(), ms + REST_MS);
    }
  }
  function ease(ms: number) { easeUntil = performance.now() + ms; }

  function mount(kind: EngineKind): Promise<SceneEngine> {
    const slot = slots[kind];
    slot.mounting ??= (async () => {
      const host = document.createElement('div');
      host.className = 'engine';
      slot.el.append(host);
      while (busy()) await wait(50);
      const engine = await createEngine(kind, { dataBase: '/data', reduceMotion, busy, ...options.engineOptions });
      await engine.mount(host);
      slot.engine = engine;
      setHealth(kind, 'ok');
      slot.offs = [
        engine.onStatus((s) => { slot.status = s; if (kind === active) sendStatus(); }),
        engine.onContext?.((s) => setHealth(kind, s === 'restored' ? 'ok' : s)) ?? (() => {}),
      ];
      if (!slot.shown) engine.pause();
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
    slot.ready = slot.shown = false;
    slot.el.replaceChildren();
    show();
  }

  async function apply(state: SceneState): Promise<void> {
    const kind = state.view;
    const slot = slots[kind];
    slot.state = state;
    active ??= kind;
    let engine: SceneEngine;
    try {
      engine = slot.engine ?? (await mount(kind));
    } catch (err) {
      console.error(`[stage] the ${kind} engine did not start`, err);
      setHealth(kind, 'failed');
      return;
    }
    if (slot.state !== state) return; // the reader moved on while it was loading
    if (kind === 'terrain') setStrengths();
    const settled = engine.setState(state);
    if (!slot.ready) {
      if (first || standIn) await Promise.race([settled, wait(first ? FIRST_WAIT_MS : STAND_IN_MS)]);
      if (slot.engine !== engine) return;
      slot.ready = true;
      ease(reduceMotion ? FADE_REDUCED_MS : first ? FIRST_FADE_MS : LATE_FADE_MS);
      first = false;
      show();
    }
    await settled;
  }

  return {
    apply,
    frame({ cameras, stops, time, strengths: light, sea: water, night, flood, alpha: next, view }, covered) {
      if (view !== active) {
        active = view;
        sendHealth();
        sendStatus();
      }
      if (next !== alpha) {
        if (reduceMotion) ease(FADE_REDUCED_MS);
        alpha = next;
        standIn = !jumped;
        show();
      }
      jumped = false;
      // behind a close scene nothing moves, and nothing is drawn: only the other picture is put there, once
      const hidden = covered ? JSON.stringify(stops) : '';
      if (hidden && hidden === behind) return;
      behind = hidden;
      strengths = light;
      sea = water;
      setStrengths();
      slots.globe.engine?.setLayerProgress?.('night', night);
      slots.globe.engine?.setLayerProgress?.('flood', flood);
      for (const kind of ['globe', 'terrain'] as const) {
        const engine = slots[kind].engine;
        const camera = cameras[kind];
        if (!engine || !camera) continue;
        engine.setCamera(camera, 0);
        if (kind === view) engine.setTime(time.unit, time.value);
      }
    },
    card(at) { (slots.terrain.engine as TerrainEngine | null)?.setCard(at); },
    cut() { jumped = true; },
    warm: (kind) => mount(kind).catch(() => {}),
    preload(state) { slots[state.view].engine?.preload(state).catch(() => {}); },
    rehearsal: () => (slots.terrain.engine as TerrainEngine | null)?.rehearsal,
    async restart() {
      const state = active && slots[active].state;
      if (!state) return;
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
      unmount('globe');
      unmount('terrain');
    },
  };
}
