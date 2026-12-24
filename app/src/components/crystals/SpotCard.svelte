<!-- "What about here?": the answer for one pressed spot. -->
<script lang="ts">
  import Fold from './Fold.svelte';
  import LawLines from './LawLines.svelte';
  import { LINKS, metres, type T } from '@/lib/crystals/text';
  import { roundMetres, type Spot } from '@/lib/crystals/spot';
  import type { Finder, Lang } from '@/lib/crystals/types';

  let { t, lang, interpreted, finder, spot, onplace }: { t: T; lang: Lang; interpreted: string; finder: Finder; spot: Spot; onplace: (id: string) => void } = $props();

  const cell = $derived(spot.cell);
  const unit = $derived(cell.unit);
  const level = $derived(unit ? String(spot.level) : 'none');
  const kinds = $derived(new Intl.ListFormat(lang, { type: 'disjunction' }).format(finder.kinds.filter((k) => spot.kinds.includes(k.id)).map((k) => (lang === 'de' ? t(`chip.${k.id}`) : t(`chip.${k.id}`).toLowerCase()))));
</script>

<LawLines {t} {finder} law={[[cell.law, 1]]} />

<p class="answer">{t(`spot.text.${level}`, { kinds })}</p>

{#if unit}
  <h3>{t('spot.rock')}</h3>
  <p><b>{unit[`name_${lang}`]}.</b> {t(`rock.${unit.kind}`)}</p>
  <p>{cell.has('photo_blind') ? t('spot.blind') : cell.bare >= 10 ? t('spot.bare', { pct: cell.bare }) : t('spot.covered')}</p>
{/if}

<h3>{t('spot.near')}</h3>
{#each spot.find ? [spot.near, spot.find] : [spot.near] as x (x.place.id)}
  <button type="button" onclick={() => onplace(x.place.id)}>
    {x.place.title}
    <span>{x.metres ? t('spot.away', { m: metres(roundMetres(x.metres), lang), side: t(`side.${x.side}`) }) : t('spot.inside')}{x.place.finds.length ? `, ${t('spot.with_find')}` : ''}</span>
  </button>
{/each}

{#if unit}
  <Fold title={t('place.details')} end>
    {#if cell.has('step')}<p>{t('spot.step')}</p>{/if}
    {#if cell.has('gully')}<p>{t('spot.gully')}</p>{/if}
    {#if cell.origin && cell.has('blocks')}<p>{t('spot.blocks', { rock: cell.origin[`name_${lang}`] })}</p>{/if}
    {#if cell.origin && cell.has('stream')}<p>{t('spot.stream', { rock: cell.origin[`name_${lang}`] })}</p>{/if}
    <p>{t('spot.square')}</p>
    <p>{interpreted} <a href={LINKS.carg}>{t('spot.map')}{unit.code ? ` (${unit.code})` : ''}</a></p>
  </Fold>
{/if}

<style>
  p { margin: 0 0 8px; font: 400 16px/1.5 var(--font-sans); }
  .answer { margin-top: 18px; }
  h3 { margin: 26px 0 4px; font: 600 16px/1.4 var(--font-serif); }
  b { font-weight: 600; }
  a { color: inherit; }
  button { display: block; width: calc(100% + 2 * var(--pad)); min-height: 48px; margin: 0 calc(-1 * var(--pad)); padding: 8px var(--pad); border: 0; background: none; color: var(--paper); font: 600 16px/1.3 var(--font-serif); text-align: left; cursor: pointer; transition: background-color 180ms ease-out; }
  button:hover { background: rgba(244, 237, 226, 0.06); }
  button:active { background: rgba(244, 237, 226, 0.12); }
  button:focus-visible { outline-offset: -3px; }
  button span { display: block; font: var(--type-note); color: var(--paper-2); }
</style>
