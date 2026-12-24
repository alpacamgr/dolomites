/** What the crystal page works with: the files of docs/04 section 7, in one language (load.ts). */
export type Lang = 'en' | 'de' | 'it';
export type LngLat = [number, number];

/** Two marks from 0 to 3. Always shown together (docs/04 section 7.6). */
export interface Marks { rock: number; finds: number; sum: number; good_ha: number }

export interface Photo { src: string; name: string; author: string; license: string; url: string; size: [number, number] }

export interface Kind {
  id: string;
  name: string;
  /** two lines: how to recognise it in the field */
  look: string[];
  photos: Photo[];
  /** said first when somebody looks for this kind, for pyrite: what it is and that no cubes are known here */
  answer: string[] | null;
  /** what the search understands, folded */
  words: string[];
  /** recorded finds outside the map, nearest first */
  elsewhere: Elsewhere[];
}

export interface Elsewhere {
  id: string;
  name: string;
  found: string;
  allowed: string;
  km: number;
  source: string;
  source_url: string;
  tours?: string;
}

export interface Reason { code: string; text: string }

export interface Place {
  id: string;
  /** in the page's language: it says exactly which slope is meant */
  title: string;
  /** the Ladin name, where there is an official one that says more than the title */
  ladin: string | null;
  /** middle of the good ground, for the number on the map; never a find spot */
  point: LngLat;
  /** west, south, east, north */
  box: [number, number, number, number];
  best: string;
  kinds: Record<string, Marks>;
  /** the same for the ground outside all protected areas of South Tyrol; null = less than 1 ha */
  outside: Record<string, Marks> | null;
  reasons: Reason[];
  finds: string[];
  height_m: [number, number];
  facing: string[];
  landmark: { name: string; metres: number; side: string };
  trails: { codes: string[]; metres: number | null };
  streams: string[];
  /** share of the good ground per rule, the strictest rule first */
  law: [rule: string, share: number][];
  /** every name of the place in every language, its neighbours and finds, folded for the search */
  words: string;
}

export interface Find {
  id: string;
  name: string;
  minerals: string[];
  kinds: string[];
  grade: 'site' | 'named' | 'area';
  year: number | null;
  places: string[];
  display: 'ring' | 'area' | 'text';
  lat: number | null;
  lon: number | null;
  radius_m: number | null;
  source: string;
  source_url: string;
  statement: string;
}

export interface GridInfo {
  cols: number;
  rows: number;
  cell_m: number;
  /** order of the kinds in finder.bin */
  kinds: string[];
  laws: string[];
  reasons: string[];
  corners: [LngLat, LngLat, LngLat, LngLat];
  lonlat_to_colrow: { lon0: number; lat0: number; col: number[]; row: number[] };
}

export interface Finder {
  kinds: Kind[];
  places: Place[];
  finds: Find[];
  /** place ids, best first: `all`, one list per kind, and `outside` */
  ranking: Record<string, string[]>;
  levels: { rock: string[]; finds: string[] };
  rule: string;
  law: Record<string, string>;
  checks: string[];
  attribution: string;
  grid: GridInfo;
}

/** units.json */
export interface Unit {
  i: number;
  code: string | null;
  /** plain-language group, key of the string `rock.<kind>` */
  kind: string;
  name_de: string;
  name_it: string;
  name_en: string;
  loose: boolean;
}

/** names.json: official names for the search and the town labels */
export interface MapName { kind: 'town' | 'hamlet' | 'pass' | 'summit'; lad: string | null; de: string | null; it: string | null; at: LngLat }
