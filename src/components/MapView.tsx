import { useEffect, useMemo, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { Crosshair, RotateCcw, Search } from 'lucide-react';
import { useApp } from '../store';
import type { GameState, MapMode, Province, SeedData, SeedProvince } from '../types';
import { MAP_MODE_LABELS, RESOURCE_DEFS } from '../sim/constants';
import { getCities, getWorld } from '../sim/worldData';
import {
  fmtMoney,
  fmtPop,
  mapModeLabel,
  provinceColor,
  provinceColorPolitical,
} from '../sim/selectors';
import { getRelation, atWar } from '../sim/core';
import { clamp } from '../sim/rng';

const MODES: MapMode[] = ['political', 'economic', 'population', 'military', 'resources', 'diplomatic', 'stability', 'infrastructure', 'terrain'];

interface GeoFeature {
  type: 'Feature';
  id: number;
  properties: Record<string, unknown>;
  geometry: { type: string; coordinates: unknown };
}
interface GeoCollection {
  type: 'FeatureCollection';
  features: GeoFeature[];
}

let geometryCache: { features: GeoFeature[]; byId: Record<string, GeoFeature>; byIdx: Record<number, GeoFeature>; countryByIndex: Record<number, string> } | null = null;

async function loadProvinceGeometry(): Promise<NonNullable<typeof geometryCache>> {
  if (geometryCache) return geometryCache;
  const base = import.meta.env.BASE_URL || './';
  const res = await fetch(`${base}data/provinces_low.geojson`);
  if (!res.ok) throw new Error(`Failed to load province geometry: ${res.status}`);
  const data = (await res.json()) as GeoCollection;
  const byId: Record<string, GeoFeature> = {};
  const byIdx: Record<number, GeoFeature> = {};
  const countryByIndex: Record<number, string> = {};
  for (const f of data.features) {
    byId[String(f.properties.id)] = f;
    byIdx[f.id] = f;
    countryByIndex[f.id] = String(f.properties.countryId);
  }
  geometryCache = { features: data.features, byId, byIdx, countryByIndex };
  return geometryCache;
}

function emptyLine(): GeoCollection {
  return { type: 'FeatureCollection', features: [] };
}

function findProvinceSeed(id: string): SeedProvince | undefined {
  return getWorld().provinceById[id];
}

function fillForProvince(
  state: GameState | null,
  seedCountryByProv: Record<string, string>,
  provId: string,
  mode: MapMode,
  pickerMode: boolean,
  pickedCountryId: string | null,
): string {
  if (pickerMode) {
    const cid = state?.provinces[provId]?.ownerId ?? seedCountryByProv[provId] ?? '';
    if (pickedCountryId && cid === pickedCountryId) return '#f0bd5e';
    return provinceColorPolitical({ idx: 0, ownerId: cid } as Province);
  }
  const p = state?.provinces[provId];
  if (!p || !state) return '#182231';
  if (pickedCountryId && p.ownerId === pickedCountryId) return '#f0bd5e';
  return provinceColor(state, p, mode);
}

function buildProvinceData(
  geo: NonNullable<typeof geometryCache>,
  state: GameState | null,
  seed: SeedData,
  mode: MapMode,
  picker: boolean,
  pickedId: string | null,
  seedCountryByProv: Record<string, string>,
): GeoCollection {
  void seed;
  const features: GeoFeature[] = new Array(geo.features.length);
  for (let i = 0; i < geo.features.length; i++) {
    const f = geo.features[i];
    const provId = String(f.properties.id);
    const ownerId = state?.provinces[provId]?.ownerId ?? seedCountryByProv[provId] ?? String(f.properties.countryId);
    features[i] = {
      type: 'Feature',
      id: f.id,
      geometry: f.geometry,
      properties: {
        idx: f.id,
        id: provId,
        countryId: ownerId,
        fill: fillForProvince(state, seedCountryByProv, provId, mode, picker, pickedId),
      },
    };
  }
  return { type: 'FeatureCollection', features };
}

function buildSelectedData(geo: NonNullable<typeof geometryCache>, state: GameState | null, selectedProvinceId: string | null, selectedCountryId: string | null): GeoCollection {
  const out: GeoFeature[] = [];
  if (selectedProvinceId) {
    const f = geo.byId[selectedProvinceId];
    if (f) out.push({ type: 'Feature', id: f.id, geometry: f.geometry, properties: {} });
  } else if (selectedCountryId && state) {
    for (const pid of state.provinceOrder) {
      if (state.provinces[pid]?.ownerId !== selectedCountryId) continue;
      const f = geo.byId[pid];
      if (f) out.push({ type: 'Feature', id: f.id, geometry: f.geometry, properties: {} });
      if (out.length > 600) break;
    }
  }
  return { type: 'FeatureCollection', features: out };
}

function buildUnitsData(state: GameState | null): GeoCollection {
  if (!state) return { type: 'FeatureCollection', features: [] };
  const playerId = state.meta.playerCountryId;
  interface Agg {
    count: number;
    countries: Set<string>;
    lat: number;
    lon: number;
  }
  const byProv = new Map<string, Agg>();
  for (const u of Object.values(state.units)) {
    const p = state.provinces[u.locationId];
    if (!p) continue;
    let a = byProv.get(u.locationId);
    if (!a) {
      a = { count: 0, countries: new Set(), lat: p.lat, lon: p.lon };
      byProv.set(u.locationId, a);
    }
    a.count += 1;
    a.countries.add(u.countryId);
  }
  const features: GeoFeature[] = [];
  for (const [pid, a] of byProv) {
    const p = state.provinces[pid];
    if (!p) continue;
    let color = '#c9d3e0';
    let ring = '#0b1320';
    if (a.countries.has(playerId)) {
      color = '#4fb8b0';
      ring = '#d9fffb';
    } else if ([...a.countries].some((cid) => atWar(state, playerId, cid))) {
      color = '#ff6b5e';
      ring = '#ffe3df';
    }
    features.push({
      type: 'Feature',
      id: p.idx,
      properties: { id: pid, count: a.count, color, ring },
      geometry: { type: 'Point', coordinates: [p.lon, p.lat] },
    });
  }
  return { type: 'FeatureCollection', features };
}

function buildBattlesData(state: GameState | null): GeoCollection {
  if (!state) return { type: 'FeatureCollection', features: [] };
  const features: GeoFeature[] = [];
  let i = 0;
  for (const b of Object.values(state.battles)) {
    const p = state.provinces[b.provinceId];
    if (!p) continue;
    features.push({
      type: 'Feature',
      id: i++,
      properties: { id: b.id },
      geometry: { type: 'Point', coordinates: [p.lon, p.lat] },
    });
  }
  return { type: 'FeatureCollection', features };
}

function legendFor(mode: MapMode): { gradient?: string[]; labels?: [string, string]; swatches?: { color: string; label: string }[]; note: string } {
  switch (mode) {
    case 'political':
      return { swatches: [{ color: '#f0bd5e', label: 'Selected country' }], note: 'Colours show sovereign ownership; borders follow province lines.' };
    case 'economic':
      return { gradient: ['#12233b', '#1d4f73', '#2f8f8f', '#d7b25a'], labels: ['<$300', '>$120k'], note: 'GDP per capita (log scale).' };
    case 'population':
      return { gradient: ['#101b2b', '#2a3f6b', '#7a4f7f', '#d9685c', '#f0c05a'], labels: ['Sparse', 'Dense'], note: 'Population density per km².' };
    case 'military':
      return { gradient: ['#1a2638', '#4a3a2a', '#a8742c', '#f4e0b0'], labels: ['Few', 'Massed forces'], note: 'Troop presence; gold markers are formations.' };
    case 'resources':
      return { swatches: RESOURCE_DEFS.map((r) => ({ color: r.color, label: r.name })), note: 'Dominant resource endowment by value.' };
    case 'diplomatic':
      return {
        swatches: [
          { color: '#2f9e9a', label: 'You' },
          { color: '#4f8fdc', label: 'Allies' },
          { color: '#5fae7a', label: 'Treaty partners' },
          { color: '#d4453a', label: 'At war' },
        ],
        note: 'Relations relative to your government.',
      };
    case 'stability':
      return { gradient: ['#c44a3d', '#c98a3f', '#c9b04a', '#5fa86a', '#3f9a8a'], labels: ['Unstable', 'Stable'], note: 'Provincial stability index.' };
    case 'infrastructure':
      return { gradient: ['#152131', '#22405c', '#2f7285', '#4fb8b0', '#b8f0e6'], labels: ['Poor', 'Developed'], note: 'Roads, rail, power and buildings.' };
    case 'terrain':
      return {
        swatches: [
          { color: '#6f8f5a', label: 'Plains' },
          { color: '#8a7a4f', label: 'Hills' },
          { color: '#8b8f99', label: 'Mountains' },
          { color: '#3f6b4a', label: 'Forest' },
          { color: '#2f6b3f', label: 'Jungle' },
          { color: '#b39a63', label: 'Desert' },
          { color: '#7e94a3', label: 'Tundra' },
          { color: '#9a8f86', label: 'Urban' },
        ],
        note: 'Model-derived terrain classification.',
      };
    default:
      return { note: '' };
  }
}

export interface MapFocus {
  lon: number;
  lat: number;
  zoom?: number;
  nonce: number;
}

interface MapViewProps {
  variant: 'game' | 'picker';
  pickedCountryId?: string | null;
  onPickCountry?: (id: string) => void;
  focus?: MapFocus | null;
  onProvinceClick?: (id: string) => void;
  onResetSignal?: number;
}

export default function MapView({ variant, pickedCountryId = null, onPickCountry, focus, onProvinceClick, onResetSignal }: MapViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const geoRef = useRef<NonNullable<typeof geometryCache> | null>(null);
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [hover, setHover] = useState<{ x: number; y: number; provId: string } | null>(null);
  const [zoomLevel, setZoomLevel] = useState(1.2);
  const [searchQ, setSearchQ] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);

  const game = useApp((s) => s.game);
  const mapMode = useApp((s) => s.mapMode);
  const selectedProvinceId = useApp((s) => s.selectedProvinceId);
  const selectedCountryId = useApp((s) => s.selectedCountryId);
  const selectProvince = useApp((s) => s.selectProvince);
  const setMapMode = useApp((s) => s.setMapMode);
  const showLabels = useApp((s) => s.settings.showMapLabels);

  const state = variant === 'game' ? game : null;
  const picker = variant === 'picker';

  // Static seed-country lookup for provinces (used before game state exists / picker)
  const seedCtx = useMemo(() => {
    if (!getWorldSafe()) return null;
    const world = getWorld();
    const byProv: Record<string, string> = {};
    for (const p of world.seed.provinces) byProv[p.id] = p.countryId;
    return { seed: world.seed, countryByProv: byProv };
  }, []);

  // Latest render inputs for async map updates
  const latestRef = useRef({ state, mapMode, selectedProvinceId, selectedCountryId, pickedCountryId, picker, seedCtx });
  latestRef.current = { state, mapMode, selectedProvinceId, selectedCountryId, pickedCountryId, picker, seedCtx };

  const pushDynamicLayers = () => {
    const map = mapRef.current;
    const geo = geoRef.current;
    if (!map || !geo || !map.isStyleLoaded()) return;
    const cur = latestRef.current;
    if (!cur.seedCtx) return;
    const provSource = map.getSource('provinces') as maplibregl.GeoJSONSource | undefined;
    if (provSource) {
      const data = buildProvinceData(geo, cur.state, cur.seedCtx.seed, cur.mapMode, cur.picker, cur.pickedCountryId, cur.seedCtx.countryByProv);
      provSource.setData(data as never);
    }
    const selSource = map.getSource('selected') as maplibregl.GeoJSONSource | undefined;
    if (selSource) {
      selSource.setData(buildSelectedData(geo, cur.state, cur.selectedProvinceId, cur.selectedCountryId) as never);
    }
    const unitSource = map.getSource('units') as maplibregl.GeoJSONSource | undefined;
    if (unitSource) unitSource.setData(buildUnitsData(cur.state) as never);
    const battleSource = map.getSource('battles') as maplibregl.GeoJSONSource | undefined;
    if (battleSource) battleSource.setData(buildBattlesData(cur.state) as never);
  };

  const lastPushRef = useRef(0);
  const pendingTimer = useRef<number | null>(null);
  const lastPoliticalSig = useRef('');

  const schedulePush = (force = false) => {
    const cur = latestRef.current;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const minGap = force ? 0 : 280;
    if (now - lastPushRef.current >= minGap) {
      lastPushRef.current = now;
      pushDynamicLayers();
    } else if (pendingTimer.current === null) {
      pendingTimer.current = window.setTimeout(() => {
        pendingTimer.current = null;
        lastPushRef.current = typeof performance !== 'undefined' ? performance.now() : Date.now();
        pushDynamicLayers();
      }, minGap - (now - lastPushRef.current));
    }
    void cur;
  };

  // Create map once geometry is loaded
  useEffect(() => {
    let cancelled = false;
    const container = containerRef.current;
    if (!container) return;

    loadProvinceGeometry()
      .then((geo) => {
        if (cancelled || !containerRef.current) return;
        if (!getWorldSafe()) return;
        geoRef.current = geo;
        const world = getWorld();
        const byProv: Record<string, string> = {};
        for (const p of world.seed.provinces) byProv[p.id] = p.countryId;
        const seedCtxLocal = { seed: world.seed, countryByProv: byProv };

        const map = new maplibregl.Map({
          container,
          style: {
            version: 8,
            name: 'World Dominion',
            sources: {},
            layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#07101c' } }],
          },
          center: [12, 22],
          zoom: 1.15,
          minZoom: 0.8,
          maxZoom: 9,
          attributionControl: false,
          renderWorldCopies: true,
          dragRotate: false,
          pitchWithRotate: false,
          touchPitch: false,
          doubleClickZoom: true,
        });
        mapRef.current = map;
        map.touchZoomRotate.disableRotation();
        map.keyboard.disableRotation();

        map.on('load', () => {
          if (cancelled) return;
          const cur = latestRef.current;
          const initData = buildProvinceData(geo, cur.state, seedCtxLocal.seed, cur.mapMode, cur.picker, cur.pickedCountryId, seedCtxLocal.countryByProv);

          map.addSource('provinces', { type: 'geojson', data: initData as never, promoteId: 'id' });
          map.addSource('selected', { type: 'geojson', data: emptyLine() as never });
          map.addSource('units', { type: 'geojson', data: buildUnitsData(cur.state) as never });
          map.addSource('battles', { type: 'geojson', data: buildBattlesData(cur.state) as never });

          map.addLayer({
            id: 'provinces-fill',
            type: 'fill',
            source: 'provinces',
            paint: {
              'fill-color': ['get', 'fill'],
              'fill-opacity': ['case', ['boolean', ['feature-state', 'hover'], false], 1, 0.86],
            },
          });
          map.addLayer({
            id: 'provinces-line',
            type: 'line',
            source: 'provinces',
            paint: { 'line-color': 'rgba(5, 10, 18, 0.62)', 'line-width': 0.45 },
          });
          map.addLayer({
            id: 'selected-line',
            type: 'line',
            source: 'selected',
            paint: { 'line-color': '#f6d58a', 'line-width': 2.2, 'line-opacity': 0.95 },
          });
          map.addLayer({
            id: 'units-circle',
            type: 'circle',
            source: 'units',
            paint: {
              'circle-radius': ['interpolate', ['linear'], ['get', 'count'], 1, 5.5, 6, 10],
              'circle-color': ['get', 'color'],
              'circle-stroke-color': ['get', 'ring'],
              'circle-stroke-width': 1.6,
              'circle-opacity': 0.95,
              'circle-pitch-alignment': 'map',
            },
          });
          map.addLayer({
            id: 'battles-ring',
            type: 'circle',
            source: 'battles',
            paint: {
              'circle-radius': 12,
              'circle-color': 'rgba(0,0,0,0)',
              'circle-stroke-color': '#ff5d4d',
              'circle-stroke-width': 2.6,
              'circle-opacity': 0.9,
            },
          });

          // Hover feature state
          let hoveredIdx: number | null = null;
          map.on('mousemove', 'provinces-fill', (e) => {
            const f = e.features?.[0];
            if (!f) return;
            if (hoveredIdx !== null) map.setFeatureState({ source: 'provinces', id: hoveredIdx }, { hover: false });
            hoveredIdx = Number(f.id);
            map.setFeatureState({ source: 'provinces', id: hoveredIdx }, { hover: true });
            map.getCanvas().style.cursor = 'pointer';
            const pid = String(f.properties?.id ?? '');
            setHover({ x: e.point.x, y: e.point.y, provId: pid });
          });
          map.on('mouseleave', 'provinces-fill', () => {
            if (hoveredIdx !== null) map.setFeatureState({ source: 'provinces', id: hoveredIdx }, { hover: false });
            hoveredIdx = null;
            map.getCanvas().style.cursor = '';
            setHover(null);
          });
          map.on('click', 'provinces-fill', (e) => {
            const f = e.features?.[0];
            if (!f) return;
            const pid = String(f.properties?.id ?? '');
            const cur2 = latestRef.current;
            if (cur2.picker) {
              const cid = cur2.state?.provinces[pid]?.ownerId ?? cur2.seedCtx?.countryByProv[pid] ?? String(f.properties?.countryId ?? '');
              if (cid) onPickCountry?.(cid);
            } else {
              if (onProvinceClick) onProvinceClick(pid);
              else selectProvince(pid);
            }
          });
          map.on('click', (e) => {
            if (e.defaultPrevented) return;
            const feats = map.queryRenderedFeatures(e.point, { layers: ['provinces-fill'] });
            if (feats.length === 0) {
              if (latestRef.current.picker) {
                // keep selection
              } else if (!onProvinceClick) {
                setHover(null);
              }
            }
          });
          map.on('zoom', () => {
            setZoomLevel(map.getZoom());
          });
          map.on('styledata', () => {
            // no-op; kept for future style hot reload
          });

          geoRef.current = geo;
          schedulePush(true);
          setReady(true);
          setLoadError(null);
        });

        map.on('error', (e) => {
          // Ignore benign tile/glyph errors; surface fatal style issues only.
          console.warn('Map warning:', e.error);
        });

        return () => {};
      })
      .catch((err: unknown) => {
        if (!cancelled) setLoadError(err instanceof Error ? err.message : String(err));
      });

    return () => {
      cancelled = true;
      if (pendingTimer.current !== null) window.clearTimeout(pendingTimer.current);
      pendingTimer.current = null;
      mapRef.current?.remove();
      mapRef.current = null;
      setReady(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Push dynamic data whenever state/selection/mode changes
  useEffect(() => {
    if (!ready) return;
    const cur = latestRef.current;
    if (!cur.picker) {
      const s = latestRef.current.state;
      const sig = `${mapMode}|${selectedProvinceId ?? ''}|${selectedCountryId ?? ''}|${s?.meta.day ?? 0}|${s?.meta.playerCountryId ?? ''}`;
      const structural = `${mapMode}|${selectedProvinceId ?? ''}|${selectedCountryId ?? ''}`;
      if (mapMode === 'political' || mapMode === 'terrain') {
        // Mostly static geometry colouring: only ownership/selection changes matter
        let ownerSig = structural;
        if (s && mapMode === 'political') {
          let h = 0;
          for (let i = 0; i < s.provinceOrder.length; i += 7) {
            const p = s.provinces[s.provinceOrder[i]];
            h = (h * 31 + p.ownerId.charCodeAt(0) * 17 + p.ownerId.charCodeAt(2)) | 0;
          }
          ownerSig += `|${h}`;
          if (ownerSig === lastPoliticalSig.current) return;
          lastPoliticalSig.current = ownerSig;
        }
      }
      void sig;
    }
    schedulePush(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, state, mapMode, selectedProvinceId, selectedCountryId, pickedCountryId, picker]);

  // Picker: picked changes
  useEffect(() => {
    if (ready && picker) schedulePush(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, pickedCountryId, picker]);

  // Focus imperative camera moves
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready || !focus) return;
    map.flyTo({ center: [focus.lon, focus.lat], zoom: focus.zoom ?? 3.1, duration: 900, essential: true });
  }, [focus, ready]);

  // Reset camera signal
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready || onResetSignal === undefined) return;
    map.fitBounds(
      [
        [-175, -55],
        [180, 76],
      ],
      { padding: 20, duration: 700 },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onResetSignal]);

  // Auto-focus player's capital on a new game / load
  const gameIdentity = variant === 'game' && game ? `${game.meta.createdAt}|${game.meta.playerCountryId}|${game.meta.day < 3 ? 'start' : 'later'}` : '';
  const autoFocusedRef = useRef('');
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready || variant !== 'game' || !game) return;
    if (autoFocusedRef.current === gameIdentity) return;
    autoFocusedRef.current = gameIdentity;
    const c = game.countries[game.meta.playerCountryId];
    if (c) {
      map.flyTo({ center: [c.capitalLon, c.capitalLat], zoom: 2.4, duration: 1100, essential: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, gameIdentity, variant]);

  const resetCamera = () => {
    const map = mapRef.current;
    if (!map) return;
    map.fitBounds(
      [
        [-175, -55],
        [180, 76],
      ],
      { padding: 20, duration: 700 },
    );
  };

  // Major city DOM markers
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    if (!getWorldSafe()) return;
    const cities = getCities();
    const world = getWorld();
    const majors = new Set<string>();
    const countriesByGdp = [...world.seed.countries].sort((a, b) => b.gdp - a.gdp);
    for (const c of countriesByGdp.slice(0, 26)) majors.add(c.id);
    const picked = cities
      .filter((c) => (c.cap === 1 && (majors.has(c.countryId) || c.pop > 2_000_000)) || c.pop >= 6_000_000)
      .sort((a, b) => b.pop - a.pop)
      .slice(0, 90);
    const markers: maplibregl.Marker[] = [];
    const els: { el: HTMLElement; label: HTMLElement }[] = [];
    for (const c of picked) {
      const el = document.createElement('div');
      el.className = 'city-marker';
      const dot = document.createElement('span');
      dot.className = 'city-marker-dot';
      const label = document.createElement('span');
      label.className = 'city-marker-label';
      label.textContent = c.name;
      el.appendChild(dot);
      el.appendChild(label);
      el.style.pointerEvents = 'none';
      const marker = new maplibregl.Marker({ element: el, anchor: 'center' }).setLngLat([c.lon, c.lat]).addTo(map);
      markers.push(marker);
      els.push({ el, label });
    }
    const cityRankTier = (name: string, list: typeof picked) => {
      const idx = list.findIndex((c) => c.name === name);
      return idx < 0 ? 0 : idx / Math.max(1, list.length);
    };
    const showedCity = (tier: number, z: number, show: boolean) => {
      if (!show) return false;
      if (tier < 0.32) return z >= 1.7;
      if (tier < 0.68) return z >= 2.8;
      return z >= 3.8;
    };
    const updateVisibility = () => {
      const z = map.getZoom();
      const show = showLabels && z >= 1.7;
      for (const { el, label } of els) {
        el.style.display = showedCity(cityRankTier(label.textContent ?? '', picked), z, show) ? 'flex' : 'none';
      }
    };
    updateVisibility();
    map.on('zoom', updateVisibility);
    return () => {
      map.off('zoom', updateVisibility);
      for (const m of markers) m.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, showLabels]);

  // Search countries (both variants)
  const searchResults = useMemo(() => {
    const q = searchQ.trim().toLowerCase();
    if (!q || !seedCtx) return [];
    return seedCtx.seed.countries
      .filter((c) => c.name.toLowerCase().includes(q) || c.iso3.toLowerCase() === q)
      .sort((a, b) => b.pop - a.pop)
      .slice(0, 8);
  }, [searchQ, seedCtx]);

  const chooseSearch = (countryId: string) => {
    const map = mapRef.current;
    const c = (state?.countries[countryId] ?? null) as { capitalLon: number; capitalLat: number } | null;
    const seedC = seedCtx?.seed.countries.find((x) => x.id === countryId);
    const lon = c?.capitalLon ?? seedC?.capitalLon ?? 0;
    const lat = c?.capitalLat ?? seedC?.capitalLat ?? 0;
    if (map) map.flyTo({ center: [lon, lat], zoom: 3.2, duration: 900 });
    if (picker) {
      onPickCountry?.(countryId);
    } else {
      const st = latestRef.current.state;
      if (st && onProvinceClick) {
        onProvinceClick(st.countries[countryId]?.capitalProvinceId ?? '');
      } else {
        selectProvince(st?.countries[countryId]?.capitalProvinceId ?? null);
        if (!st?.countries[countryId]?.capitalProvinceId) useApp.getState().selectCountry(countryId);
      }
    }
    setSearchQ('');
    setSearchOpen(false);
  };

  const hoverInfo = useMemo(() => {
    if (!hover) return null;
    const cur = latestRef.current;
    const p = cur.state?.provinces[hover.provId] ?? null;
    const seedP = findProvinceSeed(hover.provId);
    const ownerId = p?.ownerId ?? seedP?.countryId ?? '';
    const countryName = cur.state?.countries[ownerId]?.name ?? seedCtx?.seed.countries.find((c) => c.id === ownerId)?.name ?? ownerId;
    const name = p?.name ?? seedP?.name ?? hover.provId;
    let sub = countryName;
    if (p && cur.state) {
      const playerId = cur.state.meta.playerCountryId;
      if (cur.picker) {
        sub = `${countryName} · pop ${fmtPop(p.population)} · GDP ${fmtMoney(p.gdp)}`;
      } else if (ownerId === playerId) {
        sub = `${countryName} · pop ${fmtPop(p.population)} · GDP ${fmtMoney(p.gdp)}`;
      } else {
        const rel = getRelation(cur.state, playerId, ownerId);
        const war = atWar(cur.state, playerId, ownerId);
        sub = `${countryName} · ${war ? 'AT WAR' : rel.alliance ? 'Allied' : rel.defense ? 'Defense pact' : rel.trade ? 'Trade partner' : `relations ${Math.round(rel.score)}`}`;
      }
    } else if (seedP) {
      sub = `${countryName} · pop ${fmtPop(popOrSeed(seedP.countryId))}`;
    }
    return { name, sub, x: hover.x, y: hover.y };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hover, state, picker, seedCtx]);

  const popOrSeed = (countryId: string) => seedCtx?.seed.countries.find((c) => c.id === countryId)?.pop ?? 0;

  const legend = legendFor(picker ? 'political' : mapMode);
  const activeMode = picker ? 'political' : mapMode;

  return (
    <div className="map-wrap">
      <div ref={containerRef} className="map-canvas" />

      {loadError && (
        <div className="map-error">
          <strong>Map failed to load.</strong>
          <span>{loadError}</span>
        </div>
      )}

      {/* Search */}
      <div className="map-search">
        <Search size={14} className="map-search-icon" />
        <input
          value={searchQ}
          onChange={(e) => {
            setSearchQ(e.target.value);
            setSearchOpen(true);
          }}
          onFocus={() => setSearchOpen(true)}
          onBlur={() => window.setTimeout(() => setSearchOpen(false), 150)}
          placeholder={picker ? 'Search country to play…' : 'Jump to country…'}
          aria-label="Search countries"
        />
        {searchOpen && searchResults.length > 0 && (
          <div className="map-search-results">
            {searchResults.map((c) => (
              <button key={c.id} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => chooseSearch(c.id)}>
                <img src={`${flagBase()}${c.iso3.toLowerCase()}.svg`} alt="" onError={(e) => ((e.target as HTMLImageElement).style.visibility = 'hidden')} />
                <span>{c.name}</span>
                <em>{fmtPop(c.pop)}</em>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Map mode chips (game) */}
      {!picker && (
        <div className="map-modes" role="group" aria-label="Map modes">
          {MODES.map((m) => (
            <button key={m} type="button" className={mapMode === m ? 'active' : ''} onClick={() => setMapMode(m)} title={MAP_MODE_LABELS[m]?.description}>
              {MAP_MODE_LABELS[m]?.name ?? m}
            </button>
          ))}
        </div>
      )}

      {/* Camera controls */}
      <div className="map-cam">
        <button type="button" onClick={resetCamera} title="Reset camera">
          <RotateCcw size={15} />
          <span>Reset</span>
        </button>
        {!picker && (
          <button
            type="button"
            title="Centre on your capital"
            onClick={() => {
              const map = mapRef.current;
              const st = latestRef.current.state;
              const c = st?.countries[st.meta.playerCountryId];
              if (map && c) map.flyTo({ center: [c.capitalLon, c.capitalLat], zoom: 2.6, duration: 900 });
            }}
          >
            <Crosshair size={15} />
            <span>Capital</span>
          </button>
        )}
      </div>

      {/* Mode caption + legend */}
      <div className="map-legend">
        <div className="map-legend-title">
          {mapModeLabel(activeMode).name} <span>{mapModeLabel(activeMode).description}</span>
        </div>
        {legend.gradient && (
          <div className="map-legend-grad">
            <span>{legend.labels?.[0]}</span>
            <i style={{ background: `linear-gradient(90deg, ${legend.gradient.join(', ')})` }} />
            <span>{legend.labels?.[1]}</span>
          </div>
        )}
        {legend.swatches && (
          <div className="map-legend-swatches">
            {legend.swatches.map((s) => (
              <span key={s.label}>
                <i style={{ background: s.color }} />
                {s.label}
              </span>
            ))}
          </div>
        )}
        <p>{legend.note}</p>
      </div>

      {hoverInfo && (
        <div className="map-tooltip" style={{ left: clamp(hoverInfo.x + 16, 8, 9999), top: clamp(hoverInfo.y - 10, 8, 9999) }}>
          <strong>{hoverInfo.name}</strong>
          <span>{hoverInfo.sub}</span>
        </div>
      )}

      <div className="map-zoom-ind">{zoomLevel.toFixed(1)}×</div>
    </div>
  );
}

function getWorldSafe(): boolean {
  try {
    return !!getWorld();
  } catch {
    return false;
  }
}

function flagBase(): string {
  return `${import.meta.env.BASE_URL || './'}flags/`;
}

// Helper exported for other components
export { flagBase };
