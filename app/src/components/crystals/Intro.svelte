<!-- First view of the panel: what the map shows, the game, specimens, and the two honest questions. -->
<script lang="ts">
  import LabelBadge from '../ui/LabelBadge.svelte';
  import ClassKey from './ClassKey.svelte';
  import { DATA } from '@/lib/crystals/data';
  import { LINKS, type Strings, type T } from '@/lib/crystals/text';
  import type { Lang, Mineral } from '@/lib/crystals/types';

  let { t, lang, uiStrings, minerals, phone, credits, onplay, onmineral, onlist }: {
    t: T; lang: Lang; uiStrings: Strings; minerals: Mineral[]; phone: boolean; credits: string[];
    onplay: () => void; onmineral: (m: Mineral) => void; onlist: () => void;
  } = $props();
</script>

{#if phone}<p class="press">{t('press')}</p><h2 class="question">{t('question')}</h2>{/if}
<p class="lead">{t('explainer')}</p>
<p><button type="button" class="btn btn-primary wide" onclick={onplay}>{t('game.start')}</button></p>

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
<p class="note">{t('credits.text')} <a href={`${DATA}/README.txt`}>{t('credits.download')}</a>.</p>
{#each credits as c}<p class="note">{c}</p>{/each}

<style>
  p { margin: 0 0 14px; font: 400 15px/1.5 var(--font-sans); color: var(--paper); }
  .lead { font-size: 16px; }
  .press { min-height: 40px; margin: 0; }
  h2 { margin: 22px 0 10px; font: 600 18px/1.25 var(--font-serif); color: var(--paper); }
  h2.question { margin: 4px 0 8px; font-size: 24px; }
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
