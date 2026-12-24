<!-- The rock under a press: its age interval, what the map calls it, and the way to its time. -->
<script lang="ts" module>
  const STORY_MA = 300;
  const NEAR_KM = 2;
</script>

<script lang="ts">
  import LabelBadge from '@/components/ui/LabelBadge.svelte';
  import type { PeakName } from '@/lib/story/types';
  import type { RockPick } from '@/lib/scene-api';
  import { MAP_LANG, isLoose, rockKeys } from './rockTitle';

  let { pick, peaks, locale, uiStrings, ongo }: {
    pick: RockPick;
    peaks: PeakName[];
    locale: string;
    uiStrings: Record<string, string>;
    ongo: (ma: number) => void;
  } = $props();

  const t = (k: string) => uiStrings[`stage.rock.${k}`];
  let nf = $derived(new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }));
  let dated = $derived(pick.ageMinMa !== null && pick.ageMaxMa !== null);
  let loose = $derived(isLoose(pick));
  let water = $derived(rockKeys(pick)[0] === 'water');
  /** the names on the map are short: here a summit has all of them, and its height */
  let near = $derived.by(() => {
    const km = ([lon, lat]: [number, number]) => Math.hypot((lon - pick.lngLat[0]) * 76.6, (lat - pick.lngLat[1]) * 111.3);
    const best = peaks.reduce((a, b) => (km(b.at) < km(a.at) ? b : a));
    return km(best.at) < NEAR_KM ? best.text : null;
  });
  let middle = $derived((pick.ageMinMa! + pick.ageMaxMa!) / 2);
</script>

{#if !pick.source}
  <p>{t('no_map_text')}</p>
{:else}
  <div class="first">
    {#if loose}<p>{t('loose')}</p>
    {:else if dated}
      <p>{t('age').replace('{older}', nf.format(pick.ageMaxMa!)).replace('{younger}', nf.format(pick.ageMinMa!))}</p>
      {#if middle <= STORY_MA}<button type="button" class="btn btn-primary" onclick={() => ongo(middle)}>{t('go')}</button>{/if}
    {:else if water}<p>{t('water')}</p>
    {:else}<p>{t(pick.ageBasis === 'withheld' ? 'withheld' : 'undated')}</p>
    {/if}
  </div>
  {#if dated && !loose && middle > STORY_MA}<p>{t('older')}</p>{/if}
  {#if near}<p class="note">{t('near').replace('{peak}', near)}</p>{/if}
  <p class="note"><LabelBadge label="interpreted" {uiStrings} />. {uiStrings['label.interpreted.desc']}</p>
  {#if dated && !loose}<p class="note">{t('interval')} {t(`basis.${pick.ageBasis}`) ?? ''}</p>{/if}
  <p class="note">{t('map')}: {t(`source.${pick.source}`) ?? pick.source}{#if /\w/.test(pick.unitName ?? '')}: <span lang={MAP_LANG[pick.source]}>{pick.unitName}</span>{/if}</p>
{/if}

<style>
  p { margin: 0 0 12px; font: 400 15px/1.45 var(--font-sans); }
  .first { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 48px; margin-bottom: 8px; }
  .first p { margin: 0; line-height: 1.3; }
  .btn { flex: none; padding-block: 6px; }
  .note { color: var(--paper-2); font: 400 14px/1.5 var(--font-sans); }
</style>
