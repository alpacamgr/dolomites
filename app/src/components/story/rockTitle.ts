/**
 * What a pressed rock is, in the reader's words. The maps name formations in their own language ("Formazione del
 * Catinaccio"); the title says the kind of rock, and the card quotes the map's name below it.
 *
 * Nothing is guessed: the reef and lava units are the ones painted in the story (docs/04 section 2.5), the other
 * kinds are the rock words in the map's own name. For formations whose name holds no such word, the kind is the one
 * in public/data/crystals/units.json, or the lithology the Veneto map gives. The rest is just "Rock".
 */
import type { RockPick } from '@/lib/scene-api';
import { HIGHLIGHTS } from '@/lib/terrain/palette';

/** younger than this the rock is loose ground of the ice ages or later */
const LOOSE_MA = 2.58;

/** language of the unit names in each map */
export const MAP_LANG: Record<string, string> = {
  'bz-geology-carg': 'it', 'pat-geology-carta-geologica': 'it', 'veneto-litologia-250k': 'it', 'ispra-geologia-100k-inspire': 'it',
  'swisstopo-geocover': 'de', 'geosphere-geologicunits-500k': 'en',
};

const KINDS: [key: string, words: RegExp][] = [
  ['dolomite', /dolomi[ae]\b|dolomit\b|di sella\b|pordoi|gardenaccia|schlernplateau|\((?:sla|dcsa)\)/],
  ['limestone', /calcar[ei]\b|limestone|carbonate rock|maiolica|scaglia|rosso ammonitico/],
  ['marl', /\bmarn[ae]\b|mergel/],
  ['sandstone', /arenari[ae]\b/],
  ['conglomerate', /conglomerat[oi]\b/],
  ['volcanic', /porfid|riolit|ignimbrit|\btuf[oi]\b|\blav[ae]\b|vulcanit|andesit|dacit|basalt|di ora\b|gargazzone|avelengo|verano\b|sarentino|predonico/],
  ['granite', /granit[eio]?\b|tonalit[ei]\b|granodiorit[ei]\b/],
  ['gneiss', /gneis/],
  ['schist', /scist[io]\b|schists?\b|schiefer/],
  ['phyllite', /fillad[ei]\b|phyllite/],
  ['layers', /werfen|bellerophon|buchenstein|livinallongo|cassiano|wengen|travenanzes|moena|\((?:wer|hks)/],
];

export const isLoose = (p: RockPick) => (p.ageMaxMa !== null && p.ageMaxMa <= LOOSE_MA) || /sintema|antropico|discarica/i.test(p.unitName ?? '');

/** Keys below `stage.rock.title`, the most telling first. */
export function rockKeys(p: RockPick): string[] {
  const listed = (id: 'reefs' | 'volcanics') => HIGHLIGHTS[id].units[p.source ?? '']?.includes(p.unitCode ?? '');
  const name = (p.unitName ?? '').toLowerCase();
  if (listed('reefs')) return ['reef'];
  if (listed('volcanics')) return ['volcanics'];
  if (isLoose(p)) return ['loose'];
  if (/^\(\)$|non rilevabile|acque interne|water bodies|ghiacciai|glaciers/.test(name)) return ['water'];
  const found = KINDS.map(([key, words]) => ({ key, at: name.search(words) })).filter((k) => k.at >= 0).sort((a, b) => a.at - b.at).map((k) => k.key);
  // a formation of many layers, or a rock the name states
  return found.length > 1 ? found.filter((k) => k !== 'layers') : found;
}

export function rockTitle(p: RockPick, locale: string, uiStrings: Record<string, string>): string {
  const t = (k: string) => uiStrings[`stage.rock.${k}`];
  if (!p.source) return t('no_map');
  const words = rockKeys(p).map((k) => (k === 'volcanics' ? uiStrings['stage.key.volcanics'] : t(`title.${k}`)));
  // German nouns keep their capital
  return words.map((w, i) => (i && locale !== 'de' ? w.toLowerCase() : w)).join(', ') || t(p.unitName ? 'title.rock' : 'unnamed');
}
