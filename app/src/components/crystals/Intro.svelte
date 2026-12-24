<!-- First view of the panel: what the map shows, the game, specimens, and the two honest questions. -->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import LabelBadge from '../ui/LabelBadge.svelte';
  import LicensedText from '../ui/LicensedText.svelte';
  import ClassKey from './ClassKey.svelte';
  import { DATA } from '@/lib/crystals/data';
  import { LINKS, type Strings, type T } from '@/lib/crystals/text';
  import type { Lang, Mineral } from '@/lib/crystals/types';
  import type { LicenseLink } from '@/lib/story/licenseText';

  let { t, lang, uiStrings, minerals, phone, credits, licenses, languages, onplay, onmineral, onlist }: {
    t: T; lang: Lang; uiStrings: Strings; minerals: Mineral[]; phone: boolean; credits: string[]; licenses: LicenseLink[]; languages?: Snippet;
    /** not given: there is no map to press or to play on */
    onplay?: () => void; onmineral: (m: Mineral) => void; onlist: () => void;
  } = $props();
</script>

{#if phone}
  <!-- this row is all that shows at peek -->
  <div class="press">
    <div>
      <p class="legend"><i class="c-2"></i>{t('class.2.name')} <i class="c-1"></i>{t('class.1.name')}</p>
      {#if onplay}<p>{t('press')}</p>{/if}
    </div>
    {#if onplay}<button type="button" class="btn btn-primary" aria-label={t('game.start')} onclick={onplay}>{t('game.play')}</button>{/if}
  </div>
  <h2 class="question">{t('question')}</h2>
{/if}
<p class="lead">{t('explainer')}</p>
{#if !phone && onplay}<p><button type="button" class="btn btn-primary wide" onclick={onplay}>{t('game.start')}</button></p>{/if}

<h2>{t(phone ? 'key.title' : 'layer')}</h2>
<ClassKey {t} />
<p class="note"><LabelBadge label="interpreted" {uiStrings} /> {t('by_project')}. {t('review')}</p>

<h2>{t('minerals.title')}</h2>
<ul class="strip">
  {#each minerals.filter((m) => m.photo) as m (m.id)}
    <li>
      <button type="button" onclick={() => onmineral(m)}>
        <img src={`${DATA}/photos/${m.photo}-480.webp`} alt="" width="104" height="84" loading="lazy" decoding="async" />
        {m.name[lang]}
      </button>
    </li>
  {/each}
</ul>
<p class="note">{t('minerals.none')} <a href={LINKS.museum}>{t('minerals.museum')}</a>.</p>
<p><button type="button" class="btn wide" onclick={onlist}>{t('list.open')}</button></p>

<h2>{t('likely.title')}</h2>
<p>{t('likely.text')}</p>
<h2>{t('check.title')}</h2>
<p>{t('check.text')}</p>

<h2>{t('key.signs')}</h2>
<ul class="key">
  <li><i class="ring"></i>{t('key.ring')}</li>
  <li><i class="area"></i>{t('key.area')}</li>
  <li><i class="zone"></i>{t('key.zones')}</li>
</ul>
<p class="note">{t('key.relief')}</p>
<h2>{t('credits.title')}</h2>
<p class="note"><LicensedText text={t('credits.text')} {licenses} /> <a href={`${DATA}/README.txt`}>{t('credits.download')}</a>.</p>
{#each credits as c}<p class="note"><LicensedText text={c} {licenses} /></p>{/each}
{#if phone}{@render languages?.()}{/if}

<style>
  p { margin: 0 0 14px; font: 400 15px/1.5 var(--font-sans); color: var(--paper); }
  .lead { font-size: 16px; }
  .press { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
  .press p { margin: 0; font: 400 13px/1.3 var(--font-sans); color: var(--paper-2); }
  .press .legend { display: flex; align-items: center; margin-bottom: 1px; color: var(--paper); font-weight: 500; }
  .legend i { forced-color-adjust: none; flex: none; width: 14px; height: 14px; margin-right: 6px; border-radius: 4px; }
  .legend .c-1 { margin-left: 14px; }
  .c-2 { background: var(--crystal); }
  .c-1 { background: repeating-linear-gradient(135deg, var(--crystal) 0 2px, #1f4c50 2px 7px); }
  .press .btn { flex: none; }
  h2 { margin: 22px 0 10px; font: 600 18px/1.25 var(--font-serif); color: var(--paper); }
  h2.question { margin: 12px 0 8px; font-size: 24px; }
  .wide { width: 100%; }
  p.note, .key { font: var(--type-note); color: var(--paper-2); }
  .note:first-of-type { margin-top: 10px; }
  a { color: var(--glow); }
  ul { margin: 0 0 12px; padding: 0; list-style: none; }
  .strip { display: flex; gap: 10px; margin-inline: calc(-1 * var(--pad, 18px)); padding-inline: var(--pad, 18px); overflow-x: auto; scrollbar-width: thin; scrollbar-color: var(--line) transparent; }
  .strip button {
    display: grid; gap: 6px; justify-items: start; padding: 0 0 6px; border: 0; background: none;
    font: var(--type-control); color: var(--glow); cursor: pointer;
  }
  img { width: 104px; max-width: none; height: 84px; object-fit: cover; border-radius: 8px; background: #e9e6e0; }
  .key li { display: grid; grid-template-columns: 28px 1fr; gap: 12px; margin-bottom: 8px; }
  i { width: 22px; height: 22px; border-radius: 50%; }
  .ring { border: 2.5px solid #fff8ee; }
  .area { background: radial-gradient(rgba(244, 237, 226, 0.5) 45%, transparent 72%); }
  .zone { height: 0; margin-top: 9px; border-top: 2px dashed var(--paper-2); border-radius: 0; }
</style>
