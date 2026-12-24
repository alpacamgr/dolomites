/**
 * fetch with retries, for the small files a whole layer depends on. A network error, a server error or a file
 * that `read` cannot make sense of (cut short, or rewritten while it was read) is tried again; a 404 only once, past the
 * browser's cache: it may date from the minutes in which a new version of the site was rolled out.
 */
export async function fetchData<T>(url: string, read: (r: Response) => Promise<T>, attempts = 4): Promise<T> {
  for (let i = 1; ; i++) {
    let missing = false;
    try {
      const r = await fetch(url, i > 1 ? { cache: 'reload' } : undefined);
      missing = r.status === 404 && i > 1;
      if (!r.ok) throw new Error(`HTTP ${r.status} ${url}`);
      return await read(r);
    } catch (err) {
      if (missing || i === attempts) throw err;
      await new Promise((go) => setTimeout(go, 300 * i));
    }
  }
}

export const fetchJson = <T>(url: string) => fetchData(url, (r) => r.json() as Promise<T>);
