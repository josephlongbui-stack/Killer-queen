import { useState } from 'preact/hooks';

/** The path part of a hash route, without its query: "#/leaderboard?by=accuracy" → "#/leaderboard". */
export function routePath(hash: string): string {
  const i = hash.indexOf('?');
  return i < 0 ? hash : hash.slice(0, i);
}

function hashQuery(): URLSearchParams {
  const h = location.hash;
  const i = h.indexOf('?');
  return new URLSearchParams(i < 0 ? '' : h.slice(i + 1));
}

/**
 * A view setting (filter, tab, ranking) kept in the hash query so it survives Back and can be shared.
 * Changing it replaces the current history entry, so Back still leaves the page instead of stepping
 * through every tab the person clicked.
 */
export function useHashParam<T extends string>(key: string, fallback: T, allowed: readonly T[]): [T, (v: T) => void] {
  const read = (): T => {
    const v = hashQuery().get(key) as T | null;
    return v && allowed.includes(v) ? v : fallback;
  };
  const [value, setValue] = useState<T>(read);
  const set = (v: T) => {
    setValue(v);
    const h = location.hash || '#/';
    const base = routePath(h);
    const q = hashQuery();
    if (v === fallback) q.delete(key);
    else q.set(key, v);
    const s = q.toString();
    history.replaceState(history.state, '', `${base}${s ? `?${s}` : ''}`);
  };
  return [value, set];
}
