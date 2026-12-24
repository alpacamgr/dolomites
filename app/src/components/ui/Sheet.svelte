<!--
  The one sheet of the site (brief section 4.3): key, credits and rock details in the story, place card on the
  crystal page.

  Phone and portrait tablet: a bottom sheet with three heights. Peek 112 px, half 46svh, full 100svh - 56 px.
  It moves by `transform` only. Dragging starts on the 48 px bar only, so scrolling the content never moves it;
  the bar is also a button that steps the heights, and the up and down arrow keys work on it.
  The page behind stays usable at peek and half; at full it is inert.
  Desktop (from 901 px) and landscape phones: the same content as a 340 px panel at the right edge.

  The sheet moves itself to the end of <body>: the stage and the cards have their own stacking contexts.
-->
<script lang="ts" module>
  export type SheetHeight = 'closed' | 'peek' | 'half' | 'full';
  const ORDER: SheetHeight[] = ['closed', 'peek', 'half', 'full'];
  const NEXT: Record<SheetHeight, SheetHeight> = { closed: 'half', peek: 'half', half: 'full', full: 'peek' };
  const PANEL = '(min-width: 901px), (orientation: landscape) and (max-height: 500px)';
  const PEEK_PX = 112;
  const MOVE_MS = 220;
  const DRAG_START_PX = 6;
</script>

<script lang="ts">
  import { onMount, untrack, type Snippet } from 'svelte';

  let { height = $bindable('closed'), title, uiStrings, grabFocus = true, side = 'right', oncover, action, children }: {
    /** bind it: the sheet changes it on drag, step, close and Escape */
    height?: SheetHeight;
    title: string;
    uiStrings: Record<string, string>;
    /** move the keyboard focus into the sheet when it opens; false when a press on the map opens it */
    grabFocus?: boolean;
    /** landscape phones only: left covers a text column there and keeps the picture free */
    side?: 'left' | 'right';
    /** pixels the sheet covers, for the camera padding; at full it stays at the half value */
    oncover?: (cover: { right: number; bottom: number }) => void;
    /** one more button in the bar, before the close button */
    action?: Snippet;
    children: Snippet;
  } = $props();

  let root: HTMLDivElement;
  let sheet: HTMLElement;
  let body: HTMLElement;
  let panel = $state(false);
  /** visible pixels while a finger or mouse drags the bar */
  let dragged = $state<number | null>(null);
  /** height of the scroll area: grows at once, shrinks only after the sheet has moved */
  let room = $state<SheetHeight>('closed');
  let opener: HTMLElement | null = null;

  const open = $derived(height !== 'closed');
  const modal = $derived(open && !panel && height === 'full');

  /** visible pixels of each height, from the laid-out sheet, which is 100svh - 56 px tall */
  function pixels(): Record<SheetHeight, number> {
    const full = sheet.offsetHeight;
    const safe = parseFloat(getComputedStyle(body).paddingBottom) || 0;
    return { closed: 0, peek: PEEK_PX + safe, half: 0.46 * (full + 56), full };
  }

  function cover() {
    if (!open) oncover?.({ right: 0, bottom: 0 });
    else if (panel) oncover?.({ right: Math.round(window.innerWidth - sheet.offsetLeft), bottom: 0 });
    else oncover?.({ right: 0, bottom: Math.round(pixels()[height === 'full' ? 'half' : height]) });
  }

  onMount(() => {
    document.body.append(root);
    const mq = window.matchMedia(PANEL);
    const update = () => (panel = mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => {
      mq.removeEventListener('change', update);
      setPageInert(false);
      root.remove();
    };
  });

  function setPageInert(on: boolean) {
    for (const el of document.body.children) if (el !== root) (el as HTMLElement).inert = on;
  }

  // Before the DOM changes: a closed sheet is inert, so the focus has to leave it first.
  let wasOpen = false;
  $effect.pre(() => {
    if (open === wasOpen) return;
    wasOpen = open;
    if (open) opener = document.activeElement as HTMLElement | null;
    else if (sheet?.contains(document.activeElement)) {
      setPageInert(false);
      opener?.focus({ preventScroll: true });
    }
  });
  $effect(() => {
    if (open && untrack(() => grabFocus)) sheet.focus({ preventScroll: true });
  });
  // new content starts at its first line, and peek shows only that
  $effect(() => {
    if (!open || height === 'peek') body.scrollTop = 0;
  });
  $effect(() => setPageInert(modal));
  $effect(() => {
    void [height, panel];
    untrack(cover);
  });
  $effect(() => {
    const next = height;
    if (ORDER.indexOf(next) > ORDER.indexOf(untrack(() => room))) {
      room = next;
      return;
    }
    const timer = setTimeout(() => (room = next), MOVE_MS);
    return () => clearTimeout(timer);
  });

  let startY = 0;
  let startVisible = 0;
  let trail: { t: number; y: number }[] = [];
  let suppressClick = false;

  function down(e: PointerEvent) {
    if (e.button !== 0) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    startY = e.clientY;
    startVisible = pixels()[height];
    trail = [];
    suppressClick = false;
  }
  function move(e: PointerEvent) {
    if (!(e.currentTarget as HTMLElement).hasPointerCapture(e.pointerId)) return;
    if (dragged === null && Math.abs(e.clientY - startY) < DRAG_START_PX) return;
    dragged = Math.max(0, Math.min(sheet.offsetHeight, startVisible + startY - e.clientY));
    trail.push({ t: e.timeStamp, y: e.clientY });
  }
  function up(e: PointerEvent) {
    if (dragged === null) return;
    // speed over the last 100 ms, then the nearest height to where that would carry the sheet in 300 ms
    const from = trail.find((p) => e.timeStamp - p.t < 100) ?? { t: e.timeStamp, y: e.clientY };
    const speed = (from.y - e.clientY) / Math.max(16, e.timeStamp - from.t);
    const target = dragged + speed * 300;
    const px = pixels();
    height = ORDER.reduce((best, h) => (Math.abs(px[h] - target) < Math.abs(px[best] - target) ? h : best));
    dragged = null;
    suppressClick = true;
  }
  function step() {
    if (suppressClick) suppressClick = false;
    else height = NEXT[height];
  }
  function barKey(e: KeyboardEvent) {
    suppressClick = false;
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    const i = ORDER.indexOf(height) + (e.key === 'ArrowUp' ? 1 : -1);
    height = ORDER[Math.max(1, Math.min(3, i))];
  }
  function windowKey(e: KeyboardEvent) {
    if (e.key !== 'Escape' || !open || e.defaultPrevented) return;
    e.preventDefault();
    height = 'closed';
  }
  /** Tabbing into content that peek hides opens the sheet to half. */
  function contentFocus(e: FocusEvent) {
    if (!panel && height === 'peek' && (e.target as Element).matches(':focus-visible')) height = 'half';
  }
</script>

<svelte:window onkeydown={windowKey} onresize={cover} />

<div class="sheet-anchor">
  <div bind:this={root}>
    {#if modal}
      <!-- keeps the focus where it is; Escape and the bar do the same on the keyboard -->
      <button type="button" class="scrim" tabindex="-1" aria-hidden="true" onmousedown={(e) => e.preventDefault()} onclick={() => (height = 'half')}></button>
    {/if}
    <div
      bind:this={sheet}
      class={['sheet', height, side, `room-${room}`]}
      class:dragging={dragged !== null}
      style:--shown={dragged === null ? null : `${dragged}px`}
      role="dialog"
      aria-label={title}
      aria-modal={modal}
      tabindex="-1"
      inert={!open}
    >
      <div class="bar">
        <h2>{title}</h2>
        <button
          type="button"
          class="handle"
          aria-label={uiStrings[height === 'full' ? 'sheet.smaller' : 'sheet.larger']}
          onpointerdown={down}
          onpointermove={move}
          onpointerup={up}
          onpointercancel={up}
          onclick={step}
          onkeydown={barKey}
        ></button>
        {#if action}<div class="action">{@render action()}</div>{/if}
        <button type="button" class="close" aria-label={uiStrings['sheet.close']} onclick={() => (height = 'closed')}>
          <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13" /></svg>
        </button>
      </div>
      <div class="content" bind:this={body} onfocusin={contentFocus}>
        {@render children()}
      </div>
    </div>
  </div>
</div>

<style>
  .sheet-anchor { display: contents; }
  .sheet {
    --safe: env(safe-area-inset-bottom, 0px);
    position: fixed; inset: auto 0 0; z-index: var(--z-sheet); max-width: 640px; margin: 0 auto;
    height: calc(100svh - 56px);
    transform: translateY(calc(100% - var(--shown)));
    visibility: visible;
    background: var(--ink); color: var(--paper);
    border: solid var(--line); border-width: 1px 1px 0; border-radius: var(--r-card) var(--r-card) 0 0;
    font: var(--type-beat);
    transition: transform 220ms cubic-bezier(0.3, 0, 0.1, 1), visibility 0s;
  }
  .sheet:focus { outline: none; }
  .closed { --shown: 0px; visibility: hidden; transition-delay: 0s, 220ms; }
  .peek { --shown: calc(112px + var(--safe)); }
  .half { --shown: 46svh; }
  .full { --shown: 100%; }
  .dragging { transition: none; }

  .bar { position: relative; display: flex; align-items: center; height: 48px; }
  h2 {
    flex: 1; min-width: 0; margin: 13px 8px 0 18px; padding-bottom: 3px; font: 600 18px/19px var(--font-serif);
    display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden;
  }
  button { appearance: none; border: 0; background: none; cursor: pointer; }
  .handle { position: absolute; inset: 0; width: 100%; border-radius: inherit; touch-action: none; }
  .handle::before {
    content: ""; position: absolute; top: 5px; left: calc(50% - 20px);
    width: 40px; height: 4px; border-radius: 2px; background: var(--paper-2); opacity: 0.6;
  }
  .handle:focus-visible { outline-offset: -4px; }
  .close { position: relative; flex: none; display: grid; place-items: center; width: 48px; height: 48px; color: var(--paper-2); }
  .close:focus-visible { outline-offset: -6px; }
  .action { position: relative; flex: none; display: flex; }
  .close svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; }

  .content {
    --room: 112px;
    height: calc(var(--room) - 48px); padding: 0 18px var(--safe);
    overflow-y: auto; overscroll-behavior: contain;
  }
  .room-peek .content { --room: calc(112px + var(--safe)); overflow: hidden; }
  .room-half .content { --room: 46svh; }
  .room-full .content, .dragging .content { --room: calc(100svh - 56px); }

  .scrim { position: fixed; inset: 0; z-index: var(--z-sheet); width: 100%; background: rgba(18, 21, 28, 0.6); cursor: default; }

  @media (min-width: 901px), (orientation: landscape) and (max-height: 500px) {
    /* A page sets --sheet-top and --sheet-bottom on :root to keep its header and time rail free. */
    .sheet {
      inset: var(--sheet-top, 60px) 16px var(--sheet-bottom, 16px) auto;
      display: flex; flex-direction: column; width: 340px; height: auto;
      transform: none; background: var(--card);
      border-width: 1px; border-radius: var(--r-card);
    }
    .closed { transform: translateX(calc(100% + 16px)); }
    .handle { display: none; }
    h2 { margin-top: 0; }
    .sheet .content { flex: 1; height: auto; overflow-y: auto; }
  }
  @media (orientation: landscape) and (max-height: 500px) {
    .sheet {
      inset: 0 0 0 auto; width: calc(340px + env(safe-area-inset-right));
      padding-right: env(safe-area-inset-right); background: var(--ink);
      border-width: 0 0 0 1px; border-radius: 0;
    }
    .left { inset: 0 auto 0 0; width: calc(44vw + 4px); padding: 0 0 0 env(safe-area-inset-left); border-width: 0 1px 0 0; }
    .left.closed { transform: translateX(-100%); }
  }
  @media (prefers-reduced-motion: reduce) { .sheet { transition: none; } }
</style>
