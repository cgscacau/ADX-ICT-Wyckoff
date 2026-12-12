const KEY = 'xianxia-td-save-v1';
interface SaveData { stars: Record<number, number>; muted: boolean }
let cache: SaveData | null = null;

function load(): SaveData {
  if (cache) return cache;
  try { cache = JSON.parse(localStorage.getItem(KEY) || '') as SaveData; } catch { cache = null; }
  if (!cache || typeof cache !== 'object') cache = { stars: {}, muted: false };
  cache.stars ??= {};
  return cache;
}
function persist() { try { localStorage.setItem(KEY, JSON.stringify(cache)); } catch { /* modo privado */ } }

export const Save = {
  stars: (id: number) => load().stars[id] ?? 0,
  setStars(id: number, n: number) { const d = load(); if (n > (d.stars[id] ?? 0)) { d.stars[id] = n; persist(); } },
  isUnlocked: (id: number) => id === 1 || (load().stars[id - 1] ?? 0) > 0,
  get muted() { return load().muted; },
  set muted(v: boolean) { load().muted = v; persist(); },
};
