<!-- One place: what is allowed and what is dangerous stand first and are never folded; then why, finds, what to look for. -->
<script lang="ts">
  import { onMount } from 'svelte';
  import LicensedText from '../ui/LicensedText.svelte';
  import LawSign from './LawSign.svelte';
  import Marks from './Marks.svelte';
  import Source from './Source.svelte';
  import { LINKS, metres, type Strings, type T } from '@/lib/crystals/text';
  import type { Finder, Lang, Place } from '@/lib/crystals/types';
  import type { LicenseLink } from '@/lib/story/licenseText';

  let { t, lang, uiStrings, finder, place, kind, n, total, licenses }: {
    t: T; lang: Lang; uiStrings: Strings; finder: Finder; place: Place;
    /** the kind the reader looks for, or 'all' */
    kind: string;
    n: number; total: number; licenses: LicenseLink[];
  } = $props();

  // the first lines at once, the rest a frame later: a slow phone answers a press sooner
  let rest = $state(false);
  onMount(() => requestAnimationFrame(() => setTimeout(() => (rest = true))));

  /** these say how sure we are, not why the place is on the list */
  const DOUBT = ['shadow', 'coarse', 'nofind', 'findonly'];
  const why = $derived(place.reasons.filter((r) => !DOUBT.includes(r.code)));
  const doubt = $derived(place.reasons.filter((r) => DOUBT.includes(r.code)));
  const finds = $derived(place.finds.map((id) => finder.finds.find((f) => f.id === id)!));
  /** what the reader asked for first, then the better marks */
  const kinds = $derived(finder.kinds.filter((k) => place.kinds[k.id]).sort((a, b) =>
    Number(b.id === kind) - Number(a.id === kind) || place.kinds[b.id].sum - place.kinds[a.id].sum));
  const look = $derived(kinds.filter((k) => k.id === kind || kind === 'all' || !place.kinds[kind]));
  const list = $derived(new Intl.ListFormat(lang, { type: 'conjunction' }));
  const at = $derived(place.landmark);
</script>

<p class="rank">{t('place.rank', { n, total })} <LawSign {t} law={place.law} /></p>

<section class="law">
  <h3>{t('place.law')}</h3>
  {#each place.law as [rule, share] (rule)}
    <p>{#if share < 0.05}<span>{t('place.sliver')}</span>{:else if share < 0.99}<span>{t('place.share', { pct: Math.round(share * 100) })}</span>{/if} {finder.law[rule]}</p>
  {/each}
  <p><strong>{t('rules.danger_title')}</strong> {t('place.paths')}</p>
</section>

{#if rest}
<section>
  <h3>{t('place.where')}</h3>
  <p>{t('place.landmark', { m: metres(at.metres, lang), side: t(`side.${at.side}`), name: at.name })}. {t('place.height', { a: place.height_m[0], b: place.height_m[1] })}, {t('place.faces', { sides: list.format(place.facing.map((s) => t(`face.${s}`))) })}.
    {#if place.streams.length}{t('place.streams', { names: place.streams.join(', ') })}.{/if}</p>
  <p class="muted">
    {#if place.trails.metres === null}{t('place.trail_none')}.
    {:else}{t(place.trails.metres ? 'place.trail_near' : 'place.trails', { codes: place.trails.codes.join(', '), m: place.trails.metres })}. {t('place.no_route')}{/if}
  </p>
</section>

<section>
  <h3>{t('place.why')}</h3>
  <ul class="why">{#each why as r (r.code)}<li>{r.text}</li>{/each}</ul>
  {#each kinds as k (k.id)}
    <div class="kind"><h4>{k.name}</h4><Marks {t} marks={place.kinds[k.id]} levels={finder.levels} /></div>
  {/each}
  <Source label="interpreted" text={t('about.interpreted')} {uiStrings} />
</section>

<section>
  <h3>{t('place.finds')}</h3>
  {#each finds as f (f.id)}
    <div class="find">
      <p>{f.statement}</p>
      <Source text={[f.source, f.year && !f.source.includes(String(f.year)) ? f.year : ''].filter(Boolean).join(', ')} href={f.source_url} {uiStrings} />
    </div>
  {:else}<p>{doubt.find((r) => r.code === 'nofind')?.text}</p>{/each}
  {#if finds.some((f) => f.display === 'ring')}<p class="muted">{t('place.ring')}</p>{/if}
  {#if finds.some((f) => f.display === 'area')}<p class="muted">{t('place.circle')}</p>{/if}
  {#if finds.some((f) => f.display === 'text')}<p class="muted">{t('place.spot_unknown')}</p>{/if}
</section>

<section>
  <h3>{t('place.look')}</h3>
  {#each look as k (k.id)}
    <h4>{k.name}</h4>
    {#each k.look as line (line)}<p>{line}</p>{/each}
    {#if k.photos.length}
      <ul class="photos">
        {#each k.photos as p (p.src)}
          <li><figure>
            <img src={p.src} alt={p.name} width={p.size[0]} height={p.size[1]} loading="lazy" decoding="async" />
            <figcaption>{p.name}. {t('photo.by')}: <a href={p.url}>{p.author}</a>, <LicensedText text={p.license} {licenses} /> ({t('photo.modified')})</figcaption>
          </figure></li>
        {/each}
      </ul>
    {:else}<p class="muted">{t('photo.none')}</p>{/if}
  {/each}
</section>

<section class="danger">
  <h3>{t('place.danger')}</h3>
  <p>{finder.law.danger}</p>
</section>

<section>
  <h3>{t('place.unknown')}</h3>
  {#each doubt.filter((r) => r.code !== 'nofind') as r (r.code)}<p>{r.text}</p>{/each}
  <p>{t('place.unknown_text')}</p>
</section>

<section>
  <p>{finder.law.single}</p>
  <p class="muted">{t('rules.checked')} <a href={LINKS.law_bz}>{t('rules.law_bz')}</a> (<a href={LINKS.law_bz_copy}>{t('rules.law_bz_copy')}</a>), <a href={LINKS.law_park[lang]}>{t('rules.law_park')}</a>{#if place.law.some(([r]) => r === 'trentino')}, <a href={LINKS.law_tn}>{t('rules.law_tn')}</a>{/if}</p>
</section>
{/if}

<style>
  p { margin: 0; font: 400 15px/1.5 var(--font-sans); color: var(--paper); }
  p + p { margin-top: 6px; }
  .rank { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 14px; margin-bottom: 10px; font: var(--type-note); color: var(--paper-2); }
  section { padding: 14px 0; border-top: 1px solid var(--line); }
  h3 { margin: 0 0 5px; font: 600 17px/1.3 var(--font-serif); }
  h4 { margin: 10px 0 2px; font: 600 14px/1.4 var(--font-sans); }
  .law { padding: 11px 14px 12px; border: 1px solid rgba(244, 237, 226, 0.36); border-radius: 10px; background: rgba(244, 237, 226, 0.05); }
  .law + section { border-top: 0; }
  .law p { font-size: 14px; }
  .law span { color: var(--paper-2); }
  .muted { font-size: 13px; color: var(--paper-2); }
  .danger { padding-left: 14px; border-left: 3px solid var(--reef); }
  ul { margin: 0; padding: 0; list-style: none; }
  .why li { position: relative; padding: 0 0 5px 16px; font: 400 15px/1.45 var(--font-sans); }
  .why li::before { content: ""; position: absolute; left: 0; top: 8px; width: 7px; height: 7px; border-radius: 2px; background: var(--crystal); }
  .find + .find { margin-top: 12px; }
  .find ~ .muted { margin-top: 10px; }
  .photos { display: flex; gap: 12px; margin: 10px calc(-1 * var(--pad, 18px)) 0; padding: 0 var(--pad, 18px); overflow-x: auto; scrollbar-width: thin; scrollbar-color: var(--line) transparent; }
  .photos li { flex: none; width: 210px; }
  figure { margin: 0; }
  img { display: block; width: 100%; height: 148px; object-fit: cover; border-radius: 10px; background: #e9e6e0; }
  figcaption { margin-top: 5px; font: 400 12px/1.4 var(--font-sans); color: var(--paper-2); }
  a { color: var(--glow); }
</style>
