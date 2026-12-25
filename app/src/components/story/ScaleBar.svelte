<!-- How large things are on the way down to the find and into the hollow: a bar whose length follows the zoom, in steps of 1, 2 and 5 that fade into each other; the numbers one after the other. -->
<script lang="ts">
  let { alpha, metres, locale }: {
    alpha: number;
    /** size of a pixel */
    metres: number;
    locale: string;
  } = $props();

  const MAX = 180;
  const steps = Array.from({ length: 27 }, (_, i) => [1, 2, 5][i % 3] * 10 ** (Math.floor(i / 3) - 3));
  const name = (m: number) => {
    const [v, unit] = m >= 1000 ? [m / 1000, 'km'] : m >= 1 ? [m, 'm'] : m >= 0.01 ? [m * 100, 'cm'] : [m * 1000, 'mm'];
    return `${v.toLocaleString(locale, { maximumFractionDigits: 0 })} ${unit}`;
  };
  /** the longest bar that fits, and the next shorter one while the longest is about to leave */
  let bars = $derived.by(() => {
    const i = steps.findLastIndex((m) => m / metres <= MAX);
    const seen = Math.min(1, (MAX - steps[i] / metres) / 8);
    return [{ m: steps[i], seen }, { m: steps[i - 1], seen: 1 - seen }].filter((b) => b.seen > 0).map((b) => ({ ...b, px: b.m / metres }));
  });
</script>

<div class="scale" style:opacity={alpha} aria-hidden="true">
  {#each bars as b (b.m)}<span style:width="{b.px}px" style:opacity={b.seen}><b style:opacity={2 * b.seen - 1}>{name(b.m)}</b></span>{/each}
</div>

<style>
  .scale { animation: come 500ms ease-out; position: absolute; right: var(--edge); bottom: calc(var(--edge) + 40px); width: 180px; height: 26px; color: var(--paper); }
  .scale::before { content: ""; position: absolute; inset: -56px -48px -40px -110px; background: radial-gradient(closest-side, rgba(18, 21, 28, 0.72) 35%, rgba(18, 21, 28, 0.36) 65%, transparent); }
  @keyframes come { from { opacity: 0; } }
  span { position: absolute; right: 0; bottom: 0; height: 6px; border: solid; border-width: 0 1.5px 1.5px; }
  b { position: absolute; right: 0; bottom: 8px; font: 400 14px/1.3 var(--font-sans); white-space: nowrap; }
  @media (prefers-reduced-motion: reduce) { .scale { animation: none; } }
  @media (max-width: 1279px) and (min-width: 901px) { .scale { bottom: calc(var(--edge) + 72px); } }
  @media (max-width: 900px) and (orientation: portrait) { .scale { inset: calc(var(--rail-end) + 16px) var(--edge) auto auto; } }
  @media (orientation: landscape) and (max-height: 500px) { .scale { right: calc(var(--edge) + env(safe-area-inset-right)); bottom: 52px; } }
</style>
