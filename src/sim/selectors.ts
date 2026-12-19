import type { Country, GameState, MapMode, Province, Relation, Unit, War } from '../types';
import {
  GOVT_DEFS,
  MAP_MODE_LABELS,
  PERSONALITIES,
  POLITICAL_PALETTE,
  RESOURCE_DEFS,
  TERRAIN_DEFS,
} from './constants';
import { atWar, countryUnits, getRelation, ownedProvinces, warsOf } from './core';
import { warView } from './diplomacy';

export function playerCountry(state: GameState): Country | null {
  return state.countries[state.meta.playerCountryId] ?? null;
}

export function fmtNum(n: number, digits = 1): string {
  if (!Number.isFinite(n)) return '0';
  const abs = Math.abs(n);
  if (abs >= 1e12) return `${(n / 1e12).toFixed(digits)}T`;
  if (abs >= 1e9) return `${(n / 1e9).toFixed(digits)}B`;
  if (abs >= 1e6) return `${(n / 1e6).toFixed(digits)}M`;
  if (abs >= 1e3) return `${(n / 1e3).toFixed(digits)}k`;
  if (abs >= 100) return Math.round(n).toLocaleString();
  return n.toFixed(digits);
}

/** $M internal currency -> human readable. */
export function fmtMoney(m: number, opts: { sign?: boolean } = {}): string {
  const sign = opts.sign && m > 0 ? '+' : '';
  const neg = m < 0 ? '-' : '';
  const abs = Math.abs(m);
  if (abs >= 1_000_000) return `${sign}${neg}$${(abs / 1_000_000).toFixed(2)}T`;
  if (abs >= 1_000) return `${sign}${neg}$${(abs / 1_000).toFixed(abs >= 100_000 ? 0 : 1)}B`;
  return `${sign}${neg}$${abs.toFixed(abs >= 100 ? 0 : 1)}M`;
}

export function fmtPop(n: number): string {
  if (n >= 1e9) return `${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(0)}k`;
  return String(Math.round(n));
}

export function fmtPct(n: number, digits = 1): string {
  return `${n >= 0 ? '' : ''}${n.toFixed(digits)}%`;
}

export function fmtSigned(n: number, digits = 1): string {
  return `${n > 0 ? '+' : ''}${n.toFixed(digits)}`;
}

export function treasuryClass(v: number): 'pos' | 'neg' {
  return v < 0 ? 'neg' : 'pos';
}

export function provinceColorPolitical(p: Province): string {
  const idx = Math.abs(p.idx * 7 + p.ownerId.charCodeAt(0) * 13 + p.ownerId.charCodeAt(1) * 5) % POLITICAL_PALETTE.length;
  return POLITICAL_PALETTE[idx];
}

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHex(r: number, g: number, b: number): string {
  const t = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${t(r)}${t(g)}${t(b)}`;
}

export function lerpColor(a: string, b: string, t: number): string {
  const [r1, g1, b1] = hexToRgb(a);
  const [r2, g2, b2] = hexToRgb(b);
  const k = Math.max(0, Math.min(1, t));
  return rgbToHex(r1 + (r2 - r1) * k, g1 + (g2 - g1) * k, b1 + (b2 - b1) * k);
}

export function scaleColor(stops: string[], t: number): string {
  const k = Math.max(0, Math.min(1, t)) * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(k));
  return lerpColor(stops[i], stops[i + 1], k - i);
}

function logScale(v: number, min: number, max: number): number {
  if (v <= min) return 0;
  return Math.min(1, Math.log10(v / min) / Math.log10(max / min));
}

const DENSITY_MIN = 0.5;
const DENSITY_MAX = 4000;
const GDPPC_MIN = 300;
const GDPPC_MAX = 120000;

/** Colour for a province under the chosen map mode. Relative modes use player relations. */
export function provinceColor(state: GameState, p: Province, mode: MapMode): string {
  const pid = state.meta.playerCountryId;
  switch (mode) {
    case 'political':
      return provinceColorPolitical(p);
    case 'economic': {
      const pc = p.population > 0 ? (p.gdp * 1e6) / p.population : 0;
      const t = logScale(Math.max(pc, 100), GDPPC_MIN, GDPPC_MAX);
      return scaleColor(['#12233b', '#1d4f73', '#2f8f8f', '#d7b25a'], t);
    }
    case 'population': {
      const dens = p.population / Math.max(1, p.areaSqKm);
      const t = logScale(Math.max(dens, 0.2), DENSITY_MIN, DENSITY_MAX);
      return scaleColor(['#101b2b', '#2a3f6b', '#7a4f7f', '#d9685c', '#f0c05a'], t);
    }
    case 'military': {
      let count = 0;
      for (const u of Object.values(state.units)) if (u.locationId === p.id) count++;
      if (count === 0) {
        const c = state.countries[p.ownerId];
        return c ? lerpColor('#1a2638', '#4a3a2a', Math.min(1, c.militaryStrength / 1500)) : '#1a2638';
      }
      const t = Math.min(1, count / 6);
      return scaleColor(['#3b3020', '#a8742c', '#e0a94a', '#f4e0b0'], t);
    }
    case 'resources': {
      let best = RESOURCE_DEFS[0];
      let bestVal = 0;
      for (const r of RESOURCE_DEFS) {
        const v = (p.resources[r.id] ?? 0) * r.basePrice;
        if (v > bestVal) {
          bestVal = v;
          best = r;
        }
      }
      if (bestVal <= 0) return '#182231';
      return best.color;
    }
    case 'diplomatic': {
      if (p.ownerId === pid) return '#2f9e9a';
      const c = state.countries[p.ownerId];
      if (!c?.alive) return '#2a2f38';
      if (atWar(state, pid, c.id)) return '#d4453a';
      const rel = getRelation(state, pid, c.id);
      if (rel.alliance || rel.defense) return '#4f8fdc';
      if (rel.trade || rel.nap) return '#5fae7a';
      return scaleColor(['#c65a4a', '#8a7a5a', '#51657f', '#3f8f8a'], (rel.score + 100) / 200);
    }
    case 'stability':
      return scaleColor(['#c44a3d', '#c98a3f', '#c9b04a', '#5fa86a', '#3f9a8a'], p.stability / 100);
    case 'infrastructure':
      return scaleColor(['#152131', '#22405c', '#2f7285', '#4fb8b0', '#b8f0e6'], p.infrastructure / 100);
    case 'terrain':
      return TERRAIN_DEFS[p.terrain]?.color ?? '#555';
    default:
      return '#334155';
  }
}

export function mapModeLabel(mode: MapMode): { name: string; description: string } {
  return MAP_MODE_LABELS[mode] ?? { name: mode, description: '' };
}

export interface RelationRow {
  country: Country;
  relation: Relation;
  isAlly: boolean;
  atWar: boolean;
}

export function relationRows(state: GameState, countryId: string, filter = ''): RelationRow[] {
  const pid = state.meta.playerCountryId;
  const rows: RelationRow[] = [];
  const q = filter.trim().toLowerCase();
  for (const c of Object.values(state.countries)) {
    if (c.id === pid || !c.alive) continue;
    if (q && !c.name.toLowerCase().includes(q)) continue;
    const relation = getRelation(state, pid, c.id);
    rows.push({ country: c, relation, isAlly: relation.alliance || relation.defense, atWar: atWar(state, pid, c.id) });
  }
  rows.sort((a, b) => {
    if (a.atWar !== b.atWar) return a.atWar ? -1 : 1;
    return b.relation.score - a.relation.score;
  });
  return rows;
}

export interface CountryRank {
  country: Country;
  value: number;
}

export function rankCountries(state: GameState, key: 'gdp' | 'population' | 'militaryStrength'): CountryRank[] {
  return Object.values(state.countries)
    .filter((c) => c.alive)
    .map((c) => ({ country: c, value: c[key] }))
    .sort((a, b) => b.value - a.value);
}

export function warSummary(state: GameState, war: War): string {
  const a = state.countries[war.attackers[0]?.countryId]?.name ?? 'Attackers';
  const d = state.countries[war.defenders[0]?.countryId]?.name ?? 'Defenders';
  return `${a} vs ${d}`;
}

export function playerWars(state: GameState): { war: War; view: number; days: number }[] {
  const pid = state.meta.playerCountryId;
  return Object.values(state.wars)
    .filter((w) => w.status === 'active' && (w.attackers.some((s) => s.countryId === pid) || w.defenders.some((s) => s.countryId === pid)))
    .map((war) => ({ war, view: warView(state, war, pid), days: state.meta.day - war.startedDay }));
}

export function unitsByLocation(state: GameState): Map<string, Unit[]> {
  const map = new Map<string, Unit[]>();
  for (const u of Object.values(state.units)) {
    const arr = map.get(u.locationId);
    if (arr) arr.push(u);
    else map.set(u.locationId, [u]);
  }
  return map;
}

export function countryLabel(c: Country): string {
  return `${c.name}`;
}

export function govtName(c: Country): string {
  return GOVT_DEFS[c.govt]?.name ?? c.govt;
}

export function personalityName(c: Country): string {
  return PERSONALITIES[c.personality]?.name ?? c.personality;
}

export function ownedProvinceList(state: GameState, countryId: string): Province[] {
  return ownedProvinces(state, countryId);
}

export function playerWarCount(state: GameState): number {
  return warsOf(state, state.meta.playerCountryId).filter((w) => w.status === 'active').length;
}

export function militaryCounts(state: GameState, countryId: string): { army: number; air: number; navy: number; total: number; personnel: number } {
  const units = countryUnits(state, countryId);
  let army = 0;
  let air = 0;
  let navy = 0;
  let personnel = 0;
  for (const u of units) {
    if (u.branch === 'army') army++;
    else if (u.branch === 'air') air++;
    else navy++;
    personnel += u.personnel;
  }
  return { army, air, navy, total: units.length, personnel };
}

export function budgetBalancePct(c: Country): number {
  return c.gdp > 0 ? (c.balance / c.gdp) * 100 : 0;
}

export function debtRatioPct(c: Country): number {
  return c.gdp > 0 ? (c.debt / c.gdp) * 100 : 0;
}

export function resourceShortageSummary(c: Country): { res: string; shortage: number }[] {
  const out: { res: string; shortage: number }[] = [];
  for (const def of RESOURCE_DEFS) {
    const rs = c.resources[def.id];
    if (rs && rs.shortage > 0.02) out.push({ res: def.name, shortage: rs.shortage });
  }
  return out.sort((a, b) => b.shortage - a.shortage);
}

export function resourcePriceSummary(state: GameState) {
  return RESOURCE_DEFS.map((def) => ({
    def,
    state: state.market[def.id],
  }));
}
