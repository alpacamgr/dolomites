/**
 * Interface strings, merged at build time from these files (docs/04 section 5.3):
 *
 *   built-in defaults below          header, sheet, honesty labels
 *   content/ui/{locale}.json         no prefix; wins over the defaults
 *   content/ui/stage/{locale}.json   keys get the prefix "stage."
 *   content/ui/play/{locale}.json    "play."
 *   content/ui/crystals/{locale}.json "crystals."
 *
 * JSON may be nested; keys become dot paths. A key that is missing or empty in one language
 * fails `astro build`; the dev server prints it.
 */
import fs from 'node:fs';
import path from 'node:path';
import { CONTENT_DIR } from './paths';
import { report } from './report';
import { LOCALES, type Locale } from './schema';

type Strings = Record<string, string>;

const DEFAULTS: Record<Locale, Strings> = {
  en: {
    'site.title': 'The Dolomites through deep time',
    'site.tagline': 'A scroll-driven journey from Pangea to today',
    'lang.en': 'English',
    'lang.de': 'Deutsch',
    'lang.it': 'Italiano',
    'nav.chapters': 'Chapters',
    'nav.jumpTo': 'Jump to chapter',
    'nav.sources': 'Sources',
    'nav.legend': 'Legend',
    'nav.site': 'Site',
    'nav.brand': 'Dolomites',
    'nav.crystals': 'Val Gardena crystals',
    'nav.crystals_short': 'Crystals',
    'sheet.larger': 'Show more of this panel',
    'sheet.smaller': 'Show less of this panel',
    'sheet.close': 'Close',
    'time.now': 'Present',
    'time.ma': 'Ma',
    'time.ka': 'ka',
    'time.paleolat': 'Paleolatitude',
    'time.paleolat.unavailable': 'not yet available in globe view',
    'label.observed': 'Observed',
    'label.modeled': 'Modelled',
    'label.interpreted': 'Interpreted',
    'label.illustrative': 'Illustrative',
    'label.observed.desc': 'Measured today from real data.',
    'label.modeled.desc': 'Output of a published numerical model.',
    'label.interpreted.desc': 'Drawn from field evidence in the cited work.',
    'label.illustrative.desc': 'Schematic; makes no claim to spatial accuracy.',
    'facts.verificationPending': 'verification pending',
    'legend.attributions': 'Data attributions',
    'legend.empty': 'No layers declared for this chapter yet.',
    'sources.title': 'Sources for this chapter',
    'sources.empty': 'No sources cited in this chapter yet.',
    'sources.unresolved': 'not yet in the bibliography',
    'engine.loading': 'loading',
    'chapter.fixtureWarning': 'Placeholder content — this chapter has not been written yet.',
    'reduced-motion.note': 'Motion is reduced because your system requests it.',
  },
  de: {
    'site.title': 'Die Dolomiten in tiefer Zeit',
    'site.tagline': 'Eine scrollgesteuerte Reise von Pangaea bis heute',
    'lang.en': 'English',
    'lang.de': 'Deutsch',
    'lang.it': 'Italiano',
    'nav.chapters': 'Kapitel',
    'nav.jumpTo': 'Zum Kapitel springen',
    'nav.sources': 'Quellen',
    'nav.legend': 'Legende',
    'nav.site': 'Website',
    'nav.brand': 'Dolomiten',
    'nav.crystals': 'Kristalle in Gröden',
    'nav.crystals_short': 'Kristalle',
    'sheet.larger': 'Mehr von diesem Feld zeigen',
    'sheet.smaller': 'Weniger von diesem Feld zeigen',
    'sheet.close': 'Schließen',
    'time.now': 'Heute',
    'time.ma': 'Ma',
    'time.ka': 'ka',
    'time.paleolat': 'Paläobreite',
    'time.paleolat.unavailable': 'im Globus noch nicht verfügbar',
    'label.observed': 'Gemessen',
    'label.modeled': 'Modelliert',
    'label.interpreted': 'Interpretiert',
    'label.illustrative': 'Illustrativ',
    'label.observed.desc': 'Heute an realen Daten gemessen.',
    'label.modeled.desc': 'Ergebnis eines veröffentlichten Modells.',
    'label.interpreted.desc': 'Aus Feldbefunden in der zitierten Arbeit abgeleitet.',
    'label.illustrative.desc': 'Schematisch; keine räumliche Genauigkeit.',
    'facts.verificationPending': 'Prüfung ausstehend',
    'legend.attributions': 'Datenquellen',
    'legend.empty': 'Für dieses Kapitel sind noch keine Ebenen deklariert.',
    'sources.title': 'Quellen zu diesem Kapitel',
    'sources.empty': 'In diesem Kapitel sind noch keine Quellen zitiert.',
    'sources.unresolved': 'noch nicht in der Bibliografie',
    'engine.loading': 'lädt',
    'chapter.fixtureWarning': 'Platzhalterinhalt – dieses Kapitel ist noch nicht geschrieben.',
    'reduced-motion.note': 'Bewegung reduziert (Systemeinstellung).',
  },
  it: {
    'site.title': "Le Dolomiti attraverso il tempo profondo",
    'site.tagline': 'Un viaggio guidato dallo scroll, dalla Pangea a oggi',
    'lang.en': 'English',
    'lang.de': 'Deutsch',
    'lang.it': 'Italiano',
    'nav.chapters': 'Capitoli',
    'nav.jumpTo': 'Vai al capitolo',
    'nav.sources': 'Fonti',
    'nav.legend': 'Legenda',
    'nav.site': 'Sito',
    'nav.brand': 'Dolomiti',
    'nav.crystals': 'Cristalli della Val Gardena',
    'nav.crystals_short': 'Cristalli',
    'sheet.larger': 'Mostra di più di questo pannello',
    'sheet.smaller': 'Mostra di meno di questo pannello',
    'sheet.close': 'Chiudi',
    'time.now': 'Oggi',
    'time.ma': 'Ma',
    'time.ka': 'ka',
    'time.paleolat': 'Paleolatitudine',
    'time.paleolat.unavailable': 'non ancora disponibile nella vista globo',
    'label.observed': 'Osservato',
    'label.modeled': 'Modellato',
    'label.interpreted': 'Interpretato',
    'label.illustrative': 'Illustrativo',
    'label.observed.desc': "Misurato oggi da dati reali.",
    'label.modeled.desc': "Prodotto di un modello numerico pubblicato.",
    'label.interpreted.desc': "Ricavato dalle prove di campagna nel lavoro citato.",
    'label.illustrative.desc': "Schematico; nessuna pretesa di accuratezza spaziale.",
    'facts.verificationPending': 'verifica pendente',
    'legend.attributions': 'Fonti dei dati',
    'legend.empty': 'Nessun livello dichiarato per questo capitolo.',
    'sources.title': 'Fonti di questo capitolo',
    'sources.empty': 'Nessuna fonte citata in questo capitolo.',
    'sources.unresolved': 'non ancora nella bibliografia',
    'engine.loading': 'caricamento',
    'chapter.fixtureWarning': 'Contenuto segnaposto – questo capitolo non è ancora scritto.',
    'reduced-motion.note': "Movimento ridotto (impostazione del sistema).",
  },
};

const cache = new Map<Locale, Strings>();

/**
 * content/ui/*.json is nested (e.g. `labels.observed.explanation`). Flatten it
 * to dot paths, then map the editorial key names onto the shell's key names.
 * Editorial strings win over the built-in defaults. `language.*` is not mapped:
 * the switcher shows endonyms (Deutsch, Italiano), not names in the page language.
 */
const KEY_MAP: Record<string, string> = {
  site_title: 'site.title',
  site_tagline: 'site.tagline',
  legend: 'nav.legend',
  sources: 'nav.sources',
  skip_to_chapter: 'nav.jumpTo',
  paleolatitude: 'time.paleolat',
  unit_today: 'time.now',
  loading: 'engine.loading',
  attribution: 'legend.attributions',
};

function flatten(obj: unknown, prefix = '', out: Strings = {}): Strings {
  if (obj && typeof obj === 'object') {
    for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
      const p = prefix ? `${prefix}.${k}` : k;
      if (typeof v === 'string') out[p] = v;
      else flatten(v, p, out);
    }
  }
  return out;
}

function readJson(...parts: string[]): unknown {
  const file = path.join(CONTENT_DIR, 'ui', ...parts);
  if (!fs.existsSync(file)) return {};
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    throw new Error(`[ui strings] content/ui/${parts.join('/')}: ${(err as Error).message}`);
  }
}

function loadFiles(locale: Locale): Strings {
  const out: Strings = {};
  for (const [k, v] of Object.entries(flatten(readJson(`${locale}.json`)))) {
    const label = /^labels\.(\w+)\.(title|explanation)$/.exec(k);
    if (label) out[label[2] === 'title' ? `label.${label[1]}` : `label.${label[1]}.desc`] = v;
    else if (KEY_MAP[k]) out[KEY_MAP[k]] = v;
    else if (!k.startsWith('language.')) out[k] = v;
  }
  for (const part of ['stage', 'play', 'crystals']) flatten(readJson(part, `${locale}.json`), part, out);
  return out;
}

/** The English interval names come from the ICS chart itself, so en.json has no `ics_names`. */
const ENGLISH_FROM_CHART = /^ics_names/;

function checkLanguages(): void {
  const all = LOCALES.map((l) => [l, { ...DEFAULTS[l], ...loadFiles(l) }] as const);
  const keys = new Set(all.flatMap(([, s]) => Object.keys(s)).filter((k) => !ENGLISH_FROM_CHART.test(k)));
  report('ui strings', all.flatMap(([l, s]) => [...keys].filter((k) => !s[k]?.trim()).map((k) => `${l}: "${k}" is missing`)));
}

export function loadUi(locale: Locale): Strings {
  const cached = cache.get(locale);
  // dev: re-read so edits to content/ui/*.json show without a server restart
  if (cached && !import.meta.env.DEV) return cached;
  if (cache.size === 0 || import.meta.env.DEV) checkLanguages();
  const merged: Strings = { ...DEFAULTS[locale], ...loadFiles(locale) };
  cache.set(locale, merged);
  return merged;
}

/** The strings whose key starts with one of `prefixes`: pass an island only what it shows. */
export function pickUi(strings: Strings, prefixes: string[]): Strings {
  return Object.fromEntries(Object.entries(strings).filter(([k]) => prefixes.some((p) => k.startsWith(p))));
}

export function makeT(locale: Locale) {
  const strings = loadUi(locale);
  return (key: string, fallback?: string): string => strings[key] ?? fallback ?? key;
}

export { LOCALES };
export type { Locale };
