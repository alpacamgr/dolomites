/** Files of docs/04 section 7, written by data/scripts/crystals/. */
export type Lang = 'en' | 'de' | 'it';
export type Text = Record<Lang, string>;

export interface CrystalMeta {
  attribution: string;
  license: string;
  recipe: {
    host: Record<string, number>;
    loose_factor: number;
    base: number;
    exposure_weight: number;
    slope_deg: [number, number];
    stream_ha: number;
    cuts: [number, number];
  };
  grid: {
    cols: number;
    rows: number;
    cell_m: number;
    lonlat_to_colrow: { lon0: number; lat0: number; col: number[]; row: number[] };
  };
  areas_km2: { mapped: number; favourable: number; possible: number; not_assessed: number };
  rules_checked: string;
}

export interface Unit {
  i: number;
  code: string | null;
  /** plain-language group, key of the string `kind.<kind>` */
  kind: string;
  name_de: string;
  name_it: string;
  name_en: string;
  host: number;
  strength: 'strong' | 'inferred' | 'weak' | 'none';
  quote_de: string | null;
  quote_it: string | null;
  /** our translation */
  quote_en: string | null;
  loose: boolean;
}

export interface Find {
  id: string;
  place: string;
  names: Text & { lad: string | null };
  minerals: string[];
  display: 'ring' | 'area' | 'text';
  lat: number | null;
  lon: number | null;
  radius_m: number | null;
  host_basis: 'stated' | 'inferred';
  source_ref: string;
  source_url: string;
  statement: Text;
}

export interface Mineral {
  id: string;
  name: Text;
  formula: string;
  photo: string | null;
  photo_credit: { author: string; license: string; url: string; size: [number, number] } | null;
  finds: string[];
  note: Text;
}
