<!-- Below the list: how the order comes about, whether we checked it, what the map shows, and whose data it is. -->
<script lang="ts">
  import LicensedText from '../ui/LicensedText.svelte';
  import Source from './Source.svelte';
  import { DATA } from '@/lib/crystals/data';
  import { LINKS, type Strings, type T } from '@/lib/crystals/text';
  import type { Finder } from '@/lib/crystals/types';
  import type { LicenseLink } from '@/lib/story/licenseText';

  let { t, uiStrings, finder, credits, licenses }: { t: T; uiStrings: Strings; finder: Finder; credits: string[]; licenses: LicenseLink[] } = $props();
</script>

<h2>{t('about.how')}</h2>
<p>{finder.rule}</p>
<Source label="interpreted" text={t('about.interpreted')} {uiStrings} />
<h2>{t('about.checked')}</h2>
{#each finder.checks as c (c)}<p>{c}</p>{/each}

<h2>{t('about.key')}</h2>
<ul>
  <li><i class="good"></i>{t('about.good')}</li>
  <li><i class="possible"></i>{t('about.possible')}</li>
  <li><i class="listed"></i>{t('about.listed')}</li>
  <li><i class="number">1</i>{t('about.number')}</li>
  <li><i class="ring"></i>{t('place.ring')}</li>
  <li><i class="area"></i>{t('place.circle')}</li>
  <li><i class="zone"></i>{t('about.zones')}</li>
</ul>
<p><button type="button" class="btn" data-list-open>{t('list.open')}</button></p>
<p><a href={LINKS.museum}>{t('about.museum')}</a></p>

<h2>{t('credits.title')}</h2>
<p class="note"><LicensedText text={t('credits.text')} {licenses} /> <a href={`${DATA}/README.txt`}>{t('credits.download')}</a>.</p>
{#each credits as c (c)}<p class="note"><LicensedText text={c} {licenses} /></p>{/each}

<style>
  h2 { margin: 26px 0 6px; font: 600 18px/1.25 var(--font-serif); }
  p { margin: 0 0 10px; font: 400 14px/1.5 var(--font-sans); }
  .note { font: var(--type-note); color: var(--paper-2); }
  a { color: var(--glow); }
  .btn { width: 100%; margin-top: 6px; }
  ul { margin: 0 0 8px; padding: 0; list-style: none; font: var(--type-note); }
  li { display: grid; grid-template-columns: 24px 1fr; gap: 12px; margin-bottom: 9px; }
  i { forced-color-adjust: none; width: 22px; height: 22px; border-radius: 6px; font-style: normal; }
  .good { background: var(--crystal); }
  .possible { background: rgba(95, 208, 197, 0.35); }
  .listed { border: 1.5px solid #0d3b3b; background: var(--crystal); }
  .number { display: grid; place-items: center; border: 1.5px solid var(--glow); border-radius: 50%; color: var(--glow); font: 600 12px/1 var(--font-sans); }
  .ring { border: 2.5px dashed #fff8ee; border-radius: 50%; }
  .area { border-radius: 50%; background: rgba(244, 237, 226, 0.3); }
  .zone { height: 0; margin-top: 9px; border-top: 2px dashed var(--paper-2); border-radius: 0; }
</style>
