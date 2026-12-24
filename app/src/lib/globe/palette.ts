/** Colours of the globe's relief by elevation: the day palette of the terrain (brief 3.3) on land, ink to slate at sea. */
import * as THREE from 'three';
import type { MotionIndex } from './slices';

const SEA: [number, string][] = [
  [-8000, '#101a29'], [-5500, '#152233'], [-4000, '#1c2f43'], [-2500, '#294258'], [-1200, '#3a5a6e'],
  [-400, '#54798a'], [-150, '#7398a1'], [0, '#8fb0b0'],
];
const LAND: [number, string][] = [
  [0, '#737359'], [120, '#7f7b5d'], [400, '#94886a'], [900, '#ab9674'], [1600, '#c3a680'], [2600, '#dcc09b'], [4000, '#f2e4cc'], [6500, '#fbf6ec'],
];

function mix(stops: [number, string][], m: number, out: THREE.Color): THREE.Color {
  let i = 0;
  while (i < stops.length - 2 && m > stops[i + 1][0]) i++;
  const [a, ca] = stops[i];
  const [b, cb] = stops[i + 1];
  return out.set(ca).lerp(new THREE.Color(cb), Math.min(1, Math.max(0, (m - a) / (b - a))));
}

/** 256 x 1 texture: colour of each elevation code (square root scale, docs/04 section 1.4). */
export function paletteTexture(c: MotionIndex['elevation_code']): THREE.DataTexture {
  const data = new Uint8Array(256 * 4);
  const col = new THREE.Color();
  for (let i = 0; i < 256; i++) {
    if (i < c.coast) mix(SEA, c.deepest_m * (1 - Math.min(i, c.sea_top) / c.sea_top) ** 2, col);
    else mix(LAND, c.highest_m * (Math.max(0, i - c.land_low) / (255 - c.land_low)) ** 2, col);
    col.convertLinearToSRGB();
    data.set([col.r * 255, col.g * 255, col.b * 255, 255], i * 4);
  }
  const tex = new THREE.DataTexture(data, 256, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}
