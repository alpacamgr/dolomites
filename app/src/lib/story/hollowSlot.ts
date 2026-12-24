/**
 * The hollow in the lava (lib/hollow) on the stage: made before the story comes to it, over the terrain, and given back
 * when the reader is far away. Until it is there the terrain stays; only who jumped to a place where a still picture was
 * taken sees that. When the hollow cannot start, the still pictures stand in at the bubble.
 */
import type { Hollow } from '../hollow';
import { importWithReload } from './chunkReload';
import type { Frame } from './track';

export type RockState = 'wait' | 'live' | 'still';

export interface HollowSlot {
  /** `jump`: the reader came here at once, not along the way */
  frame(f: Frame['hollow'], jump: boolean): void;
  /** Resolves when it can be shown, or its still picture. */
  warm(): Promise<void>;
  release(): void;
  resize(): void;
}

const LATE_FADE_MS = 500;
/** Short, because a still picture and the live rock are never quite the same. */
const SWAP_MS = 200;
/** The still picture that goes with a frame: the bubble at its first card and at its last. */
export const hollowStill = (f: Frame['hollow']) => ((f?.grow ?? 0) < 0.45 ? 'hollow-empty' : 'hollow');
/** The crystals grow only while the camera is at the bubble: their growth tells how near a frame is to the two pictures. */
const atBubble = (grow: number) => grow > 0.25;
const asPictured = (grow: number) => (grow > 0.25 && grow < 0.42) || grow > 0.85;

export function createHollowSlot(el: HTMLElement, { light, reduced, onState }: { light: boolean; reduced: boolean; onState: (s: RockState) => void }): HollowSlot {
  let hollow: Hollow | null = null;
  let mounting: Promise<void> | null = null;
  /** counts the starts: one that was given back while its code was loading goes no further */
  let run = 0;
  let state: RockState = 'wait';
  let last: Frame['hollow'] = null;
  let jumped = false;
  let shown = -1;
  let lost = 0;
  /** the still picture that is shown instead, and its element */
  let picture = '';
  let stand: HTMLElement | null = null;

  function show(ms = 0) {
    // the live rock spreads by itself
    const alpha = state === 'live' ? Math.ceil(last?.cover ?? 0) : picture ? 1 : 0;
    el.style.pointerEvents = last && last.cover > 0.5 ? 'auto' : 'none';
    if (alpha === shown) return; // a fade under way runs to its end
    shown = alpha;
    if (reduced) ms = 150;
    el.style.transition = ms ? `opacity ${ms}ms, visibility 0s ${alpha ? 0 : ms}ms` : 'none';
    el.style.opacity = String(alpha);
    el.style.visibility = alpha ? '' : 'hidden';
  }
  function setState(next: RockState) {
    if (next !== state) onState((state = next));
  }

  /** The still picture that belongs here now, or none. */
  function paintStill() {
    const grow = last?.grow ?? 0;
    if (!asPictured(grow)) jumped = false;
    const next = (state === 'still' && atBubble(grow)) || (state === 'wait' && jumped) ? hollowStill(last) : '';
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
    // the live rock or the next picture lies under it; without them it goes with the whole slot
    const ms = next || state === 'live' ? SWAP_MS : LATE_FADE_MS;
    if (ms === SWAP_MS) { old.style.transition = `opacity ${ms}ms`; old.style.opacity = '0'; }
    setTimeout(() => old.remove(), ms);
  }

  function still() {
    release();
    mounting = Promise.resolve();
    setState('still');
    paintStill();
    show(LATE_FADE_MS);
  }
  async function mount(own: number) {
    const { createHollow } = await importWithReload(() => import('@/lib/hollow'));
    if (own !== run) return;
    const made = (hollow = createHollow({ light }));
    made.onContext((s) => {
      if (made !== hollow) return;
      // a new context instead of the lost one, once
      if (s !== 'lost') return;
      release();
      if (lost++ === 0) void warm(); else still();
    });
    await made.mount(el);
    if (own !== run) return;
    if (last) made.frame(last);
    setState('live');
    paintStill();
    show(LATE_FADE_MS);
  }
  function warm() {
    if (mounting) return mounting;
    const own = ++run;
    return (mounting = mount(own).catch((err) => {
      // given back while it was being made: whatever stops it then is no fault
      if (own !== run) return;
      console.error('[stage] the hollow did not start', err);
      still();
    }));
  }
  function release() {
    run++;
    hollow?.dispose();
    hollow = null;
    mounting = null;
    picture = '';
    stand = null;
    el.replaceChildren();
    setState('wait');
    show();
  }

  show();
  return {
    frame(f, jump) {
      if (!f && !last) return;
      last = f;
      jumped ||= jump;
      if (f) void warm();
      if (f?.cover) hollow?.frame(f);
      paintStill();
      show(state === 'live' ? 0 : LATE_FADE_MS);
    },
    warm,
    release,
    resize() { hollow?.resize(); },
  };
}
