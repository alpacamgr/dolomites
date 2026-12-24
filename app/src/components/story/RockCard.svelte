<!-- The rock under a press: its age interval, what the map calls it, and the way to its time. -->
<script lang="ts" module>
  /** younger than this the rock is loose ground of the ice ages or later */
  const LOOSE_MA = 2.58;
  const STORY_MA = 300;
</script>

<script lang="ts">
  import LabelBadge from '@/components/ui/LabelBadge.svelte';
  import type { RockPick } from '@/lib/scene-api';

  let { pick, locale, uiStrings, ongo }: {
    pick: RockPick;
    locale: string;
    uiStrings: Record<string, string>;
    ongo: (ma: number) => void;
  } = $props();

  const t = (k: string) => uiStrings[`stage.rock.${k}`];
  let nf = $derived(new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }));
  let dated = $derived(pick.ageMinMa !== null && pick.ageMaxMa !== null);
  let loose = $derived(dated && pick.ageMaxMa! <= LOOSE_MA);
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
    {:else}<p>{t(pick.ageBasis === 'withheld' ? 'withheld' : 'undated')}</p>
    {/if}
  </div>
  {#if dated && !loose && middle > STORY_MA}<p>{t('older')}</p>{/if}
  <p class="note"><LabelBadge label="interpreted" {uiStrings} /> {uiStrings['label.interpreted.desc']}</p>
  {#if dated && !loose}<p class="note">{t('interval')} {t(`basis.${pick.ageBasis}`) ?? ''}</p>{/if}
  <p class="note">{t('map')}: {t(`source.${pick.source}`) ?? pick.source}{pick.unitCode ? `, ${pick.unitCode}` : ''}</p>
{/if}

<style>
  p { margin: 0 0 12px; font: 400 15px/1.45 var(--font-sans); }
  .first { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 48px; margin-bottom: 8px; }
  .first p { margin: 0; line-height: 1.3; }
  .btn { flex: none; padding-block: 6px; }
  .note { color: var(--paper-2); font: var(--type-note); }
</style>
