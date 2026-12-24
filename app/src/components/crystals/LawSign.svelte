<!-- The rule of a place as a small sign: an eye where you may only look, an open ring elsewhere. The word is always there. -->
<script lang="ts">
  import { signOf } from '@/lib/crystals/rank';
  import type { T } from '@/lib/crystals/text';
  import type { Place } from '@/lib/crystals/types';

  let { t, law }: { t: T; law: Place['law'] } = $props();
  const sign = $derived(signOf(law));
</script>

<span class="sign">
  <svg viewBox="0 0 16 16" aria-hidden="true">
    {#if sign === 'look' || sign === 'partly'}<path d="M1.5 8S4 3.8 8 3.8 14.5 8 14.5 8 12 12.2 8 12.2 1.5 8 1.5 8z" /><circle cx="8" cy="8" r="2" />
    {:else}<circle cx="8" cy="8" r="5.4" stroke-dasharray="3 2.2" />{/if}
  </svg>{t(`sign.${sign}`)}
</span>

<style>
  .sign { display: inline-flex; align-items: center; gap: 5px; font: 500 12px/1.4 var(--font-sans); color: var(--paper); }
  svg { flex: none; width: 15px; height: 15px; fill: none; stroke: currentColor; stroke-width: 1.4; }
</style>
