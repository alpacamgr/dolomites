<!-- Four steps from none to strong, with the word beside them. -->
<script lang="ts">
  import type { Strength } from '@/lib/crystals/place';

  let { label, word, value }: { label: string; word: string; value: Strength } = $props();
  const n = $derived({ none: 0, weak: 1, medium: 2, strong: 3 }[value]);
</script>

<p class="meter"><span>{label}</span><span class="bars" aria-hidden="true">{#each [1, 2, 3] as i}<i class:on={i <= n}></i>{/each}</span><b>{word}</b></p>

<style>
  .meter { display: flex; align-items: center; gap: 10px; margin: 8px 0 0; font: var(--type-note); color: var(--paper-2); }
  .bars { display: flex; gap: 3px; }
  i { forced-color-adjust: none; width: 22px; height: 8px; border-radius: 3px; background: rgba(244, 237, 226, 0.18); }
  .on { background: var(--crystal); }
  b { color: var(--paper); font-weight: 600; }
</style>
