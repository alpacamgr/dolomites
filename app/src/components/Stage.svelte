<!--
  The stage: two engine slots under the opening's still picture, and the HUD above the cards (rail, age, key,
  sheet). Its two root elements share the grid cell of .story (styles/global.css). The motion clock is
  lib/story/controller.ts; this file only shows its state.
-->
<script lang="ts">
  import { mount, onMount, unmount, type Component, type Snippet } from 'svelte';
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
  import { startStory, type StoryController, type StoryState } from '@/lib/story/controller';
  import type { GeologyKeyData } from '@/lib/story/geologyKey';
  import { keyEntries } from '@/lib/story/key';
  import type { LicenseLink } from '@/lib/story/licenseText';
  import { start3d } from '@/lib/story/start3d';
  import type { ClientChapter } from '@/lib/story/types';

  let { chapters, locale, uiStrings, ics, licenses, poster, languages }: {
    chapters: ClientChapter[];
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
      engineOptions: { strings: uiStrings, locale, icsIntervals: ics?.intervals ?? [] },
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
    story.engines?.onEngine('globe', (engine) => (globe = engine));
    if (debug) (window as unknown as { __story?: StoryController }).__story = story;
  }

  // The latitude toy sits in the card of its beat and plays on the running globe.
  const toys = import.meta.glob<{ default: Component<{ engine: SceneEngine | null; active: boolean; uiStrings: Record<string, string> }> }>('./play/LatitudeGuess.svelte');
  let globe = $state.raw<SceneEngine | null>(null);
  let toy: Record<string, unknown> | null = null;
  async function mountToy() {
    const target = document.querySelector('[data-latitude-guess]');
    const load = Object.values(toys)[0];
    if (toy || !target || !load) return;
    toy = mount((await load()).default, {
      target,
      props: { get engine() { return globe; }, get active() { return shot.guess; }, uiStrings },
    });
  }

  onMount(() => {
    debug = new URLSearchParams(location.search).get('debug') === '1';
    start(false);
    void mountToy();
    const focusMap = (e: MouseEvent) => {
      if (!(e.target as Element).closest('[data-focus-map]')) return;
      terrainEl.querySelector<HTMLElement>('[tabindex="0"]')?.focus({ preventScroll: true });
    };
    document.addEventListener('click', focusMap);
    return () => {
      document.removeEventListener('click', focusMap);
      if (toy) void unmount(toy);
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
    <PosterFallback chapter={inside ? 'hollow' : evening ? chapters[0].id : chapters[chapter].id} {opening} {reason} {uiStrings} onretry={retry} />
  {/if}
  <!-- shade behind the opening's title: it stays with the picture and fades with the text, also over the still picture -->
  <div class="shade" data-opening-text></div>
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
    {#if s?.frame.hollow}<HollowScale alpha={s.frame.hollow.cover} metres={reason ? null : s.frame.hollow.scale} {locale} {uiStrings} />{/if}
    <MapKey {entries} {uiStrings} expanded={height !== 'closed'} loading={s?.loading ?? false} onopen={openKey} />
    {#if s?.canReturn}
      <button type="button" class="btn btn-primary back" onclick={() => story?.goBack()}>{t('stage.rock.back')}</button>
    {/if}
  </div>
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
    <RockCard {pick} {locale} {uiStrings} ongo={go} />
  {:else}
    <KeyPanel
      {entries} terrain={view === 'terrain'} {geology} ageMap={reason ? null : ageMap}
      attributions={s?.attributions ?? []} {licenses} {ics} {locale} {uiStrings} {languages}
      chapters={chapters.map((c) => c.title)} {chapter} onjump={jump}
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
  /* 4.5:1 behind the text, measured on the brightest peaks; the right side stays clear */
  .shade {
    pointer-events: none;
    background:
      radial-gradient(ellipse 62% 74% at 8% 16%, rgba(18, 21, 28, 0.8) 40%, rgba(18, 21, 28, 0.55) 66%, transparent),
      linear-gradient(rgba(18, 21, 28, 0.55), transparent 30%),
      linear-gradient(transparent 80%, rgba(18, 21, 28, 0.78));
  }
  @media (max-width: 900px) and (orientation: portrait) {
    .shade {
      /* the upper half ends with the text, wherever that is: Hero.astro */
      background: linear-gradient(transparent 62%, rgba(18, 21, 28, 0.82) 88%);
    }
  }
  @media (orientation: landscape) and (max-height: 500px) {
    .shade { background: linear-gradient(rgba(18, 21, 28, 0.8) 38%, rgba(18, 21, 28, 0.2) 72%, rgba(18, 21, 28, 0.75)); }
  }
  .ink { background: var(--ink); opacity: 0; pointer-events: none; transition: opacity 380ms; }
  .ink.closed { opacity: 1; transition-duration: 200ms; }

  .controls { position: absolute; inset: 0; transition: opacity 300ms, visibility 0s; }
  .controls.hidden { opacity: 0; visibility: hidden; transition-delay: 0s, 300ms; }
  .back { position: absolute; left: 50%; bottom: 60px; transform: translateX(-50%); pointer-events: auto; }
  @media (max-width: 900px), (orientation: landscape) and (max-height: 500px) {
    .back { left: 12px; bottom: calc(14px + env(safe-area-inset-bottom)); transform: none; }
  }
  @media (prefers-reduced-motion: reduce) {
    .ink, .ink.closed, .controls, .poster { transition-duration: 150ms; }
  }

  /* 12 px below the age; only as tall as its text, which may use two lines for the name of a rock */
  :global(:root) { --sheet-top: 219px; --sheet-bottom: auto; }
  @media (min-width: 901px) and (min-height: 501px) {
    :global(:root .sheet) { max-height: calc(100svh - 279px); }
    :global(:root .sheet .bar) { height: auto; min-height: 48px; flex: none; }
    :global(:root .sheet h2) { padding-block: 10px; white-space: normal; }
    :global(:root .sheet .content) { padding-bottom: 24px; mask-image: linear-gradient(#000 calc(100% - 24px), transparent); }
  }
</style>
