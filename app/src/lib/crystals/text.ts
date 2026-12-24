/** Strings, numbers and links shared by the crystal components. */
import type { Lang } from './types';

export type Strings = Record<string, string>;
export type T = (key: string, vars?: Record<string, string | number>) => string;

/** t('place.slope', { deg: 30 }) reads `crystals.place.slope`. */
export const makeT = (strings: Strings): T => (key, vars = {}) =>
  (strings[`crystals.${key}`] ?? key).replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ''));

export const decimals = (lang: Lang) => {
  const nf = new Intl.NumberFormat(lang, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return (v: number) => nf.format(v);
};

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
  relief: 'https://tinitaly.pi.ingv.it/Download_Area1_1.html',
  museum: 'https://www.museumgherdeina.it/',
  worked_out: 'https://geo.museumgherdeina.it/en/node/193',
};
