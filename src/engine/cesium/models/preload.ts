/** Warm the browser cache with a model file so switching Exterior ⇄ Inside is instant, and tell the UI when it is (not) available. */
const pending = new Map<string, Promise<void>>();
export function preloadModel(url: string, retry = false): Promise<void> {
  if (retry) pending.delete(url);
  let p = pending.get(url);
  if (!p) {
    p = fetch(url, { cache: 'force-cache' }).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.arrayBuffer(); }).then(() => undefined);
    p.catch(() => pending.delete(url));
    pending.set(url, p);
  }
  return p;
}
