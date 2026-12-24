<!-- "What about here?": the answer for one pressed spot. -->
<script lang="ts">
  import Source from './Source.svelte';
  import { LINKS, metres, type Strings, type T } from '@/lib/crystals/text';
  import { roundMetres, type Spot } from '@/lib/crystals/spot';
  import type { Finder, Lang } from '@/lib/crystals/types';

  let { t, lang, uiStrings, finder, spot, onplace }: { t: T; lang: Lang; uiStrings: Strings; finder: Finder; spot: Spot; onplace: (id: string) => void } = $props();

  const cell = $derived(spot.cell);
  const unit = $derived(cell.unit);
  const level = $derived(unit ? String(spot.level) : 'none');
  const kinds = $derived(new Intl.ListFormat(lang, { type: 'disjunction' }).format(finder.kinds.filter((k) => spot.kinds.includes(k.id)).map((k) => t(`chip.${k.id}`, {}, k.name))));
</script>

<section class="law">
  <p>{finder.law[cell.law]}</p>
  <p><strong>{t('rules.danger_title')}</strong> {t('place.paths')}</p>
</section>

<section>
  <p>{t(`spot.text.${level}`, { kinds })}</p>
  <Source label="interpreted" text={t('about.interpreted')} {uiStrings} />
</section>

{#if unit}
  <section>
    <h3>{t('spot.rock')}</h3>
    <p class="name">{unit[`name_${lang}`]}</p>
    <p>{t(`rock.${unit.kind}`)}</p>
    {#if cell.origin && cell.has('blocks')}<p>{t('spot.blocks', { rock: cell.origin[`name_${lang}`] })}</p>{/if}
    {#if cell.origin && cell.has('stream')}<p>{t('spot.stream', { rock: cell.origin[`name_${lang}`] })}</p>{/if}
    <Source label="interpreted" text={`${t('spot.map')}${unit.code ? ` (${unit.code})` : ''}`} href={LINKS.carg} {uiStrings} />
  </section>
  <section>
    <h3>{t('spot.visible')}</h3>
    <p>{cell.has('photo_blind') ? t('spot.blind') : cell.bare >= 10 ? t('spot.bare', { pct: cell.bare }) : t('spot.covered')}
      {#if cell.has('step')}{t('spot.step')}{/if} {#if cell.has('gully')}{t('spot.gully')}{/if}</p>
    <p class="muted">{t('spot.square')}</p>
  </section>
{/if}

<section>
  <h3>{t('spot.near')}</h3>
  {#each spot.find ? [spot.near, spot.find] : [spot.near] as x (x.place.id)}
    <button type="button" onclick={() => onplace(x.place.id)}>
      {x.place.title}
      <span>{x.metres ? t('spot.away', { m: metres(roundMetres(x.metres), lang), side: t(`side.${x.side}`) }) : t('spot.inside')}{x.place.finds.length ? `, ${t('spot.with_find')}` : ''}</span>
    </button>
  {/each}
</section>

<section class="danger">
  <h3>{t('place.danger')}</h3>
  <p>{finder.law.danger}</p>
</section>

<style>
  p { margin: 0; font: 400 15px/1.5 var(--font-sans); color: var(--paper); }
  p + p { margin-top: 6px; }
  section { padding: 14px 0; border-top: 1px solid var(--line); }
  h3 { margin: 0 0 5px; font: 600 17px/1.3 var(--font-serif); }
  .law { margin-top: 10px; padding: 11px 14px 12px; border: 1px solid rgba(244, 237, 226, 0.36); border-radius: 10px; background: rgba(244, 237, 226, 0.05); }
  .law + section { border-top: 0; }
  .law p { font-size: 14px; }
  .name { font-weight: 600; }
  .muted { font-size: 13px; color: var(--paper-2); }
  .danger { padding-left: 14px; border-left: 3px solid var(--reef); }
  button { display: block; width: 100%; min-height: 48px; padding: 6px 0; border: 0; background: none; color: var(--glow); font: 600 15px/1.35 var(--font-sans); text-align: left; cursor: pointer; }
  button span { display: block; font: var(--type-note); color: var(--paper-2); }
</style>
