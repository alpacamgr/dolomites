<!--
  How large things are on the way down into the hollow: a bar whose length follows the zoom, in steps of 1, 2 and 5 that
  fade into each other; and one line that says what is invented.
-->
<script lang="ts">
  let { alpha, metres, locale, uiStrings }: {
    alpha: number;
    /** size of a pixel, or null for the still picture */
    metres: number | null;
    locale: string;
    uiStrings: Record<string, string>;
  } = $props();

  const MAX = 180;
  const steps = Array.from({ length: 27 }, (_, i) => [1, 2, 5][i % 3] * 10 ** (Math.floor(i / 3) - 3));
  const name = (m: number) => {
    const [v, unit] = m >= 1000 ? [m / 1000, 'km'] : m >= 1 ? [m, 'm'] : m >= 0.01 ? [m * 100, 'cm'] : [m * 1000, 'mm'];
    return `${v.toLocaleString(locale, { maximumFractionDigits: 0 })} ${unit}`;
  };
  /** the longest bar that fits, and the next shorter one while the longest is about to leave */
  let bars = $derived.by(() => {
    if (metres === null) return [];
    const i = steps.findLastIndex((m) => m / metres <= MAX);
    const seen = Math.min(1, (MAX - steps[i] / metres) / 16);
    return [{ m: steps[i], seen }, { m: steps[i - 1], seen: 1 - seen }].filter((b) => b.seen > 0).map((b) => ({ ...b, px: b.m / metres }));
  });
</script>

<div class="scale" style:opacity={alpha}>
  {#if bars.length}
  <div class="bars" aria-hidden="true">
    {#each bars as b (b.m)}<span style:width="{b.px}px" style:opacity={b.seen}><b>{name(b.m)}</b></span>{/each}
  </div>
  {/if}
  <p>{uiStrings['stage.hollow.note']}</p>
</div>

<style>
  .scale {
    position: absolute; right: 16px; bottom: 100px; width: 284px; padding: 8px 14px 10px; display: grid; gap: 7px;
    border: 1px solid var(--line); border-radius: var(--r-btn); background: var(--card); color: var(--paper);
  }
  .bars { position: relative; height: 26px; width: 100%; }
  span { position: absolute; left: 0; bottom: 0; height: 7px; border: solid var(--paper); border-width: 0 1.5px 1.5px; }
  b { position: absolute; right: 0; bottom: 8px; font: var(--type-note); white-space: nowrap; }
  p { margin: 0; color: var(--paper-2); font: var(--type-note); }
  @media (max-width: 900px) {
    /* a floor under the cards, which pass behind it, with room for the key button */
    .scale { inset: auto 0 0; width: auto; padding: 5px 84px calc(12px + env(safe-area-inset-bottom)) 16px; gap: 3px; border-width: 1px 0 0; border-radius: 0; background: var(--ink); }
    p { font-size: 12px; line-height: 1.3; }
  }
  @media (orientation: landscape) and (max-height: 500px) {
    .scale { inset: auto 80px calc(12px + env(safe-area-inset-bottom)) auto; width: 300px; padding: 4px 12px 6px; border-width: 1px; border-radius: var(--r-btn); }
  }
</style>
