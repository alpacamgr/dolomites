/**
 * Worker: fetch and decode one 5 Myr slice, so that no image work runs on the main thread.
 * Relief: the two stacked grey planes of the WebP (elevation code, shading) become one RG byte
 * texture. Plates: gzip bytes, one plate index per cell.
 */
export interface SliceRequest { id: number; relief: string; plates: string }
export type SliceResponse =
  | { id: number; ok: true; relief: Uint8Array; width: number; height: number; plates: Uint8Array }
  | { id: number; ok: false; error: string };

const scope = self as unknown as {
  onmessage: ((e: MessageEvent<SliceRequest | { cancel: number }>) => void) | null;
  postMessage(msg: SliceResponse, transfer: Transferable[]): void;
};
const running = new Map<number, AbortController>();
let canvas: OffscreenCanvas | null = null;

async function load(url: string, signal: AbortSignal): Promise<Response> {
  const r = await fetch(url, { signal });
  if (!r.ok || !r.body) throw new Error(`HTTP ${r.status} ${url}`);
  return r;
}

scope.onmessage = async (e) => {
  if ('cancel' in e.data) { running.get(e.data.cancel)?.abort(); return; }
  const { id, relief, plates } = e.data;
  const abort = new AbortController();
  running.set(id, abort);
  try {
    const [img, ids] = await Promise.all([
      load(relief, abort.signal).then((r) => r.blob())
        .then((b) => createImageBitmap(b, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })),
      load(plates, abort.signal).then((r) => new Response(r.body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()),
    ]);
    const width = img.width;
    const height = img.height / 2;
    if (!canvas || canvas.width !== width || canvas.height !== img.height) canvas = new OffscreenCanvas(width, img.height);
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(img, 0, 0);
    img.close();
    const src = ctx.getImageData(0, 0, width, height * 2).data;
    const n = width * height;
    const out = new Uint8Array(n * 2);
    for (let i = 0, a = 0, b = n * 4; i < n; i++, a += 4, b += 4) {
      out[2 * i] = src[a];
      out[2 * i + 1] = src[b];
    }
    const idBytes = new Uint8Array(ids);
    scope.postMessage({ id, ok: true, relief: out, width, height, plates: idBytes }, [out.buffer, idBytes.buffer]);
  } catch (err) {
    scope.postMessage({ id, ok: false, error: String(err) }, []);
  } finally {
    running.delete(id);
  }
};
