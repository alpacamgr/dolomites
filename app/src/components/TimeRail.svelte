<!--
  Where the reader is in time: the age at the top right, and one thin line of time at the bottom with today at its right end.
   desktop          age, unit, period; the line with a small mark for every chapter, and two arrows
   phone, portrait  age and unit at the top, the bare line below them
   phone, landscape age and unit at the top right
  The line is broken: its last fifth magnifies the last ~130,000 years. The names of the periods come from ics-chart.json.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import type { IcsChart } from '@/lib/content/ics';
  import { createAgeReader, type AgeInterval } from '@/lib/story/age';
  import { axisSpec, chapterInterval, relax, xPct, GAP_PCT } from '@/lib/story/timeAxis';
  import type { ClientChapter } from '@/lib/story/types';

  let { chapters, chapter, shownMa, interval, undated, ics, locale, uiStrings, onjump, onstep }: {
    chapters: ClientChapter[];
    chapter: number;
    shownMa: number;
    /** the chapter's subject, read instead of one age */
    interval: AgeInterval | null;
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
  const { readAge, spec, line, periods, stops } = untrack(() => {
    const spec = axisSpec(chapters);
    const periods = (ics?.intervals ?? []).filter((i) => i.type === 'period' && i.end_ma < spec.windowMa);
    const stops = chapters.map((c, i) => {
      const iv = chapterInterval(c);
      return { i, x: xPct((iv.start_ma + iv.end_ma) / 2, spec) };
    }).slice(1);
    // xPct puts the start of the inset itself on the left side of the break
    const gap = spec.insetMa ? xPct(spec.insetMa, spec) : 100;
    const line = spec.insetMa ? [[0, gap], [gap + GAP_PCT, 100]] : [[0, 100]];
    return { readAge: createAgeReader(locale, uiStrings, ics), spec, line, periods, stops };
  });

  let axisW = $state(800);
  let stopX = $derived(relax(stops.map((c) => (c.x / 100) * axisW), 24, 6, axisW - 6));
  let age = $derived(readAge(shownMa, interval, true));
  let marker = $derived(xPct(shownMa, spec));
  let span = $derived(interval ? [xPct(interval.start_ma, spec), xPct(interval.end_ma, spec)] : null);
  /** the period the reader is in, brighter on the line; its name stands with the age */
  let period = $derived(interval ? undefined : periods.find((p) => shownMa <= p.start_ma && shownMa >= p.end_ma));
  const label = (i: number) => `${t('rail.chapter').replace('{n}', String(i)).replace('{total}', String(chapters.length - 1))}: ${chapters[i].title}`;
</script>

{#key undated ? 'undated' : interval}
<div class="age">
  <span class="numeral">{undated ? t('hollow.undated') : age.numeral}</span>
  <span class="unit">{undated ? t('hollow.undated_what') : age.unit}</span>
  {#if !undated}<span class="period">{age.period}</span>{/if}
</div>
{/key}

<div class="rail">
  <button type="button" class="arrow" disabled={chapter <= 1} aria-label={chapter > 1 ? `${t('rail.prev')}. ${label(chapter - 1)}` : t('rail.prev')} onclick={() => onstep(-1)}>
    <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M12 5l-5 5 5 5" /></svg>
  </button>
  <button type="button" class="arrow" disabled={chapter >= chapters.length - 1} aria-label={chapter < chapters.length - 1 ? `${t('rail.next')}. ${label(chapter + 1)}` : t('rail.next')} onclick={() => onstep(1)}>
    <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M8 5l5 5-5 5" /></svg>
  </button>

  <nav class="axis" aria-label={t('rail.timeline')} bind:clientWidth={axisW}>
    <div aria-hidden="true">
      {#each line as [from, to]}<i style:left="{from}%" style:width="{to - from}%"></i>{/each}
      {#if period && !undated}
        {@const from = xPct(Math.min(period.start_ma, spec.windowMa), spec)}
        {#key period}<i class="period-now" style:left="{from}%" style:width="{xPct(period.end_ma, spec) - from}%"></i>{/key}
      {/if}
    </div>
    {#each stops as c, n (c.i)}
      <button
        type="button"
        class={['stop', { left: stopX[n] < 160, right: stopX[n] > axisW - 160 }]}
        style:left="{stopX[n]}px"
        aria-current={c.i === chapter ? 'step' : undefined}
        aria-label={label(c.i)}
        onclick={() => onjump(c.i)}
      ><span aria-hidden="true">{chapters[c.i].title}</span></button>
    {/each}
    {#if span && !undated}<div class="span" style:left="{span[0]}%" style:width="{span[1] - span[0]}%"></div>{/if}
    <div class="marker" style:transform="translateX({(marker / 100) * axisW}px)" class:off={!!span || undated}></div>
  </nav>
  <span class="today" aria-hidden="true">{t('rail.today')}</span>
</div>

<style>
  .age {
    position: absolute; right: var(--edge); top: calc(var(--edge) - 7px); display: grid; justify-items: end;
    color: var(--paper); font: 400 14px/20px var(--font-sans); white-space: nowrap; animation: come 250ms ease-out;
  }
  .numeral { font: var(--type-age); font-variant-numeric: tabular-nums lining-nums; letter-spacing: -0.01em; }
  .unit { margin-top: 6px; }
  .period { color: var(--quiet); }
  @keyframes come { from { opacity: 0; } }

  .rail {
    position: absolute; left: calc(var(--edge) - 15px); right: calc(var(--edge) + 480px); bottom: calc(var(--edge) - 22px); height: 44px;
    display: flex; align-items: center; pointer-events: auto;
  }
  button { appearance: none; padding: 0; border: 0; background: none; color: var(--quiet); cursor: pointer; }
  .arrow { flex: none; display: grid; place-items: center; width: 44px; height: 44px; border-radius: var(--r-btn); transition: color 150ms ease-out; }
  .arrow + .arrow { margin: 0 14px 0 -8px; }
  .arrow svg { width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round; }
  .arrow:hover:not(:disabled) { color: var(--paper); }
  .arrow:active:not(:disabled) { color: var(--glow); }
  .arrow:disabled { opacity: 0.35; cursor: default; }

  .axis { position: relative; flex: 1; height: 44px; }
  i { position: absolute; top: 21px; height: 2px; border-radius: 1px; background: rgba(244, 237, 226, 0.4); }
  .period-now { background: var(--paper); animation: come 250ms ease-out; }
  .today { margin-left: 14px; color: var(--quiet); font: 400 14px/20px var(--font-sans); }

  .stop { position: absolute; top: 0; width: 24px; height: 44px; margin-left: -12px; }
  .stop::before {
    content: ""; position: absolute; left: 11px; top: 17px; width: 2px; height: 10px; border-radius: 1px; background: var(--quiet);
    transition: transform 150ms ease-out;
  }
  .stop:hover::before, .stop:focus-visible::before, .stop[aria-current]::before { transform: scaleY(1.6); background: var(--paper); }
  .stop span {
    position: absolute; top: 32px; left: 50%; transform: translateX(-50%); color: var(--paper); font: 400 14px/20px var(--font-sans); white-space: nowrap;
    opacity: 0; transition: opacity 150ms ease-out; pointer-events: none;
  }
  .stop.left span { left: 0; transform: none; }
  .stop.right span { left: auto; right: 0; transform: none; }
  .stop:hover span, .stop:focus-visible span { opacity: 1; }

  /* the reader's place, the one warm thing on the line */
  .marker, .span { position: absolute; background: var(--glow); pointer-events: none; }
  .marker { left: -5px; top: 17px; width: 10px; height: 10px; border-radius: 50%; will-change: transform; transition: opacity 250ms ease-out; }
  .marker.off { opacity: 0; }
  .span { top: 20px; height: 4px; min-width: 10px; border-radius: 2px; animation: come 250ms ease-out; }

  @media (min-width: 901px) and (max-width: 1279px) { .rail { right: var(--edge); } }
  @media (max-width: 900px) and (orientation: portrait) {
    .age { left: var(--edge); right: var(--edge); top: max(14px, env(safe-area-inset-top)); display: flex; align-items: baseline; gap: 8px; }
    .unit { margin: 0; overflow: hidden; text-overflow: ellipsis; }
    .rail { inset: calc(max(14px, env(safe-area-inset-top)) + 40px) var(--edge) auto; height: 12px; }
    .axis { height: 12px; }
    i { top: 5px; }
    .marker { top: 1px; }
    .span { top: 4px; }
    .period, .arrow, .stop, .today { display: none; }
  }
  @media (orientation: landscape) and (max-height: 500px) {
    .age { right: calc(var(--edge) + env(safe-area-inset-right)); top: 12px; }
    .numeral { font-size: 28px; }
    .unit { margin-top: 0; }
    .period, .rail { display: none; }
  }
  @media (prefers-reduced-motion: reduce) { .age, .period-now, .span { animation: none; } .marker, .stop::before, .stop span { transition: none; } }
  @media (forced-colors: active) {
    i, .stop::before { forced-color-adjust: none; background: CanvasText; }
    .marker, .span { forced-color-adjust: none; background: Highlight; }
  }
</style>
