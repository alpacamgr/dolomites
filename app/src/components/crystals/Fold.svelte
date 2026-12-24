<!-- One quiet line that opens the rest. -->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import Icon from './Icon.svelte';

  let { title, end = false, children }: { title: string; /** the last one on a card, set apart */ end?: boolean; children: Snippet } = $props();
</script>

<details class:end>
  <summary>{title}<Icon name="down" size={16} /></summary>
  {@render children()}
</details>

<style>
  summary { display: flex; align-items: center; gap: 6px; min-height: 44px; list-style: none; font: var(--type-note); color: var(--paper-2); cursor: pointer; }
  summary::-webkit-details-marker { display: none; }
  summary:hover, [open] > summary { color: var(--paper); }
  summary :global(svg) { transition: transform 180ms ease-out; }
  [open] > summary :global(svg) { transform: rotate(180deg); }
  .end { margin-top: 18px; }
  .end :global(p) { margin: 0 0 8px; font: var(--type-note); color: var(--paper-2); }
  @media (prefers-reduced-motion: reduce) { summary :global(svg) { transition: none; } }
</style>
