<!--
  Guess the latitude (brief section 7, toy 2). The reader moves the marker on the globe or the slider here,
  then sees three plate models and one measurement disagree. Nobody wins.

  <LatitudeGuess engine={globeEngine} active={beatIsCurrent} {uiStrings} />   uiStrings: play.*, label.*
  While `active`, the globe shows the guess; hold the story at 240 Ma for as long (beat time: 240).
-->
<script lang="ts">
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
  const ANSWERS: { lat: number; err?: number; source: string; author?: string; short: string; label: HonestyLabel }[] = [
    { lat: 27.5, err: 4, source: 'maron-2019', short: 'Maron 2019', label: 'observed' },
    { lat: 11.8, source: 'merdith-2021', author: 'Merdith et al. 2021', short: 'Merdith 2021', label: 'modeled' },
    { lat: 7.3, source: 'scotese-2018', author: 'Scotese & Wright 2018', short: 'Scotese 2018', label: 'modeled' },
    { lat: 1.4, source: 'muller-2019', author: 'Müller et al. 2019', short: 'Müller 2019', label: 'modeled' },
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
    g.latitudeGuess?.(true, (lat) => { guess = lat; });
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
  <h3>{t('question')}</h3>
  {#if !revealed}<p class="how">{t('how')}</p>{/if}

  <label>
    <span class="row"><span>{t('slider')}</span><output>{degrees(guess)}</output></span>
    <input
      type="range" min="-60" max="80" step="1"
      value={Math.round(guess)}
      aria-valuetext={degrees(guess)}
      oninput={(e) => { guess = Number(e.currentTarget.value); globe?.setLatitudeGuess?.(guess); }}
    />
  </label>

  {#if revealed}
    <div role="status">
      <ul>
        {#each ANSWERS as a (a.source)}
          <li>
            <strong style:color={`var(--badge-${a.label})`}>{exact(a)}</strong>
            <span>
              {a.author ? t('model').replace('{author}', a.author) : t('rock')}
              <span class="meta"><LabelBadge label={a.label} {uiStrings} /> <a href={`#src-${a.source}`}>{t('source')}: {a.short}</a></span>
            </span>
          </li>
        {/each}
      </ul>
      <p>{t('closing')}</p>
      <p class="note">{t('method')}</p>
    </div>
    <button class="btn" onclick={() => (revealed = false)}>{t('again')}</button>
  {:else}
    <button class="btn btn-primary" onclick={() => (revealed = true)}>{t('show')}</button>
  {/if}
</div>

<style>
  .latitude { display: grid; gap: 12px; font: var(--type-control); font-weight: 400; color: var(--paper); }
  h3 { margin: 0; font: 600 20px/1.25 var(--font-serif); }
  p { margin: 0; }
  .how, .note { color: var(--paper-2); }
  .note { font: var(--type-note); margin-top: 8px; }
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
  ul { list-style: none; margin: 0 0 12px; padding: 0; }
  li { display: grid; grid-template-columns: 96px 1fr; gap: 10px; padding: 8px 0; border-top: 1px solid var(--line); }
  li strong { font: 600 16px/1.3 var(--font-serif); font-variant-numeric: tabular-nums; }
  .meta { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; margin-top: 4px; font: var(--type-note); }
  a { color: var(--glow); }
  .btn { justify-self: start; }
</style>
