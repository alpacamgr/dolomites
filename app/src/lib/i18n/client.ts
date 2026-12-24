/**
 * Browser-safe i18n helpers. Contains ONLY code that can ship to the
 * client bundle. Anything that has to read from disk (bibliography, UI
 * JSON overrides) lives in `./index.ts` and is called from Astro pages
 * only.
 */
export const LOCALES = ['en', 'de', 'it'] as const;
export type Locale = (typeof LOCALES)[number];

export function isLocale(v: string | undefined): v is Locale {
  return !!v && (LOCALES as readonly string[]).includes(v);
}

export function pickLocaleFromNavigator(): Locale {
  if (typeof navigator === 'undefined') return 'en';
  const langs = [navigator.language, ...(navigator.languages ?? [])];
  for (const l of langs) {
    const short = (l || '').toLowerCase().slice(0, 2);
    if (isLocale(short)) return short;
  }
  return 'en';
}

export function localePath(locale: Locale, path: string = '/'): string {
  const clean = path.startsWith('/') ? path : `/${path}`;
  return `/${locale}${clean === '/' ? '/' : clean}`;
}
