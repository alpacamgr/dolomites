/** Build time only: reads the finder's files and keeps one language, so the page carries no text it does not show. */
import fs from 'node:fs';
import path from 'node:path';
import { PUBLIC_DATA_DIR } from '../content/paths';
import { fold } from './rank';
import type { Find, Finder, Lang, LngLat, Marks, Photo, Place } from './types';

const read = (file: string) => JSON.parse(fs.readFileSync(path.join(PUBLIC_DATA_DIR, 'crystals', file), 'utf8'));

/** Every { en, de, it } becomes the text of one language. */
function pick(x: any, lang: Lang): any {
  if (Array.isArray(x)) return x.map((v) => pick(v, lang));
  if (!x || typeof x !== 'object') return x;
  if ('en' in x && 'de' in x && 'it' in x && !('lad' in x)) return x[lang];
  return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, pick(v, lang)]));
}

type Names = { lad?: string | null; de?: string | null; it?: string | null; en?: string | null };
/** English pages use the German name where there is no English one, as the names of the peaks do. */
export const nameIn = (n: Names, lang: Lang) => n[lang] ?? (lang === 'it' ? n.it ?? n.de : n.de ?? n.it) ?? n.lad!;

function box(geometry: { coordinates: unknown }): Place['box'] {
  const flat = (geometry.coordinates as unknown[]).flat(Infinity) as number[];
  const lon = flat.filter((_, i) => i % 2 === 0), lat = flat.filter((_, i) => i % 2 === 1);
  return [Math.min(...lon), Math.min(...lat), Math.max(...lon), Math.max(...lat)];
}

export interface MineralText { id: string; name: string; formula: string; note: string }

export function loadFinder(lang: Lang): { finder: Finder; minerals: MineralText[] } {
  const f = pick(read('finder.json'), lang);
  const minerals = pick(read('minerals.json'), lang) as (MineralText & { photo: string | null; photo_credit: Omit<Photo, 'src' | 'name'> | null })[];
  const mineral = new Map(minerals.map((m) => [m.id, m]));
  const number = new Intl.NumberFormat(lang);
  /** finder.json names the rules with the strictest first */
  const strict = Object.keys(f.law);

  const raw = read('documented.json') as any[];
  const finds: Find[] = raw.map((d) => ({
    id: d.id, name: nameIn(d.names, lang), minerals: d.minerals.map((m: string) => mineral.get(m)?.name ?? m), kinds: d.kinds, grade: d.grade, year: d.year,
    places: d.places, display: d.display, lat: d.lat, lon: d.lon, radius_m: d.radius_m, source: d.source, source_url: d.source_url, statement: d.statement[lang],
  }));

  const places: Place[] = read('places.geojson').features.map(({ properties: p, geometry }: any) => {
    const title = p.names[lang] as string;
    const mine = raw.filter((d) => p.finds.includes(d.id));
    return {
      id: p.id, title, ladin: p.names.lad && !title.startsWith(p.names.lad) ? p.names.lad : null,
      point: p.point as LngLat, box: box(geometry), best: p.best, kinds: p.kinds as Record<string, Marks>, outside: p.outside,
      reasons: p.reasons.map((r: any) => ({ code: r.code, text: (f.kinds.find((k: any) => k.id === p.best).reasons?.[r.code] ?? f.reasons[r.code]).replace('{pct}', r.pct).replace('{ha}', number.format(r.ha)).replace(/(\d) (%|ha)/g, '$1\u00a0$2') })),
      finds: p.finds, height_m: p.height_m, facing: p.facing,
      landmark: { name: nameIn(p.landmark, lang), metres: p.landmark.metres, side: p.landmark.side },
      trails: p.trails, streams: p.streams.map((s: Names) => nameIn(s, lang)),
      law: (Object.entries(p.law.shares) as [string, number][]).sort((a, b) => strict.indexOf(a[0]) - strict.indexOf(b[0])),
      words: fold([...Object.values(p.names), p.landmark.lad, p.landmark.de, p.landmark.it, ...p.streams.flatMap((s: Names) => [s.de, s.it]),
        ...mine.flatMap((d) => [...Object.values(d.names), ...d.minerals.map((m: string) => mineral.get(m)?.name)])].filter(Boolean).join(' | ')),
    };
  });

  return {
    minerals: minerals.map(({ id, name, formula, note }) => ({ id, name, formula, note })),
    finder: {
      kinds: f.kinds.map((k: any) => ({
        id: k.id, name: k.name, look: k.look, answer: k.answer ?? null, elsewhere: k.elsewhere,
        words: k.words ? fold(`${k.name} ${k.words}`).split(/[\s,]+/) : [],
        photos: k.minerals.flatMap((id: string) => {
          const m = mineral.get(id);
          return m?.photo ? [{ src: `/data/crystals/photos/${m.photo}-480.webp`, name: m.name, ...m.photo_credit! }] : [];
        }),
      })),
      places, finds, ranking: f.ranking,
      levels: { rock: [0, 1, 2, 3].map((i) => f.levels.rock[i]), finds: [0, 1, 2, 3].map((i) => f.levels.finds[i]) },
      rule: f.rule, law: f.law, checks: [f.check.sentence, pick(f.photo_check, lang)], attribution: f.attribution,
      grid: {
        cols: f.grid.cols, rows: f.grid.rows, cell_m: f.grid.cell_m, kinds: f.kinds.map((k: any) => k.id), laws: f.grid.laws, reasons: f.grid.reason_bits,
        corners: f.grid.corners, lonlat_to_colrow: read('meta.json').grid.lonlat_to_colrow,
      },
    },
  };
}
