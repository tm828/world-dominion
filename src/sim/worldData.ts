import type { SeedCity, SeedCountry, SeedData, SeedProvince, WorldGraph } from '../types';

// Static world data (geography + seed snapshot). Never mutated by the simulation.
// Loaded once at startup from public/data; injected directly in tests.

interface WorldStatic {
  seed: SeedData;
  graph: WorldGraph;
  countryById: Record<string, SeedCountry>;
  countryByIdx: SeedCountry[];
  provinceById: Record<string, SeedProvince>;
  provinceByIdx: SeedProvince[];
  cities: SeedCity[];
}

let world: WorldStatic | null = null;

export function setWorldData(seed: SeedData, graph: WorldGraph, cities: SeedCity[] = []): WorldStatic {
  if (seed.provinces.length !== graph.land.length || seed.provinces.length !== graph.sea.length) {
    throw new Error('Graph size does not match province count');
  }
  const countryById: Record<string, SeedCountry> = {};
  const countryByIdx: SeedCountry[] = [];
  for (const c of seed.countries) {
    countryById[c.id] = c;
    countryByIdx[c.idx] = c;
  }
  const provinceById: Record<string, SeedProvince> = {};
  const provinceByIdx: SeedProvince[] = [];
  for (const p of seed.provinces) {
    provinceById[p.id] = p;
    provinceByIdx[p.idx] = p;
  }
  world = { seed, graph, countryById, countryByIdx, provinceById, provinceByIdx, cities };
  return world;
}

export function getWorld(): WorldStatic {
  if (!world) throw new Error('World data not loaded');
  return world;
}

export function hasWorld(): boolean {
  return world !== null;
}

export function getCities(): SeedCity[] {
  return world?.cities ?? [];
}

let loadPromise: Promise<void> | null = null;

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to load ${url}: ${res.status}`);
  return (await res.json()) as T;
}

/** Load static data from public/data (browser). Safe to call repeatedly. */
export function loadWorldData(): Promise<void> {
  if (world && world.cities.length > 0) return Promise.resolve();
  if (!loadPromise) {
    loadPromise = (async () => {
      const base = import.meta.env.BASE_URL || './';
      const [seed, graph, cities] = await Promise.all([
        fetchJson<SeedData>(`${base}data/seed.json`),
        fetchJson<WorldGraph>(`${base}data/graph.json`),
        fetchJson<SeedCity[]>(`${base}data/cities.json`),
      ]);
      setWorldData(seed, graph, cities);
    })().catch((err) => {
      loadPromise = null;
      throw err;
    });
  }
  return loadPromise;
}
