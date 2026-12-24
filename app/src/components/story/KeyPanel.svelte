<!-- The open key: colours in use with their label and source, all rock ages on request, credits; on phones also the header's links. -->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import LabelBadge from '@/components/ui/LabelBadge.svelte';
  import Swatch from './Swatch.svelte';
  import type { IcsChart } from '@/lib/content/ics';
  import { groupGeologyKey, type GeologyKeyData } from '@/lib/story/geologyKey';
  import type { KeyEntry } from '@/lib/story/key';
  import { splitLicenses, type LicenseLink } from '@/lib/story/licenseText';

  let { entries, terrain, geology, ageMap, attributions, licenses, ics, chapters, chapter, locale, uiStrings, onagemap, onjump, languages }: {
    entries: KeyEntry[];
    /** the mountains are on screen, not the globe */
    terrain: boolean;
    /** rock ages in view, reported by the terrain engine while the age map is on */
    geology: GeologyKeyData | null;
    /** null = there is no live map to switch */
    ageMap: boolean | null;
    attributions: string[];
    licenses: LicenseLink[];
    ics: IcsChart | null;
    chapters: string[];
    chapter: number;
    locale: string;
    uiStrings: Record<string, string>;
    onagemap: (on: boolean) => void;
    onjump: (chapter: number) => void;
    languages?: Snippet;
  } = $props();

  const t = (k: string) => uiStrings[`stage.key.${k}`];
  let ages = $derived(ageMap && geology
    ? groupGeologyKey(ics, geology.units, (n) => uiStrings[`ics_names.${n}`] ?? n, (k, fb) => uiStrings[k] ?? fb ?? k, locale)
    : []);
</script>

<ul class="entries">
  {#each entries as e (e.id)}
    <li>
      <p class="name"><Swatch entry={e} /> {t(e.id)}</p>
      {#if e.note}<p>{t(`${e.id}_note`)}</p>{/if}
      <p><LabelBadge label={e.label} {uiStrings} /> {uiStrings[`label.${e.label}.desc`]}</p>
      {#if e.cites.length}<p class="cites">{e.cites.join('; ')}</p>{/if}
    </li>
  {/each}
  {#if terrain}<li><p>{t('relief')}</p><p>{t('relief_note')}</p></li>{/if}
</ul>

{#if terrain && ageMap !== null}
  <button type="button" class="btn" aria-pressed={ageMap} onclick={() => onagemap(!ageMap)}>{t(ageMap ? 'age_map_off' : 'age_map_on')}</button>
  {#if ages.length}
    <h3>{t('age_map')}</h3>
    <ul class="ages">
      {#each ages as row (row.id)}
        <li><span class="strip" aria-hidden="true">{#each row.colors as c (c)}<i style:background={c}></i>{/each}</span>{row.label}</li>
      {/each}
    </ul>
    {#if geology?.coarse.length}<p>{t('scales').replace('{list}', geology.coarse.map((c) => `${c.name} ${c.scale}`).join('; '))}</p>{/if}
  {/if}
{/if}

<nav class="phone-only" aria-label={t('chapters')}>
  <h3>{t('chapters')}</h3>
  <ol>
    {#each chapters as title, i}
      {#if i > 0}
        <li><button type="button" aria-current={i === chapter ? 'step' : undefined} onclick={() => onjump(i)}><span>{i}</span>{title}</button></li>
      {/if}
    {/each}
  </ol>
  <a href={`/${locale}/crystals/`}>{uiStrings['nav.crystals']}</a>
  <a href="#sources">{uiStrings['nav.sources']}</a>
  {@render languages?.()}
</nav>

{#if attributions.length}
  <h3>{t('credits')}</h3>
  <ul class="credits">
    {#each attributions as a (a)}
      <li>{#each splitLicenses(a, licenses) as part}{#if part.url}<a href={part.url} rel="license noopener">{part.text}</a>{:else}{part.text}{/if}{/each}</li>
    {/each}
    <!-- ADR 0008: the share-alike source asks us to offer what we made of it -->
    {#if terrain}<li><a href="/data/terrain/geology/tiles.json">{t('geology_download')}</a></li>{/if}
  </ul>
{/if}

<style>
  ul, ol { list-style: none; margin: 0 0 18px; padding: 0; }
  p { margin: 0 0 6px; color: var(--paper-2); font: var(--type-note); }
  h3 { margin: 22px 0 8px; font: 600 16px/1.3 var(--font-serif); }
  .entries li + li { margin-top: 14px; padding-top: 14px; border-top: 1px solid var(--line); }
  .name { display: flex; align-items: center; gap: 10px; color: var(--paper); font: 500 15px/1.4 var(--font-sans); }
  .ages li { display: flex; align-items: center; gap: 10px; min-height: 26px; font: var(--type-note); }
  .strip { flex: none; display: flex; width: 34px; height: 12px; border-radius: 3px; overflow: hidden; }
  .strip i { forced-color-adjust: none; flex: 1; }
  .credits { color: var(--paper-2); font: var(--type-note); overflow-wrap: anywhere; }
  .credits li + li { margin-top: 8px; }
  a { color: var(--glow); }
  .phone-only { display: none; }
  @media (max-width: 900px), (orientation: landscape) and (max-height: 500px) { .phone-only { display: block; } }
  .phone-only ol { margin-bottom: 8px; }
  .phone-only button, .phone-only > a {
    display: flex; align-items: center; gap: 12px; width: 100%; min-height: 44px; padding: 4px 0;
    border: 0; background: none; color: var(--glow); font: var(--type-control); text-align: left; text-decoration: none; cursor: pointer;
  }
  .phone-only span { min-width: 1em; color: var(--paper-2); font: 600 16px/1 var(--font-serif); }
  .phone-only [aria-current] { color: var(--paper); }
</style>
