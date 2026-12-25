/** What the picture shows right now, for the line below it and for the panel behind that line. */
import type { HonestyLabel } from '../scene-api';
import { SCENES } from './sea';
import type { Shot } from './types';

export interface KeyEntry {
  /** key below `stage.key.` */
  id: string;
  /** part of the quiet line in the picture (`stage.says.<id>`): in words, or with the colour the words explain */
  says?: 'words' | 'colour';
  label: HonestyLabel;
  /** how the swatch is drawn */
  kind: 'fill' | 'line' | 'dash' | 'glow' | 'relief';
  color: string;
  /** `stage.key.<id>_note` exists */
  note?: boolean;
  cites: string[];
}

/** Colours of the thematic layers, as the engines draw them, in the order the key lists them. */
const LAYERS: Record<string, Pick<KeyEntry, 'id' | 'kind' | 'color' | 'note' | 'says'>> = {
  'seguinot2018-alps-1km': { id: 'ice', says: 'words', kind: 'fill', color: '#e6edf3', note: true },
  'rgi7-region11': { id: 'glaciers_today', says: 'colour', kind: 'fill', color: '#d6efff' },
  'reinthaler-paul-2025-lia': { id: 'glaciers_1850', says: 'colour', kind: 'dash', color: '#f2fbff' },
  'scotese-paleodem-2018-v2': { id: 'globe', says: 'words', kind: 'relief', color: '', note: true },
  'scotese-wright-2018-model': { id: 'plates', kind: 'line', color: '#f3a58f', note: true },
  'lava-hollow': { id: 'hollow', says: 'words', kind: 'fill', color: '#5b7f6b', note: true },
};

/** The three acts of lib/swimmer: they differ in what of them is real. */
export const ACT_WORDS = { dying: 'dying', sea: 'animal', find: 'find' };
const ACT_COLOURS = { dying: '#4f93a8', sea: '#2f6f80', find: '#77736a' };

/** Where in the find the sea is back over the stone (lib/swimmer/find.ts): what is seen then is invented again. */
const WATER = [0.45, 0.94];
/** `live`: the scene moves; its still picture shows the stone. */
export const actWords = ({ act, at }: { act: keyof typeof ACT_WORDS; at: number }, live: boolean) => (live && act === 'find' && at > WATER[0] && at < WATER[1] ? 'animal' : ACT_WORDS[act]);

/** `words`: of the close scene in the picture (`actWords`). */
export function keyEntries(shot: Shot, words?: string): KeyEntry[] {
  const geology = shot.layers.find((l) => l.id.startsWith('geology-'));
  const out: KeyEntry[] = [];
  const drawn = SCENES[shot.id];
  if (drawn) out.push({ id: drawn, says: 'words', kind: 'fill', color: '#34929a', note: true, label: 'illustrative', cites: [] });
  if (shot.highlight) {
    out.push({
      id: shot.highlight, says: 'colour', kind: 'fill', color: `var(--${shot.highlight === 'reefs' ? 'reef' : 'crystal'})`,
      note: true, label: 'interpreted', cites: geology?.cites ?? [],
    });
  }
  for (const [id, entry] of Object.entries(LAYERS)) {
    const layer = shot.layers.find((l) => l.id === id);
    if (layer) out.push({ ...entry, label: layer.label, cites: layer.cites });
  }
  const scene = shot.swimmer && shot.layers.find((l) => l.id === 'swimmer-scene');
  if (scene) out.push({ id: words ?? ACT_WORDS[shot.swimmer!.act], says: 'words', kind: 'fill', color: ACT_COLOURS[shot.swimmer!.act], note: true, label: scene.label, cites: scene.cites });
  // the marker rides on the plate model
  const plates = shot.layers.find((l) => l.id === 'scotese-wright-2018-model');
  if (plates) out.unshift({ id: 'marker', kind: 'glow', color: '#ffd9a8', note: true, label: plates.label, cites: plates.cites });
  return out;
}
