<!--
  Time rail. One markup, three positions:
   desktop          full-width bar at the bottom (axis with the chapter stops), age numeral as a plate at the top right
   phone, portrait  one card at the top: arrow, age and period, arrow, and a thin timeline
   phone, landscape one row at the top right, without the timeline
  The axis is broken: its last fifth magnifies the last ~130,000 years. Names and colours of the periods come
  from ics-chart.json.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import type { IcsChart } from '@/lib/content/ics';
  import { createAgeReader, type AgeInterval } from '@/lib/story/age';
  import { axisSpec, chapterInterval, relax, xPct, GAP_PCT } from '@/lib/story/timeAxis';
  import type { ClientChapter } from '@/lib/story/types';

  let { chapters, chapter, shownMa, interval, scene = null, undated, ics, locale, uiStrings, onjump, onstep }: {
    chapters: ClientChapter[];
    chapter: number;
    shownMa: number;
    /** the chapter's subject, read instead of one age */
    interval: AgeInterval | null;
    /** what is drawn into today's mountains in this card */
    scene?: 'sea' | 'rise' | null;
    /** what the picture shows has no known age: the clock says so */
    undated: boolean;
    ics: IcsChart | null;
    locale: string;
    uiStrings: Record<string, string>;
    onjump: (chapter: number) => void;
    onstep: (delta: number) => void;
  } = $props();

  const t = (k: string) => uiStrings[`stage.${k}`];
  // chapters, strings and chart never change on a page
  const { nf, readAge, spec, segments, stops, ticks } = untrack(() => {
    const nf = new Intl.NumberFormat(locale);
    const readAge = createAgeReader(locale, uiStrings, ics);
    const spec = axisSpec(chapters);
    const ofType = (type: string) => (ics?.intervals ?? []).filter((i) => i.type === type && i.end_ma < spec.windowMa);
    const cut = (type: string, older: number, younger: number) => ofType(type)
      .filter((i) => i.start_ma > younger && i.end_ma < older)
      .map((i) => {
        const left = xPct(Math.min(i.start_ma, older), spec);
        return { name: uiStrings[`ics_names.${i.name}`] ?? (locale === 'en' ? i.name : ''), color: i.color, left, width: xPct(Math.max(i.end_ma, younger), spec) - left };
      });
    // xPct puts the start of the inset itself on the left side of the break
    const segments = [...cut('period', spec.windowMa, spec.insetMa), ...cut('epoch', spec.insetMa - 1e-9, 0)];
    const stops = chapters.map((c, i) => {
      const iv = chapterInterval(c);
      return { i, view: c.view, title: c.title, x: xPct((iv.start_ma + iv.end_ma) / 2, spec) };
    }).slice(1);
    const ticks = [300, 250, 200, 150, 100, 50].map((ma) => ({ x: xPct(ma, spec), text: nf.format(ma) }));
    if (spec.insetMa) ticks.push({ x: xPct(spec.insetMa - 1e-9, spec), text: nf.format(spec.insetMa * 1e6) });
    ticks.push({ x: 100, text: t('rail.today') });
    return { nf, readAge, spec, segments, stops, ticks };
  });

  let axisW = $state(1000);
  let stopX = $derived(relax(stops.map((c) => (c.x / 100) * axisW), 26, 12, axisW - 12));
  let age = $derived(readAge(shownMa, interval, true));
  let marker = $derived(xPct(shownMa, spec));
  let span = $derived(interval ? [xPct(interval.start_ma, spec), xPct(interval.end_ma, spec)] : null);
  const label = (i: number) => `${t('rail.chapter').replace('{n}', String(i)).replace('{total}', String(chapters.length - 1))}: ${chapters[i].title}`;
</script>

<div class="rail">
  <button type="button" class="arrow prev" disabled={chapter <= 1} aria-label={chapter > 1 ? `${t('rail.prev')}. ${label(chapter - 1)}` : t('rail.prev')} onclick={() => onstep(-1)}>
    <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M7.5 2 3.5 6l4 4" /></svg>
  </button>

  {#key undated ? 'undated' : interval}
  <div class={['age', { ranged: interval }]}>
    {#if undated}
    <span class="numeral words">{t('hollow.undated')}</span>
    <span class="unit">{t('hollow.undated_what')}</span>
    <span class="period"><span>{t('hollow.lava')}</span></span>
    {:else}
    <span class="numeral">{age.numeral}</span>
    <span class="unit">{age.unit}</span>
    <span class="period">{#if age.color}<i style:background={age.color}></i>{/if}<span>{age.period}</span></span>
    {#if interval}<span class="map-today">{t(scene ? `age.map_${scene}` : 'age.map_today')}</span>{/if}
    {/if}
  </div>
  {/key}

  <nav class="axis" aria-label={t('rail.timeline')} bind:clientWidth={axisW}>
    <div class="ticks" aria-hidden="true">
      {#each ticks as k}<span style:left="{k.x}%">{k.text}</span>{/each}
    </div>
    {#each stops as c, n (c.i)}
      <button
        type="button"
        class={['stop', c.view]}
        style:left="{stopX[n]}px"
        aria-current={c.i === chapter ? 'step' : undefined}
        aria-label={label(c.i)}
        onclick={() => onjump(c.i)}
      ><span class="dot">{c.i}</span><span class={['tip', { left: stopX[n] < 160, right: stopX[n] > axisW - 160 }]} aria-hidden="true">{c.title}</span></button>
    {/each}
    <div class="band" aria-hidden="true">
      {#each segments as g}
        <span class="seg" style:left="{g.left}%" style:width="{g.width}%"><i style:background={g.color}></i>{#if g.width > 4.5}<b>{g.name}</b>{/if}</span>
      {/each}
      {#if spec.insetMa}<em style:left="{xPct(spec.insetMa, spec)}%" style:width="{GAP_PCT}%" title={t('rail.inset').replace('{years}', nf.format(spec.insetMa * 1e6))}></em>{/if}
    </div>
    {#if span}<div class="span" style:left="{span[0]}%" style:width="{span[1] - span[0]}%"></div>{/if}
    <div class="marker" style:transform="translateX({(marker / 100) * axisW}px)" class:off={!!span || undated}></div>
  </nav>

  <button type="button" class="arrow next" disabled={chapter >= chapters.length - 1} aria-label={chapter < chapters.length - 1 ? `${t('rail.next')}. ${label(chapter + 1)}` : t('rail.next')} onclick={() => onstep(1)}>
    <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M4.5 2l4 4-4 4" /></svg>
  </button>
</div>

<style>
  .rail {
    position: absolute; inset: auto 0 0; height: 44px; padding: 0 12px 0 100px;
    background: var(--card); border-top: 1px solid var(--line); pointer-events: auto;
  }
  button { appearance: none; padding: 0; border: 0; background: none; color: var(--glow); cursor: pointer; }

  .arrow { position: absolute; top: 0; left: 4px; display: grid; place-items: center; width: 44px; height: 44px; }
  .next { left: 48px; }
  .arrow svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }
  .arrow:disabled { opacity: 0.35; cursor: default; }
  .arrow:hover:not(:disabled) svg { stroke-width: 2.4; }

  .axis { position: relative; height: 43px; }
  .band { position: absolute; inset: 25px 0 0; }
  .seg { position: absolute; top: 0; padding-right: 1px; }
  .seg i { forced-color-adjust: none; display: block; height: 4px; }
  .seg b { display: block; overflow: hidden; color: var(--paper-2); font: 400 12px/14px var(--font-sans); white-space: nowrap; text-overflow: ellipsis; }
  em { position: absolute; top: -3px; height: 10px; background: repeating-linear-gradient(105deg, transparent 0 4px, var(--paper-2) 4px 5.5px); }
  .marker { position: absolute; left: -1px; top: 0; width: 2px; height: 31px; background: var(--paper); pointer-events: none; will-change: transform; }
  .marker { transition: opacity 400ms; }
  .marker.off { opacity: 0; }
  .numeral, .unit, .period, .map-today, .span { animation: come 400ms; }
  @keyframes come { from { opacity: 0; } }
  .span { position: absolute; top: 22px; height: 10px; min-width: 4px; border: 2px solid var(--paper); border-radius: 4px; pointer-events: none; }

  .stop { position: absolute; top: 0; width: 24px; height: 25px; margin-left: -12px; }
  .dot {
    display: grid; place-items: center; width: 20px; height: 20px; margin: 1px auto 0;
    border: 1px solid var(--glow); border-radius: 50%; background: var(--ink); font: 600 12px/1 var(--font-sans);
  }
  .terrain .dot { border-radius: 5px; }
  .stop:hover .dot, .stop[aria-current] .dot { background: var(--glow); color: var(--ink); }
  .stop[aria-current] { z-index: 1; }
  .tip {
    position: absolute; bottom: 52px; left: 50%; padding: 6px 12px; border-radius: 8px; background: var(--ink); color: var(--paper);
    font: var(--type-control); white-space: nowrap; transform: translateX(-50%); opacity: 0; transition: opacity 120ms; pointer-events: none;
  }
  .tip.left { left: 0; transform: none; }
  .tip.right { left: auto; right: 0; transform: none; }
  .stop:hover .tip, .stop:focus-visible .tip { opacity: 1; }
  .ticks {
    position: absolute; inset: -23px 0 auto; height: 22px;
    opacity: 0; transition: opacity 150ms; pointer-events: none;
  }
  .ticks::before { content: ""; position: absolute; inset: 0 -12px 0 -100px; background: var(--card); }
  .ticks span { position: absolute; color: var(--paper-2); font: 400 12px/22px var(--font-sans); white-space: nowrap; }
  .ticks span:last-child { transform: translateX(-100%); }
  .axis:hover .ticks, .axis:focus-within .ticks { opacity: 1; }

  .age {
    /* fixed box, 12 px below the header: a plate that follows its text would jump at every chapter */
    position: absolute; right: 16px; top: calc(104px - 100svh); width: 284px; padding: 14px 20px;
    display: grid; justify-items: end; border: 1px solid var(--line); border-radius: var(--r-card);
    background: var(--card); font: var(--type-control); text-align: right;
  }
  .numeral { font: var(--type-age); font-variant-numeric: tabular-nums lining-nums; letter-spacing: -0.01em; white-space: nowrap; }
  @media (min-width: 901px) { .words { font-size: 50px; } }
  .unit { margin-top: 4px; white-space: nowrap; }
  .period span { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
  .period { min-width: 0; max-width: 100%; display: flex; align-items: center; gap: 8px; min-height: 18px; color: var(--paper-2); }
  .period i { forced-color-adjust: none; flex: none; width: 10px; height: 10px; border-radius: 3px; }
  .map-today { margin-top: 2px; color: var(--paper-2); font: var(--type-note); }

  @media (max-width: 900px), (orientation: landscape) and (max-height: 500px) { .age { width: auto; border: 0; background: none; } }
  @media (max-width: 900px) {
    .rail {
      inset: max(8px, env(safe-area-inset-top)) 12px auto; height: 64px; padding: 0;
      border: 1px solid var(--line); border-radius: var(--r-card); background: var(--ink);
    }
    .arrow { top: 4px; left: 2px; }
    .next { left: auto; right: 2px; }
    .age {
      position: static; height: 54px; padding: 0 46px; align-content: center; justify-content: center; justify-items: center;
      grid-template-columns: auto minmax(0, auto); column-gap: 8px;
    }
    .unit { align-self: end; max-width: 100%; margin: 0 0 2px; font: var(--type-note); overflow: hidden; text-overflow: ellipsis; }
    .period { grid-column: 1 / -1; min-height: 16px; font: var(--type-note); }
    /* today's mountains stand under an old age: that sentence matters more than the name of the period */
    .map-today { grid-column: 1 / -1; max-width: 100%; margin: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
    .numeral { justify-self: end; }
    .unit { justify-self: start; }
    .ranged .period, .ticks, .stop, .seg b { display: none; }
    .axis { height: 6px; margin: 0 14px; }
    .band { inset: 0; }
    .marker { top: -4px; height: 12px; }
    .span { top: -4px; height: 12px; }
    em { top: -2px; height: 8px; }
  }
  /* "247–237 Millionen Jahre vor heute" in full on the smallest phones */
  @media (max-width: 380px) {
    .age { column-gap: 6px; }
    .numeral { font-size: 24px; }
  }
  @media (orientation: landscape) and (max-height: 500px) {
    .rail {
      inset: 0 max(8px, env(safe-area-inset-right)) auto auto; width: calc(56vw - 24px); height: 44px; padding: 0;
      border: 0; border-radius: 0 0 var(--r-card) var(--r-card);
    }
    .arrow { top: 0; left: 0; }
    .next { left: auto; right: 0; }
    .age {
      position: static; height: 44px; padding: 0 46px; align-content: center; align-items: center; justify-content: center; justify-items: center;
      grid-template-columns: auto minmax(0, auto); gap: 0 8px; font: var(--type-note);
    }
    .numeral { justify-self: end; font-size: 20px; line-height: 22px; }
    .unit { align-self: auto; justify-self: start; margin: 0; }
    .period, .map-today { grid-column: 1 / -1; min-height: 16px; margin: 0; font: var(--type-note); line-height: 16px; }
    .ranged .period, .axis { display: none; }
  }
  @media (forced-colors: active) {
    .marker { forced-color-adjust: none; background: CanvasText; }
    .stop[aria-current] .dot { forced-color-adjust: none; background: Highlight; color: HighlightText; }
  }
</style>
