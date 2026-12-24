<!-- Said first for a kind that people come for and that the valley hardly has: pyrite, the golden cubes. -->
<script lang="ts">
  import Icon from './Icon.svelte';
  import type { T } from '@/lib/crystals/text';
  import type { Kind } from '@/lib/crystals/types';

  let { t, kind }: { t: T; kind: Kind } = $props();
</script>

<section>
  <p class="lead"><strong>{kind.answer![0]}</strong> {kind.answer![1]}</p>
  <h2>{t('elsewhere.title')}</h2>
  {#each kind.elsewhere as e (e.id)}
    <details>
      <summary>
        <span class="name">{e.name}</span><span class="km">{e.km} km</span>
        <span class="fact">{e.found}</span>
        <Icon name="down" size={16} />
      </summary>
      <p>{e.allowed}</p>
      <p><a href={e.source_url}>{e.source}</a>{#if e.tours}<a href={e.tours}>{t('elsewhere.tours')}</a>{/if}</p>
    </details>
  {/each}
  <p class="note">{t('elsewhere.note')}</p>
</section>

<style>
  section { margin: 8px 0 0; }
  p { margin: 0; font: 400 16px/1.45 var(--font-sans); }
  h2 { margin: 20px 0 4px; font: 600 16px/1.3 var(--font-serif); }
  summary { display: grid; grid-template-columns: 1fr auto 16px; align-items: center; gap: 1px 10px; min-height: 44px; padding: 7px 0; list-style: none; cursor: pointer; }
  summary::-webkit-details-marker { display: none; }
  summary :global(svg) { grid-area: 1 / 3 / 3; color: var(--paper-2); transition: transform 180ms ease-out; }
  details[open] summary :global(svg) { transform: rotate(180deg); }
  summary:hover :global(svg) { color: var(--paper); }
  .name { font: 600 16px/1.3 var(--font-serif); }
  .km { font: 600 16px/1.3 var(--font-serif); font-variant-numeric: lining-nums tabular-nums; white-space: nowrap; }
  .fact, .note, details p { font: var(--type-note); color: var(--paper-2); }
  .fact { grid-column: 1 / 3; }
  details p { padding-bottom: 8px; }
  details a + a { margin-left: 16px; }
  .note { margin-top: 8px; }
  a { color: var(--paper); }
  @media (prefers-reduced-motion: reduce) { summary :global(svg) { transition: none; } }
</style>
