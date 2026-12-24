/**
 * What the story controller needs of each chapter: its shots, without any text. Built in
 * pages/[lang]/index.astro and sent as JSON in the HTML, so it carries no Zod and no prose.
 */
import type { GlobeCamera, HighlightId, HonestyLabel, Look, TerrainCamera, TimeUnit } from '../scene-api';

export interface ClientLayer {
  id: string;
  label: HonestyLabel;
  source_ref: string | string[];
  style?: string;
  opacity?: number;
  /** short author-year citations, resolved from the bibliography at build time */
  cites: string[];
}

/** One held picture: the title card (or the opening) first, if the chapter has one, then one per beat. */
export interface Shot {
  /** beat id; for a title card the chapter's */
  id: string;
  camera: GlobeCamera | TerrainCamera;
  /** null = derived from `camera` */
  cameraPhone: GlobeCamera | TerrainCamera | null;
  look: Look | null;
  highlight: HighlightId | null;
  labels: string[];
  layers: ClientLayer[];
  /** time anchor in the chapter's unit */
  time: number | null;
  /** past interval this card is about, instead of the chapter's */
  subject?: ClientChapter['subject'] | null;
  /** the opening's view again: no room is left for the card */
  opening?: boolean;
  /** inside a bubble in the lava below `camera` */
  hollow?: { width_cm: number; pitch: number; bearing: number; grow: number } | null;
  /** a close scene of lib/swimmer, and how far it has come; `camera` is the picture behind it as it closes */
  swimmer?: { act: 'dying' | 'sea' | 'find'; at: number } | null;
}

export interface ClientChapter {
  id: string;
  title: string;
  view: 'globe' | 'terrain';
  /** `tail`: how the scroll after the last beat is shared out (docs/04 section 5.2) */
  time: { unit: TimeUnit; start: number; end: number; tail?: { time: number; scroll: number }[] };
  /** past interval the chapter is about while its map shows today (Ma, older first) */
  subject?: { start_ma: number; end_ma: number };
  /** same order and number as the `[data-shot]` cards of the chapter in the page */
  shots: Shot[];
}

/** A summit with all its names and its height, "Langkofel / Sas Lonch, 3181 m". */
export interface PeakName { at: [number, number]; text: string }

export const toMa = (unit: TimeUnit, v: number) => (unit === 'ka' ? v / 1000 : v);
