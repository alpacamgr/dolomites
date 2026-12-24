<!-- "What are you looking for?": one picture per kind. Radio buttons, so arrow keys and screen readers work as they should. -->
<script lang="ts">
  import type { T } from '@/lib/crystals/text';
  import type { Kind } from '@/lib/crystals/types';

  let { t, kinds, value = $bindable() }: { t: T; kinds: Kind[]; value: string } = $props();
</script>

<div class="chips" style:--n={kinds.length + 1} role="radiogroup" aria-label={t('question')}>
  {#each [null, ...kinds] as k (k?.id ?? 'all')}
    <label>
      <input type="radio" name="kind" value={k?.id ?? 'all'} bind:group={value} />
      {#if k?.photos.length}
        <img src={k.photos[0].src} alt="" width="64" height="56" decoding="async" />
      {:else if k?.id === 'geode'}
        <!-- drawings: there is no open photo of a geode, of reef calcite or of pyrite from here -->
        <svg viewBox="0 0 64 56" aria-hidden="true">
          <path fill="#4d4238" d="M32 5c13-1 24 9 25 22 0 14-11 25-26 24C17 51 6 41 7 27 7 15 18 5 32 5z" />
          <path fill="#b9764f" d="M32 10c10-1 19 7 20 17 0 11-9 19-21 19-11 0-19-8-19-19 0-10 9-17 20-17z" />
          <path fill="#e8c9a4" d="M32 14c8 0 15 5 15 13 1 9-6 15-16 15-8 0-14-6-14-15 0-8 7-13 15-13z" />
          <path fill="#6d5a70" d="M32 18c6 0 11 4 11 10 0 6-5 11-12 10-6 0-10-4-10-10 0-6 5-10 11-10z" />
          <path fill="#f4eef6" d="M22 24l5 5-5 4zM27 19l4 7 3-8zM37 19l-2 8 7-3zM43 28l-8 1 6 6zM34 38l0-7-6 6zM24 35l6-4-1 7z" />
        </svg>
      {:else if k?.id === 'reef'}
        <svg viewBox="0 0 64 56" aria-hidden="true">
          <path fill="#c9bda9" d="M0 0h64v56H0z" />
          <path fill="#8d8171" d="M8 40c-3-14 8-28 24-29 15 0 27 12 25 26-1 9-10 14-25 14S10 49 8 40z" />
          <path fill="#fff" d="M14 46l4-19 6 21zM40 49l6-23 7 18zM28 50l5-31 7 30z" />
          <path fill="#e2dccf" d="M18 27l6 21h-5zM46 26l7 18-6 4zM33 19l7 30h-6zM22 50l4-12 4 12zM36 50l4-13 4 12z" />
        </svg>
      {:else if k?.id === 'pyrite'}
        <!-- a cube with the fine stripes that run in another direction on every face -->
        <svg viewBox="0 0 64 56" aria-hidden="true">
          <path fill="#3a3d3b" d="M0 0h64v56H0z" />
          <path fill="#565a55" d="M0 44l13-6 20 9 17-9 14 6v12H0z" />
          <path fill="#ffe9a0" d="M32 4l21 11-21 11-21-11z" />
          <path fill="#d9a62e" d="M11 15l21 11v25L11 40z" />
          <path fill="#94651a" d="M53 15L32 26v25l21-11z" />
          <g fill="none" stroke-width="1.1">
            <path stroke="#d3a53a" d="M36.2 6.2l-21 11M40.4 8.4l-21 11M44.6 10.6l-21 11M48.8 12.8l-21 11" />
            <path stroke="#a87719" d="M15.2 17.2v25M19.4 19.4v25M23.6 21.6v25M27.8 23.8v25" />
            <path stroke="#c8922d" d="M32 31l21-11M32 36l21-11M32 41l21-11M32 46l21-11" />
            <path stroke="#fff6d2" d="M11 15l21 11 21-11M32 26v25" />
          </g>
        </svg>
      {:else}
        <svg viewBox="0 0 64 56" aria-hidden="true">
          <path fill="#1f4c50" d="M0 0h64v56H0z" />
          <path fill="#5fd0c5" d="M24 50V20l8-11 8 11v30zM10 50V34l6-8 6 8v16zM42 50V30l6-8 6 8v20z" />
          <path fill="#c9f2ec" d="M24 20l8-11v41h-8zM10 34l6-8v24h-6zM42 30l6-8v28h-6z" />
        </svg>
      {/if}
      <span>{t(`chip.${k?.id ?? 'all'}`, {}, k?.name)}</span>
    </label>
  {/each}
</div>

<style>
  .chips { display: grid; grid-template-columns: repeat(var(--n), minmax(0, 1fr)); gap: 5px 3px; }
  /* a phone on its side has a narrower sheet: two rows */
  @media (max-height: 500px), (max-width: 359px) { .chips { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
  label { position: relative; display: grid; gap: 4px; min-width: 0; padding: 3px 3px 6px; border: 2px solid transparent; border-radius: 10px; color: var(--glow); cursor: pointer; }
  input { position: absolute; inset: 0; margin: 0; opacity: 0; cursor: pointer; }
  img, svg { display: block; width: 100%; height: 52px; object-fit: cover; border-radius: 7px; }
  span { margin: 0 -5px; font: 500 12px/1.2 var(--font-sans); text-align: center; overflow-wrap: anywhere; }
  label:hover { border-color: var(--line); }
  label:has(:checked) { border-color: var(--glow); background: rgba(240, 160, 103, 0.16); color: var(--paper); }
  label:has(:focus-visible) { outline: 2px solid var(--glow); outline-offset: 2px; }
</style>
