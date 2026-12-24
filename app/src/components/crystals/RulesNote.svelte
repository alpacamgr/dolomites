<!-- What the ranking is worth, then law and safety: always on screen. Phones may fold it to two lines; it never goes away. -->
<script lang="ts">
  import { LINKS, type T } from '@/lib/crystals/text';
  import type { Lang } from '@/lib/crystals/types';

  let { t, lang, danger, open = $bindable(true), foldable = false }: {
    t: T; lang: Lang;
    /** finder.law.danger */
    danger: string;
    open?: boolean; foldable?: boolean;
  } = $props();
</script>

<section class="rules" class:foldable aria-label={t('rules.title')}>
  <p class="honest">{t('honest')}</p>
  <p>
    <strong>{t('rules.title')}</strong>
    {#if open}{t('rules.text')}{/if}
  </p>
  {#if open}
    <p>{danger}</p>
    <p class="small">{t('rules.checked')} <a href={LINKS.law_bz}>{t('rules.law_bz')}</a> (<a href={LINKS.law_bz_copy}>{t('rules.law_bz_copy')}</a>),
      <a href={LINKS.law_park[lang]}>{t('rules.law_park')}</a>, <a href={LINKS.law_tn}>{t('rules.law_tn')}</a>, <a href={LINKS.source_112}>{t('rules.source_112')}</a></p>
  {/if}
  {#if foldable}
    <button type="button" aria-expanded={open} aria-label={t(open ? 'rules.less' : 'rules.more')} onclick={() => (open = !open)}>
      <svg viewBox="0 0 16 16" aria-hidden="true"><path d={open ? 'M3 6l5 5 5-5' : 'M3 10l5-5 5 5'} /></svg>
    </button>
  {/if}
</section>

<style>
  .rules { position: relative; font: var(--type-note); color: var(--paper); }
  p { margin: 0; }
  .honest { font: 600 14px/1.35 var(--font-serif); }
  .foldable .honest { font-size: 13px; }
  .foldable p + p { margin-top: 3px; }
  .small { font-size: 12px; color: var(--paper-2); }
  a { color: var(--glow); }
  .foldable a { line-height: 1.9; }
  button {
    position: absolute; inset: -9px -12px auto; width: calc(100% + 24px); height: 56px;
    display: flex; align-items: flex-end; justify-content: flex-end; padding: 0 14px 11px;
    border: 0; background: none; color: var(--glow); cursor: pointer;
  }
  svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
</style>
