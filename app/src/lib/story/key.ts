/** The colours in use on the map right now, for the key. */
import type { HonestyLabel } from '../scene-api';
import { SCENES } from './sea';
import type { Shot } from './types';

export interface KeyEntry {
  /** key below `stage.key.` */
  id: string;
  label: HonestyLabel;
  /** how the swatch is drawn */
  kind: 'fill' | 'line' | 'dash' | 'ring' | 'relief';
  color: string;
  /** `stage.key.<id>_note` exists */
  note?: boolean;
  cites: string[];
}

/** Colours of the thematic layers, as the engines draw them, in the order the key lists them. */
const LAYERS: Record<string, Pick<KeyEntry, 'id' | 'kind' | 'color' | 'note'>> = {
  'seguinot2018-alps-1km': { id: 'ice', kind: 'fill', color: '#e6edf3', note: true },
  'rgi7-region11': { id: 'glaciers_today', kind: 'fill', color: '#d6efff' },
  'reinthaler-paul-2025-lia': { id: 'glaciers_1850', kind: 'dash', color: '#f2fbff' },
  'diss-3-3-1': { id: 'faults', kind: 'line', color: '#b8321a', note: true },
  'scotese-paleodem-2018-v2': { id: 'globe', kind: 'relief', color: '', note: true },
  'scotese-wright-2018-model': { id: 'plates', kind: 'line', color: '#f3a58f', note: true },
  'lava-hollow': { id: 'hollow', kind: 'fill', color: '#5b7f6b', note: true },
};

export function keyEntries(shot: Shot): KeyEntry[] {
  const geology = shot.layers.find((l) => l.id.startsWith('geology-'));
  const out: KeyEntry[] = [];
  const drawn = SCENES[shot.id];
  if (drawn) out.push({ id: drawn, kind: 'fill', color: '#2f9c9c', note: true, label: 'illustrative', cites: [] });
  if (shot.highlight) {
    out.push({
      id: shot.highlight, kind: 'fill', color: `var(--${shot.highlight === 'reefs' ? 'reef' : 'crystal'})`,
      note: true, label: 'interpreted', cites: geology?.cites ?? [],
    });
  }
  for (const [id, entry] of Object.entries(LAYERS)) {
    const layer = shot.layers.find((l) => l.id === id);
    if (layer) out.push({ ...entry, label: layer.label, cites: layer.cites });
  }
  // the marker rides on the plate model
  const plates = shot.layers.find((l) => l.id === 'scotese-wright-2018-model');
  if (plates) out.unshift({ id: 'marker', kind: 'ring', color: '#fff6e8', note: true, label: plates.label, cites: plates.cites });
  return out;
}
