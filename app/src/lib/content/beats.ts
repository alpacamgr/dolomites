/**
 * Beats: the format, its build checks and the resolved list the pages render.
 * Format and rules: docs/04-data-contracts.md section 5.2.
 *
 *  - The state comes from `scene.beats[]` in the timeline YAML, the text from
 *    content/narrative/<lang>/*.md, split by `<!-- beat:<id> -->` lines.
 *  - Checks apply to a chapter once it declares beats. A problem fails `astro build`;
 *    the dev server only prints it, so a half-written chapter can be looked at.
 *  - `strict: true` in content/timeline/_checks.yaml adds the release checks.
 */
import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import type { GlobeCamera, HighlightId, Look, TerrainCamera } from '@/lib/scene-api';
import { bibEntry } from './bibliography';
import type { LoadedChapter } from './chapters';
import { loadNarrative, renderMarkdown } from './narrative';
import { CONTENT_DIR, FIXTURES_DIR } from './paths';
import { report } from './report';
import { LOCALES, type BeatDef, type Fact, type LayerRef, type Locale } from './schema';

const MAX_WORDS: Record<Locale, number> = { en: 45, de: 55, it: 55 };
const MAX_WORDS_EN_TOTAL = 1900;

export type BeatAction = NonNullable<BeatDef['action']>;

/** A beat with everything it inherits filled in, and its text in one language. */
export interface Beat {
  id: string;
  /** null only when neither the beats so far nor the chapter's scene give one */
  camera: GlobeCamera | TerrainCamera | null;
  /** null = derive it from `camera` (terrain: zoom minus 0.7) */
  cameraPhone: GlobeCamera | TerrainCamera | null;
  look: Look | null;
  highlight: HighlightId | null;
  labels: string[];
  layers: LayerRef[];
  /** time anchor in the chapter's unit; null = time runs on between the anchors around it */
  time: number | null;
  subject: { start_ma: number; end_ma: number } | null;
  /** least way from the card before, in screens */
  lead: number | null;
  /** bibliography keys; [@key] links in `html` carry the position in this list (from 1) */
  sources: string[];
  action: BeatAction | null;
  opening: boolean;
  hollow: BeatDef['hollow'] | null;
  swimmer: BeatDef['swimmer'] | null;
  html: string;
  /** facts for the Source control: exact value, uncertainty, label */
  facts: Fact[];
}

const textRoot = (ch: LoadedChapter) => (ch.fixture ? FIXTURES_DIR : CONTENT_DIR);

/** The chapter's beats in order; empty for a chapter without beats. */
export function loadBeats(ch: LoadedChapter, locale: Locale): Beat[] {
  const text = loadNarrative(ch.id, locale, textRoot(ch));
  let shown = {
    camera: ch.scene.camera[ch.scene.view] ?? null,
    cameraPhone: null as Beat['cameraPhone'],
    look: ch.scene.look ?? null,
    highlight: null as HighlightId | null,
    labels: [] as string[],
    layers: ch.scene.layers,
  };
  return (ch.scene.beats ?? []).map((b) => {
    shown = {
      camera: b.camera ?? shown.camera,
      // a new camera without a phone version must not keep the previous beat's phone camera
      cameraPhone: b.camera_phone ?? (b.camera ? null : shown.cameraPhone),
      look: b.look ?? shown.look,
      highlight: b.highlight === undefined ? shown.highlight : b.highlight,
      labels: b.labels ?? shown.labels,
      layers: b.layers ?? shown.layers,
    };
    return {
      id: b.id,
      ...shown,
      time: b.time ?? null,
      subject: b.subject_age_ma ? { start_ma: b.subject_age_ma[0], end_ma: b.subject_age_ma[1] } : null,
      lead: b.lead ?? null,
      sources: b.sources,
      action: b.action ?? null,
      opening: b.opening ?? false,
      hollow: b.hollow ?? null,
      swimmer: b.swimmer ?? null,
      html: renderMarkdown(text?.beats.find((t) => t.id === b.id)?.text ?? '', b.sources).html,
      facts: (ch.facts ?? []).filter((f) => f.beat === b.id),
    };
  });
}

const CITATION = /\[@[^\]]*\]/g;
/** Words a reader sees: citations and link targets do not count, "300 million" is two. */
const countWords = (md: string) =>
  md.replace(CITATION, ' ').replace(/\]\([^)]*\)/g, ']').split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
const citedKeys = (md: string) =>
  (md.match(CITATION) ?? []).flatMap((c) => [...c.matchAll(/@([a-z0-9][a-z0-9._-]*)/gi)].map((m) => m[1]));

function beatProblems(ch: LoadedChapter, beats: BeatDef[]): string[] {
  const out: string[] = [];
  const ids = beats.map((b) => b.id);
  if (new Set(ids).size !== ids.length) out.push(`beat ids are not unique: ${ids.join(', ')}`);

  const { start, end, unit, tail } = ch.scene.time;
  let previous = start;
  for (const b of beats) {
    for (const cam of [b.camera, b.camera_phone]) {
      if (cam && 'distance' in cam !== (ch.scene.view === 'globe')) out.push(`${b.id}: the camera is not a ${ch.scene.view} camera`);
    }
    if (b.time !== undefined) {
      if ((previous - b.time) * (b.time - end) < 0) {
        out.push(`${b.id}: time ${b.time} ${unit} does not lie between ${previous} and ${end}`);
      }
      previous = b.time;
    }
    for (const key of b.sources) if (!bibEntry(key)) out.push(`${b.id}: source "${key}" is not in the bibliography`);
  }
  if (tail) {
    const times = [beats.at(-1)!.time ?? NaN, ...tail.map((t) => t.time)];
    if (times.at(-1) !== end || times.slice(1).some((t, i) => !(t < times[i]))) out.push(`time.tail must run from the time of the last beat to ${end}`);
  }

  for (const f of ch.facts ?? []) {
    const beat = beats.find((b) => b.id === f.beat);
    const name = `fact "${(f.text.en ?? '').slice(0, 40)}..."`;
    if (!beat) out.push(`${name}: needs \`beat:\` with one of ${ids.join(', ')}`);
    else if (!beat.sources.includes(f.source_ref)) out.push(`${name}: "${f.source_ref}" is not in the sources of ${beat.id}`);
    if (f.verification === 'pending') out.push(`${name}: verification is pending`);
  }

  for (const locale of LOCALES) {
    if (!ch.title[locale]) out.push(`${locale}: no title`);
    for (const f of ch.facts ?? []) if (!f.text[locale]) out.push(`${locale}: a fact of ${f.beat} has no text`);
    const doc = loadNarrative(ch.id, locale, textRoot(ch));
    if (!doc) {
      out.push(`${locale}: no narrative file`);
      continue;
    }
    if (doc.lead) out.push(`${locale}: text before the first beat marker`);
    const found = doc.beats.map((b) => b.id);
    if (found.join() !== ids.join()) out.push(`${locale}: beats are [${found.join(', ')}], the YAML has [${ids.join(', ')}]`);
    for (const t of doc.beats) {
      const words = countWords(t.text);
      if (words === 0) out.push(`${locale}: ${t.id} is empty`);
      if (words > MAX_WORDS[locale]) out.push(`${locale}: ${t.id} has ${words} words, limit ${MAX_WORDS[locale]}`);
      const sources = beats.find((b) => b.id === t.id)?.sources ?? [];
      for (const key of citedKeys(t.text)) if (!sources.includes(key)) out.push(`${locale}: ${t.id} cites "${key}", which is not in its sources`);
    }
  }
  return out;
}

/** Peak ids of content/peaks.yaml, or null while that file does not exist. */
function peakIds(): Set<string> | null {
  const file = path.join(CONTENT_DIR, 'peaks.yaml');
  if (!fs.existsSync(file)) return null;
  const doc = YAML.parse(fs.readFileSync(file, 'utf8')) as { peaks: { id: string }[] };
  return new Set(doc.peaks.map((p) => p.id));
}

export function checkContent(chapters: LoadedChapter[]): void {
  const checks = YAML.parse(fs.readFileSync(path.join(CONTENT_DIR, 'timeline', '_checks.yaml'), 'utf8')) as { strict: boolean };
  const problems = chapters.flatMap((ch) => (ch.scene.beats ? beatProblems(ch, ch.scene.beats).map((p) => `${ch.file}: ${p}`) : []));

  if (checks.strict === true) {
    const peaks = peakIds();
    let words = 0;
    for (const ch of chapters) {
      if (!ch.scene.beats && ch.facts?.some((f) => f.verification === 'pending')) problems.push(`${ch.file}: a fact is pending`);
      for (const b of [{ id: ch.id, labels: ch.scene.labels }, ...(ch.scene.beats ?? [])]) {
        for (const id of b.labels ?? []) if (!peaks?.has(id)) problems.push(`${ch.file}: ${b.id}: peak "${id}" is not in content/peaks.yaml`);
      }
      for (const t of loadNarrative(ch.id, 'en', textRoot(ch))?.beats ?? []) words += countWords(t.text);
    }
    if (words > MAX_WORDS_EN_TOTAL) problems.push(`the English beats have ${words} words in total, limit ${MAX_WORDS_EN_TOTAL}`);
  }
  report('content', problems);
}
