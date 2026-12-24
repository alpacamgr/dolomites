<!-- What the three flags hit: class and reason each, then the law. No points, no ranking list. -->
<script lang="ts">
  import Source from './Source.svelte';
  import { roundMetres, uphill, type Place } from '@/lib/crystals/place';
  import type { Strings, T } from '@/lib/crystals/text';
  import type { Lang } from '@/lib/crystals/types';

  let { t, lang, uiStrings, flags, onagain, ondone, onflag }: {
    t: T; lang: Lang; uiStrings: Strings; flags: Place[]; onagain: () => void; ondone: () => void; onflag: (p: Place) => void;
  } = $props();
</script>

<p class="end">{t('game.end')} <strong>{t('rules.title')}</strong></p>
<ol>
  {#each flags as f, i}
    {@const cls = String(f.cell.class ?? 'none')}
    <li>
      <button type="button" onclick={() => onflag(f)}>
        <span class={`dot c-${cls}`} aria-hidden="true">{i + 1}</span>
        <span><b>{t('game.flag', { n: i + 1 })}: {t(`class.${cls}.name`)}</b><br />{f.cell.unit?.[`name_${lang}`] ?? t('place.no_rock')}</span>
      </button>
      <p>
        {f.cell.unit ? t(`kind.${f.cell.unit.kind}`) : t('class.none.text')}
        {#if f.cell.unit?.loose}{t(`place.uphill.${uphill(f.cell)}`)}{/if}
        {#if cls === '1'}{t('class.1.text')}{/if}
        {#if f.site}{t('game.site', { m: roundMetres(f.site.metres) })}{/if}
      </p>
    </li>
  {/each}
</ol>
<Source label="interpreted" text={t('source.score')} {uiStrings} />
<p class="buttons">
  <button type="button" class="btn btn-primary" onclick={onagain}>{t('game.again')}</button>
  <button type="button" class="btn" onclick={ondone}>{t('game.done')}</button>
</p>

<style>
  p { margin: 0; font: 400 15px/1.5 var(--font-sans); color: var(--paper); }
  .end { min-height: 46px; font-size: 14px; }
  ol { margin: 8px 0 0; padding: 0; list-style: none; }
  li { padding: 10px 0; border-top: 1px solid var(--line); }
  li p { padding-left: 40px; font-size: 14px; color: var(--paper-2); }
  li button {
    display: grid; grid-template-columns: 28px 1fr; gap: 12px; align-items: start; width: 100%; min-height: 44px; padding: 0;
    border: 0; background: none; color: var(--paper); font: 400 14px/1.4 var(--font-sans); text-align: left; cursor: pointer;
  }
  li button b { font-size: 15px; color: var(--glow); }
  .dot { forced-color-adjust: none; display: grid; place-items: center; width: 28px; height: 28px; border-radius: 50%; border: 1px solid var(--line); font: 600 14px/1 var(--font-serif); color: var(--paper); }
  .c-2 { background: var(--crystal); color: var(--ink); }
  .c-1 { background: repeating-linear-gradient(135deg, #2f7f80 0 2px, #1f4c50 2px 7px); }
  .buttons { display: flex; flex-wrap: wrap; gap: 10px; margin: 16px 0; }
</style>
