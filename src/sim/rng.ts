// Deterministic RNG helpers. The simulation never calls Math.random().

export function xmur3(str: string): () => number {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^= h >>> 16) >>> 0;
  };
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashStr(str: string): number {
  return xmur3(str)();
}

/** Stable hash of up to 4 strings/numbers to a 32-bit unsigned integer. */
export function hashParts(...parts: (string | number)[]): number {
  return xmur3(parts.join('¦'))();
}

/** Deterministic float in [0,1) from any set of parts. Never mutates state. */
export function noise(...parts: (string | number)[]): number {
  let h = hashParts(...parts);
  h ^= h >>> 15;
  h = Math.imul(h, 2246822519);
  h ^= h >>> 13;
  h = Math.imul(h, 3266489917);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Deterministic float in [lo, hi] from parts. */
export function noiseRange(lo: number, hi: number, ...parts: (string | number)[]): number {
  return lo + (hi - lo) * noise(...parts);
}

export interface RngHolder {
  meta: { rngState: number };
}

/** Advance the simulation RNG stored in state.meta.rngState. Returns [0,1). */
export function nextRand(state: RngHolder): number {
  const rng = mulberry32(state.meta.rngState);
  const v = rng();
  // Mix the next internal state: mulberry32 increments by 0x6d2b79f5 per call.
  state.meta.rngState = (state.meta.rngState + 0x6d2b79f5) | 0;
  return v;
}

export function randRange(state: RngHolder, lo: number, hi: number): number {
  return lo + (hi - lo) * nextRand(state);
}

export function randInt(state: RngHolder, lo: number, hiInclusive: number): number {
  return lo + Math.floor(nextRand(state) * (hiInclusive - lo + 1));
}

export function pick<T>(state: RngHolder, arr: T[]): T {
  return arr[Math.min(arr.length - 1, Math.floor(nextRand(state) * arr.length))];
}

export function chance(state: RngHolder, p: number): boolean {
  return nextRand(state) < p;
}

export function createRng(seed: number | string): () => number {
  const s = typeof seed === 'string' ? hashStr(seed) : seed;
  return mulberry32(s);
}

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function round(v: number, digits = 2): number {
  const f = 10 ** digits;
  return Math.round(v * f) / f;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Normal CDF approximation (for seeded probability draws). */
export function gaussian(state: RngHolder): number {
  const u = Math.max(1e-9, nextRand(state));
  const v = nextRand(state);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}
