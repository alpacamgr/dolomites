<!-- "What are you looking for?": one small drawing per kind, all in one hand. Radio buttons, so arrow keys and screen readers work. -->
<script lang="ts">
  import type { T } from '@/lib/crystals/text';
  import type { Kind } from '@/lib/crystals/types';

  let { t, kinds, value = $bindable() }: { t: T; kinds: Kind[]; value: string } = $props();
</script>

<div class="chips" style:--n={kinds.length + 1} role="radiogroup" aria-label={t('question')}>
  {#each ['all', ...kinds.map((k) => k.id)] as id (id)}
    <label>
      <input type="radio" name="kind" value={id} bind:group={value} />
      <svg viewBox="0 0 48 44" aria-hidden="true">
        {#if id === 'zeolite'}
          <!-- a fan of thin leaves -->
          <path class="f" d="M24 40L4 24l3.500-6zM24 40L17 7l7-3zM24 40l6.500-29.500 6 1L41 18z" />
          <path d="M24 40L4 24l3.500-6zM24 40L7.500 18l4-6.500 6 -1zM24 40L17 7l7-3 7 3zM24 40l6.500-29.500 6 1L41 18zM24 40l16.500-22L44 24zM24 40V4" />
        {:else if id === 'geode'}
          <!-- a round lump, cut: skin, bands, points that grow inwards -->
          <path class="f" d="M24 9.500c8.500-.500 14 5.500 14 12.500 0 7.500-6 13-14 12.500C15.500 34.500 10 29 10 22c0-7.500 5.500-12 14-12.500z" />
          <path d="M24.500 4C36 3.500 43 11.500 43 21.500 43 32.500 35 40 24 40 12.500 40.500 5 33 5 22.500 5 11.500 13 4.500 24.500 4z" />
          <path d="M24 9.500c8.500-.500 14 5.500 14 12.500 0 7.500-6 13-14 12.500C15.500 34.500 10 29 10 22c0-7.500 5.500-12 14-12.500z" />
          <path d="M18 11l3 7 4.500-8.500L28 17l6-4-2 6.500 6 1.500-5.500 4 3.500 5-7-1-1.500 5.500-4-5-5 4.500-.500-6-6 .500 3-4.500-4.500-3.500 5.500-1.500z" />
        {:else if id === 'reef'}
          <!-- a dog's-tooth: calcite with a point at both ends -->
          <path class="f" d="M24 2.500L18 25l11-6zM24 41.500L29 19l8 5z" />
          <path d="M24 2.500L37 24 24 41.500 11 19zM11 19l7 6 11-6 8 5M24 2.500L18 25l6 16.500M24 2.500L29 19l-5 22.500" />
        {:else if id === 'cipit'}
          <!-- a flat table with slanting edges -->
          <path class="f" d="M12.500 21l7-6.500H33l4 4.500-7 6.500H16z" />
          <path d="M5 22L16 11h20l7 8-11 11.500H12zM12.500 21l7-6.500H33l4 4.500-7 6.500H16zM5 22l7.500-1M16 11l3.500 3.500M36 11l-3 3.500M43 19h-6M32 30.500L30 25.500M12 30.500l4-5M5 22v4.500l7 8.500h20l11-11.500V19M12 30.500V35M32 30.500V35" />
        {:else if id === 'pyrite'}
          <!-- a cube with the fine stripes that run in another direction on every face -->
          <path class="f" d="M5 12.500L24 22v20L5 32.500z" />
          <path d="M24 3l19 9.500L24 22 5 12.500zM5 12.500v20L24 42V22M43 12.500v20L24 42" />
          <path class="thin" d="M28.800 5.400l-19 9.500M33.500 7.800l-19 9.500M38.300 10.100l-19 9.500M9.800 14.900v20M14.500 17.300v20M19.300 19.600v20M24 27l19-9.500M24 32l19-9.500M24 37l19-9.500" />
        {:else}
          <!-- a group of points -->
          <path class="f" d="M24 3l-2 11v26h-6V13zM9 21l-1.500 8v11H4V27.500zM38 18l-1.500 8v14H32V25z" />
          <path d="M24 3l8 10v27H16V13zM16 13l6 1.500L32 13M22 14.500V40M24 3l-2 11.500M16 24l-7-3.500-5 7V40h12M4 27.500l4 1.500 8-2.500M8 29v11M9 20.500L8 29M32 25l6-7 6 8v14H32M32 25l5 1.500 7-.500M37 26.500V40M38 18l-1 8.500" />
        {/if}
      </svg>
      <span>{t(`chip.${id}`)}</span>
    </label>
  {/each}
</div>

<style>
  .chips { display: grid; grid-template-columns: repeat(var(--n), minmax(0, 1fr)); margin: 0 -5px; }
  @media (max-width: 349px) { .chips { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
  label { position: relative; display: grid; justify-items: center; gap: 6px; min-width: 0; padding: 8px 0 10px; color: var(--paper-2); cursor: pointer; transition: color 180ms ease-out; }
  input { position: absolute; inset: 0; margin: 0; opacity: 0; cursor: pointer; }
  svg { width: 44px; height: 40px; fill: none; stroke: currentColor; stroke-width: 1.2; stroke-linejoin: round; stroke-linecap: round; }
  .f { fill: currentColor; fill-opacity: 0.16; stroke: none; }
  .thin { stroke-width: 0.7; }
  span { font: 400 13px/1.3 var(--font-sans); white-space: nowrap; }
  /* the chosen one: colour, and a line below for those who do not see the colour */
  label::after { content: ""; position: absolute; bottom: 4px; width: 20px; height: 2px; border-radius: 1px; background: var(--glow); opacity: 0; transition: opacity 180ms ease-out; }
  label:hover { color: var(--paper); }
  label:has(:checked) { color: var(--glow); }
  label:has(:checked)::after { opacity: 1; }
  label:has(:focus-visible) { outline: 2px solid var(--glow); outline-offset: -1px; border-radius: 8px; }
  @media (prefers-reduced-motion: reduce) { label, label::after { transition: none; } }
</style>
