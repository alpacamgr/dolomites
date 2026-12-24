<!--
  The crystal explorer (brief section 8). The map fills the window; one content area shows the introduction, a mineral,
  the place card or the game. Desktop: a panel at the left with the rules at its foot. Phone: the site's Sheet, with the
  rules in a note just above it. The list of finds is plain HTML in the page (FindsList.astro); this island opens it.
-->
<script lang="ts" module>
  /** panel at the left; everything smaller, and flat landscape windows, use the sheet */
  const WIDE = '(min-width: 901px) and (min-height: 501px)';
  const PANEL_W = 380;
</script>

<script lang="ts">
  import { onMount, tick, untrack, type Snippet } from 'svelte';
  import Sheet, { type SheetHeight } from '../ui/Sheet.svelte';
  import LabelBadge from '../ui/LabelBadge.svelte';
  import GameResult from './GameResult.svelte';
  import Intro from './Intro.svelte';
  import MineralCard from './MineralCard.svelte';
  import PlaceCard from './PlaceCard.svelte';
  import RulesNote from './RulesNote.svelte';
  import type { CrystalMap } from '@/lib/crystals/map';
  import { describe, type Place } from '@/lib/crystals/place';
  import type { CrystalGrid, LngLat } from '@/lib/crystals/score';
  import { makeT, type Strings } from '@/lib/crystals/text';
  import type { Find, Lang, Mineral } from '@/lib/crystals/types';
  import type { LicenseLink } from '@/lib/story/licenseText';

  let { lang, uiStrings, finds, minerals, licenses, languages }: {
    lang: Lang; uiStrings: Strings; finds: Find[]; minerals: Mineral[]; licenses: LicenseLink[];
    /** phones: the header with its language links is not shown there */
    languages?: Snippet;
  } = $props();
  const t = $derived(makeT(uiStrings));

  type View = 'intro' | 'place' | 'mineral' | 'game' | 'result';
  let view = $state<View>('intro');
  let wide = $state(true);
  let height = $state<SheetHeight>('closed');
  let cover = $state({ right: 0, bottom: 0 });
  let rulesOpen = $state(true);

  let mapState = $state<'loading' | 'ready' | 'failed' | 'lost'>('loading');
  let place = $state.raw<Place | null>(null);
  /** why there is no place card for the last press */
  let trouble = $state<'outside' | 'loading' | 'failed' | null>(null);
  let mineral = $state.raw<Mineral | null>(null);
  let flags = $state.raw<Place[]>([]);
  let missed = $state(false);
  let flat = $state(false);
  let bearing = $state(160);
  let hasPhoto = $state(false);
  let photo = $state(false);
  let credits = $state.raw<string[]>([]);

  let el: HTMLDivElement;
  let panelEl = $state<HTMLElement>();
  let rulesH = $state(0);
  let map: CrystalMap | null = null;
  let grid: CrystalGrid | null = null;
  let gridJob: Promise<CrystalGrid> | null = null;

  const title = $derived(
    view === 'place' ? (trouble === 'outside' ? t('place.outside') : trouble ? t('place.rock')
      : place?.site ? t('place.site_title') : t(`class.${place?.cell.class ?? 'none'}.name`))
    : view === 'mineral' ? mineral!.name[lang]
    : view === 'game' ? t(`game.left.${3 - flags.length}`)
    : view === 'result' ? t(`game.result.${flags.filter((f) => f.cell.class === 2).length}`)
    : t('layer'),
  );

  /** pixels of the map that are covered right now */
  function covered() {
    return wide
      ? { top: 48, right: 60, bottom: rulesH + 16, left: PANEL_W + 32 }
      : { top: 56, right: cover.right, bottom: cover.bottom + (cover.right ? 0 : rulesOpen ? 60 : rulesH), left: 0 };
  }

  // an open sheet needs the room: fold the rules to their first sentence
  $effect(() => {
    if (!wide && (height === 'half' || height === 'full')) rulesOpen = false;
  });
  // the sheet grew over the pin, or the panel changed: bring the place back into view
  $effect(() => {
    void [cover.bottom, cover.right, wide];
    const p = untrack(() => (view === 'place' ? place : null));
    if (p) map?.keepVisible(p.lngLat, untrack(covered));
  });

  /** the part of the window the camera rests in while nothing is pressed */
  function frame() {
    if (wide) return { top: 48, right: 0, bottom: 110, left: PANEL_W + 16 };
    return cover.right ? { top: 0, right: cover.right, bottom: 0, left: 0 } : { top: 40, right: 0, bottom: 230, left: 0 };
  }

  function getGrid() {
    gridJob ??= import('@/lib/crystals/data').then((d) => d.loadGrid()).then((g) => (grid = g));
    gridJob.catch(() => (gridJob = null)); // the next press tries again
    return gridJob;
  }

  function setHash(p: LngLat | null) {
    const hash = p ? `#p=${p[1].toFixed(5)},${p[0].toFixed(5)}&z=${map!.getZoom().toFixed(1)}` : location.pathname;
    history.replaceState(null, '', hash);
  }
  function readHash(): { p: LngLat; z: number } | null {
    const q = new URLSearchParams(location.hash.slice(1));
    const [lat, lon] = (q.get('p') ?? '').split(',').map(Number);
    if (!q.has('p') || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;
    return { p: [lon, lat], z: Math.min(15, Math.max(11, Number(q.get('z')) || 13.5)) };
  }

  const afterPaint = (fn: () => void) => requestAnimationFrame(() => setTimeout(fn));

  function scrollTop() {
    afterPaint(() => (wide ? panelEl : document.querySelector('.sheet .content'))?.scrollTo(0, 0));
  }

  async function press(p: LngLat, move = true) {
    if (view === 'result') { flags = []; map!.setFlags([]); }
    if (view === 'game') return void placeFlag(p);
    rulesOpen = wide;
    view = 'place';
    if (!grid) {
      place = null;
      trouble = 'loading';
    }
    map!.select(p, null);
    if (!wide && height === 'closed') height = 'peek';
    try {
      const g = grid ?? (await getGrid());
      const found = describe(g, finds, p);
      trouble = found ? null : 'outside';
      place = found;
      setHash(found ? p : null);
      // the answer first; the outline takes longer and can follow a frame later
      if (found) afterPaint(() => { if (place === found) map!.select(p, g.outline(found.index)); });
    } catch {
      trouble = 'failed';
    }
    scrollTop();
    if (move) afterPaint(() => map?.keepVisible(p, covered()));
  }

  async function placeFlag(p: LngLat) {
    const found = describe(grid ?? (await getGrid()), finds, p);
    missed = !found;
    if (!found || flags.length === 3) return;
    flags = [...flags, found];
    map!.setFlags(flags.map((f) => f.lngLat));
    if (flags.length < 3) return;
    view = 'result';
    map!.colours(true);
    if (!wide) {
      height = 'half';
      void tick().then(() => afterPaint(() => map?.showAll(flags.map((f) => f.lngLat), covered())));
    }
    scrollTop();
  }

  function play() {
    // the pressed button goes away: a keyboard player continues on the map
    const byKey = document.activeElement?.matches(':focus-visible');
    clearPlace();
    flags = [];
    missed = false;
    map?.setFlags([]);
    view = 'game';
    rulesOpen = wide;
    if (!wide) height = 'peek';
    void getGrid().catch(() => {});
    map?.colours(false);
    scrollTop();
    if (byKey) el.querySelector('canvas')?.focus();
  }
  function undo() {
    flags = flags.slice(0, -1);
    map?.setFlags(flags.map((f) => f.lngLat));
  }
  function clearPlace() {
    place = null;
    trouble = null;
    map?.select(null, null);
    if (map) setHash(null);
  }
  /** Back to the introduction from any view. */
  function home() {
    clearPlace();
    if (view === 'game') map?.colours(true);
    flags = [];
    map?.setFlags([]);
    view = 'intro';
    scrollTop();
  }
  function goTo(p: LngLat, zoom?: number) {
    flags = [];
    map?.setFlags([]);
    view = 'place';
    void press(p, false).then(() => requestAnimationFrame(() => map?.show(p, covered(), zoom)));
  }
  const goToFind = (f: Find) => map && goTo([f.lon!, f.lat!], f.display === 'ring' ? 14.5 : 13.4);

  function openMineral(m: Mineral) {
    mineral = m;
    view = 'mineral';
    scrollTop();
  }

  // ---------- the list of finds, static HTML outside this island ----------
  let listOpener: HTMLElement | null = null;
  function list(on: boolean) {
    if (on) listOpener = document.activeElement as HTMLElement;
    document.documentElement.classList.toggle('list-open', on);
    for (const node of document.querySelectorAll<HTMLElement>('.site-header, .explorer, .sheet')) node.inert = on;
    if (on) document.getElementById('finds-title')?.focus();
    else listOpener?.focus();
  }
  function documentClick(e: MouseEvent) {
    const target = e.target as Element;
    if (target.closest('[data-list-open]')) list(true);
    else if (target.closest('[data-list-close]')) list(false);
    const id = target.closest<HTMLElement>('[data-find]')?.dataset.find;
    const find = id && finds.find((f) => f.id === id);
    if (find) { list(false); goToFind(find); }
  }
  function windowKey(e: KeyboardEvent) {
    if (e.key !== 'Escape' || e.defaultPrevented) return;
    if (document.documentElement.classList.contains('list-open')) list(false);
    else if (wide && view !== 'intro') home();
  }

  onMount(() => {
    const mq = window.matchMedia(WIDE);
    const layout = () => {
      wide = mq.matches;
      height = wide ? 'closed' : height === 'closed' ? 'peek' : height;
      rulesOpen = wide || (view === 'intro' && window.innerHeight > 500);
      void tick().then(() => map?.frame(frame()));
    };
    layout();
    mq.addEventListener('change', layout);

    let gone = false;
    (async () => {
      const { createCrystalMap } = await import('@/lib/crystals/map');
      await tick();
      const made = await createCrystalMap(el, {
        lang, finds,
        touch: window.matchMedia('(pointer: coarse)').matches,
        reduceMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
        padding: frame(),
        startZoom: wide || window.innerWidth > window.innerHeight ? 11.7 : 11.25,
        onCredits: (lines) => { if (lines.join() !== credits.join()) credits = lines; },
        onPress: (p) => void press(p),
        onGesture: () => { if (!wide) rulesOpen = false; },
        onTurn: (b, pitch) => { bearing = b; flat = pitch < 20; },
        onLost: () => (mapState = 'lost'),
      });
      if (gone) return made.dispose();
      map = made;
      el.querySelector('canvas')?.setAttribute('aria-label', t('map_label'));
      await made.ready;
      mapState = 'ready';
      const at = readHash();
      if (at) goTo(at.p, at.z);
      void getGrid().then((g) => made.setGrid(g)).catch(() => {});
      hasPhoto = await made.hasPhoto();
    })().catch((err) => {
      console.warn('[crystals] no map:', err);
      mapState = 'failed';
      document.documentElement.classList.add('no-map'); // the list hides its "show on the map"
    });
    const resize = () => map?.resize();
    window.addEventListener('resize', resize);
    return () => {
      gone = true;
      mq.removeEventListener('change', layout);
      window.removeEventListener('resize', resize);
      map?.dispose();
    };
  });
</script>

<svelte:document onclick={documentClick} />
<svelte:window onkeydown={windowKey} />

{#snippet content()}
  {#if view === 'intro'}
    <Intro {t} {lang} {uiStrings} {minerals} phone={!wide} {credits} {licenses} {languages} onplay={mapState === 'failed' ? undefined : play} onmineral={openMineral} onlist={() => list(true)} />
  {:else if view === 'mineral'}
    <MineralCard {t} {lang} mineral={mineral!} {finds} {licenses} onfind={mapState === 'failed' ? undefined : goToFind} />
    {#if !wide}<button type="button" class="btn" onclick={home}>{t('place.back')}</button>{/if}
  {:else if view === 'game'}
    <p class="game-row">
      <button type="button" class="btn" onclick={undo} disabled={!flags.length}>{t('game.undo')}</button>
      <button type="button" class="btn" onclick={home}>{t('game.stop')}</button>
    </p>
    <p class="text">{t('game.intro')}</p>
    <p class="text muted">{t('game.hint')}</p>
  {:else if view === 'result'}
    <GameResult {t} {lang} {uiStrings} {flags} onagain={play} ondone={home} onflag={(f) => goTo(f.lngLat)} />
  {:else if place}
    <PlaceCard {t} {lang} {uiStrings} {place} />
    {#if !wide}<button type="button" class="btn" onclick={home}>{t('place.back')}</button>{/if}
  {:else}
    <p class="text">{t(trouble === 'outside' ? 'place.outside_text' : trouble === 'failed' ? 'place.failed' : 'place.loading')}</p>
  {/if}
{/snippet}

<div class="explorer" class:wide style:--cover={`${wide ? 0 : cover.bottom}px`} style:--side={`${wide ? 0 : cover.right}px`}>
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
      <div class="top" bind:this={panelEl}>
        {#if view === 'intro'}
          <h1>{t('page_title')}</h1>
          <p class="question">{t('question')}</p>
        {:else}
          <button type="button" class="back" onclick={home}>
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3L5 8l5 5" /></svg>{t(view === 'game' ? 'game.stop' : 'place.back')}
          </button>
          <h2>{title}</h2>
        {/if}
        {@render content()}
      </div>
    </aside>
    <div class="foot" bind:clientHeight={rulesH}><RulesNote {t} {lang} /></div>
  {:else}
    <div class="bar">
      <a href={`/${lang}/`} aria-label={t('back')}><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3L5 8l5 5" /></svg></a>
      <h1>{t('page_title')}</h1>
    </div>
    <div class="note" bind:clientHeight={rulesH}><RulesNote {t} {lang} bind:open={rulesOpen} foldable /></div>
    <Sheet bind:height {title} {uiStrings} grabFocus={false} oncover={(c) => (cover = c)}>{@render content()}</Sheet>
  {/if}

  {#if photo}<p class="photo-credit" style:--above={`${rulesH + 28}px`}><LabelBadge label="observed" {uiStrings} /> {t('credits.photo')}</p>{/if}

  {#if view === 'game' && (missed || !flags.length)}
    <p class="banner" role="status">{missed ? `${t('place.outside')}. ${t('place.outside_text')}` : wide ? t('game.intro') : `${t('game.intro')} ${t('game.hint')}`}</p>
  {/if}
  <p class="sr-only" role="status">{view === 'place' && !trouble ? `${title}. ${place?.cell.unit?.[`name_${lang}`] ?? ''}` : view === 'game' || view === 'result' ? title : ''}</p>

  <div class="controls" role="group" aria-label={t('controls.group')} style:--above={`${rulesH + 8}px`}>
    {#if wide && mapState !== 'failed'}
      <button type="button" aria-label={t('controls.in')} title={t('controls.in')} onclick={() => map?.zoom(1)}><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14" /></svg></button>
      <button type="button" aria-label={t('controls.out')} title={t('controls.out')} onclick={() => map?.zoom(-1)}><svg viewBox="0 0 24 24"><path d="M5 12h14" /></svg></button>
    {/if}
    {#if mapState !== 'failed'}
      <button type="button" aria-label={t(flat ? 'controls.tilted' : 'controls.flat')} title={t(flat ? 'controls.tilted' : 'controls.flat')} onclick={() => map?.tilt()}>
        <svg class="compass" viewBox="0 0 24 24" style:transform={`rotate(${-bearing}deg)`}><circle cx="12" cy="12" r="10.5" /><path class="n" d="M12 4l3.2 8H8.8z" /><path d="M8.8 12h6.4L12 20z" /></svg>
      </button>
    {/if}
    {#if hasPhoto}
      <button type="button" aria-pressed={photo} aria-label={t(photo ? 'controls.photo_off' : 'controls.photo_on')} title={t(photo ? 'controls.photo_off' : 'controls.photo_on')} onclick={() => map!.photo((photo = !photo))}>
        <svg viewBox="0 0 24 24"><path d="M4 7h4l2-2h4l2 2h4v12H4z" /><circle cx="12" cy="13" r="3.4" /></svg>
      </button>
    {/if}
    {#if !wide}
      <button type="button" aria-label={t('key.open')} onclick={() => { if (view === 'place' || view === 'mineral') home(); height = 'half'; }}>
        <svg viewBox="0 0 24 24"><path d="M4 6h3M4 12h3M4 18h3M11 6h9M11 12h9M11 18h9" /></svg>
      </button>
    {/if}
  </div>
</div>

<style>
  .explorer { position: fixed; inset: 0; overflow: hidden; background: linear-gradient(#2b3a52, #6f5f62 34%, #4a4552 46%, #2a2c38); color: var(--paper); }
  .map { position: absolute; inset: 0; opacity: 0; forced-color-adjust: none; transition: opacity 500ms; }
  .map.ready { opacity: 1; }
  .map :global(canvas:focus-visible) { outline: 2px solid var(--glow); outline-offset: -3px; }

  .cross { position: absolute; display: none; inset: 0 var(--side) var(--cover) 0; place-items: center; pointer-events: none; }
  .wide .cross { left: 396px; top: 48px; bottom: 110px; } /* the same box as frame() */
  .map:has(:global(canvas:focus-visible)) + .cross { display: grid; }
  .cross i, .cross span { grid-area: 1 / 1; }
  .cross i { width: 34px; height: 34px; background: linear-gradient(#fff, #fff) center / 2px 100% no-repeat, linear-gradient(#fff, #fff) center / 100% 2px no-repeat; filter: drop-shadow(0 0 2px #000); }
  .cross span { margin-top: 74px; padding: 4px 10px; border-radius: 99px; background: var(--card); font: var(--type-note); }

  :global(.explorer .tg-cross) { display: none !important; } /* the engine's own cross; this page has one with a hint */

  .status { position: absolute; inset: 0 var(--side) var(--cover) 0; display: grid; place-content: center; justify-items: center; gap: 12px; padding: 24px; text-align: center; pointer-events: none; }
  .wide .status { left: 396px; }
  .status p { margin: 0; max-width: 40ch; padding: 10px 16px; border-radius: 12px; background: var(--card); font: var(--type-control); }
  .status button { pointer-events: auto; }

  .panel {
    position: absolute; inset: calc(var(--bar-h) + 12px) auto 16px 16px; width: 380px; display: flex; flex-direction: column;
    border: 1px solid var(--line); border-radius: var(--r-card); background: var(--card); overflow: hidden;
  }
  .top { --pad: 24px; flex: 1; min-height: 0; padding: 20px var(--pad) 32px; overflow-y: auto; mask-image: linear-gradient(#000 calc(100% - 32px), transparent); scrollbar-width: thin; scrollbar-color: rgba(244, 237, 226, 0.3) transparent; }
  /* law and safety: a strip of its own under the map, so that the key above has the whole panel */
  .foot { position: absolute; left: 412px; right: 16px; bottom: 16px; max-width: 920px; padding: 12px 18px 13px; border: 1px solid var(--line); border-radius: var(--r-card); background: var(--card); }
  .foot :global(.rules) { display: grid; grid-template-columns: 1.7fr 1fr; gap: 6px 28px; }
  .foot :global(p) { margin: 0; }
  .foot :global(.small) { grid-column: 1 / -1; }
  .panel h1 { margin: 0 0 6px; font: 600 30px/1.1 var(--font-serif); }
  .panel h2 { margin: 2px 0 6px; font: 600 28px/1.12 var(--font-serif); }
  .question { margin: 0 0 10px; font: 400 18px/1.35 var(--font-serif); color: var(--paper-2); }
  .back { display: inline-flex; align-items: center; gap: 6px; min-height: 44px; margin: -10px 0 0 -4px; padding: 0 10px 0 0; border: 0; background: none; color: var(--glow); font: var(--type-control); cursor: pointer; }
  svg { width: 22px; height: 22px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
  .back svg { width: 16px; height: 16px; }

  .bar { position: absolute; inset: max(8px, env(safe-area-inset-top)) var(--side) auto 0; display: flex; align-items: center; justify-content: center; min-height: 48px; padding: 0 64px; pointer-events: none; }
  .bar a { position: absolute; left: max(12px, env(safe-area-inset-left)); display: grid; place-items: center; width: 48px; height: 48px; border-radius: 50%; background: var(--card); color: var(--glow); pointer-events: auto; }
  .bar h1 { margin: 0; padding: 8px 16px 9px; border-radius: 99px; background: var(--card); font: 600 17px/1.2 var(--font-serif); text-align: center; }

  @media (max-width: 380px) { .bar { padding: 0 12px 0 68px; } }

  .note { position: absolute; left: 8px; bottom: 6px; width: min(100vw - 16px - var(--side), 616px); padding: 10px 12px; border: 1px solid var(--line); border-radius: 12px; background: var(--card); transform: translateY(calc(-1 * max(var(--cover), env(safe-area-inset-bottom)))); transition: transform 220ms cubic-bezier(0.3, 0, 0.1, 1); }
  @media (min-width: 640px) { .note { left: max(12px, (100vw - 616px - var(--side)) / 2); } }

  .banner { position: absolute; top: calc(max(8px, env(safe-area-inset-top)) + 56px); left: 12px; right: calc(12px + var(--side)); max-width: 460px; margin: 0 auto; padding: 12px 16px; border-radius: 12px; background: var(--card); font: 400 15px/1.45 var(--font-sans); text-align: center; pointer-events: none; }
  .wide .banner { left: 412px; right: 76px; top: 64px; }

  .photo-credit { position: absolute; top: calc(max(8px, env(safe-area-inset-top)) + 54px); left: 12px; right: calc(72px + var(--side)); margin: 0 auto; width: fit-content; padding: 5px 10px; border-radius: 10px; background: var(--card); font: 400 12px/1.5 var(--font-sans); color: var(--paper-2); }
  .wide .photo-credit { top: auto; bottom: var(--above); left: 412px; right: 16px; margin-left: 0; }

  .controls { position: absolute; right: calc(12px + var(--side)); bottom: 8px; display: grid; gap: 8px; transform: translateY(calc(-1 * (max(var(--cover), env(safe-area-inset-bottom)) + var(--above)))); transition: transform 220ms cubic-bezier(0.3, 0, 0.1, 1); }
  .wide .controls { top: 64px; right: 16px; bottom: auto; transform: none; }
  .controls button { display: grid; place-items: center; width: 48px; height: 48px; border: 1px solid var(--line); border-radius: 12px; background: var(--card); color: var(--glow); cursor: pointer; }
  .wide .controls button { width: 44px; height: 44px; }
  .controls button:hover { background: var(--ink); }
  .controls [aria-pressed="true"], .controls [aria-pressed="true"]:hover { background: var(--glow); color: var(--ink); }
  @media (forced-colors: active) { .controls [aria-pressed="true"] { forced-color-adjust: none; background: Highlight; color: HighlightText; } }
  .compass { width: 28px; height: 28px; stroke-width: 1.4; }
  .n { fill: currentColor; }

  .game-row { display: flex; gap: 10px; margin: 0 0 14px; }
  .game-row .btn { flex: 1; padding: 6px 10px; }
  .game-row .btn:disabled { opacity: 0.45; cursor: default; }
  .text { margin: 0 0 12px; font: 400 15px/1.5 var(--font-sans); }
  .muted { color: var(--paper-2); }
  .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }

  :global(.crystal-pin) { width: 18px; height: 18px; border: 3px solid #fff; border-radius: 50%; background: var(--ink); box-shadow: 0 0 0 2px rgba(18, 21, 28, 0.7), 0 2px 8px rgba(0, 0, 0, 0.6); pointer-events: none; }
  :global(.crystal-flag) { width: 30px; height: 40px; pointer-events: none; filter: drop-shadow(0 2px 3px rgba(0, 0, 0, 0.6)); }
  :global(.crystal-flag svg) { width: 30px; height: 40px; }
  :global(.crystal-flag .pole) { stroke: #fff8ee; stroke-width: 2.6; stroke-linecap: round; }
  :global(.crystal-flag .cloth) { fill: #fff8ee; }
  :global(.crystal-flag b) { position: absolute; left: 9px; top: 3px; font: 600 14px/16px var(--font-serif); color: var(--ink); }

  @media (prefers-reduced-motion: reduce) { .map, .note, .controls { transition: none; } }

  /* without JavaScript: no map, the panel is the top of a normal page */
  :global(html:not(.js)) .explorer { position: static; background: var(--ink); }
  :global(html:not(.js)) :is(.map, .status, .controls, .cross), :global(html:not(.js) .panel .btn) { display: none; }
  :global(html:not(.js)) :is(.panel, .foot) { position: static; width: auto; max-width: 720px; margin: 60px auto 0; border: 0; }
  :global(html:not(.js)) .foot { margin-top: 0; }
  /* the server sends the wide layout; phones show it only for a moment before the island starts */
  @media (max-width: 900px), (max-height: 500px) { :global(html.js) :is(.panel, .foot), :global(html.js) .wide :is(.controls, .status) { visibility: hidden; } }
</style>
