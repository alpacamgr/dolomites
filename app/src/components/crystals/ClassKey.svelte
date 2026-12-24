<!-- The classes as swatch, word and one line each. The swatches repeat the map patterns. -->
<script lang="ts">
  import type { T } from '@/lib/crystals/text';

  let { t }: { t: T } = $props();
</script>

<ul>
  {#each ['2', '1', '0', 'none'] as c}
    <li>
      <span class={`swatch c-${c}`} aria-hidden="true"></span>
      <span><strong>{t(`class.${c}.name`)}</strong>{#if c === '0'}&nbsp;({t('key.no_colour')}){/if}<br />{t(`class.${c}.text`)}</span>
    </li>
  {/each}
</ul>

<style>
  ul { display: grid; gap: 10px; margin: 0 0 12px; padding: 0; list-style: none; font: var(--type-note); }
  li { display: grid; grid-template-columns: 28px 1fr; gap: 12px; color: var(--paper-2); }
  strong { color: var(--paper); font-size: 15px; }
  .swatch { forced-color-adjust: none; height: 20px; margin-top: 2px; border-radius: 5px; border: 1px solid var(--line); }
  .c-2 { background: var(--crystal); }
  .c-1 { background: repeating-linear-gradient(135deg, var(--crystal) 0 2px, #1f4c50 2px 7px); }
  .c-0 { background: #6a6763; }
  .c-none { background: repeating-linear-gradient(135deg, #85817a 0 1px, #33343a 1px 6px); }
</style>
