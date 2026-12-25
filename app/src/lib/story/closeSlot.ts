/**
 * The close scenes on the stage: the animal and its sea (lib/swimmer) and the hollow in the lava (lib/hollow). One slot
 * over globe and terrain, so that never more than one of them is on the graphics card. A scene is made before the story
 * comes to it (controller.ts), and gives its place to the other one only when nothing of it can be seen.
 *
 * Until the hollow is there the map stays; only who jumped to a place where a still picture was taken sees that. The
 * scenes of the swimmer have theirs wherever they would hide the map, which has nothing to show there. When a scene
 * cannot start, the still pictures stand in for it.
 */
import { importWithReload } from './chunkReload';
import type { SwimmerFrame } from '../swimmer';
import type { Frame } from './track';

export type RockState = 'wait' | 'live' | 'still';
export type CloseKind = 'hollow' | 'swimmer';
type Close = Pick<Frame, 'hollow' | 'swimmer'>;

export interface CloseSlot {
  /** `jump`: the reader came here at once, not along the way */
  frame(f: Close, jump: boolean): void;
  /** What the story needs next. Resolves when it can be shown, or its still picture. */
  warm(next: Next): Promise<void>;
  /** It was asked for and can be shown, or is being made. */
  has(next: Next): boolean;
  release(): void;
  resize(): void;
}
/** A scene, and for the swimmer the act. */
export type Next = { kind: 'hollow' } | { kind: 'swimmer'; act: NonNullable<Frame['swimmer']>['act'] };

interface Scene {
  frame(f: Close): void;
  /** Resolves when this act can be drawn without a stop. */
  warm(next: Next): Promise<void>;
  resize(): void;
  onContext(cb: (s: 'lost' | 'restored') => void): void;
  mount(el: HTMLElement): Promise<void>;
  dispose(): void;
}

const LATE_FADE_MS = 500;
/** Short, because a still picture and the live scene are never quite the same. */
const SWAP_MS = 200;

export const coverOf = ({ hollow, swimmer }: Close) => swimmer?.cover ?? hollow?.cover ?? 0;
/** What a frame needs, null outside the close scenes. */
export const needOf = ({ hollow, swimmer }: { hollow?: object | null; swimmer?: Pick<SwimmerFrame, 'act'> | null }): Next | null => (swimmer ? { kind: 'swimmer', act: swimmer.act } : hollow ? { kind: 'hollow' } : null);
const nameOf = (n: Next) => (n.kind === 'swimmer' ? n.act : n.kind);

/** The still picture that goes with a frame: the bubble at its first card and at its last, the sea in its four parts. */
export function closeStill({ hollow, swimmer }: Close): string {
  if (!swimmer) return (hollow?.grow ?? 0) < 0.45 ? 'hollow-empty' : 'hollow';
  return swimmer.act !== 'sea' ? swimmer.act : swimmer.at < 0.12 ? 'sea' : swimmer.at < 0.45 ? 'animal' : swimmer.at < 0.72 ? 'grave' : 'lava';
}
/** Where a still picture may be shown instead of the scene. The crystals grow only while the camera is at the bubble. */
const inPicture = (f: Close) => (f.swimmer ? f.swimmer.cover > 0.5 : (f.hollow?.grow ?? 0) > 0.25);
/** Where it is so near to the scene that one may stand in for the other: at the cards a jump leads to. */
function asPictured({ hollow, swimmer }: Close): boolean {
  if (swimmer) return swimmer.act === 'sea' ? swimmer.at < 0.12 : swimmer.act === 'find' && swimmer.at > 0.34 && swimmer.at < 0.43;
  const grow = hollow?.grow ?? 0;
  return (grow > 0.25 && grow < 0.42) || grow > 0.85;
}

export function createCloseSlot(el: HTMLElement, { light, reduced, onState }: { light: boolean; reduced: boolean; onState: (s: RockState) => void }): CloseSlot {
  let kind: CloseKind | null = null;
  let scene: Scene | null = null;
  let mounting: Promise<void> | null = null;
  /** the acts that can be drawn */
  let ready = new Map<string, Promise<void>>();
  const done = new Set<string>();
  /** counts the starts: one that was given back while its code was loading goes no further */
  let run = 0;
  /** these did not start or lost their context twice */
  const broken = new Set<CloseKind>();
  const lost = { hollow: 0, swimmer: 0 };
  /** asked for while the other scene was still to be seen */
  let waiting: Next | null = null;
  let state: RockState = 'wait';
  let last: Close = { hollow: null, swimmer: null };
  let jumped = false;
  let shown = -1;
  /** the still picture that is shown instead, and its element */
  let picture = '';
  let stand: HTMLElement | null = null;

  function show(ms = 0) {
    // the live scene spreads by itself
    const alpha = state === 'live' ? Math.ceil(coverOf(last)) : picture ? 1 : 0;
    el.style.pointerEvents = coverOf(last) > 0.5 ? 'auto' : 'none';
    if (alpha === shown) return; // a fade under way runs to its end
    shown = alpha;
    if (reduced) ms = 150;
    el.style.transition = ms ? `opacity ${ms}ms, visibility 0s ${alpha ? 0 : ms}ms` : 'none';
    el.style.opacity = String(alpha);
    el.style.visibility = alpha ? '' : 'hidden';
  }
  /** Of the scene that the frame needs. */
  function judge() {
    const need = needOf(last);
    const next = !need ? state : broken.has(need.kind) ? 'still' : need.kind === kind && done.has(nameOf(need)) ? 'live' : 'wait';
    if (next !== state) onState((state = next));
  }

  /** The still picture that belongs here now, or none. */
  function paintStill() {
    if (!asPictured(last)) jumped = false;
    const next = (state === 'still' && inPicture(last)) || (state === 'wait' && (jumped || last.swimmer?.cover === 1)) ? closeStill(last) : '';
    if (next === picture) return;
    picture = next;
    const old = stand;
    stand = null;
    if (next) {
      stand = document.createElement('div');
      stand.style.cssText = 'position:absolute;inset:0;background:var(--ink)';
      stand.innerHTML = `<picture><source media="(max-width: 900px) and (orientation: portrait)" srcset="/posters/${next}-phone.avif"><img src="/posters/${next}-desktop.avif" alt="" style="width:100%;height:100%;object-fit:cover;opacity:0;transition:opacity ${SWAP_MS}ms"></picture>`;
      const img = stand.querySelector('img')!;
      img.onload = () => { img.style.opacity = '1'; };
      if (old) old.before(stand); else el.append(stand);
    }
    if (!old) return;
    // the live scene or the next picture lies under it; without them it goes with the whole slot
    const ms = next || state === 'live' ? SWAP_MS : LATE_FADE_MS;
    if (ms === SWAP_MS) { old.style.transition = `opacity ${ms}ms`; old.style.opacity = '0'; }
    setTimeout(() => old.remove(), ms);
  }
  function update(ms = 0) {
    judge();
    paintStill();
    show(ms);
  }

  async function make(next: CloseKind): Promise<Scene> {
    if (next === 'hollow') {
      const hollow = (await importWithReload(() => import('@/lib/hollow'))).createHollow({ light });
      return { ...hollow, frame: (f) => { if (f.hollow?.cover) hollow.frame(f.hollow); }, warm: async () => {} };
    }
    const swimmer = (await importWithReload(() => import('@/lib/swimmer'))).createSwimmer({ light, reduced });
    return { ...swimmer, frame: (f) => { if (f.swimmer) swimmer.frame(f.swimmer); }, warm: (n) => (n.kind === 'swimmer' ? swimmer.warm(n.act) : Promise.resolve()) };
  }
  function fail(what: CloseKind) {
    release();
    broken.add(what);
    update(LATE_FADE_MS);
  }
  async function mount(what: CloseKind, own: number) {
    const made = await make(what);
    if (own !== run) return;
    scene = made;
    made.onContext((s) => {
      // a new context instead of the lost one, once
      if (made !== scene || s !== 'lost') return;
      if (lost[what]++) return fail(what);
      release();
      const need = needOf(last);
      if (need) void begin(need);
    });
    await made.mount(el);
  }

  function begin(next: Next): Promise<void> {
    if (broken.has(next.kind)) return Promise.resolve();
    if (kind !== next.kind) {
      if (kind && coverOf(last) && needOf(last)!.kind === kind) { waiting = next; return Promise.resolve(); }
      release();
      kind = next.kind;
      mounting = mount(kind, run);
    }
    const [own, name] = [run, nameOf(next)];
    if (!ready.has(name)) {
      ready.set(name, mounting!.then(() => (own === run ? scene!.warm(next) : undefined)).then(() => {
        if (own !== run) return;
        done.add(name);
        if (coverOf(last)) scene!.frame(last);
        update(LATE_FADE_MS);
      }).catch((err) => {
        // given back while it was being made: whatever stops it then is no fault
        if (own !== run) return;
        console.error(`[stage] the ${next.kind} did not start`, err);
        fail(next.kind);
      }));
    }
    return ready.get(name)!;
  }
  function release() {
    run++;
    scene?.dispose();
    scene = mounting = kind = waiting = null;
    ready = new Map();
    done.clear();
    picture = '';
    stand = null;
    el.replaceChildren();
    update();
  }

  // what did not start for want of a network may try again
  window.addEventListener('online', () => { broken.clear(); update(); });

  show();
  return {
    frame(f, jump) {
      const need = needOf(f);
      if (!need && !needOf(last)) return;
      last = f;
      jumped ||= jump;
      if (need) void begin(need);
      else if (waiting) { const next = waiting; waiting = null; void begin(next); }
      judge();
      if (state === 'live') scene?.frame(f);
      update(state === 'live' ? 0 : LATE_FADE_MS);
    },
    warm(next) { waiting = null; return begin(next); },
    has: (next) => broken.has(next.kind) || (kind === next.kind && ready.has(nameOf(next))) || (!!waiting && nameOf(waiting) === nameOf(next)),
    release,
    resize() { scene?.resize(); },
  };
}
