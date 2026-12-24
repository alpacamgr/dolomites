<!-- The first view: what are you looking for, and the places in that order. -->
<script lang="ts">
  import { tick } from 'svelte';
  import Elsewhere from './Elsewhere.svelte';
  import Icon from './Icon.svelte';
  import KindChips from './KindChips.svelte';
  import Marks from './Marks.svelte';
  import { fold, meantKind, signOf, type Choice, type Ranked } from '@/lib/crystals/rank';
  import type { T } from '@/lib/crystals/text';
  import type { Finder, Lang, MapName } from '@/lib/crystals/types';

  let { t, lang, finder, rows, names, searching, all = $bindable(), choice = $bindable(), query = $bindable(), onplace, onname, onpoint, onabout }: {
    t: T; lang: Lang; finder: Finder; rows: Ranked[];
    /** official names of the map, for spots that are not on the list; empty without a map */
    names: MapName[];
    /** the whole list, or its first ten */
    all: boolean;
    searching: boolean; choice: Choice; query: string;
    onplace: (id: string) => void; onname: (n: MapName) => void;
    /** the pointer is on a row: its name shows on the map */
    onpoint: (id: string | null) => void;
    onabout: () => void;
  } = $props();

  const FIRST = 10;
  let list: HTMLOListElement;
  const { kinds, places, levels } = $derived(finder);
  const chosen = $derived(kinds.find((k) => k.id === choice.kind));
  const q = $derived(fold(query.trim()));
  /** the kind somebody asks for in the search field: "fool's gold" */
  const meant = $derived(meantKind(kinds, q));
  /** pyrite: the honest answer first, then the two places here, then the nearest cubes elsewhere */
  const answered = $derived([meant, chosen].find((k) => k?.answer));
  const found = $derived(q ? rows.filter((r) => r.place.words.includes(q) || (meant && r.place.kinds[meant.id])) : rows);
  const shown = $derived(q || all ? found : found.slice(0, FIRST));
  const spots = $derived(q.length < 2 ? [] : names.flatMap((n) => {
    const at = Math.min(...[n.lad, n.de, n.it].map((s) => { const i = s ? fold(s).indexOf(q) : -1; return i < 0 ? 99 : i; }));
    return at < 99 ? [{ n, at }] : [];
  }).sort((a, b) => a.at - b.at).slice(0, 6).map((x) => x.n));
  const nameOf = (n: MapName) => [...new Set([n.lad, lang === 'de' ? n.de : n.it ?? n.de])].filter(Boolean).join(' / ');
  const count = $derived(
    q ? (found.length === 1 ? t('places.found_one') : found.length ? t('places.found', { n: found.length }) : t('places.found_none'))
      : rows.length ? '' : t('places.none'));

  /** One line: the kinds; when the reader has chosen one, the reasons instead. */
  function line({ place }: Ranked) {
    const words = chosen
      ? place.reasons.map((r) => t(`why.${r.code}`, {}, '')).filter(Boolean).slice(0, 2)
      : kinds.filter((k) => place.kinds[k.id]).map((k) => t(`chip.${k.id}`));
    const text = words.join(', ');
    return text[0].toUpperCase() + text.slice(1);
  }
  /** the button goes away, so the keyboard moves on to the first new row */
  function showAll() {
    all = true;
    void tick().then(() => list.querySelectorAll<HTMLElement>('.row')[FIRST].focus({ preventScroll: true }));
  }
  // the filter must not hide the place somebody asks for by name
  function search() {
    if (q && !found.length && (meant || places.some((p) => p.words.includes(q)))) choice = { kind: 'all', outside: false };
  }
</script>

{#if searching}
  <div class="search">
    <input type="search" aria-label={t('places.search')} placeholder={t('places.search')} autocomplete="off" spellcheck="false" bind:value={query} oninput={search} />
  </div>
{/if}

<KindChips {t} {kinds} bind:value={() => choice.kind, (kind) => (choice = { ...choice, kind })} />

{#if answered}<p class="lead"><strong>{answered.answer![0]}</strong> {answered.answer![1]}</p>
{:else if chosen}<p class="note">{chosen.look[0]}</p>{/if}

<p class={{ count: true, 'sr-only': !count }} role="status">{count}</p>

<div class="heads">
  <label>
    <input type="checkbox" bind:checked={() => choice.outside, (outside) => (choice = { ...choice, outside })} />
    <i aria-hidden="true"><svg viewBox="0 0 16 16"><path d="M3.500 8.500l3 3 6-7" /></svg></i>{t('places.outside')}
  </label>
  {#if shown.length}<span aria-hidden="true">{t('mark.rock')}</span><span aria-hidden="true">{t('mark.finds')}</span>{/if}
</div>
{#if choice.outside && rows.length}<p class="note">{t('places.outside_note')}</p>{/if}

<ol bind:this={list} onpointerleave={() => onpoint(null)}>
  {#each shown as r (r.place.id)}
    {@const sign = signOf(r.place.law)}
    <li>
      <button type="button" class="row" data-id={r.place.id} onclick={() => onplace(r.place.id)} onpointerenter={() => onpoint(r.place.id)}>
        <b>{rows.indexOf(r) + 1}</b>
        <span class="title">{r.place.title}</span>
        <Marks {t} marks={r.marks} {levels} />
        <span class="line">{line(r)}{#if !choice.outside && (sign === 'look' || sign === 'partly')}<span class="eye" role="img" aria-label={t(`sign.${sign}`)} title={t(`sign.${sign}`)}><Icon name="eye" size={16} /></span>{/if}</span>
      </button>
    </li>
  {/each}
</ol>

{#if answered}<Elsewhere {t} kind={answered} />{/if}

{#if spots.length}
  <p class="count">{t('places.names')}</p>
  <ul>
    {#each spots as n}<li><button type="button" class="name" onclick={() => onname(n)}>{nameOf(n)}</button></li>{/each}
  </ul>
{/if}

<div class="more">
  {#if shown.length < found.length}<button type="button" class="all" onclick={showAll}>{t('places.all', { n: rows.length })}</button>{/if}
  <button type="button" class="about" onclick={onabout}>{t('about.open')}</button>
</div>

<style>
  .note, .count { margin: 4px 0 8px; font: var(--type-note); color: var(--paper-2); }
  .count:not(.sr-only) { margin: 16px 0 0; color: var(--paper); }
  .lead { margin: 8px 0 4px; font: 400 16px/1.45 var(--font-sans); }

  /* 16 px: smaller, and iPhones zoom the page in */
  .search input { width: 100%; min-height: 44px; margin: 4px 0 8px; padding: 0 14px; border: 0; border-radius: var(--r-btn); background: rgba(244, 237, 226, 0.1); color: var(--paper); font: 400 16px/1.2 var(--font-sans); }
  .search input::placeholder { color: var(--paper-2); opacity: 1; }
  .search input:focus-visible { outline: 2px solid var(--glow); outline-offset: 0; }

  .heads, .row { display: grid; grid-template-columns: 28px minmax(0, 1fr) 46px 48px; }
  .heads:lang(it), .heads:lang(it) ~ ol .row { grid-template-columns: 28px minmax(0, 1fr) 46px 86px; } /* Ritrovamenti */
  .heads { align-items: center; margin-top: 4px; font: var(--type-note); color: var(--paper-2); }
  .heads span { text-align: right; }
  .heads label { position: relative; grid-column: 1 / 3; display: flex; align-items: center; min-height: 44px; cursor: pointer; }
  .heads input { position: absolute; inset: 0; margin: 0; opacity: 0; cursor: pointer; }
  .heads i { flex: none; display: grid; width: 16px; height: 16px; margin-right: 12px; border-radius: 4px; box-shadow: inset 0 0 0 1.500px currentColor; }
  .heads svg { width: 16px; height: 16px; fill: none; stroke: var(--ink); stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; opacity: 0; }
  .heads label:hover, .heads label:has(:checked) { color: var(--paper); }
  .heads :checked + i { background: var(--glow); box-shadow: none; }
  .heads :checked + i svg { opacity: 1; }
  .heads label:has(:focus-visible) { outline: 2px solid var(--glow); outline-offset: -2px; border-radius: 8px; }

  ol, ul { margin: 0 calc(-1 * var(--pad)); padding: 0; list-style: none; }
  .row { width: 100%; padding: 7px var(--pad) 8px; border: 0; background: none; color: var(--paper); text-align: left; cursor: pointer; }
  .row > :global(.dots) { align-items: center; height: 21px; }
  .row b { font: 400 16px/21px var(--font-serif); font-variant-numeric: lining-nums; color: var(--paper-2); }
  .title { font: 600 16px/21px var(--font-serif); }
  .eye { display: inline-block; margin-left: 8px; vertical-align: -3px; }
  .line { grid-column: 2 / -1; font: var(--type-note); color: var(--paper-2); }
  .name { width: 100%; min-height: 44px; padding: 8px var(--pad); border: 0; background: none; color: var(--paper); font: 600 16px/1.3 var(--font-serif); text-align: left; cursor: pointer; }
  .row, .name { transition: background-color 180ms ease-out; }
  .row:hover, .name:hover { background: rgba(244, 237, 226, 0.06); }
  .row:active, .name:active { background: rgba(244, 237, 226, 0.12); }
  .row:focus-visible, .name:focus-visible { outline-offset: -3px; }

  .more { display: flex; justify-content: space-between; margin: 6px 0; }
  .more button { min-height: 44px; padding: 0; border: 0; background: none; color: var(--paper-2); font: var(--type-note); cursor: pointer; }
  .more .all { color: var(--glow); font: 600 13px/1.3 var(--font-sans); }
  .more button:hover { text-decoration: underline; text-underline-offset: 4px; }
  @media (prefers-reduced-motion: reduce) { .row, .name { transition: none; } }
</style>
