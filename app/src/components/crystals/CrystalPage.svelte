<!--
  The crystal finder (ADR 0010). The map fills the window; one content area shows the ranked list, one place, one pressed
  spot, the full rules, or how the map was made. Desktop: a column at the left. Phone: the site's Sheet. On the map itself
  stand only the key, the credit of the photo and "Look, don't take.", which opens the rules.
  Everything is also there as plain text in the page (PlacesText.astro); this island opens it.
-->
<script lang="ts" module>
  /** panel at the left; everything smaller, and flat landscape windows, use the sheet */
  const WIDE = '(min-width: 901px) and (min-height: 501px)';
  /** the way the map looks at rest: the compass shows only when it is turned away from this */
  const REST = 165;
</script>

<script lang="ts">
  import { onMount, tick, untrack, type Snippet } from 'svelte';
  import Sheet, { type SheetHeight } from '../ui/Sheet.svelte';
  import About from './About.svelte';
  import Icon from './Icon.svelte';
  import PlaceCard from './PlaceCard.svelte';
  import PlaceList from './PlaceList.svelte';
  import Rules from './Rules.svelte';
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
  let all = $state(false);
  let searching = $state(false);
  let view = $state<'list' | 'place' | 'spot'>('list');
  /** opened over the view, which stays as it is below */
  let info = $state<'rules' | 'about' | null>(null);
  let place = $state.raw<Place | null>(null);
  let spot = $state.raw<Spot | null>(null);
  /** why there is no answer for the last press */
  let trouble = $state<'outside' | 'loading' | 'failed'>('loading');

  let wide = $state(true);
  let height = $state<SheetHeight>('closed');
  let cover = $state({ right: 0, bottom: 0 });
  let footH = $state(0);

  /** no map: `offline` = something did not load, `failed` = this device cannot draw it, `lost` = it stopped */
  let mapState = $state<'loading' | 'ready' | 'offline' | 'failed' | 'lost'>('loading');
  let map = $state.raw<CrystalMap | null>(null);
  let grid = $state.raw<FinderGrid | null>(null);
  let gridFailed = $state(false);
  let names = $state.raw<MapName[]>([]);
  let flat = $state(false);
  let bearing = $state(165);
  let photo = $state(false);
  let credits = $state.raw<string[]>([]);

  let el: HTMLDivElement;
  let panelEl = $state<HTMLElement>();
  let panelW = $state(0);
  let outlines = new Map<string, LngLat[][]>();
  let outlineJob: Promise<unknown>;
  let gridJob: Promise<FinderGrid> | null = null;
  /** the camera before the first flight, to go back to */
  let before: ReturnType<CrystalMap['view']> | null = null;
  /** where the reader left the list */
  let listTop = 0;

  const rows = $derived(ranked(finder, choice));
  const at = $derived(rows.findIndex((r) => r.place === place));
  const spotTitle = $derived(spot ? t(`spot.title.${spot.site ? 'site' : spot.cell.unit ? spot.level : 'none'}`) : t(trouble === 'outside' ? 'spot.outside' : 'spot.loading_title'));
  const title = $derived(info ? t(`${info}.open`) : view === 'place' ? place!.title : view === 'spot' ? spotTitle : t('page_title'));
  const interpreted = $derived(`${uiStrings['label.interpreted']}. ${t('about.interpreted')}`);
  const stepping = $derived(!info && view === 'place' && rows.length > 1);
  const turned = $derived(flat || Math.abs(((bearing - REST + 540) % 360) - 180) > 4);

  $effect(() => { map?.places(rows.map((r, i) => ({ place: r.place, n: i + 1 }))); });
  $effect(() => { if (map && grid) map.ground(grid, choice.kind, choice.outside); });
  $effect(() => { map?.open(view === 'place' ? place : null, finder.finds.filter((f) => place?.finds.includes(f.id))); });

  /** pixels of the map that lie under something right now */
  const covered = $derived(wide
    ? { top: 48, right: 0, bottom: footH, left: panelW }
    : { top: 52, right: cover.right, bottom: cover.bottom + footH, left: 0 });
  $effect(() => { map?.cover(covered); });
  /** the same with some air, for the camera */
  const airy = () => ({ top: covered.top + 16, right: covered.right + (wide ? 72 : 0), bottom: covered.bottom + 8, left: covered.left + (wide ? 24 : 0) });
  /** the part of the window the camera rests in while nothing is open */
  function frame() {
    if (wide) return { top: 48, right: 0, bottom: 72, left: panelW };
    return window.innerWidth > window.innerHeight ? { top: 0, right: 344, bottom: 40, left: 0 } : { top: 44, right: 0, bottom: Math.round(0.46 * window.innerHeight) + 76, left: 0 };
  }

  function getGrid() {
    gridFailed = false;
    gridJob ??= loadGrid(finder.grid).then((g) => (grid = g));
    gridJob.catch(() => { gridJob = null; gridFailed = true; }); // the next press tries again
    return gridJob;
  }

  // ---------- history: the browser's Back closes what is open ----------
  // A card opened from the list gets an entry above it, a card opened from a card takes its place, and the rules or
  // "About" lie one entry above what they cover. `up` counts the entries from here down to the list; it is missing
  // when a link led straight to a card.
  interface Entry { up?: number; info?: 'rules' | 'about' | null }
  const entry = () => (history.state ?? {}) as Entry;
  const onList = () => view === 'list' && !info;
  /** the part of the address that is on screen */
  let shown = '';
  /** a step back is on its way: Escape reaches the sheet and this page, and a second one would leave the page */
  let going = false;
  function note(hash: string, push = onList(), over: Entry['info'] = null) {
    const up = onList() ? 0 : entry().up;
    history[push ? 'pushState' : 'replaceState']({ up: up === undefined ? up : up + Number(push), info: over } satisfies Entry, '', hash ? `#${hash}` : location.pathname);
    shown = hash;
  }
  /** Show what the address says: at the start, and on the browser's Back and Forward. */
  function follow() {
    going = false;
    if (document.documentElement.classList.contains('list-open')) list(false);
    const hash = location.hash.slice(1), over = entry().info ?? null;
    if (hash !== shown) {
      shown = hash;
      const q = new URLSearchParams(hash), id = q.get('place'), [lat, lon] = (q.get('p') ?? '').split(',').map(Number);
      if (id && finder.places.some((p) => p.id === id)) showPlace(id);
      else if (q.has('p') && Number.isFinite(lat) && Number.isFinite(lon)) goToSpot([lon, lat]);
      else if (view !== 'list') showList();
    }
    if (over && over !== info) showInfo(over);
    else if (!over && info) hideInfo();
  }

  const afterPaint = (fn: () => void) => requestAnimationFrame(() => setTimeout(fn));
  const box = () => (wide ? panelEl : document.querySelector<HTMLElement>('.sheet .content'));
  /** New content starts at its first line, the list where the reader left it; the keyboard goes along, to `to` if it is there. */
  function arrive(top = 0, to = '') {
    const byKey = document.activeElement === document.body || document.activeElement?.matches(':focus-visible');
    void tick().then(() => {
      const b = box(), target = to ? b?.querySelector<HTMLElement>(to) : null;
      const inner = b?.querySelector<HTMLElement>('.in');
      if (inner && top) {
        // a full sheet shrinks its scroll area only after it has moved down: until then the list is too short to go back that far
        inner.style.minHeight = `calc(100% + ${top}px)`;
        setTimeout(() => (inner.style.minHeight = ''), 400);
      }
      b?.scrollTo(0, top);
      target?.scrollIntoView({ block: 'nearest' });
      if (byKey) (target ?? (wide ? b : b?.closest<HTMLElement>('.sheet')))?.focus({ preventScroll: true });
    });
  }
  /** before something takes the place of the list */
  const keepTop = () => { if (onList()) listTop = box()?.scrollTop ?? 0; };
  /** phones: half the screen for the answer, half for the map */
  function showSheet() {
    if (wide) return;
    height = 'half';
  }

  function openPlace(id: string) {
    note(`place=${id}`);
    showPlace(id);
  }
  function showPlace(id: string) {
    keepTop();
    const p = finder.places.find((x) => x.id === id)!;
    if (!rows.some((r) => r.place === p)) choice = { kind: 'all', outside: false };
    before ??= map?.view() ?? null;
    place = p;
    spot = null;
    info = null;
    view = 'place';
    map?.pin(null);
    showSheet();
    arrive();
    afterPaint(() => { if (place === p) map?.visit(p, airy()); });
  }
  const step = (by: number) => openPlace(rows[(at + by + rows.length) % rows.length].place.id);

  const noteSpot = (p: LngLat) => note(`p=${p[1].toFixed(5)},${p[0].toFixed(5)}`);
  async function showSpot(p: LngLat) {
    keepTop();
    view = 'spot';
    info = null;
    place = null;
    spot = null;
    trouble = 'loading';
    map?.pin(p);
    showSheet();
    arrive();
    try {
      const [g] = await Promise.all([getGrid(), outlineJob]);
      spot = describe(g, finder, outlines, p);
      if (!spot) trouble = 'outside';
    } catch {
      trouble = 'failed';
    }
  }
  function goToSpot(p: LngLat) {
    before ??= map?.view() ?? null;
    void showSpot(p).then(() => afterPaint(() => { map?.pin(p); map?.show(p, airy()); }));
  }
  /** The map is there, but the reader was faster: fly to what is open. */
  function catchUp() {
    if (view === 'list') return;
    before ??= map!.view();
    if (place) map!.visit(place, airy());
    else if (spot) { map!.pin(spot.lngLat); map!.show(spot.lngLat, airy()); }
  }
  /** a press moves the map only when the panel or sheet would cover the pin */
  function onPress(p: LngLat) {
    noteSpot(p);
    void showSpot(p).then(() => afterPaint(() => map?.keepVisible(p, airy())));
  }

  /** the camera beside the list: where the reader left it, or on the few places of a kind that has an answer (pyrite) */
  function rest() {
    if (finder.kinds.find((k) => k.id === choice.kind)?.answer && rows.length > 1) {
      before ??= map?.view() ?? null;
      map?.visitAll(rows.map((r) => r.place), airy());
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

  let infoOpener: HTMLElement | null = null;
  function openInfo(what: 'rules' | 'about') {
    if (info === what) return;
    note(shown, !info, what);
    showInfo(what);
  }
  function showInfo(what: 'rules' | 'about') {
    if (!info) infoOpener = document.activeElement as HTMLElement | null;
    keepTop();
    info = what;
    if (!wide) height = 'full';
    arrive();
  }
  function hideInfo() {
    info = null;
    if (!wide) height = 'half';
    const there = infoOpener?.isConnected;
    arrive(view === 'list' ? listTop : 0, there ? '' : '.about');
    if (there) void tick().then(() => infoOpener!.focus({ preventScroll: true }));
  }
  /** One step back, the same as the browser's Back; a card that a link opened has no list below it yet. */
  function back() {
    const { up } = entry();
    if (!info && !up) { note(''); return showList(); }
    if (!going) history.go(info ? -1 : -up!);
    going = true;
  }

  /** Phones: closing a card brings the list back; closing the list shows the whole map. */
  function moveSheet(to: SheetHeight) {
    if (to === 'closed' && (info || view !== 'list')) back();
    else if (to === 'closed' && searching) search();
    else height = to;
  }

  /** The search takes the place of nothing: its field opens above the kinds. Closing it forgets the words. */
  function search() {
    searching = !searching;
    if (!searching) query = '';
    if (!wide) height = searching ? 'full' : 'half';
    if (searching) void tick().then(() => document.querySelector<HTMLElement>('[type=search]')?.focus());
    else arrive();
  }

  function showList() {
    const left = place && `.row[data-id="${place.id}"]`;
    showSheet();
    view = 'list';
    place = null;
    spot = null;
    map?.pin(null);
    rest();
    arrive(listTop, left ?? '');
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
    else if (info || view !== 'list') back();
    else if (searching) search();
  }

  onMount(() => {
    const mq = window.matchMedia(WIDE);
    const layout = () => {
      wide = mq.matches;
      height = wide ? 'closed' : height === 'closed' ? 'half' : height;
      void tick().then(() => { panelW = panelEl?.offsetWidth ?? 0; map?.frame(frame()); });
    };
    layout();
    mq.addEventListener('change', layout);

    const shapes = loadOutlines();
    outlineJob = shapes.then(({ features }) => {
      for (const f of features) outlines.set(f.properties!.id, (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates).flat() as LngLat[][]);
    });
    outlineJob.catch(() => {}); // the map says it
    follow();

    let gone = false;
    (async () => {
      const labels = loadNames().catch(() => []); // a map without town names is still a map
      void getGrid().catch(() => {});
      const { createCrystalMap } = await import('@/lib/crystals/map');
      await tick();
      const made = await createCrystalMap(el, {
        lang, grid: finder.grid, outlines: shapes, names: labels,
        touch: window.matchMedia('(pointer: coarse)').matches,
        reduceMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
        padding: frame(),
        startZoom: wide ? Math.min(12, 11.6 + Math.log2(Math.max(1, (window.innerWidth - panelW) / 1040))) : Math.min(11.6, 10.6 + Math.log2((window.innerWidth - frame().right) / 390)),
        onCredits: (lines) => { if (lines.join() !== credits.join()) credits = lines; },
        onPlace: openPlace,
        onPress,
        onTurn: (b, pitch) => { bearing = b; flat = pitch < 20; },
        onLost: () => { mapState = 'lost'; map?.dispose(); map = null; },
      });
      if (gone || mapState === 'lost') return made.dispose();
      names = await labels;
      photo = made.hasPhoto;
      map = made;
      el.querySelector('canvas')?.setAttribute('aria-label', t('map_label'));
      await made.ready;
      mapState = 'ready';
      catchUp();
    })().catch((err) => {
      console.warn('[crystals] no map:', err);
      mapState = document.createElement('canvas').getContext('webgl2') ? 'offline' : 'failed';
      document.documentElement.classList.add('no-map'); // the text hides its "show on the map"
    });
    const resize = () => { panelW = panelEl?.offsetWidth ?? 0; map?.resize(); };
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
<svelte:window onkeydown={windowKey} onpopstate={follow} />

{#snippet searchButton()}
  <button type="button" class="icon" aria-label={t('places.search')} title={t('places.search')} aria-expanded={searching} onclick={search}><Icon name={searching ? 'close' : 'search'} /></button>
{/snippet}

{#snippet arrows()}
  <button type="button" class="icon step" aria-label={t('place.prev')} title={t('place.prev')} onclick={() => step(-1)}><Icon name="up" /></button>
  <button type="button" class="icon step" aria-label={t('place.next')} title={t('place.next')} onclick={() => step(1)}><Icon name="down" /></button>
{/snippet}

{#snippet content()}
  {#if info === 'rules'}
    <Rules {t} {lang} {finder} />
  {:else if info === 'about'}
    <About {t} {interpreted} {finder} {credits} {licenses} />
  {:else if view === 'list'}
    <p class="honest">{t('honest')}</p>
    <PlaceList {t} {lang} {finder} {rows} {names} {searching} bind:all bind:choice={() => choice, choose} bind:query onplace={openPlace} onname={(n) => { noteSpot(n.at); goToSpot(n.at); }} onpoint={(id) => map?.point(id)} onabout={() => openInfo('about')} />
    {#if !wide}<div class="languages">{@render languages?.()}</div>{/if}
  {:else}
    {#if place?.ladin}<p class="ladin" lang="lld">{place.ladin}</p>{/if}
    {#if view === 'place' && place}
      {#key place}<PlaceCard {t} {lang} {interpreted} {finder} {place} kind={choice.kind} {licenses} />{/key}
    {:else if spot}
      <SpotCard {t} {lang} {interpreted} {finder} {spot} onplace={openPlace} />
    {:else}
      <p class="text">{t(trouble === 'outside' ? 'spot.outside_text' : trouble === 'failed' ? 'spot.failed' : 'spot.loading')}</p>
    {/if}
  {/if}
{/snippet}

<div class="explorer" class:wide style:--cover={`${wide ? 0 : cover.bottom}px`} style:--side={`${wide ? 0 : cover.right}px`}>
  <div class="map" bind:this={el} class:ready={mapState === 'ready'}></div>
  <div class="cross" aria-hidden="true"><i></i><span>{t('map_keys')}</span></div>
  {#if mapState !== 'ready'}
    <div class="status" role="status">
      <p>{t(mapState === 'failed' ? 'no_map' : mapState)}</p>
      {#if mapState === 'lost' || mapState === 'offline'}<button type="button" class="btn btn-primary" onclick={() => location.reload()}>{t('reload')}</button>{/if}
      {#if mapState === 'failed' || mapState === 'offline'}<button type="button" class={['btn', mapState === 'failed' && 'btn-primary']} data-list-open>{t('list.open')}</button>{/if}
    </div>
  {/if}

  <div class="foot" bind:clientHeight={footH}>
    <p class="look"><Icon name="eye" /><strong>{t('rules.title')}</strong> <button type="button" onclick={() => openInfo('rules')}>{t('rules.open')}</button></p>
    {#if mapState === 'ready'}
      {#if gridFailed}<p class="key">{t('ground_failed')} <button type="button" onclick={() => getGrid().catch(() => {})}>{t('retry')}</button></p>
      {:else}<p class="key">{uiStrings['label.interpreted']}: <i class="good"></i>{t('tags.good')} <i class="possible"></i>{t('tags.possible')}</p>{/if}
      <p class="credit">{uiStrings['label.observed']}: {t(photo ? 'tags.photo' : 'tags.relief')}
        {#if map?.hasPhoto}<button type="button" onclick={() => map!.photo((photo = !photo))}>{t(photo ? 'controls.photo_off' : 'controls.photo_on')}</button>{/if}</p>
    {/if}
  </div>

  {#if mapState === 'loading' || mapState === 'ready'}
    <div class="controls" role="group" aria-label={t('controls.group')}>
      {#if wide}
        <div class="zoom">
          <button type="button" class="icon" aria-label={t('controls.in')} title={t('controls.in')} onclick={() => map?.zoom(1)}><Icon name="plus" /></button>
          <button type="button" class="icon" aria-label={t('controls.out')} title={t('controls.out')} onclick={() => map?.zoom(-1)}><Icon name="minus" /></button>
        </div>
      {/if}
      <button type="button" class={{ icon: true, turn: true, turned }} aria-label={t(flat ? 'controls.tilted' : 'controls.flat')} title={t(flat ? 'controls.tilted' : 'controls.flat')} onclick={() => map?.tilt()}>
        <svg class="compass" viewBox="0 0 24 24" style:transform={`rotate(${-bearing}deg)`}><path class="n" d="M12 3l3.600 9H8.400z" /><path d="M8.400 12h7.200L12 21z" /></svg>
      </button>
    </div>
  {/if}

  {#if wide}
    <aside class="panel" bind:this={panelEl} tabindex="-1">
      {#if info || view !== 'list'}
        <div class="steps">
          <button type="button" class="back" onclick={back}><Icon name="back" />{t(info ? 'info.back' : 'place.back')}</button>
          {#if stepping}{@render arrows()}{/if}
        </div>
        <h2>{title}</h2>
      {:else}
        <div class="name"><h1>{t('page_title')}</h1>{@render searchButton()}</div>
      {/if}
      {@render content()}
    </aside>
  {:else}
    <h1 class="sr-only">{t('page_title')}</h1>
    {#if info || view !== 'list'}<button type="button" class="icon leave" aria-label={t(info ? 'info.back' : 'place.back')} onclick={back}><Icon name="back" /></button>
    {:else}<a class="icon leave" href={`/${lang}/`} aria-label={t('back')}><Icon name="back" /></a>{/if}
    {#if height === 'closed'}<button type="button" class="btn reopen" onclick={() => (height = 'half')}>{t('place.back')}</button>{/if}
    <Sheet bind:height={() => height, moveSheet} {title} {uiStrings} grabFocus={false} oncover={(c) => (cover = c)} action={stepping ? arrows : info || searching || view !== 'list' ? undefined : searchButton}>
      <div class="in">
        {@render content()}
      </div>
    </Sheet>
  {/if}
  <p class="sr-only" role="status">{!info && view === 'list' ? '' : title}</p>
</div>

<style>
  .explorer { position: fixed; inset: 0; overflow: hidden; background: linear-gradient(#2b3a52, #6f5f62 34%, #4a4552 46%, #2a2c38); color: var(--paper); }
  .map { position: absolute; inset: 0; isolation: isolate; opacity: 0; pointer-events: none; forced-color-adjust: none; transition: opacity 300ms ease-out; }
  .map.ready { opacity: 1; pointer-events: auto; }
  .map :global(canvas:focus-visible) { outline: 2px solid var(--glow); outline-offset: -3px; }

  .cross { position: absolute; display: none; inset: 0 var(--side) var(--cover) 0; place-items: center; pointer-events: none; }
  .wide .cross { left: var(--panel); top: 48px; bottom: 72px; } /* the same box as frame() */
  .map:has(:global(canvas:focus-visible)) + .cross { display: grid; }
  .cross i, .cross span { grid-area: 1 / 1; }
  .cross i { width: 34px; height: 34px; background: linear-gradient(#fff, #fff) center / 2px 100% no-repeat, linear-gradient(#fff, #fff) center / 100% 2px no-repeat; filter: drop-shadow(0 0 2px #000); }
  .cross span { margin-top: 74px; padding: 4px 10px; border-radius: 8px; background: var(--ink); font: var(--type-note); }
  :global(.explorer .tg-cross) { display: none !important; } /* the engine's own cross; this page has one with a hint */

  .status { position: absolute; inset: 0 var(--side) var(--cover) 0; display: grid; place-content: center; justify-items: center; gap: 12px; padding: 24px; text-align: center; pointer-events: none; background: radial-gradient(closest-side, rgba(18, 21, 28, 0.8), rgba(18, 21, 28, 0.5) 50%, transparent); }
  .wide .status { left: var(--panel); }
  .status p { margin: 0; max-width: 40ch; font: 400 16px/1.5 var(--font-sans); }
  .status button { pointer-events: auto; }

  .explorer, .in { --pad: 18px; }
  .icon { display: grid; place-items: center; width: 44px; height: 44px; padding: 0; border: 0; border-radius: var(--r-btn); background: none; color: var(--paper-2); cursor: pointer; transition: color 180ms ease-out; }
  .icon:hover { color: var(--paper); }
  .icon:active { color: var(--glow); }

  /* the column: a solid ground for the list, its left edge in line with the name of the site in the header */
  .wide { --panel: calc(var(--card-left) + 360px + 28px); --pad: 28px; }
  .panel {
    position: absolute; inset: 0 auto 0 0; width: var(--panel); padding: calc(var(--bar-h) + 20px) var(--pad) 16px var(--card-left);
    background: var(--ink); overflow-y: auto; scrollbar-width: thin; scrollbar-color: rgba(244, 237, 226, 0.24) transparent;
  }
  .panel:focus { outline: none; }
  .name { display: flex; align-items: flex-start; }
  .panel h1, .panel h2 { flex: 1; margin: 0; font: 600 26px/1.2 var(--font-serif); letter-spacing: -0.005em; text-wrap: balance; }
  .panel h1 { padding-top: 6px; }
  .name .icon { margin-right: -12px; }
  .honest { margin: 2px 0 10px; font: var(--type-note); color: var(--paper-2); }
  .ladin { margin: 0; font: 400 16px/1.4 var(--font-serif); color: var(--paper-2); }
  .steps { display: flex; margin: -10px -12px 6px 0; }
  .step + .step { margin-left: -4px; }
  .back { display: inline-flex; align-items: center; gap: 6px; min-height: 44px; margin: 0 auto 0 -6px; padding: 0 8px 0 0; border: 0; background: none; color: var(--paper-2); font: var(--type-note); cursor: pointer; }
  .back:hover { color: var(--paper); }

  .languages { margin: 8px 0 16px -14px; }

  .leave { isolation: isolate; position: absolute; left: max(6px, env(safe-area-inset-left)); top: max(4px, env(safe-area-inset-top)); color: var(--paper); }
  .leave::before { content: ""; position: absolute; z-index: -1; inset: -30px -40px -30px -40px; background: radial-gradient(closest-side, rgba(18, 21, 28, 0.75), rgba(18, 21, 28, 0.5) 45%, transparent); pointer-events: none; }

  /* the lines on the map: no box, a soft darkness that ends above them */
  .foot {
    position: absolute; left: 0; right: var(--side); bottom: 0; padding: 48px var(--pad) 8px;
    display: grid; justify-items: start; gap: 2px;
    background: linear-gradient(to top, rgba(18, 21, 28, 0.88), rgba(18, 21, 28, 0.8) 60%, rgba(18, 21, 28, 0.4) 80%, transparent);
    font: var(--type-note); color: var(--paper); pointer-events: none;
    transform: translateY(calc(-1 * max(var(--cover), env(safe-area-inset-bottom)))); transition: transform 220ms cubic-bezier(0.3, 0, 0.1, 1);
  }
  /* and beside the sheet, where it is narrower than the window */
  .foot::after { content: ""; position: absolute; inset: 100% 0 auto; height: var(--cover); background: rgba(18, 21, 28, 0.88); }
  .wide .foot { left: var(--panel); padding: 48px 24px 20px; grid-template-columns: 1fr auto; align-items: end; gap: 2px 32px; }
  .wide .look { grid-row: 1 / 3; }
  .wide .key, .wide .credit { justify-self: end; }
  .foot p { display: flex; align-items: center; margin: 0; }
  .foot strong { margin: 0 12px 0 8px; font-weight: 600; }
  .foot button { min-width: 44px; min-height: 44px; margin: -13px 0; padding: 0; border: 0; background: none; color: inherit; font: inherit; text-decoration: underline; text-decoration-color: rgba(244, 237, 226, 0.5); text-underline-offset: 4px; cursor: pointer; pointer-events: auto; }
  .foot button:hover { text-decoration-color: currentColor; }
  .credit button { margin-left: 2px; text-align: right; }
  .key button { margin-left: 8px; }
  /* its 44 px and those of the photo button below must not overlap */
  .key:has(button) { margin-bottom: 26px; }
  .key i { forced-color-adjust: none; width: 10px; height: 10px; margin: 0 6px 0 10px; border-radius: 3px; }
  .key .good { background: var(--crystal); }
  .key .possible { background: #397370; }

  .controls { position: absolute; right: calc(6px + var(--side)); top: max(4px, env(safe-area-inset-top)); display: grid; gap: 8px; }
  .wide .controls { top: calc(var(--bar-h) + 16px); right: 16px; }
  .zoom { display: grid; border-radius: var(--r-btn); background: var(--ink); }
  .turn { border-radius: 50%; background: var(--ink); color: var(--paper); opacity: 0; visibility: hidden; transition: opacity 200ms ease-out, visibility 200ms; }
  .turn.turned { opacity: 1; visibility: visible; }
  .compass { width: 24px; height: 24px; fill: none; stroke: currentColor; stroke-width: 1.2; stroke-linejoin: round; }
  .n { fill: currentColor; }
  .reopen { position: absolute; left: 50%; bottom: calc(96px + env(safe-area-inset-bottom)); transform: translateX(-50%); border: 0; background: var(--ink); color: var(--paper); }

  .text { margin: 14px 0; font: 400 16px/1.5 var(--font-sans); }

  :global(.crystal-pin) { width: 18px; height: 18px; border: 3px solid #fff; border-radius: 50%; background: var(--glow); box-shadow: 0 0 0 1.500px rgba(18, 21, 28, 0.7), 0 2px 8px rgba(0, 0, 0, 0.6); pointer-events: none; }
  /* 44 px to press; the disc inside is smaller. The list says the same to keyboard and screen reader. */
  :global(.crystal-mark) { position: absolute; left: 0; top: 0; display: grid; place-items: center; width: 44px; height: 44px; cursor: pointer; }
  :global(.crystal-mark b) { grid-area: 1 / 1; display: grid; place-items: center; width: 26px; height: 26px; border-radius: 50%; background: var(--ink); color: var(--paper); font: 600 13px/1 var(--font-sans); font-variant-numeric: tabular-nums; box-shadow: 0 0 0 1.500px rgba(244, 237, 226, 0.85); transition: background-color 180ms ease-out, color 180ms ease-out; }
  /* the edge of the letters keeps them readable on snow and rock without a box */
  :global(.crystal-mark span) { position: absolute; left: 42px; opacity: 0; visibility: hidden; transition: opacity 180ms ease-out, visibility 180ms; color: #fffdf8; font: 600 16px/1.2 var(--font-serif); white-space: nowrap; -webkit-text-stroke: 3px rgba(16, 20, 29, 0.85); paint-order: stroke fill; }
  :global(.crystal-mark.named span) { opacity: 1; visibility: visible; }
  :global(.crystal-mark.flip span) { left: auto; right: 42px; }
  :global(.crystal-mark.dot b) { width: 8px; height: 8px; background: var(--paper); box-shadow: 0 0 0 1.500px rgba(18, 21, 28, 0.85); font-size: 0; }
  :global(.crystal-mark.under) { visibility: hidden; }
  :global(.crystal-mark:hover b) { background: var(--paper); color: var(--ink); }
  :global(.crystal-mark.open b) { background: var(--glow); color: var(--ink); box-shadow: 0 0 0 1.500px var(--ink); }

  @media (prefers-reduced-motion: reduce) { .map, .foot, .icon, .turn { transition: none; } }

  /* without JavaScript: no map and no working controls; PlacesText.astro is the page */
  :global(html:not(.js)) .explorer { display: none; }
  /* the server sends the wide layout; phones show it only for a moment before the island starts */
  @media (max-width: 900px), (max-height: 500px) { :global(html.js) :is(.panel), :global(html.js) .wide :is(.controls, .status, .foot) { visibility: hidden; } }
</style>
