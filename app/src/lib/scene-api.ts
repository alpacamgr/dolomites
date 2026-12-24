/**
 * Contract between the story controller and the two rendering engines.
 * See docs/04-data-contracts.md section 6. Do not add engine-specific
 * members here; put them behind the engine's own options object.
 */

export type HonestyLabel = 'observed' | 'modeled' | 'interpreted' | 'illustrative';

export interface LayerRef {
  /** dataset id, matches data/manifests/<id>.yaml and meta.json */
  id: string;
  label: HonestyLabel;
  /** bibliography key(s) in research/sources/bibliography.md; a list for layers merged from several sources */
  source_ref: string | string[];
  /** engine-specific style name, optional */
  style?: string;
  /** 0..1, default 1 */
  opacity?: number;
}

export interface GlobeCamera {
  lat: number;
  lon: number;
  /** distance from the Earth's centre in Earth radii (1 = surface), along the line of sight above the point in the middle */
  distance: number;
  /** degrees away from looking straight down, and heading; absent = 0 */
  pitch?: number;
  bearing?: number;
  /** as in SceneState, for a caller that moves it with the camera */
  padding?: ViewPadding;
}

export interface TerrainCamera {
  lon: number;
  lat: number;
  zoom: number;
  pitch: number;
  bearing: number;
  /** as in SceneState, for a caller that moves it with the camera */
  padding?: ViewPadding;
  /** the middle of the view lies at this height, m, instead of on the ground: for views of the sea */
  elevation?: number;
  /** how far `elevation` counts, 0 to 1 (default): on the way from a camera on the ground to one that has it */
  aloft?: number;
}

/** The drawn-in sea and the height of the mountains (terrain/sea.ts). Illustrative. */
export interface SeaState {
  /** height of the shore on today's mountains, m; at -80 and below there is no water */
  level: number;
  /** height of the relief, 1 = today's; level and shore are lowered with it */
  relief: number;
  /** 0 clear sea in low sun, 1 dark sea */
  dark: number;
}

export type TimeUnit = 'ma' | 'ka';

/** The two terrain lights (brief section 3.3). */
export type Look = 'day' | 'dusk';

/** Rock groups painted by unit code, listed in docs/04 section 2.5. */
export type HighlightId = 'reefs' | 'volcanics';

/** Pixels at each edge covered by cards, rail or sheet: the camera centres in what is left. */
export interface ViewPadding {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface SceneState {
  view: 'globe' | 'terrain';
  time: { unit: TimeUnit; value: number };
  camera: { globe?: GlobeCamera; terrain?: TerrainCamera };
  layers: LayerRef[];
  /**
   * Optional age interval to emphasise (Ma, older first). Engines that draw data coloured
   * by age (terrain geology) emphasise units whose mapped age range lies within it and dim
   * the rest; other engines ignore it.
   * @deprecated replaced by `highlight`; removed once the version 2 shell and terrain engine are merged
   */
  emphasis?: { start_ma: number; end_ma: number };
  /** terrain light; absent = the engine's default */
  look?: Look;
  /** rock group to paint; null or absent = none */
  highlight?: HighlightId | null;
  /** peak ids from terrain/peaks.geojson, most important first; phones show the first 4. Unknown ids are ignored */
  labels?: string[];
  /** true = "See every rock by age": the full age-coloured geology with its key */
  ageMap?: boolean;
  /** absent = no padding */
  padding?: ViewPadding;
}

/** The rock under a press. Codes and names are the source map's own; null = the map does not say. */
export interface RockPick {
  /** where the press hit the ground */
  lngLat: [number, number];
  unitName: string | null;
  unitCode: string | null;
  /** dataset id of the map the unit comes from, null where no open geological map exists */
  source: string | null;
  /** younger and older bound in Ma, both null when the unit is undated or its age is withheld */
  ageMinMa: number | null;
  ageMaxMa: number | null;
  /** `age_basis` of docs/04 section 2.2: source | legend_join | class_rule | withheld | none */
  ageBasis: string | null;
}

export interface EngineStatus {
  /** true while textures / tiles for the current state are still loading */
  loading: boolean;
  /** attribution strings the engine wants shown for the visible layers */
  attributions: string[];
}

/**
 * A rendering engine bound to a container element. Implementations must:
 *  - be cheap to construct; heavy assets load on first `setState`
 *  - not allocate per frame; run their render loop only while something changes
 *  - resolve `setState` when the state is visually applied (assets loaded)
 *  - start no camera flight of their own: the caller owns the motion clock (docs/04 section 6)
 *  - cap the pixel ratio at 1.5, with one automatic step down to 1.0 when frames are slow
 *
 * Every `on…` method returns its unsubscribe function.
 */
export interface SceneEngine {
  readonly kind: 'globe' | 'terrain';
  mount(container: HTMLElement): Promise<void>;
  /**
   * Apply a full state. Called at most once per animation frame by the controller. `state.camera` is the
   * camera for this moment and is placed at once; look, highlight and names fade in the engine.
   */
  setState(state: SceneState): Promise<void>;
  /** Cheap partial update, called on every frame while scrolling: only time changes. No easing inside the engine. */
  setTime(unit: TimeUnit, value: number): void;
  /**
   * Cheap partial update: camera only. Without `durationMs`, or with 0, it is placed at once and may be called
   * on every frame. With a duration it is one eased flight, which the next call or a gesture ends where it is.
   */
  setCamera(camera: GlobeCamera | TerrainCamera, durationMs?: number): void;
  /** Terrain: the caller sets the strength of a light, a painted rock group or a layer on every frame; null gives it back (terrain/index.ts). */
  setLayerProgress?(id: string, value: number | null): void;
  /** Terrain: the sea and the relief of this frame. */
  setSea?(sea: SeaState): void;
  /** Ask the engine to fetch what it will need for `state` without showing it. */
  preload(state: SceneState): Promise<void>;
  /** Stop the render loop and release GPU resources that are not needed to resume quickly. */
  pause(): void;
  resume(): void;
  onStatus(cb: (status: EngineStatus) => void): () => void;
  resize(): void;
  dispose(): void;
  /** Terrain: a press (mouse, touch, or Enter at the centre cross) picked a rock; null = the pick was cleared. */
  onPick?(cb: (p: RockPick | null) => void): () => void;
  /**
   * The WebGL context was lost; the data without which there is no picture could not be loaded; or the scene is
   * drawn again after either.
   */
  onContext?(cb: (s: 'lost' | 'failed' | 'restored') => void): () => void;
  /** Globe: let the reader drag the marker north or south; `cb` gets each new latitude (degrees, north positive). */
  latitudeGuess?(on: boolean, cb?: (lat: number) => void): void;
  /** Globe: draw labelled parallels, with a band of ± `err` degrees where given; null removes them. */
  showLatitudes?(lines: { lat: number; err?: number; label: string }[] | null): void;
}

export interface EngineFactory {
  (options?: Record<string, unknown>): SceneEngine;
}
