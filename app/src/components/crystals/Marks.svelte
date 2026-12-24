<!-- The two marks of a place, always together: two columns of three dots. PlaceList.svelte and PlaceCard.svelte name the columns. -->
<script lang="ts">
  import type { T } from '@/lib/crystals/text';
  import type { Marks } from '@/lib/crystals/types';

  let { t, marks, levels }: {
    t: T; marks: Marks;
    /** the words for each level, shown at a pointer and read aloud */
    levels: { rock: string[]; finds: string[] };
  } = $props();
</script>

{#each ['rock', 'finds'] as const as m (m)}
  {@const words = `${t(`mark.${m}`)}: ${t('mark.of', { n: marks[m] })}. ${levels[m][marks[m]]}`}
  <span class="dots" role="img" aria-label={words} title={words}>{#each [1, 2, 3] as i (i)}<i class:on={marks[m] >= i}></i>{/each}</span>
{/each}

<style>
  .dots { display: flex; justify-content: flex-end; gap: 4px; }
  i { forced-color-adjust: none; width: 7px; height: 7px; border-radius: 50%; box-shadow: inset 0 0 0 1px rgba(244, 237, 226, 0.42); }
  .on { background: var(--paper); box-shadow: none; }
  @media (forced-colors: active) { i { border: 1px solid CanvasText; } .on { background: CanvasText; } }
</style>
