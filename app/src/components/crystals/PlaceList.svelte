<!-- The first view: what are you looking for, and the places in that order. -->
<script lang="ts">
  import KindAnswer from './KindAnswer.svelte';
  import KindChips from './KindChips.svelte';
  import LawSign from './LawSign.svelte';
  import Marks from './Marks.svelte';
  import { fold, meantKind, type Choice, type Ranked } from '@/lib/crystals/rank';
  import type { T } from '@/lib/crystals/text';
  import type { Kind, Lang, MapName, Place } from '@/lib/crystals/types';

  let { t, lang, kinds, rows, places, names, phone, choice = $bindable(), query = $bindable(), onplace, onname }: {
    t: T; lang: Lang; kinds: Kind[]; rows: Ranked[]; places: Place[];
    /** official names of the map, for spots that are not on the list; empty without a map */
    names: MapName[];
    phone: boolean; choice: Choice; query: string;
    onplace: (id: string) => void; onname: (n: MapName) => void;
  } = $props();

  const FIRST = 10;
  let all = $state(false);
  const chosen = $derived(kinds.find((k) => k.id === choice.kind));
  const q = $derived(fold(query.trim()));
  /** the kind somebody asks for in the search field: "fool's gold" */
  const meant = $derived(meantKind(kinds, q));
  const found = $derived(q ? rows.filter((r) => r.place.words.includes(q) || (meant && r.place.kinds[meant.id])) : rows);
  const shown = $derived(q || all ? found : found.slice(0, FIRST));
  const spots = $derived(q.length < 2 ? [] : names.flatMap((n) => {
    const at = Math.min(...[n.lad, n.de, n.it].map((s) => { const i = s ? fold(s).indexOf(q) : -1; return i < 0 ? 99 : i; }));
    return at < 99 ? [{ n, at }] : [];
  }).sort((a, b) => a.at - b.at).slice(0, 6).map((x) => x.n));
  const nameOf = (n: MapName) => [...new Set([n.lad, lang === 'de' ? n.de : n.it ?? n.de])].filter(Boolean).join(' / ');

  /** one line: the main rock, the two clearest signs in the ground, and how finds are recorded */
  function why({ place, marks }: Ranked) {
    const words = place.reasons.map((r) => t(`why.${r.code}`, {}, '')).filter(Boolean);
    const line = [...words.slice(0, 3), t(`why.finds${marks.finds}`)].join(', ');
    return line[0].toUpperCase() + line.slice(1);
  }
  // the filter must not hide the place somebody asks for by name
  function search() {
    if (q && !found.length && (meant || places.some((p) => p.words.includes(q)))) choice = { kind: 'all', outside: false };
  }
</script>

{#if !phone}<h2 class="question">{t('question')}</h2>{/if}
<KindChips {t} {kinds} bind:value={() => choice.kind, (kind) => (choice = { ...choice, kind })} />

{#if chosen?.answer}<KindAnswer {t} kind={chosen} />
{:else if chosen}<p class="note look"><strong>{chosen.name}.</strong> {chosen.look[0]}</p>{/if}

<label class="switch">
  <input type="checkbox" role="switch" bind:checked={() => choice.outside, (outside) => (choice = { ...choice, outside })} />
  <i aria-hidden="true"></i>{t('places.outside')}
</label>
{#if choice.outside}<p class="note">{t('places.outside_note')}</p>{/if}

<div class="search">
  <svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="4.6" /><path d="M10.5 10.5L14 14" /></svg>
  <input type="search" aria-label={t('places.search')} placeholder={t('places.search')} autocomplete="off" spellcheck="false" bind:value={query} oninput={search} />
</div>

{#if meant?.answer && meant !== chosen}<KindAnswer {t} kind={meant} />{/if}

<p class="count" role="status">
  {#if q}{found.length === 1 ? t('places.found_one') : found.length ? t('places.found', { n: found.length }) : t('places.found_none')}
  {:else if rows.length}{rows.length === 1 ? t('places.one') : t(chosen?.answer ? 'elsewhere.here' : 'places.count', { n: rows.length })}
  {:else}{t('places.none')}{/if}
</p>
<ol>
  {#each shown as r (r.place.id)}
    <li>
      <button type="button" class="row" onclick={() => onplace(r.place.id)}>
        <b>{rows.indexOf(r) + 1}</b>
        <span class="body">
          <span class="title">{r.place.title}</span>
          {#if r.place.ladin}<span class="ladin" lang="lld">{r.place.ladin}</span>{/if}
          <span class="why">{why(r)}</span>
          <span class="end">
            <span class="kinds">{kinds.filter((k) => r.place.kinds[k.id]).map((k) => t(`chip.${k.id}`, {}, k.name)).join(', ')}</span>
            <LawSign {t} law={r.place.law} />
          </span>
        </span>
        <Marks {t} marks={r.marks} />
      </button>
    </li>
  {/each}
</ol>
{#if shown.length < found.length}<button type="button" class="btn more" onclick={() => (all = true)}>{t('places.all', { n: rows.length })}</button>{/if}

{#if spots.length}
  <p class="count">{t('places.names')}</p>
  <ul>
    {#each spots as n}<li><button type="button" class="name" onclick={() => onname(n)}>{nameOf(n)}</button></li>{/each}
  </ul>
{/if}

<style>
  .question { margin: 14px 0 8px; font: 600 20px/1.25 var(--font-serif); }
  .switch { position: relative; display: flex; align-items: center; gap: 10px; min-height: 44px; margin-top: 4px; font: var(--type-control); color: var(--glow); cursor: pointer; }
  .switch input { position: absolute; inset: 0; margin: 0; opacity: 0; cursor: pointer; }
  .switch i { flex: none; width: 40px; height: 24px; border: 1.5px solid currentColor; border-radius: 99px; }
  .switch i::before { content: ""; display: block; width: 15px; height: 15px; margin: 3px; border-radius: 50%; background: currentColor; transition: transform 160ms; }
  .switch :checked + i { background: var(--glow); }
  .switch :checked + i::before { background: var(--ink); transform: translateX(16px); }
  .switch:has(:focus-visible) { outline: 2px solid var(--glow); outline-offset: 2px; border-radius: 8px; }
  .note { margin: 0 0 10px; font: var(--type-note); color: var(--paper); }

  .look { margin: 10px 0 4px; }

  .search { position: relative; margin: 2px 0 10px; }
  .search svg { position: absolute; left: 12px; top: 14px; width: 16px; height: 16px; fill: none; stroke: var(--paper-2); stroke-width: 1.6; stroke-linecap: round; pointer-events: none; }
  /* 16 px: smaller, and iPhones zoom the page in */
  .search input { width: 100%; min-height: 44px; padding: 0 12px 0 38px; border: 1px solid rgba(244, 237, 226, 0.42); border-radius: var(--r-btn); background: rgba(244, 237, 226, 0.06); color: var(--paper); font: 400 16px/1.2 var(--font-sans); }
  .search input::placeholder { color: var(--paper-2); font-size: 15px; opacity: 1; }
  .search input:focus-visible { outline: 2px solid var(--glow); outline-offset: 1px; }

  .count { margin: 0 0 2px; font: var(--type-note); color: var(--paper-2); }
  ol, ul { margin: 0 calc(-1 * var(--pad, 18px)); padding: 0; list-style: none; }
  li { border-top: 1px solid var(--line); }
  .row { display: grid; grid-template-columns: 26px 1fr auto; gap: 0 8px; width: 100%; padding: 11px var(--pad, 18px) 12px; border: 0; background: none; color: var(--paper); text-align: left; cursor: pointer; }
  .row:hover, .name:hover { background: rgba(240, 160, 103, 0.1); }
  .row:focus-visible, .name:focus-visible { outline-offset: -3px; }
  .row b { font: 600 19px/1.2 var(--font-serif); font-variant-numeric: lining-nums; color: var(--glow); }
  .body { display: grid; min-width: 0; }
  .title { font: 600 16px/1.3 var(--font-serif); color: var(--glow); }
  .ladin { font: 400 13px/1.35 var(--font-sans); color: var(--paper-2); }
  .why { margin-top: 3px; font: 400 13px/1.4 var(--font-sans); }
  .end { display: flex; flex-wrap: wrap; gap: 2px 12px; margin-top: 5px; }
  .kinds { font: 400 12px/1.4 var(--font-sans); color: var(--paper-2); }
  .row > :global(.marks) { align-self: start; margin-top: 3px; }
  .more { width: 100%; margin-top: 10px; }
  .name { width: 100%; min-height: 44px; padding: 8px var(--pad, 18px); border: 0; background: none; color: var(--glow); font: var(--type-control); text-align: left; cursor: pointer; }
  @media (prefers-reduced-motion: reduce) { .switch i::before { transition: none; } }
</style>
