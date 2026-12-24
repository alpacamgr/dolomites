<!--
  The answer for one press, in the order of brief section 8.5. Each part ends with its label word and its source.
  Within 250 m of a protected monument the documented site comes first (docs/04 section 7.4).
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import Meter from './Meter.svelte';
  import Source from './Source.svelte';
  import { roundMetres, strength, uphill, type Place } from '@/lib/crystals/place';
  import { LINKS, decimals, type Strings, type T } from '@/lib/crystals/text';
  import type { Lang } from '@/lib/crystals/types';
  import { HIGHLIGHTS } from '@/lib/terrain/palette';

  let { t, lang, uiStrings, place }: { t: T; lang: Lang; uiStrings: Strings; place: Place } = $props();

  // the two lines a phone shows come first, the rest a frame later: a slow phone answers a press sooner
  let rest = $state(false);
  onMount(() => { requestAnimationFrame(() => setTimeout(() => (rest = true))); });

  const cell = $derived(place.cell);
  const unit = $derived(cell.unit);
  /** painted as reef rock in the story: the same words here */
  const reef = $derived(!!unit?.code && HIGHLIGHTS.reefs.units['bz-geology-carg'].includes(unit.code));
  const cls = $derived(String(cell.class ?? 'none'));
  const n = $derived(decimals(lang));
  const quote = $derived(unit?.[`quote_${lang}`] ?? null);
  const m = (v: number) => roundMetres(v);
  const rockWord = $derived(strength(cell.host));
  const groundWord = $derived(strength(cell.exposure));
  const lawLink = $derived(place.rule === 'trentino' ? LINKS.law_tn : cell.zone === 'park' ? LINKS.law_park[lang] : LINKS.law_bz);
  const lawText = $derived(t(place.rule === 'trentino' ? 'rules.law_tn' : cell.zone === 'park' ? 'rules.law_park' : 'rules.law_bz'));
</script>

<!-- the two lines that show at peek on a phone -->
<div class="head">
  <span class={`swatch c-${cls}`} aria-hidden="true"></span>
  {#if place.site}
    <p class="rock">{place.site.find.names[lang]}</p>
    <p class="rule">{t('rules.zone.protected')}</p>
  {:else}
    <p class="rock">{unit?.[`name_${lang}`] ?? t('class.none.text')}</p>
    <p class="rule">{t(`rules.zone.${place.rule}`)}</p>
  {/if}
</div>

{#if rest}
{#if place.site}
  <section>
    <p>{place.site.inside ? t('place.site_at') : t('place.site_near', { m: m(place.site.metres) })} {place.site.find.statement[lang]}</p>
    <Source label="interpreted" text={t(`source.${place.site.find.source_ref}`)} href={place.site.find.source_url} {uiStrings} />
  </section>
{/if}

<section>
  {#if place.site}<h3>{t('place.map_score')}</h3><p class={`class c-${cls}`}>{t(`class.${cls}.name`)}</p>{/if}
  <p>{place.site?.inside && cell.class !== 2 ? t('place.site_low') : t(`class.${cls}.text`)}</p>
  <Source label="interpreted" text={t('source.score')} {uiStrings} />
  {#each place.nearby.filter((x) => x.inside && x.find.display === 'area') as x (x.find.id)}
    <p class="area">{t('place.in_area', { name: x.find.names[lang] })}</p>
    <Source label="interpreted" text={t(`source.${x.find.source_ref}`)} href={x.find.source_url} {uiStrings} />
  {/each}
</section>

<section>
  <h3>{t('place.rock')}</h3>
  {#if unit}
    {#if place.site}<p class="name">{unit[`name_${lang}`]}</p>{/if}
    <p>{reef ? `${uiStrings['stage.rock.title.reef']}. ` : ''}{t(`kind.${unit.kind}`)} {#if unit.loose && unit.kind !== 'water'}{t(`place.uphill.${uphill(cell)}`)}{/if}</p>
    {#if quote}<p class="quote">{t('place.quote')}{#if lang === 'en'}&nbsp;({t('place.translated')}){/if}: <q>{quote}</q></p>{/if}
    <Meter label={t('place.meter_rock')} word={t(`place.meter.${rockWord}`)} value={rockWord} />
  {:else}
    <p>{t('place.no_rock')}</p>
  {/if}
  <Source label="interpreted" text={`${t('source.carg')}${unit?.code ? ` (${unit.code})` : ''}`} href={LINKS.carg} {uiStrings} />
</section>

<section>
  <h3>{t('place.ground')}</h3>
  <p>{t('place.slope', { deg: cell.slope })}{cell.stream ? `, ${t('place.stream')}` : ''}{unit ? `, ${t(cell.loose ? 'place.loose' : 'place.solid')}` : ''}.
    {#if cell.loose && unit?.kind !== 'water'}{t('place.loose_note')}{/if}</p>
  <Meter label={t('place.meter_ground')} word={t(`place.visible.${groundWord}`)} value={groundWord} />
  <Source label="observed" text={t('source.relief')} href={LINKS.relief} {uiStrings} />
</section>

{#if !place.site || place.nearby.length || place.favourableAt !== null || place.lavaAt !== null}<section>
  <h3>{t('place.nearby')}</h3>
  {#each place.nearby as x (x.find.id)}
    <p>{x.inside && x.find.display === 'area' ? t('place.find_in', { name: x.find.names[lang] }) : t('place.find_at', { name: x.find.names[lang], m: m(x.metres) })}. {x.find.statement[lang]}</p>
    <Source label="interpreted" text={t(`source.${x.find.source_ref}`)} href={x.find.source_url} {uiStrings} />
  {/each}
  {#if place.favourableAt !== null}<p>{t('place.favourable_near', { m: m(place.favourableAt) })}</p>{/if}
  {#if place.lavaAt !== null}<p>{t('place.lava_near', { m: m(place.lavaAt) })}</p>{/if}
  {#if place.favourableAt !== null || place.lavaAt !== null}<Source label="interpreted" text={t('source.score')} {uiStrings} />{/if}
  {#if !place.nearby.length && !place.site}<p>{t('place.nothing_near')}</p><Source label="interpreted" text={t('source.register')} href="https://geoservices.buergernetz.bz.it/newplan/naturalmonuments.jsp?id=1872" {uiStrings} />{/if}
</section>{/if}

<section>
  <h3>{t('place.unknown')}</h3>
  <p>{t('place.unknown_text')}</p>
  <Source label="interpreted" text={t('source.museum-gherdeina')} href={LINKS.worked_out} {uiStrings} />
</section>

<section>
  <h3>{t('place.rule')}</h3>
  <p>{t(`rules.zone.${place.rule}`)} <strong>{t('rules.title')}</strong></p>
  <Source text={`${lawText}. ${t('rules.checked')}`} href={lawLink} {uiStrings} />
</section>

{#if cell.slope >= 30}
  <section class="danger">
    <h3>{t('place.danger')}</h3>
    <p><strong>{t('rules.danger_title')}</strong> {t('rules.danger_text')}</p>
    <Source label="observed" text={t('source.relief')} href={LINKS.relief} {uiStrings} />
  </section>
{/if}

{#if unit}
  <details>
    <summary>{t('place.sum')}</summary>
    <p>{cell.loose ? t('place.sum_loose', { share: n(cell.uphill), host: n(cell.host) }) : t('place.sum_solid', { host: n(cell.host) })}</p>
    <p>{t('place.sum_exposure', { x: n(cell.exposure) })}</p>
    <p class="sum">{t('place.sum_score', { host: n(cell.host), x: n(cell.exposure), score: n(cell.score) })}</p>
    <p>{t('place.sum_cuts')}</p>
    <Source label="interpreted" text={t('by_project')} {uiStrings} />
  </details>
{/if}
{/if}

<style>
  p { margin: 0; font: 400 15px/1.5 var(--font-sans); color: var(--paper); }
  p + p { margin-top: 6px; }
  .head { min-height: 46px; margin-bottom: 12px; }
  .swatch { forced-color-adjust: none; float: right; width: 30px; height: 30px; margin: 4px 0 0 12px; border: 1px solid var(--line); border-radius: 8px; }
  .swatch.c-2 { background: var(--crystal); }
  .swatch.c-1 { background: repeating-linear-gradient(135deg, var(--crystal) 0 2px, #1f4c50 2px 7px); }
  .swatch.c-0 { background: #6a6763; }
  .swatch.c-none { background: repeating-linear-gradient(135deg, #85817a 0 1px, #33343a 1px 6px); }
  .head p { font-size: 14px; line-height: 1.4; margin: 0; }
  .rock { font-weight: 600; }
  .rule { color: var(--paper-2); }
  /* bottom sheet at peek: a long name must not push the rule off the screen */
  @media (max-width: 900px) and (min-height: 501px), (max-width: 900px) and (orientation: portrait) {
    :global(.sheet.peek) .rock { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
  }
  .name { font-weight: 600; }
  .area { margin-top: 12px; }
  section, details { padding: 14px 0; border-top: 1px solid var(--line); }
  h3 { margin: 0 0 4px; font: 600 16px/1.3 var(--font-serif); color: var(--paper); }
  .quote { color: var(--paper-2); font-size: 14px; }
  .class { font: 600 18px/1.3 var(--font-serif); }
  .danger { padding-left: 14px; border-left: 3px solid var(--reef); }
  summary { min-height: 44px; display: flex; align-items: center; color: var(--glow); font: var(--type-control); cursor: pointer; }
  summary::before { content: "+"; width: 20px; font-size: 18px; }
  details[open] summary::before { content: "–"; }
  .sum { font-variant-numeric: tabular-nums; font-weight: 600; }
</style>
