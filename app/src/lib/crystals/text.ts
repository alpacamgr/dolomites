/** Strings and links shared by the crystal components. */
import type { Lang } from './types';

export type Strings = Record<string, string>;
export type T = (key: string, vars?: Record<string, string | number>, fallback?: string) => string;

/** t('place.more_finds', { n: 2 }) reads `crystals.place.more_finds`. */
export const makeT = (strings: Strings): T => (key, vars = {}, fallback = key) =>
  (strings[`crystals.${key}`] ?? fallback).replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ''));

/** 650 m, 1.3 km */
export const metres = (m: number, lang: Lang) =>
  (m < 1000 ? `${m} m` : `${(m / 1000).toLocaleString(lang, { maximumFractionDigits: 1 })} km`);

/** Pages opened on 24 December 2026. The law portal answered "service not available" that day, hence the archived copy beside it. */
export const LINKS = {
  law_bz: 'https://lexbrowser.provinz.bz.it/doc/de/lp-2010-6/landesgesetz_vom_12_mai_2010_nr_6.aspx',
  law_bz_copy: 'http://web.archive.org/web/20240414084543/http://lexbrowser.provinz.bz.it/doc/de/lp-2010-6/landesgesetz_vom_12_mai_2010_nr_6.aspx?view=1',
  law_park: {
    en: 'https://nature-parks.province.bz.it/en/code-of-conduct-for-the-nature-parks',
    de: 'https://naturparks.provinz.bz.it/de/system.id=25a00d52-1168-4b66-be0c-4dcf6396dd38',
    it: 'https://parchi-naturali.provincia.bz.it/it/system.id=25a00d52-1168-4b66-be0c-4dcf6396dd38',
  },
  law_tn: 'https://www25.consiglio.provincia.tn.it/leggi/codice-provinciale/pagine/legge?id=1165',
  source_112: 'https://www.112.gov.it/',
  carg: 'https://data.civis.bz.it/de/dataset/servizi-ogc-p_bz-carta-geologica-carg',
  museum: 'https://www.museumgherdeina.it/',
};
