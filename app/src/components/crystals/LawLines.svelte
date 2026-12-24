<!-- What is allowed and what is dangerous, in two short lines: always first on the card of a place or a spot, never folded.
  `steep` is false for a spot on gentle ground, where nothing falls. -->
<script lang="ts">
  import Icon from './Icon.svelte';
  import type { T } from '@/lib/crystals/text';
  import type { Finder, Place } from '@/lib/crystals/types';

  let { t, finder, law, steep = true }: { t: T; finder: Finder; law: Place['law']; steep?: boolean } = $props();
  const free = $derived(law.every(([rule]) => rule === 'permit' || rule === 'trentino' || rule === 'veneto'));
</script>

<div class="law">
  <Icon name={free ? 'paper' : 'eye'} />
  <div>
    {#each law as [rule, share] (rule)}
      <p>{finder.law[rule]}{#if share < 0.99}<span>{share < 0.05 ? t('place.sliver') : t('place.share', { pct: Math.round(share * 100) })}</span>{/if}</p>
    {/each}
  </div>
  <Icon name={steep ? 'danger' : 'path'} />
  <p>{steep ? t('rules.danger_title') : ''} {t('place.paths')}</p>
</div>

<style>
  .law { display: grid; grid-template-columns: 20px 1fr; gap: 10px 12px; margin: 14px 0 0; }
  .law > :global(svg) { margin-top: 2px; }
  p { margin: 0; font: 400 16px/1.5 var(--font-sans); text-wrap: balance; }
  p + p { margin-top: 6px; }
  span { margin-left: 8px; font: var(--type-note); color: var(--paper-2); white-space: nowrap; }
</style>
