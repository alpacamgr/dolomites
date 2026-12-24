<!-- One place: what is allowed and what is dangerous stand first and are never folded; then why, finds, what to look for. -->
<script lang="ts">
  import { onMount } from 'svelte';
  import LicensedText from '../ui/LicensedText.svelte';
  import Fold from './Fold.svelte';
  import LawLines from './LawLines.svelte';
  import Marks from './Marks.svelte';
  import { metres, type T } from '@/lib/crystals/text';
  import type { Find, Finder, Kind, Lang, Place } from '@/lib/crystals/types';
  import type { LicenseLink } from '@/lib/story/licenseText';

  let { t, lang, interpreted, finder, place, kind, licenses }: {
    t: T; lang: Lang;
    /** how sure the ranking is, in words */
    interpreted: string;
    finder: Finder; place: Place;
    /** the kind the reader looks for, or 'all' */
    kind: string;
    licenses: LicenseLink[];
  } = $props();

  // the first lines at once, the rest a frame later: a slow phone answers a press sooner
  let rest = $state(false);
  onMount(() => requestAnimationFrame(() => setTimeout(() => (rest = true))));

  /** these say how sure we are, not why the place is on the list */
  const DOUBT = ['shadow', 'coarse', 'nofind', 'findonly'];
  const why = $derived(place.reasons.filter((r) => !DOUBT.includes(r.code)));
  const signs = $derived(why.filter((r) => r.code === r.code.toLowerCase()));
  const rocks = $derived(why.filter((r) => !signs.includes(r)));
  const doubt = $derived(place.reasons.filter((r) => DOUBT.includes(r.code)));
  const finds = $derived(place.finds.map((id) => finder.finds.find((f) => f.id === id)!));
  /** what the reader asked for first, then the better marks */
  const kinds = $derived(finder.kinds.filter((k) => place.kinds[k.id]).sort((a, b) =>
    Number(b.id === kind) - Number(a.id === kind) || place.kinds[b.id].sum - place.kinds[a.id].sum));
  const list = $derived(new Intl.ListFormat(lang, { type: 'conjunction' }));
  const at = $derived(place.landmark);
  const FINDS = 2;
</script>

{#snippet find(f: Find)}
  <p class="find">{f.statement} <a href={f.source_url}>{[f.source, f.year && !f.source.includes(String(f.year)) ? f.year : ''].filter(Boolean).join(', ')}</a></p>
{/snippet}
{#snippet look(k: Kind)}
  <p>{#if kinds.length > 1}<b>{k.name}.</b>{/if} {k.look.join(' ')}</p>
  {#if k.photos.length}
    <ul class="photos">
      {#each k.photos as p (p.src)}
        <li><figure>
          <img src={p.src} alt={p.name} width={p.size[0]} height={p.size[1]} loading="lazy" decoding="async" />
          <figcaption>{p.name}<br /><a href={p.url}>{p.author}</a>, <LicensedText text={p.license} {licenses} /></figcaption>
        </figure></li>
      {/each}
    </ul>
  {/if}
{/snippet}

<LawLines {t} {finder} law={place.law} />

{#if rest}
<h3 class="heads">{t('place.why')}<span>{t('mark.rock')}</span><span>{t('mark.finds')}</span></h3>
{#each kinds as k (k.id)}
  <div class="kind">{t(`chip.${k.id}`)}<Marks {t} marks={place.kinds[k.id]} levels={finder.levels} /></div>
{/each}
<p class="why">{rocks.map((r) => r.text).join(' ')} {#if signs.length}{t('place.signs', { signs: list.format(signs.map((r) => t(`why.${r.code}`))) })}{/if}</p>

<h3>{t('place.finds')}</h3>
{#each finds.slice(0, FINDS) as f (f.id)}{@render find(f)}
{:else}<p>{doubt.find((r) => r.code === 'nofind')?.text}</p>{/each}
{#if finds.length > FINDS}
  <Fold title={t('place.more_finds', { n: finds.length - FINDS })}>{#each finds.slice(FINDS) as f (f.id)}{@render find(f)}{/each}</Fold>
{/if}

<h3>{t('place.look')}</h3>
{@render look(kinds[0])}
{#if kinds.length > 1}
  <Fold title={list.format(kinds.slice(1).map((k) => t(`chip.${k.id}`)))}>{#each kinds.slice(1) as k (k.id)}{@render look(k)}{/each}</Fold>
{/if}

<Fold title={t('place.details')} end>
  <p>{t('place.landmark', { m: metres(at.metres, lang), side: t(`side.${at.side}`), name: at.name })}. {t('place.height', { a: place.height_m[0], b: place.height_m[1] })}, {t('place.faces', { sides: list.format(place.facing.map((s) => t(`face.${s}`))) })}.
    {#if place.streams.length}{t('place.streams', { names: place.streams.join(', ') })}.{/if}
    {#if place.trails.metres === null}{t('place.trail_none')}.
    {:else}{t(place.trails.metres ? 'place.trail_near' : 'place.trails', { codes: place.trails.codes.join(', '), m: place.trails.metres })}. {t('place.no_route')}{/if}</p>
  {#if signs.length}<p>{signs.map((r) => r.text).join(' ')}</p>{/if}
  {#each doubt.filter((r) => r.code !== 'nofind') as r (r.code)}<p>{r.text}</p>{/each}
  {#if finds.some((f) => f.display === 'ring')}<p>{t('place.ring')}</p>{/if}
  {#if finds.some((f) => f.display === 'area')}<p>{t('place.circle')}</p>{/if}
  {#if finds.some((f) => f.display === 'text')}<p>{t('place.spot_unknown')}</p>{/if}
  <p>{t('place.unknown_text')}</p>
  <p>{interpreted}</p>
</Fold>
{/if}

<style>
  p { margin: 0 0 8px; font: 400 16px/1.5 var(--font-sans); }
  h3 { margin: 26px 0 4px; font: 600 16px/1.4 var(--font-serif); }
  :global(details:not([open])) + h3 { margin-top: 12px; }
  b { font-weight: 600; }
  .heads, .kind { display: grid; grid-template-columns: 1fr 46px 48px; align-items: baseline; }
  :is(.heads, .kind):lang(it) { grid-template-columns: 1fr 46px 78px; } /* Ritrovamenti */
  .heads span { font: var(--type-note); color: var(--paper-2); text-align: right; }
  .kind { align-items: center; padding: 3px 0; font: 400 16px/1.4 var(--font-sans); }
  .why { margin-top: 6px; }
  .find a { font: var(--type-note); color: var(--paper-2); white-space: nowrap; }
  .find a:hover { color: var(--paper); }
  .photos { display: flex; gap: 12px; margin: 12px calc(-1 * var(--pad)) 8px; padding: 0 var(--pad); list-style: none; overflow-x: auto; scrollbar-width: none; }
  .photos li { flex: none; width: 200px; }
  figure { margin: 0; }
  img { display: block; width: 100%; height: 140px; object-fit: cover; border-radius: var(--r-btn); background: #e9e6e0; }
  figcaption { margin-top: 6px; font: var(--type-note); color: var(--paper-2); }
  figcaption :global(a) { color: inherit; }
</style>
