import type { ActionResult, BuildingType, Country, GameState, Province } from '../types';
import { BUILDING_DEFS, RESOURCE_BY_ID } from './constants';
import { getTechBonuses, notifyPlayer } from './core';
import { recomputeCountryTotals } from './military';
import { clamp, noise } from './rng';

export function buildingCount(state: GameState, countryId: string, building: BuildingType): number {
  let n = 0;
  for (const id of state.provinceOrder) {
    const p = state.provinces[id];
    if (p.ownerId === countryId) n += p.buildings[building] ?? 0;
  }
  return n;
}

export function portCount(state: GameState, countryId: string): number {
  return buildingCount(state, countryId, 'port');
}

/** Trade efficiency bonus from ports (used by economy.ts). */
export function portTradeBonus(state: GameState, countryId: string): number {
  return Math.min(0.05, portCount(state, countryId) * 0.01);
}

/** Construction capacity in "work units per day". */
export function constructionCapacity(state: GameState, countryId: string, byOwner?: Map<string, Province[]>): number {
  const c = state.countries[countryId];
  if (!c) return 0;
  let civilian = 0;
  let provs: Province[] | null = null;
  if (byOwner) provs = byOwner.get(countryId) ?? [];
  if (provs) {
    for (const p of provs) civilian += p.buildings.civilianFactory ?? 0;
  } else {
    for (const id of state.provinceOrder) {
      const p = state.provinces[id];
      if (p.ownerId === countryId) civilian += p.buildings.civilianFactory ?? 0;
    }
  }
  const tb = getTechBonuses(c);
  const infraEff = clamp(0.62 + 0.36 * (c.spending.infrastructure / 2.6), 0.45, 1.55);
  const stabilityF = 0.65 + 0.35 * (clamp(c.stability, 0, 100) / 100);
  const capacity = (0.85 + civilian * 0.28) * (1 + (tb.construction ?? 0)) * infraEff * stabilityF;
  return clamp(capacity, 0.25, 12);
}

export function activeConstructionCount(state: GameState, countryId: string): number {
  let n = 0;
  for (const o of Object.values(state.construction)) if (o.countryId === countryId) n++;
  return n;
}

export function canStartConstruction(state: GameState, countryId: string, provinceId: string, building: BuildingType): ActionResult {
  const c = state.countries[countryId];
  if (!c?.alive) return { ok: false, message: 'Country is not active.' };
  const prov = state.provinces[provinceId];
  if (!prov) return { ok: false, message: 'Province not found.' };
  if (prov.ownerId !== countryId) return { ok: false, message: 'You can only build in provinces you own.' };
  const def = BUILDING_DEFS[building];
  if (!def) return { ok: false, message: 'Unknown building type.' };
  const existing = prov.buildings[building] ?? 0;
  const queued = Object.values(state.construction).filter(
    (o) => o.provinceId === provinceId && o.building === building && o.countryId === countryId,
  ).length;
  if (existing + queued >= def.max) {
    return { ok: false, message: `${def.name} limit reached in ${prov.name} (max ${def.max}).` };
  }
  if (c.treasury < def.cost) return { ok: false, message: `Treasury too small: ${def.name} costs ${def.cost} $M.` };
  for (const [res, amount] of Object.entries(def.needs) as [keyof typeof def.needs, number][]) {
    const have = c.resources[res].stockpile;
    if (have + 1e-6 < amount) {
      return { ok: false, message: `Not enough ${RESOURCE_BY_ID[res].name} stockpile (need ${amount} ${RESOURCE_BY_ID[res].unit}, have ${have.toFixed(1)}).` };
    }
  }
  return { ok: true, message: 'Ready' };
}

export function startConstruction(state: GameState, countryId: string, provinceId: string, building: BuildingType): ActionResult {
  const chk = canStartConstruction(state, countryId, provinceId, building);
  if (!chk.ok) return chk;
  const c = state.countries[countryId];
  const prov = state.provinces[provinceId];
  const def = BUILDING_DEFS[building];
  c.treasury -= def.cost;
  for (const [res, amount] of Object.entries(def.needs) as [keyof typeof def.needs, number][]) {
    c.resources[res].stockpile = Math.max(0, c.resources[res].stockpile - amount);
  }
  const id = `cst-${countryId}-${state.meta.day}-${Math.floor(noise('cst', provinceId, building, state.meta.day, Object.keys(state.construction).length) * 1e9).toString(36)}`;
  state.construction[id] = {
    id,
    countryId,
    provinceId,
    building,
    workRemaining: def.work,
    workTotal: def.work,
    cost: def.cost,
    queuedDay: state.meta.day,
  };
  return { ok: true, message: `Construction started: ${def.name} in ${prov.name} (${def.cost} $M).` };
}

export function cancelConstruction(state: GameState, countryId: string, orderId: string): ActionResult {
  const order = state.construction[orderId];
  if (!order || order.countryId !== countryId) return { ok: false, message: 'Construction order not found.' };
  const def = BUILDING_DEFS[order.building];
  const c = state.countries[countryId];
  const progress = clamp(1 - order.workRemaining / Math.max(1, order.workTotal), 0, 1);
  const refund = Math.round(order.cost * 0.5 * (1 - progress) * 10) / 10;
  if (c) c.treasury += refund;
  delete state.construction[orderId];
  return { ok: true, message: `Cancelled ${def.name}. Refunded ${refund.toFixed(1)} $M of unspent funds.` };
}

function completeBuilding(state: GameState, order: { countryId: string; provinceId: string; building: BuildingType }, touched: Set<string>): void {
  const c = state.countries[order.countryId];
  const prov = state.provinces[order.provinceId];
  const def = BUILDING_DEFS[order.building];
  if (!c?.alive || !prov || prov.ownerId !== c.id) return;
  prov.buildings[order.building] = (prov.buildings[order.building] ?? 0) + 1;

  switch (order.building) {
    case 'railway':
      prov.infrastructure = clamp(prov.infrastructure + 6, 0, 100);
      break;
    case 'road':
      prov.infrastructure = clamp(prov.infrastructure + 4, 0, 100);
      break;
    case 'civilianFactory':
      prov.gdp = Math.max(0.001, prov.gdp * 1.02);
      break;
    case 'airport':
      prov.gdp = Math.max(0.001, prov.gdp * 1.015);
      break;
    default:
      break;
  }
  touched.add(c.id);
  if (c.id === state.meta.playerCountryId) {
    notifyPlayer(state, 'economy', 'good', `Construction complete: ${def.name} in ${prov.name}. ${def.effect}.`, { provinceId: prov.id });
  }
}

/** Daily construction progress, shared across each country's active projects. */
export function runDailyConstruction(state: GameState, byOwner: Map<string, Province[]>): void {
  const touched = new Set<string>();
  // Group orders by country
  const byCountry = new Map<string, typeof state.construction[string][]>();
  for (const o of Object.values(state.construction)) {
    const c = state.countries[o.countryId];
    if (!c?.alive) {
      delete state.construction[o.id];
      continue;
    }
    const arr = byCountry.get(o.countryId);
    if (arr) arr.push(o);
    else byCountry.set(o.countryId, [o]);
  }
  for (const [countryId, orders] of byCountry) {
    const c = state.countries[countryId];
    // A country can effectively run 3 projects in parallel without losing efficiency; beyond that capacity is split.
    const capacity = constructionCapacity(state, countryId, byOwner);
    const share = capacity / Math.max(1, Math.ceil(orders.length / 2));
    for (const o of orders) {
      if (!state.construction[o.id]) continue;
      o.workRemaining -= share;
      if (o.workRemaining <= 0) {
        delete state.construction[o.id];
        completeBuilding(state, o, touched);
      }
    }
    void c;
  }
  if (touched.size > 0) recomputeCountryTotals(state, touched);
}
