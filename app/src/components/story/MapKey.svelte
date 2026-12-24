<!-- The closed key. Desktop: one line with the colours in use, each with its label. Phone: one round button. -->
<script lang="ts">
  import LabelBadge from '@/components/ui/LabelBadge.svelte';
  import Swatch from './Swatch.svelte';
  import type { KeyEntry } from '@/lib/story/key';

  let { entries, uiStrings, expanded, loading, onopen }: {
    entries: KeyEntry[];
    uiStrings: Record<string, string>;
    expanded: boolean;
    loading: boolean;
    onopen: () => void;
  } = $props();

  const t = (k: string) => uiStrings[`stage.key.${k}`];
  let shown = $derived(entries.slice(0, 2));
</script>

<button type="button" class="map-key" aria-expanded={expanded} aria-label={`${t('open')}: ${shown.map((e) => t(e.id)).join(', ') || t('relief')}`} onclick={onopen}>
  <span class="line">
    {#each shown as e (e.id)}
      <span class="entry"><Swatch entry={e} />{t(e.id)} <LabelBadge label={e.label} {uiStrings} /></span>
    {:else}
      {t('relief')}
    {/each}
  </span>
  <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 5h3M3 10h3M3 15h3M9 5h8M9 10h8M9 15h8" /></svg>
  <span class="word">{t('open')}</span>
  {#if loading}<span class="loading" title={uiStrings['engine.loading']}></span>{/if}
</button>

<style>
  .map-key {
    position: absolute; right: 16px; bottom: 56px; max-width: calc(100vw - var(--card-left) - var(--card-w) - 40px);
    display: flex; align-items: center; gap: 12px; height: 36px; padding: 0 12px;
    border: 1px solid var(--line); border-radius: var(--r-btn); background: var(--card);
    color: var(--glow); font: var(--type-control); cursor: pointer; pointer-events: auto;
  }
  /* the open panel lies here; opacity, because the focus comes back to this button */
  .map-key[aria-expanded='true'] { opacity: 0; }
  .map-key:hover .word { text-decoration: underline; text-underline-offset: 4px; }
  .line { display: flex; align-items: center; gap: 16px; min-width: 0; color: var(--paper); font: var(--type-note); white-space: nowrap; overflow: hidden; }
  .entry { display: inline-flex; align-items: center; gap: 7px; min-width: 0; }
  svg { display: none; width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; }
  .loading { width: 7px; height: 7px; border-radius: 50%; background: var(--paper-2); animation: pulse 1.2s ease-in-out infinite; }
  @keyframes pulse { 50% { opacity: 0.25; } }

  @media (max-width: 900px), (orientation: landscape) and (max-height: 500px) {
    .map-key {
      right: calc(12px + env(safe-area-inset-right)); bottom: calc(12px + env(safe-area-inset-bottom));
      opacity: 1 !important; flex-direction: column; justify-content: center; gap: 0; width: 60px; max-width: none; height: 52px; padding: 0;
    }
    .line { display: none; }
    svg { display: block; }
    .word { font-size: 12px; line-height: 1.2; }
    .loading { position: absolute; top: 6px; right: 6px; }
  }
  @media (prefers-reduced-motion: reduce) { .loading { animation: none; } }
</style>
