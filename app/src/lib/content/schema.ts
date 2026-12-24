/**
 * Zod schemas for editorial content. Applied at build time by
 * `chapters.ts` so a malformed chapter file fails `astro build`
 * rather than surfacing as an empty page.
 * See `content/README.md` and `docs/04-data-contracts.md` sections 5 and 6.
 */
import { z } from 'zod';

export const LOCALES = ['en', 'de', 'it'] as const;
export type Locale = (typeof LOCALES)[number];

export const honestyLabel = z.enum(['observed', 'modeled', 'interpreted', 'illustrative']);
export type HonestyLabel = z.infer<typeof honestyLabel>;

const localizedString = z
  .object({
    en: z.string().optional(),
    de: z.string().optional(),
    it: z.string().optional(),
  })
  .refine((v) => LOCALES.some((k) => v[k] && v[k]!.trim().length > 0), {
    message: 'at least one locale must be filled',
  });

export const layerRefSchema = z.object({
  id: z.string().min(1),
  label: honestyLabel,
  /** bibliography key, or a list of keys for a layer merged from several sources */
  source_ref: z.union([z.string().min(1), z.array(z.string().min(1)).min(1)]),
  style: z.string().optional(),
  opacity: z.number().min(0).max(1).optional(),
});

const globeCamera = z.object({
  lat: z.number(),
  lon: z.number(),
  distance: z.number().positive(),
});

const terrainCamera = z.object({
  lon: z.number(),
  lat: z.number(),
  zoom: z.number(),
  pitch: z.number(),
  bearing: z.number(),
  /** height of the middle of the view, m; without it the view lies on the ground */
  elevation: z.number().optional(),
});

/**
 * One beat: one claim, one change on the map. Its text lives in content/narrative/<lang>/ under
 * `<!-- beat:<id> -->`. A field that is left out keeps what the previous beat showed (beats.ts).
 */
const beatSchema = z.strictObject({
  id: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'use lower-case words joined by hyphens'),
  /** globe or terrain camera, matching `scene.view` */
  camera: z.union([globeCamera, terrainCamera]).optional(),
  camera_phone: z.union([globeCamera, terrainCamera]).optional(),
  look: z.enum(['day', 'dusk']).optional(),
  /** null switches a highlight off again */
  highlight: z.enum(['reefs', 'volcanics']).nullable().optional(),
  /** peak ids (docs/04 section 2.6), most important first; phones show the first 4; [] clears */
  labels: z.array(z.string().min(1)).max(8).optional(),
  /** replaces the whole layer list */
  layers: z.array(layerRefSchema).min(1).optional(),
  /** anchors this beat to a time, in `scene.time.unit` */
  time: z.number().optional(),
  /** the past interval this card is about, older first, where the map shows today: read instead of the chapter's subject */
  subject_age_ma: z.tuple([z.number(), z.number()]).optional(),
  /** least scroll distance from the card before, in screens: room for a scene that plays in between */
  lead: z.number().positive().optional(),
  /** bibliography keys, in the order the Source control lists them */
  sources: z.array(z.string().min(1)).min(1),
  /** the camera of the opening, exactly */
  opening: z.literal(true).optional(),
  /** inside a bubble in the lava below `camera` (lib/hollow): width of the picture in cm, and how far the crystals have grown, 0 to 1 */
  hollow: z.strictObject({ width_cm: z.number().positive(), pitch: z.number(), bearing: z.number(), grow: z.number().min(0).max(1) }).optional(),
  /** a close scene under water or at the find (lib/swimmer): the act, and how far it has come at this card, 0 to 1. `camera` is then the picture behind it as it closes */
  swimmer: z.strictObject({ act: z.enum(['dying', 'sea', 'find']), at: z.number().min(0).max(1) }).optional(),
  action: z.enum(['crystals', 'time-machine']).optional(),
});

const sceneSchema = z.object({
  view: z.enum(['globe', 'terrain']),
  time: z.object({
    unit: z.enum(['ma', 'ka']),
    start: z.number(),
    end: z.number(),
    /** shares out the scroll after the last beat: until `time`, as much as `scroll` units of time take elsewhere */
    tail: z.array(z.strictObject({ time: z.number(), scroll: z.number().positive() })).min(1).optional(),
  }),
  camera: z.object({
    globe: globeCamera.optional(),
    terrain: terrainCamera.optional(),
  }),
  layers: z.array(layerRefSchema).min(1),
  /** terrain light for the chapter; a beat can change it */
  look: z.enum(['day', 'dusk']).optional(),
  /** as in a beat: least way from the last card of the chapter before to this chapter's title, or to its first beat */
  lead: z.number().positive().optional(),
  /** false: the film runs on from the chapter before without a card for the title */
  title_card: z.boolean().default(true),
  /** names on the title's picture, as in a beat */
  labels: z.array(z.string().min(1)).max(8).default([]),
  beats: z.array(beatSchema).min(1).optional(),
  /** deprecated, replaced by a beat's `highlight`. Optional: emphasise geological units whose mapped age range lies within this interval */
  emphasis: z
    .object({ age_start_ma: z.number(), age_end_ma: z.number() })
    .refine((e) => e.age_start_ma > e.age_end_ma, { message: 'age_start_ma must be older (larger) than age_end_ma' })
    .optional(),
});

const factSchema = z.object({
  text: localizedString,
  /** exact value with unit and uncertainty; per language where it contains words */
  value: z.union([z.string(), z.number(), localizedString]).optional(),
  source_ref: z.string().min(1),
  /** the beat whose Source control shows this fact; required once the chapter has beats */
  beat: z.string().optional(),
  label: honestyLabel.optional(),
  /** how a value computed by this project was obtained */
  method: z.string().optional(),
  confidence: z.enum(['established', 'debated']).optional(),
  verification: z.enum(['pending', 'verified']).optional(),
});

const localitySchema = z.object({
  id: z.string().optional(),
  name: z.string().optional(),
  lat: z.number().optional(),
  lon: z.number().optional(),
  what_to_see: localizedString.optional(),
  source_ref: z.string().optional(),
});

export const chapterSchema = z.object({
  id: z.string().min(1),
  title: localizedString,
  age_start_ma: z.number().optional(),
  age_end_ma: z.number().optional(),
  age_start_ka: z.number().optional(),
  age_end_ka: z.number().optional(),
  /** chapters that show today's terrain but discuss a past interval */
  subject_age_start_ma: z.number().optional(),
  subject_age_end_ma: z.number().optional(),
  ics_stage: z.string().optional(),
  ics_chart_version: z.string().optional(),
  summary: localizedString.optional(),
  map_state: z.object({ layers: z.array(layerRefSchema).optional() }).optional(),
  facts: z.array(factSchema).optional(),
  localities: z.array(localitySchema).optional(),
  review: z
    .object({ reviewer: z.string().optional(), date: z.string().optional() })
    .optional(),
  scene: sceneSchema,
});

export type Chapter = z.infer<typeof chapterSchema>;
export type LayerRef = z.infer<typeof layerRefSchema>;
export type Scene = z.infer<typeof sceneSchema>;
export type BeatDef = z.infer<typeof beatSchema>;
export type Fact = z.infer<typeof factSchema>;
