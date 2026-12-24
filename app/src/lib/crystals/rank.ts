/** The list: which places, in which order, with which marks. */
import type { Finder, Kind, Marks, Place } from './types';

/** `kind` is a kind of the finder or 'all'; `outside` keeps only ground outside the protected areas of South Tyrol. */
export interface Choice { kind: string; outside: boolean }
export interface Ranked { place: Place; kind: string; marks: Marks }

const better = (a: Marks, b: Marks) => b.sum - a.sum || b.good_ha - a.good_ha;

export function ranked(f: Finder, { kind, outside }: Choice): Ranked[] {
  const byId = new Map(f.places.map((p) => [p.id, p]));
  const rows = f.ranking[outside ? 'outside' : kind].flatMap((id) => {
    const place = byId.get(id)!;
    const marks = outside ? place.outside! : place.kinds;
    const k = kind !== 'all' ? kind : outside ? Object.keys(marks).sort((a, b) => better(marks[a], marks[b]))[0] : place.best;
    return marks[k] ? [{ place, kind: k, marks: marks[k] }] : [];
  });
  return outside && kind !== 'all' ? rows.sort((a, b) => better(a.marks, b.marks)) : rows;
}

/** Small letters without accents: "Urtijëi" and "urtijei" are the same. */
export const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replaceAll('ß', 'ss').replaceAll('’', "'");

/** "gold cube", "katzengold": every word of the query begins a word of the kind; words of up to three letters must be whole. */
export const meantKind = (kinds: Kind[], query: string) =>
  query ? kinds.find((k) => query.split(/\s+/).every((q) => k.words.some((w) => (q.length > 3 ? w.startsWith(q) : w === q)))) : undefined;

export type Sign = 'look' | 'partly' | 'permit' | 'trentino';
/** The one word for the rules of a place. A sliver of protected ground under 5 % does not change it; the card names it all the same. */
export function signOf(law: Place['law']): Sign {
  const share = (rules: string[]) => law.reduce((s, [r, v]) => s + (rules.includes(r) ? v : 0), 0);
  if (share(['permit']) >= 0.95) return 'permit';
  if (share(['trentino']) >= 0.95) return 'trentino';
  return share(['permit', 'trentino', 'veneto']) < 0.05 ? 'look' : 'partly';
}
