/**
 * The hollow in the lava (lib/hollow) on the stage: made in an idle moment before the story comes to it, over the
 * terrain, and given back when the reader is far away. Its still picture stands in
 * while a reader who jumped here waits for it, and when it cannot start.
 */
import type { Hollow } from '../hollow';
import { importWithReload } from './chunkReload';
import type { Frame } from './track';

export interface HollowSlot {
  frame(f: Frame['hollow']): void;
  /** Resolves when it can be shown, or its still picture. */
  warm(): Promise<void>;
  release(): void;
  resize(): void;
}

const LATE_FADE_MS = 500;
/** The still picture that goes with a frame: the bubble before and after the crystals. */
export const hollowStill = (f: Frame['hollow']) => ((f?.grow ?? 0) < 0.45 ? 'hollow-empty' : 'hollow');

export function createHollowSlot(el: HTMLElement, { light, reduced }: { light: boolean; reduced: boolean }): HollowSlot {
  let hollow: Hollow | null = null;
  let mounting: Promise<void> | null = null;
  let ready = false;
  let last: Frame['hollow'] = null;
  let easeUntil = 0;
  let lost = 0;
  /** the still picture that is shown instead, and its element */
  let picture = '';
  let stand: HTMLElement | null = null;

  function show() {
    // the live rock spreads by itself, the still picture fades in
    const alpha = !last ? 0 : ready && hollow ? Math.ceil(last.cover) : picture ? last.cover : 0;
    const ms = Math.max(0, easeUntil - performance.now());
    el.style.transition = reduced ? 'opacity 150ms' : ms ? `opacity ${Math.round(ms)}ms` : 'none';
    el.style.opacity = String(alpha);
    el.style.visibility = alpha || reduced ? '' : 'hidden';
    el.style.pointerEvents = last && last.cover > 0.5 ? 'auto' : 'none';
  }
  function paintStill() {
    if (picture === hollowStill(last)) return;
    picture = hollowStill(last);
    stand?.remove();
    stand = document.createElement('div');
    stand.style.cssText = 'position:absolute;inset:0;background:var(--ink)';
    stand.innerHTML = `<picture><source media="(max-width: 900px) and (orientation: portrait)" srcset="/posters/${picture}-phone.avif"><img src="/posters/${picture}-desktop.avif" alt="" style="width:100%;height:100%;object-fit:cover"></picture>`;
    el.append(stand);
  }
  /** The live hollow takes over from its picture. */
  function clearStill() {
    const old = stand;
    stand = null;
    picture = '';
    if (!old) return;
    old.style.transition = `opacity ${LATE_FADE_MS}ms`;
    old.style.opacity = '0';
    setTimeout(() => old.remove(), LATE_FADE_MS);
  }
  function still() {
    release();
    paintStill();
    mounting = Promise.resolve();
    ready = true;
    show();
  }
  async function mount() {
    if (last?.cover) { paintStill(); show(); }
    const { createHollow } = await importWithReload(() => import('@/lib/hollow'));
    const made = (hollow = createHollow({ light }));
    made.onContext((s) => {
      if (made !== hollow) return;
      // a new context instead of the lost one, once
      if (s !== 'lost') return;
      release();
      if (lost++ === 0) void warm(); else still();
    });
    // given back while it was being made: whatever stops it then is no fault
    await made.mount(el).catch((err) => { if (made === hollow) throw err; });
    if (made !== hollow) return;
    ready = true;
    if (last) { hollow.frame(last); easeUntil = performance.now() + LATE_FADE_MS; }
    clearStill();
    show();
  }
  function warm() {
    return (mounting ??= mount().catch((err) => { console.error('[stage] the hollow did not start', err); still(); }));
  }
  function release() {
    hollow?.dispose();
    hollow = null;
    mounting = null;
    ready = false;
    picture = '';
    stand = null;
    el.replaceChildren();
  }

  show();
  return {
    frame(f) {
      if (!f && !last) return;
      last = f;
      if (f) { void warm(); if (f.cover) hollow?.frame(f); if (picture || (f.cover && !ready)) paintStill(); }
      show();
    },
    warm,
    release,
    resize() { hollow?.resize(); },
  };
}
