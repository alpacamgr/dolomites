/** The contract between the acts of the swimmer (index.ts) and their parts. Parts do not know each other. */
import type * as THREE from 'three';
import type { ViewPadding } from '../scene-api';
import type { Shared } from './shared';

export interface View {
  /** CSS pixels */
  width: number;
  height: number;
  /** a phone held upright */
  tall: boolean;
  padding: ViewPadding;
  /**
   * How much of the picture behind the act covers, 0 to 1. `find` draws it itself, as premultiplied alpha, because the
   * rock spreads from a place; `sea` and `dying` are faded as a whole by index.ts and can leave it alone.
   */
  cover: number;
}

export interface PartContext {
  gl: THREE.WebGLRenderer;
  /** phones: fewer steps, smaller textures */
  light: boolean;
  shared: Shared;
}

export interface Part {
  /** Textures, meshes, programs. In pieces of a few ms (shared.rest). index.ts then draws the part very small, unseen. */
  warm(): Promise<void>;
  /**
   * `t`: 0 to 1 within the part, `clock`: seconds of moving water. The picture depends on these and on nothing else.
   * Draws into the target that is bound, which has been cleared; never binds the canvas itself, only gives back what
   * it found (gl.getRenderTarget).
   */
  draw(t: number, clock: number, view: View): void;
  dispose(): void;
}

export type MakePart = (c: PartContext) => Part;
