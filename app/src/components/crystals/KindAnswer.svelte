<!-- Said first for a kind that people come for and that the valley hardly has: pyrite, the golden cubes. -->
<script lang="ts">
  import type { T } from '@/lib/crystals/text';
  import type { Kind } from '@/lib/crystals/types';

  let { t, kind }: { t: T; kind: Kind } = $props();
</script>

<section>
  <p class="lead"><strong>{kind.answer![0]}</strong> {kind.answer![1]}</p>
  <h3>{t('elsewhere.title')}</h3>
  <ul>
    {#each kind.elsewhere as e (e.id)}
      <li>
        <b>{e.name}</b><span class="km">{e.km} km</span>
        <p>{e.found} {e.allowed}</p>
        <p class="source"><a href={e.source_url}>{e.source}</a>{#if e.tours}<a href={e.tours}>{t('elsewhere.tours')}</a>{/if}</p>
      </li>
    {/each}
  </ul>
  <p class="source">{t('elsewhere.note')}</p>
  <p>{kind.look[1]}</p>
</section>

<style>
  section { margin: 10px 0 8px; }
  p { margin: 0; font: 400 14px/1.45 var(--font-sans); color: var(--paper); }
  .lead { font-size: 15px; }
  .lead strong { color: #f3cf72; }
  h3 { margin: 12px 0 2px; font: 600 16px/1.3 var(--font-serif); }
  ul { margin: 0; padding: 0; list-style: none; }
  li { display: grid; grid-template-columns: 1fr auto; gap: 1px 10px; padding: 8px 0 7px; border-top: 1px solid var(--line); }
  li p { grid-column: 1 / -1; }
  b { font: 600 15px/1.35 var(--font-sans); color: var(--paper); }
  .km { font: 600 15px/1.35 var(--font-sans); color: #f3cf72; white-space: nowrap; }
  .source { display: flex; flex-wrap: wrap; gap: 0 14px; font-size: 12px; color: var(--paper-2); }
  .source + p { margin-top: 8px; }
  a { color: var(--glow); }
</style>
