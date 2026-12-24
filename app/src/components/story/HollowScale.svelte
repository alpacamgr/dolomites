<!--
  How large things are on the way down into the hollow: a bar whose length follows the zoom, in steps of 1, 2 and 5 that
  fade into each other; and one line that says what is invented.
-->
<script lang="ts">
  let { alpha, metres, locale, uiStrings }: {
    alpha: number;
    /** size of a pixel */
    metres: number;
    locale: string;
    uiStrings: Record<string, string>;
  } = $props();

  const steps = Array.from({ length: 27 }, (_, i) => [1, 2, 5][i % 3] * 10 ** (Math.floor(i / 3) - 3));
  const name = (m: number) => {
    const [v, unit] = m >= 1000 ? [m / 1000, 'km'] : m >= 1 ? [m, 'm'] : m >= 0.01 ? [m * 100, 'cm'] : [m * 1000, 'mm'];
    return `${v.toLocaleString(locale, { maximumFractionDigits: 0 })} ${unit}`;
  };
  const ramp = (a: number, b: number, x: number) => Math.min(1, Math.max(0, (x - a) / (b - a)));
  let bars = $derived(steps
    .map((m) => ({ m, px: m / metres }))
    .map((s) => ({ ...s, seen: ramp(46, 62, s.px) * ramp(150, 118, s.px) }))
    .filter((s) => s.seen > 0));
</script>

<div class="scale" style:opacity={alpha}>
  <div class="bars" aria-hidden="true">
    {#each bars as b (b.m)}<span style:width="{b.px}px" style:opacity={b.seen}><b>{name(b.m)}</b></span>{/each}
  </div>
  <p>{uiStrings['stage.hollow.note']}</p>
</div>

<style>
  .scale {
    position: absolute; right: 16px; bottom: 104px; width: 300px; display: grid; justify-items: end; gap: 8px;
    color: var(--paper); text-align: right; text-shadow: 0 0 10px rgba(6, 9, 14, 0.95), 0 0 3px rgba(6, 9, 14, 0.9);
  }
  .bars { position: relative; height: 26px; width: 100%; }
  span { position: absolute; right: 0; bottom: 0; height: 7px; border: solid var(--paper); border-width: 0 1.5px 1.5px; filter: drop-shadow(0 0 2px rgba(6, 9, 14, 0.9)); }
  b { position: absolute; right: 0; bottom: 8px; font: var(--type-note); white-space: nowrap; }
  p { margin: 0; font: var(--type-note); text-wrap: balance; }
  @media (max-width: 900px) {
    .scale { right: 14px; top: calc(max(8px, env(safe-area-inset-top)) + 78px); bottom: auto; width: 250px; gap: 5px; }
  }
  @media (orientation: landscape) and (max-height: 500px) {
    .scale { right: 12px; top: 52px; bottom: auto; width: 45vw; }
  }
</style>
