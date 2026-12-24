<!-- Law and safety, always on screen. Phones may fold it to its first sentence; it never goes away. There the links to
     the laws open below the check date, so that the rules themselves take less of the map. -->
<script lang="ts">
  import { LINKS, type T } from '@/lib/crystals/text';
  import type { Lang } from '@/lib/crystals/types';

  let { t, lang, open = $bindable(true), foldable = false }: { t: T; lang: Lang; open?: boolean; foldable?: boolean } = $props();
</script>

{#snippet links()}
  <a href={LINKS.law_bz}>{t('rules.law_bz')}</a> (<a href={LINKS.law_bz_copy}>{t('rules.law_bz_copy')}</a>),
  <a href={LINKS.law_park[lang]}>{t('rules.law_park')}</a>,
  <a href={LINKS.law_tn}>{t('rules.law_tn')}</a>,
  <a href={LINKS.source_112}>{t('rules.source_112')}</a>
{/snippet}

<section class="rules" class:open class:foldable aria-label={t('rules.title')}>
  <p>
    {#if foldable}<i></i>{/if}<strong>{t('rules.title')}</strong>
    {#if open}{t('rules.text')}{/if}
    {#if foldable}
      <button type="button" aria-expanded={open} aria-label={t(open ? 'rules.less' : 'rules.more')} onclick={() => (open = !open)}>
        <svg viewBox="0 0 16 16" aria-hidden="true"><path d={open ? 'M3 6l5 5 5-5' : 'M3 10l5-5 5 5'} /></svg>
      </button>
    {/if}
  </p>
  {#if open}
    <p><strong>{t('rules.danger_title')}</strong> {t('rules.danger_text')}</p>
    {#if foldable}
      <details class="small"><summary>{t('rules.checked')}</summary>{@render links()}</details>
    {:else}
      <p class="small">{t('rules.checked')} {@render links()}</p>
    {/if}
  {/if}
</section>

<style>
  .rules { position: relative; font: var(--type-note); color: var(--paper); }
  p { margin: 0; }
  p + p { margin-top: 6px; }
  .small { font-size: 12px; color: var(--paper-2); }
  a { color: var(--glow); }
  .foldable { line-height: 1.36; }
  .foldable p + p { margin-top: 4px; }
  /* reads as one line, but its area to press is 44 px high */
  summary { width: max-content; margin: -9px 0 -14px; padding: 14px 14px 14px 0; color: var(--glow); cursor: pointer; }
  details[open] { line-height: 2; }
  details[open] summary { margin-bottom: -10px; }
  button {
    position: absolute; inset: 0 0 auto; height: 44px; margin: -10px -12px; width: calc(100% + 24px);
    display: flex; align-items: center; justify-content: flex-end; padding: 0 12px;
    border: 0; background: none; color: var(--glow); cursor: pointer;
  }
  i { float: right; width: 28px; height: 20px; } /* keeps the text clear of the arrow */
  svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
</style>
