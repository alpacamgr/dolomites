<!-- Behind the quiet line: what is shown and how sure it is, all rock ages on request, credits, the way to the sources; on phones also the chapters and the header's links. -->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import LabelBadge from '@/components/ui/LabelBadge.svelte';
  import Swatch from './Swatch.svelte';
  import type { IcsChart } from '@/lib/content/ics';
  import { groupGeologyKey, type GeologyKeyData } from '@/lib/story/geologyKey';
  import type { KeyEntry } from '@/lib/story/key';
  import { splitLicenses, type LicenseLink } from '@/lib/story/licenseText';

  let { entries, terrain, geology, ageMap, attributions, licenses, ics, chapters, chapter, stretched, locale, uiStrings, onagemap, onjump, onleave, languages }: {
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
    /** how many years at the end of the timeline are drawn larger; 0 = none */
    stretched: number;
    locale: string;
    uiStrings: Record<string, string>;
    onagemap: (on: boolean) => void;
    onjump: (chapter: number) => void;
    /** a link to the end of the page was pressed */
    onleave: () => void;
    languages?: Snippet;
  } = $props();

  const t = (k: string) => uiStrings[`stage.key.${k}`];
  let ages = $derived(ageMap && geology
    ? groupGeologyKey(ics, geology.units, (n) => uiStrings[`ics_names.${n}`] ?? n, (k, fb) => uiStrings[k] ?? fb ?? k, locale)
    : []);
  /** One line per source. The licence name is the link, so its bare address can go; how sure the data are stands above. */
  let credits = $derived([...new Set(attributions.flatMap((a) => a.split(' | ')))].map((a) => {
    const line = a.replace(/\s*\[[a-z, ]+\]$/, '');
    return licenses.some((l) => line.includes(l.name)) ? line.replace(/\s*\(https?:[^)]*\)/g, '') : line;
  }));
</script>

<ul class="entries">
  {#each entries as e (e.id)}
    <li>
      <p class="name"><Swatch entry={e} />{t(e.id)}</p>
      <p><LabelBadge label={e.label} {uiStrings} />. {e.note ? t(`${e.id}_note`) : ''}{#if e.cites.length}{' '}({e.cites.join('; ')}){/if}</p>
    </li>
  {/each}
  {#if terrain}<li><p class="name">{t('relief')}</p><p>{t('relief_note')}</p></li>{/if}
</ul>

{#if stretched}<p class="scale">{t('time_scale').replace('{years}', stretched.toLocaleString(locale))}</p>{/if}

{#if terrain && ageMap !== null}
  <button type="button" class="btn" aria-pressed={ageMap} onclick={() => onagemap(!ageMap)}>{t(ageMap ? 'age_map_off' : 'age_map_on')}</button>
  {#if ages.length}
    <h3>{t('age_map')}</h3>
    <ul>
      {#each ages as row (row.id)}
        <li class="ages"><span class="strip" aria-hidden="true">{#each row.colors as c (c)}<i style:background={c}></i>{/each}</span>{row.label}</li>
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
        <li><button type="button" aria-current={i === chapter ? 'step' : undefined} onclick={() => onjump(i)}>{title}</button></li>
      {/if}
    {/each}
  </ol>
  <div class="ways"><a href={`/${locale}/crystals/`}>{uiStrings['nav.crystals']}</a>{@render languages?.()}</div>
</nav>

{#if attributions.length}
  <h3>{t('credits')}</h3>
  <ul class="credits">
    {#each credits as a (a)}
      <li>{#each splitLicenses(a, licenses) as part}{#if part.url}<a href={part.url} rel="license noopener">{part.text}</a>{:else}{part.text}{/if}{/each}</li>
    {/each}
    <!-- ADR 0008: the share-alike source asks us to offer what we made of it -->
    {#if terrain}<li><a href="/data/terrain/geology/tiles.json">{t('geology_download')}</a></li>{/if}
  </ul>
{/if}
<div class="ways">
  <a href="#about-data" onclick={onleave}>{uiStrings['stage.about']}</a>
  <a href="#sources" onclick={onleave}>{uiStrings['nav.sources']}</a>
</div>

<style>
  ul, ol { list-style: none; margin: 0 0 20px; padding: 0; }
  p, .credits { margin: 0 0 6px; color: var(--paper-2); font: 400 14px/1.5 var(--font-sans); }
  h3 { margin: 28px 0 8px; font: 600 16px/1.3 var(--font-serif); }
  .entries li + li { margin-top: 20px; }
  .name { display: flex; align-items: center; gap: 10px; color: var(--paper); font: 600 16px/1.35 var(--font-serif); }
  .scale { margin: 0 0 20px; }
  .btn { width: 100%; }
  .ages { display: flex; align-items: center; gap: 12px; min-height: 28px; font: 400 14px/1.4 var(--font-sans); }
  .strip { flex: none; display: flex; width: 32px; height: 12px; border-radius: 3px; overflow: hidden; }
  .strip i { forced-color-adjust: none; flex: 1; }
  .credits { overflow-wrap: anywhere; }
  .credits li + li { margin-top: 8px; }
  .ways { display: flex; align-items: center; gap: 24px; font: var(--type-control); }
  .ways a { display: flex; align-items: center; min-height: 44px; }
  .phone-only { display: none; }
  @media (max-width: 900px), (orientation: landscape) and (max-height: 500px) { .phone-only { display: block; } }
  .phone-only ol { margin-bottom: 4px; }
  .phone-only button {
    width: 100%; min-height: 44px; padding: 4px 0; border: 0; background: none; color: var(--paper);
    font: 400 17px/1.3 var(--font-serif); text-align: left; cursor: pointer;
  }
  .phone-only [aria-current] { color: var(--glow); }
</style>
