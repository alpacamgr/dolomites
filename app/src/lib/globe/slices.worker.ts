/**
 * Worker: fetch and decode maps, so that no image work runs on the main thread. A file holds four grey planes
 * per map (elevation code, shading, coast field towards the younger and towards the older map), one below the
 * other for a full map, side by side for the small ones; they become the channels of one RGBA texture per map.
 */
export interface MapRequest { id: number; url: string; planes: 'below' | 'beside' }
export type MapResponse =
  | { id: number; ok: true; data: Uint8Array; width: number; height: number }
  | { id: number; ok: false; error: string };

const scope = self as unknown as {
  onmessage: ((e: MessageEvent<MapRequest | { cancel: number }>) => void) | null;
  postMessage(msg: MapResponse, transfer: Transferable[]): void;
};
const running = new Map<number, AbortController>();
let canvas: OffscreenCanvas | null = null;

scope.onmessage = async (e) => {
  if ('cancel' in e.data) { running.get(e.data.cancel)?.abort(); return; }
  const { id, url, planes } = e.data;
  const abort = new AbortController();
  running.set(id, abort);
  try {
    const r = await fetch(url, { signal: abort.signal });
    if (!r.ok) throw new Error(`HTTP ${r.status} ${url}`);
    const img = await createImageBitmap(await r.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    const width = planes === 'beside' ? img.width / 4 : img.width;
    const height = planes === 'beside' ? img.height : img.height / 4;
    if (!canvas || canvas.width !== width || canvas.height !== height) canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    const data = new Uint8Array(width * height * 4);
    for (let k = 0; k < 4; k++) {
      ctx.drawImage(img, planes === 'beside' ? -k * width : 0, planes === 'beside' ? 0 : -k * height);
      const src = ctx.getImageData(0, 0, width, height).data;
      for (let i = 0, o = k; i < src.length; i += 4, o += 4) data[o] = src[i];
    }
    img.close();
    scope.postMessage({ id, ok: true, data, width, height }, [data.buffer]);
  } catch (err) {
    scope.postMessage({ id, ok: false, error: String(err) }, []);
  } finally {
    running.delete(id);
  }
};
