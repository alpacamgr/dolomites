<!--
  Guess the latitude (brief section 7, toy 2). The reader moves the marker on the globe or the slider here,
  then sees three plate models and one measurement disagree. Nobody wins. The question itself is the text of the beat.

  <LatitudeGuess engine={globeEngine} active={beatIsCurrent} {uiStrings} />   uiStrings: play.*, label.*
  While `active`, the globe shows the guess. The answers are for 240 Ma; the clock of the story runs slowly past it.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import type { HonestyLabel, SceneEngine } from '@/lib/scene-api';
  import type { GlobeRuntime } from '@/lib/globe';
  import LabelBadge from '@/components/ui/LabelBadge.svelte';

  let { engine, active = true, uiStrings }: {
    engine: SceneEngine | null;
    active?: boolean;
    uiStrings: Record<string, string>;
  } = $props();

  const t = (k: string) => uiStrings[`play.latitude.${k}`];

  // Models: position of 46.5 N, 11.8 E at 240 Ma on plate 307 of each model (ADR 0005, recomputed 2026-12-24).
  // Rocks: Maron et al. 2019, Table 1, late Ladinian of the Seiser Alm.
  const ANSWERS: { lat: number; err?: number; source: string; short: string; label: HonestyLabel }[] = [
    { lat: 27.5, err: 4, source: 'maron-2019', short: 'Maron 2019', label: 'observed' },
    { lat: 11.8, source: 'merdith-2021', short: 'Merdith 2021', label: 'modeled' },
    { lat: 7.3, source: 'scotese-2018', short: 'Scotese 2018', label: 'modeled' },
    { lat: 1.4, source: 'muller-2019', short: 'Müller 2019', label: 'modeled' },
  ];
  const decimal = new Intl.NumberFormat(document.documentElement.lang || 'en', { minimumFractionDigits: 1 });

  let guess = $state(46.5); // where the Dolomites are today
  let revealed = $state(false);

  const degrees = (v: number) => (Math.round(v) === 0 ? '0°' : `${Math.abs(Math.round(v))}° ${v > 0 ? 'N' : 'S'}`);
  const exact = (a: { lat: number; err?: number }) => `${decimal.format(a.lat)}°${a.err ? ` ± ${a.err}°` : ''} N`;
  const globe = $derived(engine as (SceneEngine & Partial<GlobeRuntime>) | null);

  $effect(() => {
    const g = globe;
    if (!g || !active) return;
    const last = untrack(() => guess);
    g.latitudeGuess?.(true, (lat) => { guess = lat; });
    g.setLatitudeGuess?.(last); // on a second visit the globe shows what the card says
    return () => g.latitudeGuess?.(false);
  });
  $effect(() => {
    const g = globe;
    if (!g || !active || !revealed) return;
    g.showLatitudes?.(ANSWERS.map((a) => ({ lat: a.lat, err: a.err, label: `${exact(a)}  ${a.short}` })));
    return () => g.showLatitudes?.(null);
  });
</script>

<div class="latitude">
  <p class="row"><span>{t('slider')}</span><output>{degrees(guess)}</output></p>
  {#if !revealed}
    <input
      type="range" min="-60" max="80" step="1"
      value={Math.round(guess)}
      aria-label={t('slider')}
      aria-valuetext={degrees(guess)}
      oninput={(e) => { guess = Number(e.currentTarget.value); globe?.setLatitudeGuess?.(guess); }}
    />
  {/if}

  {#if revealed}
    <div role="status">
      <ul>
        {#each ANSWERS as a (a.source)}
          <li>
            <strong style:color={`var(--badge-${a.label})`}>{exact(a)}</strong>
            <span><span class="kind">{t(a.err ? 'rock' : 'model')}:</span> <a href={`#src-${a.source}`}>{a.short}</a></span>
            <LabelBadge label={a.label} {uiStrings} />
          </li>
        {/each}
      </ul>
      <p>{t('closing')}</p>
      <details><summary>{t('how_computed')}</summary><p>{t('method_rock')}</p><p>{t('method_model')}</p></details>
    </div>
  {/if}
  <button class="btn" class:btn-primary={!revealed} onclick={() => (revealed = !revealed)}>{t(revealed ? 'again' : 'show')}</button>
</div>

<style>
  .latitude { display: grid; gap: 12px; font: var(--type-control); font-weight: 400; color: var(--paper); }
  p { margin: 0; }
  details { color: var(--paper-2); }
  details { margin-top: 8px; font: var(--type-note); }
  details p { margin-top: 6px; }
  summary { padding: 6px 0; cursor: pointer; }
  .row { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; }
  output { font: 600 22px/1.2 var(--font-serif); font-variant-numeric: tabular-nums; color: var(--glow); white-space: nowrap; }
  input {
    display: block; width: 100%; height: 44px; margin: 0; background: none; cursor: pointer;
    accent-color: var(--glow); appearance: none; -webkit-appearance: none;
  }
  input::-webkit-slider-runnable-track { height: 4px; border-radius: 2px; background: var(--line); }
  input::-moz-range-track { height: 4px; border-radius: 2px; background: var(--line); }
  input::-webkit-slider-thumb { -webkit-appearance: none; width: 26px; height: 26px; margin-top: -11px; border: 0; border-radius: 50%; background: var(--glow); }
  input::-moz-range-thumb { width: 26px; height: 26px; border: 0; border-radius: 50%; background: var(--glow); }
  @media (forced-colors: active) {
    input { forced-color-adjust: none; }
    input::-webkit-slider-runnable-track { background: CanvasText; }
    input::-moz-range-track { background: CanvasText; }
    input::-webkit-slider-thumb { background: Highlight; }
    input::-moz-range-thumb { background: Highlight; }
  }
  ul { list-style: none; margin: 0 0 10px; padding: 0; }
  li { display: grid; min-height: 24px; grid-template-columns: 88px 1fr auto; align-items: center; gap: 10px; padding: 5px 0; border-top: 1px solid var(--line); }
  li strong { font: 600 16px/1.3 var(--font-serif); font-variant-numeric: tabular-nums; }
  a { color: var(--glow); display: inline-block; padding: 3px 0; }
  .btn { justify-self: start; }
  @media (max-width: 900px) {
    li { gap: 8px; padding: 3px 0; }
    summary { padding: 13px 0; }
  }
  /* the badge says model or measurement; without the word every answer stays on one line */
  @media (max-width: 380px) { .kind { display: none; } }
</style>
