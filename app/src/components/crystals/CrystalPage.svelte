<!--
  The crystal finder (ADR 0010). The map fills the window; one content area shows the ranked list, one place, or one pressed
  spot. Desktop: a panel at the left, what the ranking is worth and the rules in a strip below the map. Phone: the site's Sheet
  with that strip folded just above it. Everything is also there as plain text in the page (PlacesText.astro); this island opens it.
-->
<script lang="ts" module>
  /** panel at the left; everything smaller, and flat landscape windows, use the sheet */
  const WIDE = '(min-width: 901px) and (min-height: 501px)';
  const PANEL_W = 400;
</script>

<script lang="ts">
  import { onMount, tick, untrack, type Snippet } from 'svelte';
  import Sheet, { type SheetHeight } from '../ui/Sheet.svelte';
  import LabelBadge from '../ui/LabelBadge.svelte';
  import About from './About.svelte';
  import PlaceCard from './PlaceCard.svelte';
  import PlaceList from './PlaceList.svelte';
  import RulesNote from './RulesNote.svelte';
  import SpotCard from './SpotCard.svelte';
  import { loadGrid, loadNames, loadOutlines } from '@/lib/crystals/data';
  import type { FinderGrid } from '@/lib/crystals/grid';
  import type { CrystalMap } from '@/lib/crystals/map';
  import { ranked, type Choice } from '@/lib/crystals/rank';
  import { describe, type Spot } from '@/lib/crystals/spot';
  import { makeT, type Strings } from '@/lib/crystals/text';
  import type { Finder, Lang, LngLat, MapName, Place } from '@/lib/crystals/types';
  import type { LicenseLink } from '@/lib/story/licenseText';

  let { lang, uiStrings, finder, licenses, languages }: {
    lang: Lang; uiStrings: Strings; finder: Finder; licenses: LicenseLink[];
    /** phones: the header with its language links is not shown there */
    languages?: Snippet;
  } = $props();
  const t = $derived(makeT(uiStrings));

  let choice = $state.raw<Choice>({ kind: 'all', outside: false });
  let query = $state('');
  let view = $state<'list' | 'place' | 'spot'>('list');
  let place = $state.raw<Place | null>(null);
  let spot = $state.raw<Spot | null>(null);
  /** why there is no answer for the last press */
  let trouble = $state<'outside' | 'loading' | 'failed'>('loading');

  let wide = $state(true);
  let height = $state<SheetHeight>('closed');
  let cover = $state({ right: 0, bottom: 0 });
  let rulesOpen = $state(true);
  let rulesH = $state(0);

  let mapState = $state<'loading' | 'ready' | 'failed' | 'lost'>('loading');
  let map = $state.raw<CrystalMap | null>(null);
  let grid = $state.raw<FinderGrid | null>(null);
  let names = $state.raw<MapName[]>([]);
  let flat = $state(false);
  let bearing = $state(165);
  let photo = $state(false);
  let credits = $state.raw<string[]>([]);

  let el: HTMLDivElement;
  let panelEl = $state<HTMLElement>();
  let outlines = new Map<string, LngLat[][]>();
  let gridJob: Promise<FinderGrid> | null = null;
  /** the camera before the first flight, to go back to */
  let before: ReturnType<CrystalMap['view']> | null = null;

  const rows = $derived(ranked(finder, choice));
  const at = $derived(rows.findIndex((r) => r.place === place));
  const spotTitle = $derived(spot ? t(`spot.title.${spot.cell.unit ? spot.level : 'none'}`) : t(trouble === 'outside' ? 'spot.outside' : 'spot.loading_title'));
  const title = $derived(view === 'place' ? place!.title : view === 'spot' ? spotTitle : t('question'));

  $effect(() => { map?.places(rows.map((r, i) => ({ place: r.place, n: i + 1 }))); });
  $effect(() => { if (map && grid) map.ground(grid, choice.kind, choice.outside); });
  $effect(() => { map?.open(view === 'place' ? place : null, finder.finds.filter((f) => place?.finds.includes(f.id))); });

  /** pixels of the map that are covered right now */
  function covered() {
    return wide
      ? { top: 56, right: 60, bottom: rulesH + 60, left: PANEL_W + 32 }
      : { top: 96, right: cover.right, bottom: cover.bottom + (cover.right ? 0 : rulesH), left: 0 };
  }
  /** the part of the window the camera rests in while nothing is open */
  function frame() {
    if (wide) return { top: 48, right: 0, bottom: 110, left: PANEL_W + 16 };
    return window.innerWidth > window.innerHeight ? { top: 0, right: 344, bottom: 0, left: 0 } : { top: 60, right: 0, bottom: Math.round(0.46 * window.innerHeight) + 60, left: 0 };
  }

  function getGrid() {
    gridJob ??= loadGrid(finder.grid).then((g) => (grid = g));
    gridJob.catch(() => (gridJob = null)); // the next press tries again
    return gridJob;
  }

  const setHash = (hash: string) => history.replaceState(null, '', hash ? `#${hash}` : location.pathname);
  function readHash() {
    const q = new URLSearchParams(location.hash.slice(1));
    const id = q.get('place');
    if (id && finder.places.some((p) => p.id === id)) return openPlace(id);
    const [lat, lon] = (q.get('p') ?? '').split(',').map(Number);
    if (q.has('p') && Number.isFinite(lat) && Number.isFinite(lon)) void goToSpot([lon, lat]);
  }

  const afterPaint = (fn: () => void) => requestAnimationFrame(() => setTimeout(fn));
  /** new content starts at its first line, and the keyboard starts there too */
  function fromTop() {
    const byKey = document.activeElement === document.body || document.activeElement?.matches(':focus-visible');
    void tick().then(() => {
      const box = wide ? panelEl : document.querySelector<HTMLElement>('.sheet .content');
      box?.scrollTo(0, 0);
      if (byKey) (wide ? box : box?.closest<HTMLElement>('.sheet'))?.focus({ preventScroll: true });
    });
  }
  /** phones: half the screen for the answer, half for the map */
  function showSheet() {
    if (wide) return;
    height = 'half';
    rulesOpen = false;
  }

  function openPlace(id: string) {
    const p = finder.places.find((x) => x.id === id)!;
    if (!rows.some((r) => r.place === p)) choice = { kind: 'all', outside: false };
    before ??= map?.view() ?? null;
    place = p;
    spot = null;
    view = 'place';
    map?.pin(null);
    showSheet();
    setHash(`place=${id}`);
    fromTop();
    afterPaint(() => { if (place === p) map?.visit(p, covered()); });
  }
  const step = (by: number) => openPlace(rows[(at + by + rows.length) % rows.length].place.id);

  async function press(p: LngLat) {
    view = 'spot';
    place = null;
    spot = null;
    trouble = 'loading';
    map!.pin(p);
    showSheet();
    fromTop();
    try {
      const g = grid ?? (await getGrid());
      spot = describe(g, finder.places, outlines, p);
      if (!spot) trouble = 'outside';
    } catch {
      trouble = 'failed';
    }
    setHash(spot ? `p=${p[1].toFixed(5)},${p[0].toFixed(5)}` : '');
  }
  async function goToSpot(p: LngLat) {
    before ??= map!.view();
    await press(p);
    afterPaint(() => map?.show(p, covered()));
  }
  /** a press moves the map only when the panel or sheet would cover the pin */
  const onPress = (p: LngLat) => void press(p).then(() => afterPaint(() => map?.keepVisible(p, covered())));

  /** the camera beside the list: where the reader left it, or on the few places of a kind that has an answer (pyrite) */
  function rest() {
    if (finder.kinds.find((k) => k.id === choice.kind)?.answer && rows.length > 1) {
      before ??= map?.view() ?? null;
      map?.visitAll(rows.map((r) => r.place), covered());
    } else {
      if (before) map?.goBack(before);
      before = null;
    }
  }
  function choose(c: Choice) {
    const other = c.kind !== choice.kind;
    choice = c;
    if (other) afterPaint(rest);
  }

  function home() {
    view = 'list';
    place = null;
    spot = null;
    map?.pin(null);
    rest();
    setHash('');
    fromTop();
  }

  // ---------- everything as text, static HTML outside this island ----------
  let listOpener: HTMLElement | null = null;
  function list(on: boolean) {
    if (on) listOpener = document.activeElement as HTMLElement;
    document.documentElement.classList.toggle('list-open', on);
    for (const node of document.querySelectorAll<HTMLElement>('.site-header, .explorer, .sheet')) node.inert = on;
    if (on) document.getElementById('text-title')?.focus();
    else listOpener?.focus();
  }
  function documentClick(e: MouseEvent) {
    const target = e.target as Element;
    if (target.closest('[data-list-open]')) list(true);
    else if (target.closest('[data-list-close]')) list(false);
    const id = target.closest<HTMLElement>('[data-place]')?.dataset.place;
    if (id) { list(false); openPlace(id); }
  }
  function windowKey(e: KeyboardEvent) {
    if (e.key !== 'Escape' || e.defaultPrevented) return;
    if (document.documentElement.classList.contains('list-open')) list(false);
    else if (view !== 'list') home();
  }

  onMount(() => {
    const mq = window.matchMedia(WIDE);
    const layout = () => {
      wide = mq.matches;
      height = wide ? 'closed' : height === 'closed' ? 'half' : height;
      rulesOpen = wide;
      void tick().then(() => map?.frame(frame()));
    };
    layout();
    mq.addEventListener('change', layout);

    let gone = false;
    (async () => {
      const shapes = loadOutlines(), labels = loadNames().catch(() => []); // a map without town names is still a map
      void getGrid().catch(() => {});
      const { createCrystalMap } = await import('@/lib/crystals/map');
      await tick();
      const made = await createCrystalMap(el, {
        lang, grid: finder.grid, outlines: shapes, names: labels,
        touch: window.matchMedia('(pointer: coarse)').matches,
        reduceMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
        padding: frame(),
        startZoom: wide ? Math.min(12, 11.6 + Math.log2(Math.max(1, (window.innerWidth - PANEL_W) / 1040))) : Math.min(11.6, 10.6 + Math.log2((window.innerWidth - frame().right) / 390)),
        onCredits: (lines) => { if (lines.join() !== credits.join()) credits = lines; },
        onPlace: openPlace,
        onPress,
        onTurn: (b, pitch) => { bearing = b; flat = pitch < 20; },
        onLost: () => (mapState = 'lost'),
      });
      if (gone) return made.dispose();
      for (const f of (await shapes).features) outlines.set(f.properties!.id, (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates).flat() as LngLat[][]);
      names = await labels;
      photo = made.hasPhoto;
      map = made;
      el.querySelector('canvas')?.setAttribute('aria-label', t('map_label'));
      await made.ready;
      mapState = 'ready';
      readHash();
    })().catch((err) => {
      console.warn('[crystals] no map:', err);
      mapState = 'failed';
      document.documentElement.classList.add('no-map'); // the text hides its "show on the map"
      readHash();
    });
    const resize = () => map?.resize();
    window.addEventListener('resize', resize);
    return () => {
      gone = true;
      mq.removeEventListener('change', layout);
      window.removeEventListener('resize', resize);
      untrack(() => map?.dispose());
    };
  });
</script>

<svelte:document onclick={documentClick} />
<svelte:window onkeydown={windowKey} />

{#snippet arrows()}
  <div class="steps">
    <button type="button" class="back" onclick={home}><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3L5 8l5 5" /></svg>{t('place.back')}</button>
    {#if view === 'place' && rows.length > 1}
      <button type="button" class="step" aria-label={t('place.prev')} title={t('place.prev')} onclick={() => step(-1)}><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 10l5-5 5 5" /></svg></button>
      <button type="button" class="step" aria-label={t('place.next')} title={t('place.next')} onclick={() => step(1)}><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 6l5 5 5-5" /></svg></button>
    {/if}
  </div>
{/snippet}

{#snippet content()}
  {#if view === 'list'}
    <PlaceList {t} {lang} kinds={finder.kinds} {rows} places={finder.places} {names} phone={!wide} bind:choice={() => choice, choose} bind:query onplace={openPlace} onname={(n) => void goToSpot(n.at)} />
    <About {t} {uiStrings} {finder} {credits} {licenses} />
    {#if !wide}{@render languages?.()}{/if}
  {:else if view === 'place' && place}
    {#key place}<PlaceCard {t} {lang} {uiStrings} {finder} {place} kind={choice.kind} n={at + 1} total={rows.length} {licenses} />{/key}
  {:else if spot}
    <SpotCard {t} {lang} {uiStrings} {finder} {spot} onplace={openPlace} />
  {:else}
    <p class="text">{t(trouble === 'outside' ? 'spot.outside_text' : trouble === 'failed' ? 'spot.failed' : 'spot.loading')}</p>
  {/if}
{/snippet}

<div class="explorer" class:wide class:reading={!wide && rulesOpen} style:--cover={`${wide ? 0 : cover.bottom}px`} style:--side={`${wide ? 0 : cover.right}px`} style:--above={`${rulesH + 26}px`}>
  <div class="map" bind:this={el} class:ready={mapState === 'ready' || mapState === 'lost'}></div>
  <div class="cross" aria-hidden="true"><i></i><span>{t('map_keys')}</span></div>
  {#if mapState !== 'ready'}
    <div class="status" role="status">
      <p>{t(mapState === 'loading' ? 'loading' : mapState === 'lost' ? 'lost' : 'no_map')}</p>
      {#if mapState === 'lost'}<button type="button" class="btn btn-primary" onclick={() => location.reload()}>{t('reload')}</button>
      {:else if mapState === 'failed'}<button type="button" class="btn btn-primary" data-list-open>{t('list.open')}</button>{/if}
    </div>
  {/if}

  {#if wide}
    <aside class="panel">
      <div class="top" bind:this={panelEl} tabindex="-1">
        {#if view === 'list'}
          <h1>{t('page_title')}</h1>
          {#if mapState !== 'failed'}<p class="press">{t('press')}</p>{/if}
        {:else}
          {@render arrows()}
          <h2>{title}</h2>
          {#if place?.ladin}<p class="ladin" lang="lld">{place.ladin}</p>{/if}
        {/if}
        {@render content()}
      </div>
    </aside>
    <div class="foot" bind:clientHeight={rulesH}><RulesNote {t} {lang} danger={finder.law.danger} /></div>
  {:else}
    <div class="bar">
      <a href={`/${lang}/`} aria-label={t('back')}><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3L5 8l5 5" /></svg></a>
      <h1>{t('page_title')}</h1>
    </div>
    <div class="note" bind:clientHeight={rulesH}><RulesNote {t} {lang} danger={finder.law.danger} bind:open={rulesOpen} foldable /></div>
    <Sheet bind:height {title} {uiStrings} grabFocus={false} oncover={(c) => (cover = c)}>
      {#if view !== 'list'}
        {@render arrows()}
        {#if place?.ladin}<p class="ladin" lang="lld">{place.ladin}</p>{/if}
      {/if}
      {@render content()}
    </Sheet>
  {/if}

  {#if mapState === 'ready'}
    <div class="tags">
      <p><i class="good"></i>{t('tags.good')} <i class="possible"></i>{t('tags.possible')} <LabelBadge label="interpreted" {uiStrings} /></p>
      {#if photo}<p>{t('tags.photo')} <LabelBadge label="observed" {uiStrings} /></p>{/if}
    </div>
  {/if}
  <p class="sr-only" role="status">{view === 'list' ? '' : title}</p>

  {#if mapState !== 'failed'}
    <div class="controls" role="group" aria-label={t('controls.group')}>
      {#if wide}
        <button type="button" aria-label={t('controls.in')} title={t('controls.in')} onclick={() => map?.zoom(1)}><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14" /></svg></button>
        <button type="button" aria-label={t('controls.out')} title={t('controls.out')} onclick={() => map?.zoom(-1)}><svg viewBox="0 0 24 24"><path d="M5 12h14" /></svg></button>
      {/if}
      <button type="button" aria-label={t(flat ? 'controls.tilted' : 'controls.flat')} title={t(flat ? 'controls.tilted' : 'controls.flat')} onclick={() => map?.tilt()}>
        <svg class="compass" viewBox="0 0 24 24" style:transform={`rotate(${-bearing}deg)`}><circle cx="12" cy="12" r="10.5" /><path class="n" d="M12 4l3.2 8H8.8z" /><path d="M8.8 12h6.4L12 20z" /></svg>
      </button>
      {#if map?.hasPhoto}
        <button type="button" aria-pressed={!photo} aria-label={t(photo ? 'controls.photo_off' : 'controls.photo_on')} title={t(photo ? 'controls.photo_off' : 'controls.photo_on')} onclick={() => map!.photo((photo = !photo))}>
          <svg viewBox="0 0 24 24"><path d="M2.5 19L9 7l4 7 2.5-4 6 9z" /></svg>
        </button>
      {/if}
      {#if !wide && height === 'closed'}
        <button type="button" aria-label={t('place.back')} onclick={() => (height = 'half')}>
          <svg viewBox="0 0 24 24"><path d="M4 6h3M4 12h3M4 18h3M11 6h9M11 12h9M11 18h9" /></svg>
        </button>
      {/if}
    </div>
  {/if}
</div>

<style>
  .explorer { position: fixed; inset: 0; overflow: hidden; background: linear-gradient(#2b3a52, #6f5f62 34%, #4a4552 46%, #2a2c38); color: var(--paper); }
  .map { position: absolute; inset: 0; isolation: isolate; opacity: 0; forced-color-adjust: none; transition: opacity 500ms; }
  .map.ready { opacity: 1; }
  .map :global(canvas:focus-visible) { outline: 2px solid var(--glow); outline-offset: -3px; }

  .cross { position: absolute; display: none; inset: 0 var(--side) var(--cover) 0; place-items: center; pointer-events: none; }
  .wide .cross { left: 416px; top: 48px; bottom: 110px; } /* the same box as frame() */
  .map:has(:global(canvas:focus-visible)) + .cross { display: grid; }
  .cross i, .cross span { grid-area: 1 / 1; }
  .cross i { width: 34px; height: 34px; background: linear-gradient(#fff, #fff) center / 2px 100% no-repeat, linear-gradient(#fff, #fff) center / 100% 2px no-repeat; filter: drop-shadow(0 0 2px #000); }
  .cross span { margin-top: 74px; padding: 4px 10px; border-radius: 99px; background: var(--card); font: var(--type-note); }
  :global(.explorer .tg-cross) { display: none !important; } /* the engine's own cross; this page has one with a hint */

  .status { position: absolute; inset: 0 var(--side) var(--cover) 0; display: grid; place-content: center; justify-items: center; gap: 12px; padding: 24px; text-align: center; pointer-events: none; }
  .wide .status { left: 416px; }
  .status p { margin: 0; max-width: 40ch; padding: 10px 16px; border-radius: 12px; background: var(--card); font: var(--type-control); }
  .status button { pointer-events: auto; }

  .panel {
    position: absolute; inset: calc(var(--bar-h) + 12px) auto 16px 16px; width: 400px; display: flex; flex-direction: column;
    border: 1px solid var(--line); border-radius: var(--r-card); background: var(--card); overflow: hidden;
  }
  .top { --pad: 22px; flex: 1; min-height: 0; padding: 18px var(--pad) 32px; overflow-y: auto; mask-image: linear-gradient(#000 calc(100% - 32px), transparent); scrollbar-width: thin; scrollbar-color: rgba(244, 237, 226, 0.3) transparent; }
  .top:focus { outline: none; }
  .foot { position: absolute; left: 432px; right: 16px; bottom: 16px; max-width: 940px; padding: 11px 18px 12px; border: 1px solid var(--line); border-radius: var(--r-card); background: var(--card); }
  .foot :global(.rules) { display: grid; grid-template-columns: 1.15fr 1fr; gap: 4px 28px; }
  .foot :global(.honest), .foot :global(.small) { grid-column: 1 / -1; }
  .panel h1 { margin: 0 0 4px; font: 600 28px/1.1 var(--font-serif); }
  .panel h2 { margin: 2px 0 2px; font: 600 26px/1.15 var(--font-serif); }
  .press { margin: 0; font: var(--type-note); color: var(--paper-2); }
  .ladin { margin: 0 0 6px; font: 400 16px/1.35 var(--font-serif); color: var(--paper-2); }
  .steps { display: flex; gap: 8px; margin: 2px 0 4px; }
  .panel .steps { margin-top: -8px; }
  .steps button { display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 44px; border: 0; background: none; color: var(--glow); font: var(--type-control); cursor: pointer; }
  .back { margin: 0 auto 0 -4px; padding: 0 10px 0 0; }
  .steps .step { width: 44px; border: 1px solid var(--line); border-radius: var(--r-btn); }
  .steps .step:hover { background: rgba(240, 160, 103, 0.14); }
  svg { width: 22px; height: 22px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
  .steps svg { width: 16px; height: 16px; }

  .bar { position: absolute; inset: max(8px, env(safe-area-inset-top)) var(--side) auto 0; display: flex; align-items: center; justify-content: center; min-height: 48px; padding: 0 64px; pointer-events: none; }
  .bar a { position: absolute; left: max(12px, env(safe-area-inset-left)); display: grid; place-items: center; width: 48px; height: 48px; border-radius: 50%; background: var(--card); color: var(--glow); pointer-events: auto; }
  .bar h1 { margin: 0; padding: 8px 16px 9px; border-radius: 99px; background: var(--card); font: 600 17px/1.2 var(--font-serif); text-align: center; }
  @media (max-width: 380px) { .bar { padding: 0 12px 0 68px; } }

  .note { position: absolute; left: 8px; bottom: 6px; width: min(100vw - 16px - var(--side), 616px); max-height: calc(100svh - 120px); overflow-y: auto; padding: 9px 12px; border: 1px solid var(--line); border-radius: 12px; background: var(--card); transform: translateY(calc(-1 * max(var(--cover), env(safe-area-inset-bottom)))); transition: transform 220ms cubic-bezier(0.3, 0, 0.1, 1); }
  @media (min-width: 640px) { .note { left: max(12px, (100vw - 616px - var(--side)) / 2); } }

  .tags { position: absolute; left: 432px; bottom: var(--above); display: flex; flex-wrap: wrap; gap: 6px; pointer-events: none; }
  .tags p { display: flex; align-items: center; gap: 6px; margin: 0; padding: 4px 6px 4px 10px; border-radius: 10px; background: var(--card); font: 400 12px/1.5 var(--font-sans); }
  .tags i { forced-color-adjust: none; width: 14px; height: 14px; border-radius: 4px; }
  .tags .good { background: var(--crystal); }
  .tags .possible { margin-left: 6px; background: rgba(95, 208, 197, 0.35); }
  /* phone: the key under the title, the credit of the photo just above the note */
  .explorer:not(.wide) .tags { display: contents; }
  .explorer:not(.wide) .tags p { position: absolute; top: calc(max(8px, env(safe-area-inset-top)) + 54px); left: calc((100% - var(--side)) / 2); width: max-content; max-width: calc(100% - 16px - var(--side)); transform: translateX(-50%); pointer-events: none; }
  .explorer:not(.wide) .tags p + p { top: auto; bottom: 0; left: 8px; max-width: calc(100% - 84px - var(--side)); transform: translateY(calc(-1 * (max(var(--cover), env(safe-area-inset-bottom)) + var(--above) - 8px))); transition: transform 220ms cubic-bezier(0.3, 0, 0.1, 1); }

  .reading :is(.tags, .controls) { visibility: hidden; } /* the rules need their room */

  .controls { position: absolute; right: calc(12px + var(--side)); bottom: 0; display: grid; gap: 8px; transform: translateY(calc(-1 * (max(var(--cover), env(safe-area-inset-bottom)) + var(--above) - 8px))); transition: transform 220ms cubic-bezier(0.3, 0, 0.1, 1); }
  .wide .controls { top: 64px; right: 16px; bottom: auto; transform: none; }
  .controls button { display: grid; place-items: center; width: 48px; height: 48px; border: 1px solid var(--line); border-radius: 12px; background: var(--card); color: var(--glow); cursor: pointer; }
  .wide .controls button { width: 44px; height: 44px; }
  .controls button:hover { background: var(--ink); }
  .controls [aria-pressed="true"], .controls [aria-pressed="true"]:hover { background: var(--glow); color: var(--ink); }
  @media (forced-colors: active) { .controls [aria-pressed="true"] { forced-color-adjust: none; background: Highlight; color: HighlightText; } }
  .compass { width: 28px; height: 28px; stroke-width: 1.4; }
  .n { fill: currentColor; }

  .text { margin: 0 0 12px; font: 400 15px/1.5 var(--font-sans); }
  .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }

  :global(.crystal-pin) { width: 18px; height: 18px; border: 3px solid #fff; border-radius: 50%; background: var(--ink); box-shadow: 0 0 0 2px rgba(18, 21, 28, 0.7), 0 2px 8px rgba(0, 0, 0, 0.6); pointer-events: none; }
  /* 44 px to press; the badge inside is smaller. The list says the same to keyboard and screen reader. */
  :global(.crystal-mark) { position: absolute; left: 0; top: 0; display: grid; place-items: center; width: 44px; height: 44px; cursor: pointer; }
  :global(.crystal-mark b) { grid-area: 1 / 1; display: grid; place-items: center; width: 30px; height: 30px; border: 2px solid var(--glow); border-radius: 50%; background: var(--ink); color: var(--glow); font: 600 14px/1 var(--font-sans); box-shadow: 0 1px 6px rgba(0, 0, 0, 0.55); }
  :global(.crystal-mark span) { position: absolute; left: 40px; opacity: 0; visibility: hidden; transition: opacity 160ms, visibility 160ms; padding: 3px 8px 4px; border-radius: 8px; background: rgba(18, 21, 28, 0.82); color: var(--paper); font: 600 13px/1.3 "Segoe UI", system-ui, sans-serif; white-space: nowrap; }
  :global(.crystal-mark.named span) { opacity: 1; visibility: visible; }
  :global(.crystal-mark.flip span) { left: auto; right: 40px; }
  :global(.crystal-mark.dot b) { width: 12px; height: 12px; border-width: 2px; font-size: 0; }
  :global(.crystal-mark:hover b), :global(.crystal-mark.open b) { background: var(--glow); color: var(--ink); }
  :global(.crystal-mark.open span) { background: var(--ink); }

  @media (prefers-reduced-motion: reduce) { .map, .note, .controls { transition: none; } }

  /* without JavaScript: no map and no working controls; PlacesText.astro is the page */
  :global(html:not(.js)) .explorer { display: none; }
  /* the server sends the wide layout; phones show it only for a moment before the island starts */
  @media (max-width: 900px), (max-height: 500px) { :global(html.js) :is(.panel, .foot), :global(html.js) .wide :is(.controls, .status) { visibility: hidden; } }
</style>
