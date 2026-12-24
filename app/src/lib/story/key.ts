/** The colours in use on the map right now, for the key. */
import type { HonestyLabel } from '../scene-api';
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
  'seguinot2018-alps-1km': { id: 'ice', kind: 'fill', color: '#dcebf3' },
  'glacimontis-lgm': { id: 'ice_limit', kind: 'dash', color: '#7c9db3' },
  'rgi7-region11': { id: 'glaciers_today', kind: 'fill', color: '#e9f6fa' },
  'reinthaler-paul-2025-lia': { id: 'glaciers_1850', kind: 'dash', color: '#5d7f90' },
  'diss-3-3-1': { id: 'faults', kind: 'line', color: '#b23a2e' },
  'scotese-paleodem-2018-v2': { id: 'globe', kind: 'relief', color: '', note: true },
  'scotese-wright-2018-model': { id: 'plates', kind: 'line', color: '#ff6a4d', note: true },
};

export function keyEntries(shot: Shot): KeyEntry[] {
  const geology = shot.layers.find((l) => l.id.startsWith('geology-'));
  const out: KeyEntry[] = [];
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
  if (plates) out.unshift({ id: 'marker', kind: 'ring', color: '#ffd24a', note: true, label: plates.label, cites: plates.cites });
  return out;
}
