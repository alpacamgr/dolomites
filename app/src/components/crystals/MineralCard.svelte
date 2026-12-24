<!-- One specimen: big photo, what we know of it here, where it is named, and whose picture it is. -->
<script lang="ts">
  import LicensedText from '../ui/LicensedText.svelte';
  import { DATA } from '@/lib/crystals/data';
  import type { T } from '@/lib/crystals/text';
  import type { Find, Lang, Mineral } from '@/lib/crystals/types';
  import type { LicenseLink } from '@/lib/story/licenseText';

  let { t, lang, mineral, finds, licenses, onfind }: { t: T; lang: Lang; mineral: Mineral; finds: Find[]; licenses: LicenseLink[]; onfind?: (f: Find) => void } = $props();
  const credit = $derived(mineral.photo_credit);
</script>

{#if credit}
  <figure>
    <img src={`${DATA}/photos/${mineral.photo}-480.webp`} alt={mineral.name[lang]} width={credit.size[0]} height={credit.size[1]} />
    <figcaption>{t('minerals.photo')}: <a href={credit.url}>{credit.author}</a>, <LicensedText text={credit.license} {licenses} /> ({t('minerals.modified')})</figcaption>
  </figure>
{/if}
<p>{mineral.note[lang]}</p>
<p class="formula">{mineral.formula}</p>
<h3>{t('minerals.places')}</h3>
<ul>
  {#each finds.filter((f) => mineral.finds.includes(f.id)) as f (f.id)}
    <li>{#if f.lat && onfind}<button type="button" onclick={() => onfind(f)}>{f.names[lang]}</button>{:else}{f.names[lang]}{/if}</li>
  {/each}
</ul>

<style>
  figure { margin: 0 0 12px; }
  img { display: block; width: auto; max-width: 100%; height: auto; max-height: 340px; margin: 0 auto; border-radius: 10px; }
  figcaption { margin-top: 6px; font: 400 12px/1.4 var(--font-sans); color: var(--paper-2); }
  a { color: var(--glow); }
  p { margin: 0 0 10px; font: 400 15px/1.5 var(--font-sans); }
  .formula { color: var(--paper-2); font-size: 14px; }
  h3 { margin: 16px 0 4px; font: 600 16px/1.3 var(--font-serif); }
  ul { margin: 0 0 16px; padding: 0; list-style: none; font: 400 14px/1.4 var(--font-sans); color: var(--paper-2); }
  li { padding: 5px 0; }
  li:has(button) { padding: 0; }
  button { min-height: 44px; padding: 0; border: 0; background: none; color: var(--glow); font: inherit; text-align: left; text-decoration: underline; cursor: pointer; }
</style>
