<!--
  One quiet line: what the picture shows and how sure that is, in words. A colour stands before the words that explain
  it. The whole line is the button of the panel with notes, scale, credits and sources.
-->
<script lang="ts">
  import Swatch from './Swatch.svelte';
  import type { KeyEntry } from '@/lib/story/key';

  let { entries, uiStrings, expanded, loading, onopen }: {
    entries: KeyEntry[];
    uiStrings: Record<string, string>;
    expanded: boolean;
    loading: boolean;
    onopen: () => void;
  } = $props();

  const t = (k: string) => uiStrings[`stage.${k}`];
  let said = $derived(entries.filter((e) => e.says));
</script>

<button type="button" class="about" aria-expanded={expanded} onclick={onopen}>
  {#if loading}<span class="wait">{uiStrings['engine.loading']}</span>{/if}
  <!-- built anew for a new picture: text that grows and shrinks would count as layout shift -->
  {#key said.map((e) => e.id).join()}
    <span class="says">
      {#each said as e (e.id)}<span>{#if e.says === 'colour'}<Swatch entry={e} />{/if}{t(`says.${e.id}`)}</span>{:else}<span>{t('says.relief')}</span>{/each}
    </span>
  {/key}
  <span class="sr-only">. {t('key.open')}</span>
  <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="7.75" /><path d="M10 9.25v4.5M10 6.25v.01" /></svg>
</button>

<style>
  .about {
    position: absolute; right: calc(var(--edge) - 10px); bottom: calc(var(--edge) - 22px); min-height: 44px; padding: 0 10px;
    display: flex; align-items: center; justify-content: flex-end; gap: 12px;
    border: 0; border-radius: var(--r-btn); background: none; color: var(--quiet);
    font: 400 14px/20px var(--font-sans); text-align: left; cursor: pointer; pointer-events: auto; transition: color 150ms ease-out;
  }
  .about:hover, .about[aria-expanded='true'] { color: var(--paper); }
  .about:active { color: var(--quiet); }
  .says { display: flex; flex-wrap: wrap; gap: 0 20px; animation: come 250ms ease-out; }
  .says > span { display: flex; align-items: center; gap: 8px; }
  svg { flex: none; width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 1.5; stroke-linecap: round; }
  /* only when it takes long; above the line, which keeps its place */
  .wait { position: absolute; right: 10px; bottom: calc(100% - 8px); white-space: nowrap; animation: come 250ms 1s ease-out backwards; }
  .wait::after { content: "…"; }
  @keyframes come { from { opacity: 0; } }

  @media (min-width: 901px) and (max-width: 1279px) and (min-height: 501px) { .about { bottom: calc(var(--edge) + 14px); } }
  @media (max-width: 900px) and (orientation: portrait) {
    .about { left: calc(var(--edge) - 10px); bottom: calc(4px + env(safe-area-inset-bottom)); justify-content: space-between; }
    .says { flex: 1; }
    .wait { right: auto; left: 10px; bottom: 100%; }
  }
  @media (orientation: landscape) and (max-height: 500px) {
    .about { right: calc(var(--edge) - 10px + env(safe-area-inset-right)); bottom: calc(2px + env(safe-area-inset-bottom)); }
    /* no timeline here: beside the line, on its shade */
    .wait { right: 100%; bottom: auto; }
  }
  @media (scripting: none) { .about { pointer-events: none; } svg { display: none; } }
  @media (prefers-reduced-motion: reduce) { .says, .wait { animation: none; } }
</style>
