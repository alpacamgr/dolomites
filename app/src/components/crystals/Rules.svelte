<!-- The full rules and dangers. The line "Look, don't take." on the map opens them. -->
<script lang="ts">
  import { LINKS, type T } from '@/lib/crystals/text';
  import type { Finder, Lang } from '@/lib/crystals/types';

  let { t, lang, finder }: { t: T; lang: Lang; finder: Finder } = $props();
</script>

<p class="first"><strong>{t('rules.title')}</strong> {t('rules.text')}</p>
<p>{finder.law.single}</p>
<h3>{t('place.danger')}</h3>
<p class="danger">{finder.law.danger}</p>
<h3>{t('rules.sources')}</h3>
<ul>
  <li><a href={LINKS.law_bz}>{t('rules.law_bz')}</a> (<a href={LINKS.law_bz_copy}>{t('rules.law_bz_copy')}</a>)</li>
  <li><a href={LINKS.law_park[lang]}>{t('rules.law_park')}</a></li>
  <li><a href={LINKS.law_tn}>{t('rules.law_tn')}</a></li>
  <li><a href={LINKS.source_112}>{t('rules.source_112')}</a></li>
</ul>
<p class="note">{t('rules.checked')}</p>

<style>
  p, li { margin: 0 0 12px; font: 400 16px/1.5 var(--font-sans); }
  h3 { margin: 28px 0 6px; font: 600 16px/1.3 var(--font-serif); }
  ul { margin: 0; padding: 0; list-style: none; }
  li { margin: 0; padding: 4px 0; font: var(--type-note); }
  .first { margin-top: 10px; }
  .note { margin-top: 8px; font: var(--type-note); color: var(--paper-2); }
  a { color: var(--paper); }
</style>
