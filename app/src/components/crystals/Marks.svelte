<!-- The two marks of a place, always together: three dots each. -->
<script lang="ts">
  import type { T } from '@/lib/crystals/text';
  import type { Marks } from '@/lib/crystals/types';

  let { t, marks, levels }: {
    t: T; marks: Marks;
    /** given: with the words for each level */
    levels?: { rock: string[]; finds: string[] };
  } = $props();
</script>

<span class="marks" class:words={levels}>
  {#each ['rock', 'finds'] as const as m (m)}
    <span class="name">{t(`mark.${m}`)}</span>
    <span class={`dots ${m}`} role="img" aria-label={t('mark.of', { n: marks[m] })}>{#each [1, 2, 3] as i (i)}<i class:on={marks[m] >= i}></i>{/each}</span>
    {#if levels}<span class="level">{levels[m][marks[m]]}</span>{/if}
  {/each}
</span>

<style>
  .marks { display: grid; grid-template-columns: auto auto; align-items: center; gap: 1px 7px; font: 400 12px/1.4 var(--font-sans); color: var(--paper-2); }
  .words { grid-template-columns: auto auto 1fr; gap: 2px 10px; font-size: 14px; }
  .level { color: var(--paper); }
  .dots { display: flex; gap: 3px; }
  i { forced-color-adjust: none; width: 8px; height: 8px; border: 1px solid var(--paper-2); border-radius: 50%; }
  .rock .on { border-color: var(--crystal); background: var(--crystal); }
  .finds .on { border-color: var(--paper); background: var(--paper); }
</style>
