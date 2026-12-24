<!--
  The stage: two engine slots under the opening's still picture, the soft shades that carry the text, and the HUD above the
  cards (age and timeline, the line about the picture, sheet). Its two root elements share the grid cell of .story (styles/global.css). The motion clock is
  lib/story/controller.ts; this file only shows its state.
-->
<script lang="ts">
  import { onMount, type Snippet } from 'svelte';
  import Sheet, { type SheetHeight } from './ui/Sheet.svelte';
  import KeyPanel from './story/KeyPanel.svelte';
  import HollowScale from './story/HollowScale.svelte';
  import MapKey from './story/MapKey.svelte';
  import PosterFallback, { type StillReason } from './story/PosterFallback.svelte';
  import RockCard from './story/RockCard.svelte';
  import { rockTitle } from './story/rockTitle';
  import TimeRail from './TimeRail.svelte';
  import DebugOverlay from './DebugOverlay.svelte';
  import type { IcsChart } from '@/lib/content/ics';
  import type { Locale } from '@/lib/i18n/client';
  import type { RockPick, SceneEngine } from '@/lib/scene-api';
  import { hollowStill } from '@/lib/story/hollowSlot';
  import { startStory, type StoryController, type StoryState } from '@/lib/story/controller';
  import type { GeologyKeyData } from '@/lib/story/geologyKey';
  import { keyEntries } from '@/lib/story/key';
  import type { LicenseLink } from '@/lib/story/licenseText';
  import { start3d } from '@/lib/story/start3d';
  import { axisSpec } from '@/lib/story/timeAxis';
  import type { ClientChapter, PeakName } from '@/lib/story/types';

  let { chapters, peaks, locale, uiStrings, ics, licenses, poster, languages }: {
    chapters: ClientChapter[];
    peaks: PeakName[];
    locale: Locale;
    uiStrings: Record<string, string>;
    ics: IcsChart | null;
    licenses: LicenseLink[];
    /** the still picture of the opening exists in public/posters */
    poster: boolean;
    languages?: Snippet;
  } = $props();

  const t = (k: string) => uiStrings[k];

  let stageEl: HTMLElement;
  let globeEl: HTMLElement;
  let terrainEl: HTMLElement;
  let hollowEl: HTMLElement;
  let story: StoryController | null = null;
  /** remove the outline of the pressed rock */
  let clearPick = () => {};

  let s = $state.raw<StoryState | null>(null);
  let still = $state<StillReason | null>(null);
  let debug = $state(false);
  let height = $state<SheetHeight>('closed');
  let pick = $state.raw<RockPick | null>(null);
  let geology = $state.raw<GeologyKeyData | null>(null);
  let ageMap = $state(false);

  let chapter = $derived(s?.chapter ?? 0);
  let view = $derived(s?.frame.view ?? 'terrain');
  /** the rock of the last scene covers the map */
  let inside = $derived((s?.frame.hollow?.cover ?? 0) > 0.5);
  /** the opening's view again, at the end */
  let evening = $derived((s?.frame.strengths.evening ?? 0) > 0.25);
  let opening = $derived(s?.opening ?? true);
  let shot = $derived(s?.frame.shot ?? chapters[0].shots[0]);
  let entries = $derived(keyEntries(shot));
  let reason = $derived(still ?? (s && s.health !== 'ok' ? s.health : null));

  // cards that ask for a press on the map: Beat.astro
  $effect(() => { document.documentElement.classList.toggle('no-map', reason !== null); });
  // a pressed rock and the age map belong to the chapter they were opened in
  $effect(() => {
    void chapter;
    return () => {
      ageMap = false;
      if (pick) height = 'closed';
    };
  });
  $effect(() => {
    if (height !== 'closed' || !pick) return;
    pick = null;
    clearPick();
  });

  function start(force: boolean) {
    const gl = start3d(force);
    still = gl === 'ok' ? null : gl;
    story = startStory({
      chapters, stage: stageEl, globeEl, terrainEl, hollowEl, threeD: gl === 'ok',
      narrative: document.querySelector<HTMLElement>('[data-narrative]')!,
      engineOptions: { debug, strings: uiStrings, locale, icsIntervals: ics?.intervals ?? [] },
    });
    // the controller reuses one state object
    story.subscribe((next) => (s = { ...next }));
    story.engines?.onEngine('terrain', (engine) => {
      engine?.onPick?.((p) => {
        pick = p;
        height = p ? 'peek' : 'closed';
      });
      const terrain = engine as (SceneEngine & { clearPick?(): void; onGeologyKey?(cb: (k: GeologyKeyData | null) => void): void }) | null;
      terrain?.onGeologyKey?.((k) => (geology = k));
      clearPick = () => terrain?.clearPick?.();
    });
    if (debug) (window as unknown as { __story?: StoryController }).__story = story;
  }

  onMount(() => {
    debug = new URLSearchParams(location.search).get('debug') === '1';
    start(false);
    const focusMap = (e: MouseEvent) => {
      if (!(e.target as Element).closest('[data-focus-map]')) return;
      terrainEl.querySelector<HTMLElement>('[tabindex="0"]')?.focus({ preventScroll: true });
    };
    document.addEventListener('click', focusMap);
    return () => {
      document.removeEventListener('click', focusMap);
      story?.destroy();
    };
  });

  function retry() {
    if (!still) { void story?.engines?.restart(); return; }
    story?.destroy();
    start(true);
  }
  function openKey() {
    pick = null;
    height = height === 'closed' ? 'half' : 'closed';
  }
  function jump(index: number) {
    height = 'closed';
    story?.goToChapter(index);
  }
  function go(ma: number) {
    height = 'closed';
    story?.goToTime(ma);
  }
</script>

<div bind:this={stageEl} class="stage-wrap" role="region" aria-label={t('stage.map')}>
  <div class={['poster', { gone: chapter > 0, live: s?.live && !reason }]}>
    {#if poster}
      <picture>
        <source media="(max-width: 900px) and (orientation: portrait)" srcset={`/posters/${chapters[0].id}-phone.avif`} />
        <img src={`/posters/${chapters[0].id}-desktop.avif`} alt="" fetchpriority="high" />
      </picture>
    {/if}
  </div>
  <div bind:this={globeEl} class="slot" aria-label={t('alt_globe')} aria-hidden={view !== 'globe'} inert={view !== 'globe'} role="group"></div>
  <div bind:this={terrainEl} class="slot" aria-label={t('alt_terrain')} aria-hidden={view !== 'terrain' || inside} inert={view !== 'terrain' || inside} role="group"></div>
  <div bind:this={hollowEl} class="slot" aria-label={t('alt_hollow')} aria-hidden={!inside} role="img"></div>
  {#if reason}
    <PosterFallback chapter={inside ? hollowStill(s!.frame.hollow) : evening ? chapters[0].id : chapters[chapter].id} {opening} {reason} {uiStrings} onretry={retry} />
  {/if}
  <!-- Shades under the text, part of the picture: behind the opening's title, where they fade with it; at the edges, for age
       and timeline; and at the side of the card that is being read (class .reading, NarrativeSection.astro). -->
  <div class="shade" data-opening-text></div>
  <div class={['shade edges', { gone: opening }]}></div>
  <div class="shade side"></div>
  <div class="ink" class:closed={s?.ink}></div>
</div>

<div class="hud">
  <div class={['controls', { hidden: opening }]}>
    {#if s}
      <TimeRail
        {chapters} {chapter} {ics} {locale} {uiStrings}
        shownMa={s.shownMa} interval={s.ink ? null : s.frame.interval} undated={(s.frame.hollow?.grow ?? 0) > 0.03}
        onjump={jump} onstep={(delta) => story?.step(delta)}
      />
    {/if}
    {#if s?.frame.hollow && !reason}<HollowScale alpha={s.frame.hollow.cover} metres={s.frame.hollow.scale} {locale} />{/if}
    {#if s?.canReturn}
      <button type="button" class="btn btn-primary back" onclick={() => story?.goBack()}>{t('stage.rock.back')}</button>
    {/if}
  </div>
  <MapKey {entries} {uiStrings} expanded={height !== 'closed'} loading={s?.loading ?? false} onopen={openKey} />
  <p class="sr-only" aria-live="polite">{chapter > 0 ? chapters[chapter].title : ''}</p>
</div>

<Sheet
  bind:height
  title={pick ? rockTitle(pick, locale, uiStrings) : t('stage.key.title')}
  grabFocus={!pick}
  side="left"
  {uiStrings}
>
  {#if pick}
    <RockCard {pick} {peaks} {locale} {uiStrings} ongo={go} />
  {:else}
    <KeyPanel
      {entries} terrain={view === 'terrain'} {geology} ageMap={reason ? null : ageMap}
      attributions={s?.attributions ?? []} {licenses} {ics} {locale} {uiStrings} {languages}
      chapters={chapters.map((c) => c.title)} {chapter} onjump={jump} onleave={() => (height = 'closed')}
      stretched={axisSpec(chapters).insetMa * 1e6}
      onagemap={(on) => { ageMap = on; story?.setAgeMap(on); }}
    />
  {/if}
</Sheet>

{#if debug && s}<DebugOverlay state={s} chapterId={chapters[chapter].id} />{/if}

<style>
  .slot, .poster, .shade, .ink { position: absolute; inset: 0; }
  .slot { opacity: 0; forced-color-adjust: none; }
  .slot :global(.engine) { position: absolute; inset: 0; background: var(--ink); }
  /* the colours of the dusk picture, until it is there */
  .poster { background: linear-gradient(#2b3a52, #8a6a66 24%, #4a4552 38%, #252c38 80%); }
  .poster img { width: 100%; height: 100%; object-fit: cover; }
  .poster { transition: opacity 260ms, visibility 0s 1s; }
  .poster.gone { opacity: 0; }
  .poster.live { visibility: hidden; }
  /* 4.5:1 behind the text, measured on the brightest peaks and on white ice; the rest of the picture stays clear. The steps
     of every shade follow a smooth curve: a plain gradient shows an edge where it begins. */
  .shade {
    --s: 14, 20, 34;
    pointer-events: none;
    background:
      radial-gradient(ellipse max(66vw, 940px) 92% at 0 42%, rgba(var(--s), 0.80) 46%, rgba(var(--s), 0.72) 57%, rgba(var(--s), 0.52) 68%, rgba(var(--s), 0.28) 78%, rgba(var(--s), 0.08) 89%, transparent 100%),
      radial-gradient(ellipse 480px 190px at 100% 100%, rgba(var(--s), 0.76) 40%, rgba(var(--s), 0.68) 52%, rgba(var(--s), 0.49) 64%, rgba(var(--s), 0.27) 76%, rgba(var(--s), 0.08) 88%, transparent 100%);
  }
  .edges {
    --low: var(--edge);
    background:
      linear-gradient(rgba(var(--s), 0.62), rgba(var(--s), 0.55) 60px, rgba(var(--s), 0.41) 120px, rgba(var(--s), 0.23) 180px, rgba(var(--s), 0.08) 240px, transparent 300px),
      radial-gradient(ellipse calc(var(--edge) + 620px) calc(var(--edge) + 300px) at 100% 0, rgba(var(--s), 0.55) 25%, rgba(var(--s), 0.49) 40%, rgba(var(--s), 0.35) 55%, rgba(var(--s), 0.19) 70%, rgba(var(--s), 0.06) 85%, transparent 100%),
      linear-gradient(to top, rgba(var(--s), 0.72) calc(var(--low) + 10px), rgba(var(--s), 0.65) calc(var(--low) + 34px), rgba(var(--s), 0.47) calc(var(--low) + 58px), rgba(var(--s), 0.25) calc(var(--low) + 82px), rgba(var(--s), 0.07) calc(var(--low) + 106px), transparent calc(var(--low) + 130px));
    transition: opacity 300ms ease-out;
  }
  .edges.gone { opacity: 0; }
  .side {
    opacity: 0; transition: opacity 300ms 350ms ease-out;
    background: radial-gradient(ellipse calc(var(--card-left) + var(--card-w) + 340px) 105svh at 0 38svh, rgba(var(--s), 0.68) 50%, rgba(var(--s), 0.61) 60%, rgba(var(--s), 0.44) 70%, rgba(var(--s), 0.24) 80%, rgba(var(--s), 0.07) 90%, transparent 100%);
  }
  :global(.reading) .side { opacity: 1; transition-delay: 0s; }
  @media (scripting: none) { .side { opacity: 1; } }
  @media (max-width: 900px) and (orientation: portrait) {
    /* the upper half ends with the text, wherever that is: Hero.astro */
    .shade { background: linear-gradient(to top, rgba(var(--s), 0.82) 14%, rgba(var(--s), 0.74) 19%, rgba(var(--s), 0.53) 24%, rgba(var(--s), 0.29) 30%, rgba(var(--s), 0.08) 35%, transparent 40%); }
    .edges {
      background:
        linear-gradient(rgba(var(--s), 0.72) calc(var(--rail-end) - 24px), rgba(var(--s), 0.65) calc(var(--rail-end) - 5px), rgba(var(--s), 0.47) calc(var(--rail-end) + 14px), rgba(var(--s), 0.25) calc(var(--rail-end) + 32px), rgba(var(--s), 0.07) calc(var(--rail-end) + 51px), transparent calc(var(--rail-end) + 70px)),
        linear-gradient(to top, rgba(var(--s), 0.74) calc(env(safe-area-inset-bottom) + 44px), rgba(var(--s), 0.67) calc(env(safe-area-inset-bottom) + 63px), rgba(var(--s), 0.48) calc(env(safe-area-inset-bottom) + 82px), rgba(var(--s), 0.26) calc(env(safe-area-inset-bottom) + 102px), rgba(var(--s), 0.07) calc(env(safe-area-inset-bottom) + 121px), transparent calc(env(safe-area-inset-bottom) + 140px));
    }
    .side { display: none; }
  }
  @media (orientation: landscape) and (max-height: 500px) {
    .shade { background: linear-gradient(rgba(var(--s), 0.8) 38%, rgba(var(--s), 0.2) 72%, rgba(var(--s), 0.75)); }
    .edges {
      background:
        radial-gradient(ellipse 380px 160px at 100% 0, rgba(var(--s), 0.72) 40%, rgba(var(--s), 0.65) 52%, rgba(var(--s), 0.47) 64%, rgba(var(--s), 0.25) 76%, rgba(var(--s), 0.07) 88%, transparent 100%),
        linear-gradient(to top, rgba(var(--s), 0.74) 30px, rgba(var(--s), 0.67) 44px, rgba(var(--s), 0.48) 58px, rgba(var(--s), 0.26) 72px, rgba(var(--s), 0.07) 86px, transparent 100px);
    }
    .side { background: linear-gradient(90deg, rgba(var(--s), 0.72) calc(var(--card-left) + var(--card-w) - 30px), rgba(var(--s), 0.65) calc(var(--card-left) + var(--card-w) + 6px), rgba(var(--s), 0.47) calc(var(--card-left) + var(--card-w) + 42px), rgba(var(--s), 0.25) calc(var(--card-left) + var(--card-w) + 78px), rgba(var(--s), 0.07) calc(var(--card-left) + var(--card-w) + 114px), transparent calc(var(--card-left) + var(--card-w) + 150px)); }
  }
  .ink { background: var(--ink); opacity: 0; pointer-events: none; transition: opacity 380ms; }
  .ink.closed { opacity: 1; transition-duration: 200ms; }

  .controls { position: absolute; inset: 0; transition: opacity 300ms ease-out, visibility 0s; }
  .controls.hidden { opacity: 0; visibility: hidden; transition-delay: 0s, 300ms; }
  /* an open source note is read alone: it runs down to where the timeline and the line about the picture stand */
  .controls :global(.rail), .hud > :global(.about) { transition: opacity 200ms ease-out, visibility 0s; }
  :global(.story:has(.card.on > .source[open])) .hud > :global(.about) { opacity: 0; visibility: hidden; transition-delay: 0s, 200ms; }
  @media (min-width: 901px) {
    :global(.story:has(.card.on > .source[open])) .controls :global(.rail) { opacity: 0; visibility: hidden; transition-delay: 0s, 200ms; }
  }
  .back { position: absolute; left: 50%; bottom: calc(var(--edge) + 48px); transform: translateX(-50%); pointer-events: auto; }
  @media (max-width: 900px), (orientation: landscape) and (max-height: 500px) { .back { bottom: calc(60px + env(safe-area-inset-bottom)); } }
  @media (prefers-reduced-motion: reduce) {
    .ink, .ink.closed { transition-duration: 150ms; }
    .shade, .controls, .poster { transition: none !important; }
  }

  /* above the line that opens it; only as tall as its text */
  @media (min-width: 901px) and (min-height: 501px) {
    :global(:root) { --sheet-top: auto; --sheet-bottom: calc(var(--edge) + 32px); }
    :global(:root body .sheet) { right: var(--edge); width: 360px; max-height: calc(100svh - 2 * var(--edge) - 124px); }
    :global(:root body .sheet .bar) { height: auto; min-height: 56px; flex: none; }
    :global(:root body .sheet h2) { margin-left: 24px; padding-block: 16px 8px; white-space: normal; }
    :global(:root body .sheet .content) { padding: 0 24px 24px; mask-image: linear-gradient(#000 calc(100% - 24px), transparent); }
  }
  /* the line about the picture stands above the timeline */
  @media (min-width: 901px) and (max-width: 1279px) and (min-height: 501px) {
    :global(:root) { --sheet-bottom: calc(var(--edge) + 64px); }
    .edges { --low: calc(var(--edge) + 34px); }
  }
</style>
