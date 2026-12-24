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

/** One held picture: the title card (or the opening) first, then one per beat. */
export interface Shot {
  camera: GlobeCamera | TerrainCamera;
  /** null = derived from `camera` */
  cameraPhone: GlobeCamera | TerrainCamera | null;
  look: Look | null;
  highlight: HighlightId | null;
  labels: string[];
  layers: ClientLayer[];
  /** the latitude toy is in this card */
  guess: boolean;
  /** time anchor in the chapter's unit */
  time: number | null;
  /** the opening's view again: no room is left for the card */
  opening?: boolean;
  /** inside a bubble in the lava below `camera` */
  hollow?: { width_cm: number; pitch: number; bearing: number; grow: number } | null;
}

export interface ClientChapter {
  id: string;
  title: string;
  view: 'globe' | 'terrain';
  time: { unit: TimeUnit; start: number; end: number };
  /** past interval the chapter is about while its map shows today (Ma, older first) */
  subject?: { start_ma: number; end_ma: number };
  /** same order and number as the `[data-shot]` cards of the chapter in the page */
  shots: Shot[];
}

export const toMa = (unit: TimeUnit, v: number) => (unit === 'ka' ? v / 1000 : v);
