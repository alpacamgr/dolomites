<!-- How the order comes about, whether we checked it, what the map shows, and whose data it is. -->
<script lang="ts">
  import LicensedText from '../ui/LicensedText.svelte';
  import { DATA } from '@/lib/crystals/data';
  import { LINKS, type T } from '@/lib/crystals/text';
  import type { Finder } from '@/lib/crystals/types';
  import type { LicenseLink } from '@/lib/story/licenseText';

  let { t, interpreted, finder, credits, licenses }: { t: T; interpreted: string; finder: Finder; credits: string[]; licenses: LicenseLink[] } = $props();
</script>

<p class="first">{finder.rule}</p>
<p class="note">{interpreted}</p>

<h3>{t('about.key')}</h3>
<ul>
  <li><i class="good"></i>{t('about.good')}</li>
  <li><i class="possible"></i>{t('about.possible')}</li>
  <li><i class="number">1</i>{t('about.number')}</li>
  <li><i class="ring"></i>{t('place.ring')}</li>
  <li><i class="area"></i>{t('place.circle')}</li>
  <li><i class="zone"></i>{t('about.zones')}</li>
</ul>
<p class="note">{t('about.listed')}</p>

<h3>{t('about.checked')}</h3>
{#each finder.checks as c (c)}<p>{c}</p>{/each}

<h3>{t('about.more')}</h3>
<p><button type="button" data-list-open>{t('list.open')}</button></p>
<p><a href={LINKS.museum}>{t('about.museum')}</a></p>

<h3>{t('credits.title')}</h3>
<p class="note"><LicensedText text={t('credits.text')} {licenses} /> <a href={`${DATA}/README.txt`}>{t('credits.download')}</a>.</p>
{#each credits as c (c)}<p class="note"><LicensedText text={c} {licenses} /></p>{/each}

<style>
  h3 { margin: 28px 0 6px; font: 600 16px/1.3 var(--font-serif); }
  p { margin: 0 0 12px; font: 400 16px/1.5 var(--font-sans); }
  .first { margin-top: 10px; }
  .note { font: var(--type-note); color: var(--paper-2); }
  a, .note :global(a) { color: var(--paper); }
  button { min-height: 44px; margin: -10px 0; padding: 0; border: 0; background: none; color: var(--paper); font: inherit; text-decoration: underline; text-underline-offset: 3px; cursor: pointer; }
  ul { margin: 0 0 8px; padding: 0; list-style: none; font: var(--type-note); }
  li { display: grid; grid-template-columns: 20px 1fr; gap: 12px; margin-bottom: 10px; }
  i { forced-color-adjust: none; justify-self: center; width: 12px; height: 12px; margin-top: 3px; border-radius: 3px; font-style: normal; }
  .good { background: var(--crystal); }
  .possible { background: rgba(95, 208, 197, 0.35); }
  .number { display: grid; place-items: center; width: 20px; height: 20px; margin-top: 0; border-radius: 50%; background: var(--paper); color: var(--ink); font: 600 13px/1 var(--font-sans); }
  .ring { width: 18px; height: 18px; margin-top: 1px; border: 2px dashed #fff8ee; border-radius: 50%; }
  .area { width: 18px; height: 18px; margin-top: 1px; border-radius: 50%; background: rgba(244, 237, 226, 0.3); }
  .zone { width: 20px; height: 0; margin-top: 9px; border-top: 2px dashed var(--paper-2); border-radius: 0; }
</style>
