/**
 * May this visit start the 3D view? No WebGL 2 means still pictures. So do two starts in a row that ended
 * without `pagehide`: iOS kills and reloads a page that uses too much graphics memory, without an event.
 */
const KEY = 'dolomites:3d-starts';

function store(value?: string): string | null {
  try {
    if (value !== undefined) sessionStorage.setItem(KEY, value);
    return sessionStorage.getItem(KEY);
  } catch {
    return null; // storage is blocked: no guard
  }
}

export function start3d(force = false): 'ok' | 'none' | 'unclean' {
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) return 'none';
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  const starts = force ? 0 : Number(store() ?? 0);
  if (starts >= 2) return 'unclean';
  store(String(starts + 1));
  window.addEventListener('pagehide', () => store('0'));
  window.addEventListener('pageshow', (e) => { if (e.persisted) store('1'); });
  return 'ok';
}
