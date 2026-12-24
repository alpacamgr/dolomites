/**
 * Modelled ice on the terrain: one image layer that follows the time without steps.
 * ice.worker.ts loads, blends and colours the frames; this side only hands the finished picture to the map.
 */
import type * as maplibregl from 'maplibre-gl';
import type { IceIndex } from './data';
import type { IceInit, IceReply, IceRequest } from './ice.worker';

const SOURCE = 'ice';

export class IceLayer {
  private readonly worker = new Worker(new URL('./ice.worker.ts', import.meta.url), { type: 'module' });
  private last: ImageBitmap | null = null;
  private ka = Number.NaN;
  private shown = Number.NaN;
  private waiting: Array<() => void> = [];

  constructor(private readonly map: maplibregl.Map, base: string, index: IceIndex, touch: boolean) {
    const [w, s, e, n] = index.bounds;
    map.addSource(SOURCE, { type: 'image', coordinates: [[w, n], [e, n], [e, s], [w, s]] } as maplibregl.ImageSourceSpecification);
    const alphaStops = (index.thickness_stops_m ?? [])
      .filter((x): x is [number, number[]] => Array.isArray(x[1]))
      .map(([m, c]): [number, number] => [m, c[3]])
      .filter(([, a], i, all) => i === 0 || a > all[i - 1][1]);
    const init: IceInit = {
      url: new URL(`${base}/${index.path_pattern}`, location.href).href.replace('%7Bka%7D', '{ka}'),
      ages: index.ages_ka,
      alphaStops,
      // each new picture redraws the whole drape, too much for a phone on every frame
      minGapMs: touch ? 100 : 0,
    };
    this.worker.onmessage = (ev: MessageEvent<IceReply>) => {
      const { ka, image, exact } = ev.data;
      this.last?.close();
      this.last = image;
      this.upload();
      if (!exact) return;
      this.shown = ka;
      if (ka === this.ka) this.waiting.splice(0).forEach((f) => f());
    };
    this.send({ init });
  }

  private send(m: IceRequest) { this.worker.postMessage(m); }

  /** Give the current picture to the map; also needed after the WebGL context came back. */
  upload() {
    const src = this.map.getSource<maplibregl.ImageSource>(SOURCE);
    if (!src || !this.last) return;
    src.updateImage({ image: this.last });
    // the drape is cached per terrain tile and does not notice a new image
    this.map.terrain?.tileManager.releaseAllRTT();
    this.map.triggerRepaint();
  }

  setTime(ka: number) {
    if (ka === this.ka) return;
    this.ka = ka;
    this.send({ ka });
  }

  /** Resolves when the picture of the latest `setTime` is on the map. */
  ready(): Promise<void> {
    return this.shown === this.ka ? Promise.resolve() : new Promise((r) => this.waiting.push(r));
  }

  dispose() {
    this.worker.terminate();
    this.last?.close();
    this.waiting.splice(0).forEach((f) => f());
  }
}
