import type {
  ActionResult,
  Battle,
  Branch,
  Country,
  GameState,
  Province,
  Unit,
  UnitType,
  War,
} from '../types';
import {
  DIFFICULTIES,
  MILITARY_RANKS,
  TERRAIN_DEFS,
  UNIT_TYPES,
} from './constants';
import {
  activeWars,
  addEvent,
  atWar,
  getTechBonuses,
  haveAccess,
  notifyPlayer,
  sameWarSide,
  warBetween,
  warSideOf,
  warsOf,
} from './core';
import { clamp, noise } from './rng';
import { getWorld } from './worldData';

// ---------------------------------------------------------------------------
// Unit helpers
// ---------------------------------------------------------------------------

export function unitDef(type: UnitType) {
  return UNIT_TYPES[type];
}

export function seaDegree(idx: number): number {
  return getWorld().graph.sea[idx]?.length ?? 0;
}

export function isCoastalProvince(prov: Province): boolean {
  return seaDegree(prov.idx) > 0;
}

/** Best naval base province owned by a country (most sea routes), or null if landlocked. */
export function homePort(state: GameState, countryId: string): Province | null {
  let best: Province | null = null;
  let bestDeg = 0;
  for (const id of state.provinceOrder) {
    const p = state.provinces[id];
    if (p.ownerId !== countryId) continue;
    const deg = seaDegree(p.idx);
    if (deg > bestDeg) {
      bestDeg = deg;
      best = p;
    }
  }
  return best;
}

export function provinceSupply(prov: Province): number {
  return clamp(0.68 + 0.32 * (prov.infrastructure / 100) - prov.resistance / 420 - Math.max(0, 45 - prov.stability) / 300, 0.45, 1.12);
}

export function militaryUpkeepOf(c: Pick<Country, 'id'>, units: Unit[]): number {
  let sum = 0;
  for (const u of units) sum += UNIT_TYPES[u.type].upkeep;
  return sum * 1.55; // includes personnel, operations and logistics
}

export function militaryUpkeep(state: GameState, countryId: string): number {
  let sum = 0;
  for (const u of Object.values(state.units)) {
    if (u.countryId === countryId) sum += UNIT_TYPES[u.type].upkeep;
  }
  return sum * 1.55;
}

export function militarySpendActual(c: Country): number {
  return (c.spending.military / 100) * c.gdp;
}

export function militaryFactoryCount(state: GameState, countryId: string): number {
  let n = 0;
  for (const id of state.provinceOrder) {
    const p = state.provinces[id];
    if (p.ownerId === countryId) n += p.buildings.militaryFactory ?? 0;
  }
  return n;
}

/** Power contribution of one unit in a battle. Deterministic. */
export function unitBattlePower(
  state: GameState,
  unit: Unit,
  role: 'attack' | 'defend',
  terrain: Province['terrain'],
  supply: number,
): number {
  const def = UNIT_TYPES[unit.type];
  const c = state.countries[unit.countryId];
  if (!c) return 0;
  const base = role === 'attack' ? def.attack : def.defense;
  const strengthF = 0.35 + 0.65 * (unit.strength / 100);
  const moraleF = 0.55 + 0.45 * (unit.morale / 100);
  const readinessF = 0.5 + 0.5 * (unit.readiness / 100);
  const equipF = 0.7 + 0.3 * unit.equipment;
  const expF = 1 + unit.experience / 380;
  let generalF = 1;
  if (unit.generalId) {
    const g = c.generals.find((x) => x.id === unit.generalId);
    if (g) generalF = 1 + (role === 'attack' ? g.attack : g.defense) + g.logistics * 0.3;
  }
  const tb = getTechBonuses(c);
  let techF = 1;
  if (def.branch === 'army') techF += role === 'attack' ? tb.armyAttack ?? 0 : tb.armyDefense ?? 0;
  else if (def.branch === 'air') techF += (tb.airPower ?? 0) * 0.8;
  else techF += (tb.navalPower ?? 0) * 0.8;
  const tdef = TERRAIN_DEFS[terrain];
  let terrainF = 1;
  if (def.branch === 'army') {
    if (role === 'attack') terrainF = def.terrainIgnore ? 1 + (tdef.attackPenalty - 1) * 0.35 : tdef.attackPenalty;
    else terrainF = tdef.defenseBonus;
  }
  return base * strengthF * moraleF * readinessF * equipF * expF * generalF * techF * terrainF * supply;
}

/** Compute total battle power for a list of units on one side. */
export function sideBattlePower(state: GameState, battle: Battle, side: 'attacker' | 'defender'): number {
  const ids = side === 'attacker' ? battle.attackerUnits : battle.defenderUnits;
  const role = side === 'attacker' ? 'attack' : 'defend';
  const prov = state.provinces[battle.provinceId];
  let power = 0;
  let supportBonus = 0;
  const seen = new Set<string>();
  for (const uid of ids) {
    const u = state.units[uid];
    if (!u) continue;
    const loc = u.locationId === battle.provinceId ? prov : state.provinces[u.locationId];
    const supply = loc ? provinceSupply(loc) : 0.7;
    power += unitBattlePower(state, u, role, battle.terrain, supply);
    if (u.type === 'support' || u.type === 'support_vessel' || u.type === 'transport') {
      if (!seen.has(u.countryId)) {
        seen.add(u.countryId);
        supportBonus += 0.05;
      }
    }
  }
  return power * (1 + Math.min(0.15, supportBonus));
}

/** Refresh cached active personnel and military strength for one or all countries. */
export function refreshMilitaryStrength(state: GameState, countryIds?: Iterable<string>): void {
  const targets = countryIds ? new Set(countryIds) : new Set(Object.keys(state.countries));
  const sums: Record<string, { personnel: number; strength: number }> = {};
  for (const id of targets) sums[id] = { personnel: 0, strength: 0 };
  for (const u of Object.values(state.units)) {
    const s = sums[u.countryId];
    if (!s) continue;
    const def = UNIT_TYPES[u.type];
    s.personnel += u.personnel;
    s.strength +=
      (def.attack + def.defense) *
      (0.3 + 0.7 * (u.strength / 100)) *
      (0.6 + 0.4 * (u.morale / 100)) *
      (0.5 + 0.5 * (u.readiness / 100)) *
      (0.7 + 0.3 * u.equipment);
  }
  for (const id of targets) {
    const c = state.countries[id];
    if (!c) continue;
    c.activePersonnel = Math.round(sums[id].personnel);
    c.militaryStrength = Math.round(sums[id].strength * 10) / 10 + (c.alive && c.manpower > 0 ? 1 : 0);
  }
}

export function recomputeCountryTotals(state: GameState, countryIds: Iterable<string>): void {
  const ids = new Set(countryIds);
  const sums: Record<string, { pop: number; gdp: number }> = {};
  for (const id of ids) sums[id] = { pop: 0, gdp: 0 };
  for (const pid of state.provinceOrder) {
    const p = state.provinces[pid];
    const s = sums[p.ownerId];
    if (!s) continue;
    s.pop += p.population;
    s.gdp += p.gdp;
  }
  for (const id of ids) {
    const c = state.countries[id];
    if (!c) continue;
    c.population = sums[id].pop;
    c.gdp = sums[id].gdp;
  }
}

// ---------------------------------------------------------------------------
// Pathfinding and movement
// ---------------------------------------------------------------------------

export interface EdgeInfo {
  days: number;
  viaSea: boolean;
}

export function edgeDays(state: GameState, unit: Unit, fromId: string, toId: string): EdgeInfo {
  const world = getWorld();
  const from = state.provinces[fromId];
  const to = state.provinces[toId];
  const viaLand = world.graph.land[from.idx].includes(to.idx);
  const viaSea = !viaLand;
  const def = UNIT_TYPES[unit.type];
  if (viaSea && def.seaOnly) {
    // naval movement along sea lanes
    const days = clamp((1.5 / def.speed) * (0.7 + 0.3 * (1 - to.infrastructure / 100)), 0.6, 8);
    return { days, viaSea: true };
  }
  const tdef = TERRAIN_DEFS[to.terrain];
  let terrainCost = viaSea ? 1.0 : tdef.moveCost;
  if (def.terrainIgnore) terrainCost = viaSea ? 1.0 : 1 + (terrainCost - 1) * 0.35;
  let days = (1.6 * terrainCost) / (def.speed * (0.62 + 0.38 * (to.infrastructure / 100)));
  if (viaSea) days *= def.branch === 'army' ? 2.4 : def.branch === 'air' ? 1.05 : 1.4;
  if (def.seaOnly && viaLand) days = 9999;
  return { days: clamp(days, 0.5, 24), viaSea };
}

// Per-day path cache. Reachability depends on ownership, wars and access, which are
// stable during the department planning phase of a day; clearing on the day change
// avoids recomputing identical failed Dijkstra searches for every idle formation.
let pathCacheDay = -1;
const pathCache = new Map<string, string[] | null>();

/** Invalidate cached routes after ownership, war or access changes. */
export function clearPathCache(): void {
  pathCache.clear();
  pathCacheDay = -1;
}

/** Dijkstra over the province graph. Returns province ids excluding the start, or null. */
export function findPath(state: GameState, countryId: string, fromId: string, toId: string, unitType?: UnitType): string[] | null {
  if (fromId === toId) return [];
  const world = getWorld();
  const start = state.provinces[fromId];
  const target = state.provinces[toId];
  if (!start || !target) return null;
  const day = state.meta.day;
  if (pathCacheDay !== day) {
    pathCacheDay = day;
    pathCache.clear();
  }
  const cacheKey = `${countryId}|${fromId}|${toId}|${unitType ?? ''}`;
  const cached = pathCache.get(cacheKey);
  if (cached !== undefined) return cached ? cached.slice() : null;
  const def = unitType ? UNIT_TYPES[unitType] : null;
  const targetOwner = target.ownerId;
  const seaOnly = def?.seaOnly ?? false;

  // Precompute war/access sets once per path query (these were previously
  // re-evaluated for every edge relaxed by Dijkstra).
  const ownSide = new Set<string>([countryId]);
  const enemies = new Set<string>();
  for (const w of Object.values(state.wars)) {
    if (w.status !== 'active') continue;
    const sa = warSideOf(w, countryId);
    if (!sa) continue;
    const sameList = sa === 'attacker' ? w.attackers : w.defenders;
    const oppList = sa === 'attacker' ? w.defenders : w.attackers;
    for (const s of sameList) ownSide.add(s.countryId);
    for (const s of oppList) enemies.add(s.countryId);
  }
  const access = new Set<string>();
  const suffix = `>${countryId}`;
  for (const key of Object.keys(state.access)) {
    if (key.endsWith(suffix)) access.add(key.slice(0, -suffix.length));
  }
  for (const [key, r] of Object.entries(state.relations)) {
    if (!r.alliance) continue;
    const sep = key.indexOf('|');
    const a = key.slice(0, sep);
    const b = key.slice(sep + 1);
    if (a === countryId) access.add(b);
    else if (b === countryId) access.add(a);
  }
  const hostileTarget = targetOwner !== countryId && enemies.has(targetOwner) && !ownSide.has(targetOwner);
  const canEnter = (owner: string): boolean => {
    if (owner === countryId || owner === targetOwner) return true;
    if (ownSide.has(owner)) return true;
    if (access.has(owner)) return true;
    return false;
  };
  const blockedIntermediate = (owner: string): boolean => {
    if (hostileTarget && owner === targetOwner) return true;
    return enemies.has(owner) && owner !== countryId && !ownSide.has(owner);
  };

  const n = world.graph.land.length;
  const dist = new Float64Array(n).fill(Infinity);
  const prev = new Int32Array(n).fill(-1);
  const visited = new Uint8Array(n);
  const startIdx = start.idx;
  const targetIdx = target.idx;
  dist[startIdx] = 0;

  // Binary heap of [dist, idx]
  const heap: [number, number][] = [[0, startIdx]];
  const push = (d: number, i: number) => {
    heap.push([d, i]);
    let c = heap.length - 1;
    while (c > 0) {
      const p = (c - 1) >> 1;
      if (heap[p][0] <= heap[c][0]) break;
      [heap[p], heap[c]] = [heap[c], heap[p]];
      c = p;
    }
  };
  const pop = (): [number, number] => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length > 0) {
      heap[0] = last;
      let p = 0;
      for (;;) {
        const l = p * 2 + 1;
        const r = l + 1;
        let m = p;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === p) break;
        [heap[p], heap[m]] = [heap[m], heap[p]];
        p = m;
      }
    }
    return top;
  };

  while (heap.length > 0) {
    const [d, idx] = pop();
    if (visited[idx]) continue;
    visited[idx] = 1;
    if (idx === targetIdx) break;
    const cur = world.provinceByIdx[idx];
    const curProv = state.provinces[cur.id];
    const curOwner = curProv.ownerId;
    const isTargetOwnerIntermediate = curOwner === targetOwner && idx !== startIdx;

    const land = seaOnly ? null : world.graph.land[idx];
    const sea = world.graph.sea[idx];
    // Expand land edges
    if (land) {
      for (let k = 0; k < land.length; k++) {
        const j = land[k];
        if (visited[j]) continue;
        const isTarget = j === targetIdx;
        if (!isTarget) {
          const owner = state.provinces[world.provinceByIdx[j].id].ownerId;
          if (!canEnter(owner)) continue;
          // Do not route through the target country's other provinces while at war with it
          if (blockedIntermediate(owner)) continue;
        }
        // From a hostile-target-country intermediate node, only allow moving onward if it wasn't hostile (we never enter those)
        void isTargetOwnerIntermediate;
        const nd = d + 1;
        if (nd < dist[j]) {
          dist[j] = nd;
          prev[j] = idx;
          push(nd, j);
        }
      }
    }
    // Expand sea edges
    for (let k = 0; k < sea.length; k++) {
      const j = sea[k];
      if (visited[j]) continue;
      if (def && def.branch === 'army' && seaOnly) continue;
      const isTarget = j === targetIdx;
      if (!isTarget) {
        const owner = state.provinces[world.provinceByIdx[j].id].ownerId;
        if (!canEnter(owner)) continue;
        if (blockedIntermediate(owner)) continue;
      }
      // Naval units can move on any sea edge; other units may only use sea edges touching their own/allied/access coast or the target.
      const nd = d + (seaOnly ? 1 : 2.3);
      if (nd < dist[j]) {
        dist[j] = nd;
        prev[j] = idx;
        push(nd, j);
      }
    }
  }
  if (!isFinite(dist[targetIdx])) {
    pathCache.set(cacheKey, null);
    return null;
  }
  const path: string[] = [];
  let cur = targetIdx;
  while (cur !== startIdx && cur !== -1) {
    path.push(world.provinceByIdx[cur].id);
    cur = prev[cur];
  }
  if (cur === -1) {
    pathCache.set(cacheKey, null);
    return null;
  }
  path.reverse();
  pathCache.set(cacheKey, path.slice());
  return path;
}

function prepareNextEdge(state: GameState, unit: Unit): void {
  if (unit.path.length === 0) {
    unit.moveDays = 0;
    unit.moveProgress = 0;
    return;
  }
  const info = edgeDays(state, unit, unit.locationId, unit.path[0]);
  unit.moveDays = Math.max(0.25, info.days);
  unit.moveProgress = 0;
}

export function orderMove(state: GameState, unitId: string, targetProvinceId: string): ActionResult {
  const unit = state.units[unitId];
  if (!unit) return { ok: false, message: 'Unit not found.' };
  const c = state.countries[unit.countryId];
  if (!c?.alive) return { ok: false, message: 'Country has been eliminated.' };
  if (unit.battleId) return { ok: false, message: 'Unit is engaged in battle.' };
  const target = state.provinces[targetProvinceId];
  if (!target) return { ok: false, message: 'Province not found.' };
  if (targetProvinceId === unit.locationId) {
    unit.path = [];
    unit.moveProgress = 0;
    unit.moveDays = 0;
    return { ok: true, message: 'Unit holds position.' };
  }
  const def = UNIT_TYPES[unit.type];
  // validate destination
  const sameSide = target.ownerId === unit.countryId || sameWarSide(state, unit.countryId, target.ownerId) || haveAccess(state, target.ownerId, unit.countryId);
  const hostile = atWar(state, unit.countryId, target.ownerId) && !sameSide;
  if (!sameSide && !hostile) {
    return { ok: false, message: 'Destination is neutral territory. Declare war or secure military access first.' };
  }
  if (def.branch === 'army' && hostile && target.resistance < 0) return { ok: false, message: 'Cannot attack.' };
  const path = findPath(state, unit.countryId, unit.locationId, targetProvinceId, unit.type);
  if (!path || path.length === 0) {
    return { ok: false, message: def.seaOnly ? 'No sea route to that province.' : 'No valid route through friendly or accessible territory.' };
  }
  if (target.ownerId !== unit.countryId && atWar(state, unit.countryId, target.ownerId)) {
    // Ensure path does not include enemy-held intermediate provinces (findPath already prevents this)
  }
  unit.path = path;
  unit.status = 'moving';
  prepareNextEdge(state, unit);
  return { ok: true, message: `Orders issued: ${c.name} ${unit.name} → ${target.name}. ETA ${estimateEtaDays(state, unit)} days.` };
}

export function estimateEtaDays(state: GameState, unit: Unit): number {
  if (unit.path.length === 0) return 0;
  let total = Math.max(0, (1 - unit.moveProgress) * unit.moveDays);
  let from = unit.path[0];
  for (let i = 1; i < unit.path.length; i++) {
    const e = edgeDays(state, unit, from, unit.path[i]);
    total += e.days;
    from = unit.path[i];
  }
  return Math.max(1, Math.round(total));
}

// ---------------------------------------------------------------------------
// Recruitment
// ---------------------------------------------------------------------------

export function recruitmentCost(state: GameState, c: Country, type: UnitType): { cost: number; days: number; personnel: number } {
  const def = UNIT_TYPES[type];
  const mf = militaryFactoryCount(state, c.id);
  const diff = DIFFICULTIES[c.id === state.meta.playerCountryId ? state.meta.difficulty : 'normal'];
  const discount = 1 - Math.min(0.3, 0.035 * mf);
  const cost = Math.round(def.cost * discount * diff.playerMilitaryCost * 10) / 10;
  const days = Math.max(6, Math.round(def.trainingDays * (1 - Math.min(0.4, 0.045 * mf))));
  const personnel = Math.round(def.personnel * 0.85 * (1 - Math.min(0.2, 0.02 * mf)));
  return { cost, days, personnel };
}

function nextUnitName(state: GameState, c: Country, type: UnitType): string {
  let n = 0;
  for (const u of Object.values(state.units)) if (u.countryId === c.id && u.type === type) n++;
  for (const o of Object.values(state.recruitment)) if (o.countryId === c.id && o.unitType === type) n++;
  const def = UNIT_TYPES[type];
  const rank = MILITARY_RANKS[n] ?? `${n + 1}th`;
  // "Infantry Division" → "1st Infantry Division"; "Fighter Wing" → "1st Fighter Wing"
  return `${rank} ${def.name}`;
}

export function recruitUnit(state: GameState, countryId: string, type: UnitType, provinceId?: string): ActionResult {
  const c = state.countries[countryId];
  if (!c?.alive) return { ok: false, message: 'Country is not active.' };
  if (c.demilitarizedUntilDay > state.meta.day) return { ok: false, message: 'Peace treaty caps military expansion (demilitarised).' };
  const def = UNIT_TYPES[type];
  if (!def) return { ok: false, message: 'Unknown unit type.' };
  const rc = recruitmentCost(state, c, type);
  if (c.treasury < rc.cost) return { ok: false, message: `Treasury too small: need ${rc.cost} $M.` };
  if (c.manpower < rc.personnel) return { ok: false, message: `Insufficient manpower: need ${rc.personnel.toLocaleString()} more.` };

  let spawnId = provinceId;
  if (def.branch === 'navy') {
    const port = spawnId ? state.provinces[spawnId] : null;
    if (port && port.ownerId === countryId && seaDegree(port.idx) > 0) spawnId = port.id;
    else spawnId = homePort(state, countryId)?.id;
    if (!spawnId) return { ok: false, message: 'No naval base available. Occupy a coastal province first.' };
  } else {
    if (!spawnId || state.provinces[spawnId]?.ownerId !== countryId) {
      spawnId = c.capitalProvinceId && state.provinces[c.capitalProvinceId]?.ownerId === countryId ? c.capitalProvinceId : undefined;
      if (!spawnId) {
        for (const id of state.provinceOrder) {
          if (state.provinces[id].ownerId === countryId) {
            spawnId = id;
            break;
          }
        }
      }
    }
  }
  if (!spawnId) return { ok: false, message: 'No province available to raise the unit.' };

  c.treasury -= rc.cost;
  c.manpower -= rc.personnel;
  const id = `rec-${state.meta.day}-${Math.floor(noise('rec', countryId, type, state.meta.day, Object.keys(state.recruitment).length) * 1e9).toString(36)}`;
  state.recruitment[id] = {
    id,
    countryId,
    unitType: type,
    provinceId: spawnId,
    daysLeft: rc.days,
    totalDays: rc.days,
    cost: rc.cost,
    personnel: rc.personnel,
  };
  return { ok: true, message: `Recruiting ${nextUnitName(state, c, type)} (ready in ${rc.days} days). Cost ${rc.cost} $M.` };
}

function createUnit(state: GameState, countryId: string, type: UnitType, provinceId: string, name?: string): Unit {
  const def = UNIT_TYPES[type];
  const c = state.countries[countryId];
  const spark = noise('unit', countryId, type, state.meta.day, Object.keys(state.units).length);
  let equip = clamp(0.55 + 0.3 * (c ? c.educationIndex : 0.4) + 0.1 * (c ? 1 - c.corruption / 100 : 0.5), 0.4, 0.98);
  equip = clamp(equip + (c?.research.completed.includes('military3') ? 0.05 : 0), 0.3, 1);
  const unit: Unit = {
    id: `u-${countryId}-${state.meta.day}-${Math.floor(spark * 1e9).toString(36)}-${Object.keys(state.units).length}`,
    name: name ?? nextUnitName(state, c!, type),
    countryId,
    type,
    branch: def.branch,
    maxPersonnel: def.personnel,
    personnel: def.personnel,
    equipment: equip,
    strength: 100,
    morale: 72,
    readiness: 62,
    experience: 8,
    locationId: provinceId,
    path: [],
    moveProgress: 0,
    moveDays: 0,
    battleId: null,
    generalId: null,
    status: 'active',
    createdDay: state.meta.day,
  };
  state.units[unit.id] = unit;
  return unit;
}

function completeRecruitment(state: GameState, order: { countryId: string; unitType: UnitType; provinceId: string }): void {
  const c = state.countries[order.countryId];
  if (!c?.alive) return;
  let prov = state.provinces[order.provinceId];
  if (!prov || prov.ownerId !== c.id) {
    if (UNIT_TYPES[order.unitType].branch === 'navy') {
      const hp = homePort(state, c.id);
      if (!hp) return;
      prov = hp;
    } else {
      let found: Province | null = null;
      if (c.capitalProvinceId && state.provinces[c.capitalProvinceId]?.ownerId === c.id) found = state.provinces[c.capitalProvinceId];
      else {
        for (const id of state.provinceOrder) {
          if (state.provinces[id].ownerId === c.id) {
            found = state.provinces[id];
            break;
          }
        }
      }
      if (!found) return;
      prov = found;
    }
  }
  const u = createUnit(state, c.id, order.unitType, prov.id);
  if (c.id === state.meta.playerCountryId) {
    notifyPlayer(state, 'military', 'good', `${u.name} has finished training and deployed in ${prov.name}.`);
  }
}

// ---------------------------------------------------------------------------
// Player / general unit actions
// ---------------------------------------------------------------------------

export function disbandUnit(state: GameState, unitId: string): ActionResult {
  const unit = state.units[unitId];
  if (!unit) return { ok: false, message: 'Unit not found.' };
  const c = state.countries[unit.countryId];
  if (unit.battleId) return { ok: false, message: 'Cannot disband a unit while it is engaged in battle.' };
  if (c) c.manpower += Math.round(unit.personnel * 0.5);
  if (unit.battleId && state.battles[unit.battleId]) {
    const b = state.battles[unit.battleId];
    b.attackerUnits = b.attackerUnits.filter((id) => id !== unitId);
    b.defenderUnits = b.defenderUnits.filter((id) => id !== unitId);
  }
  delete state.units[unitId];
  refreshMilitaryStrength(state, [unit.countryId]);
  return { ok: true, message: `${unit.name} disbanded. Half of its personnel returned to the manpower pool.` };
}

export function assignGeneral(state: GameState, unitId: string, generalId: string | null): ActionResult {
  const unit = state.units[unitId];
  if (!unit) return { ok: false, message: 'Unit not found.' };
  const c = state.countries[unit.countryId];
  if (!c) return { ok: false, message: 'Country not found.' };
  if (generalId) {
    const g = c.generals.find((x) => x.id === generalId);
    if (!g) return { ok: false, message: 'General not found.' };
    const commanded = Object.values(state.units).filter((u) => u.countryId === c.id && u.generalId === generalId).length;
    if (commandCount(state, c.id, generalId) >= 5 && unit.generalId !== generalId) {
      return { ok: false, message: `${g.name} already commands 5 units.` };
    }
    void commanded;
  }
  unit.generalId = generalId;
  const g = generalId ? c.generals.find((x) => x.id === generalId) : null;
  return { ok: true, message: g ? `${g.name} now commands ${unit.name}.` : `${unit.name} reassigned to central command.` };
}

export function commandCount(state: GameState, countryId: string, generalId: string): number {
  let n = 0;
  for (const u of Object.values(state.units)) if (u.countryId === countryId && u.generalId === generalId) n++;
  return n;
}

export function reinforceCost(state: GameState, unit: Unit): { cost: number; manpower: number } {
  const def = UNIT_TYPES[unit.type];
  const missing = clamp(1 - unit.strength / 100, 0, 1);
  const c = state.countries[unit.countryId];
  const diff = DIFFICULTIES[c?.id === state.meta.playerCountryId ? state.meta.difficulty : 'normal'];
  return {
    cost: Math.round(missing * def.cost * 0.65 * diff.playerMilitaryCost * 10) / 10,
    manpower: Math.round((def.personnel - unit.personnel) * 0.85),
  };
}

export function reinforceUnit(state: GameState, unitId: string): ActionResult {
  const unit = state.units[unitId];
  if (!unit) return { ok: false, message: 'Unit not found.' };
  const c = state.countries[unit.countryId];
  if (!c?.alive) return { ok: false, message: 'Country is not active.' };
  if (unit.battleId) return { ok: false, message: 'Cannot reinforce while engaged in battle.' };
  if (unit.strength >= 99.5) return { ok: false, message: 'Unit is already at full strength.' };
  const rc = reinforceCost(state, unit);
  if (c.treasury < rc.cost) return { ok: false, message: `Treasury too small: need ${rc.cost} $M.` };
  if (c.manpower < rc.manpower) return { ok: false, message: `Insufficient manpower: need ${rc.manpower.toLocaleString()}.` };
  c.treasury -= rc.cost;
  c.manpower -= rc.manpower;
  unit.strength = 100;
  unit.personnel = unit.maxPersonnel;
  unit.morale = clamp(unit.morale + 6, 0, 100);
  refreshMilitaryStrength(state, [c.id]);
  return { ok: true, message: `${unit.name} brought back to full strength for ${rc.cost} $M.` };
}

// ---------------------------------------------------------------------------
// Battles
// ---------------------------------------------------------------------------

function findBattleAt(state: GameState, provinceId: string, attackerCountryId: string, defenderCountryId: string): Battle | undefined {
  for (const b of Object.values(state.battles)) {
    if (b.provinceId !== provinceId) continue;
    const sameDef = b.defenderCountryId === defenderCountryId || sameWarSide(state, b.defenderCountryId, defenderCountryId);
    const sameAtk = b.attackerCountryId === attackerCountryId || sameWarSide(state, b.attackerCountryId, attackerCountryId);
    if (sameDef && sameAtk) return b;
  }
  return undefined;
}

function defendingUnits(state: GameState, prov: Province, attackerCountryId: string): Unit[] {
  const out: Unit[] = [];
  for (const u of Object.values(state.units)) {
    if (u.locationId !== prov.id) continue;
    const isDefenderSide = u.countryId === prov.ownerId || sameWarSide(state, u.countryId, prov.ownerId);
    if (!isDefenderSide) continue;
    if (!atWar(state, attackerCountryId, u.countryId)) continue;
    out.push(u);
  }
  return out;
}

/** A moving unit tries to enter a hostile province: join/create a battle, or capture if undefended. */
function engageProvince(state: GameState, unit: Unit, target: Province, touched: Set<string>): void {
  const war = warBetween(state, unit.countryId, target.ownerId);
  if (!war) return;
  // Already a battle here?
  const existing = findBattleAt(state, target.id, unit.countryId, target.ownerId);
  if (existing) {
    if (!existing.attackerUnits.includes(unit.id)) existing.attackerUnits.push(unit.id);
    unit.battleId = existing.id;
    unit.status = 'engaged';
    unit.path = [];
    unit.moveProgress = 0;
    unit.moveDays = 0;
    touched.add(unit.countryId);
    return;
  }
  const defenders = defendingUnits(state, target, unit.countryId);
  if (defenders.length === 0) {
    // Undefended: walk in and capture
    unit.locationId = target.id;
    unit.path = [];
    unit.moveProgress = 0;
    unit.moveDays = 0;
    unit.status = 'active';
    captureProvince(state, target, unit.countryId, touched);
    return;
  }
  // Create battle
  const battleId = `b-${state.meta.day}-${Math.floor(noise('battle', target.id, state.meta.day, Object.keys(state.battles).length) * 1e9).toString(36)}`;
  const battle: Battle = {
    id: battleId,
    warId: war.id,
    provinceId: target.id,
    attackerCountryId: unit.countryId,
    defenderCountryId: target.ownerId,
    attackerUnits: [unit.id],
    defenderUnits: defenders.map((d) => d.id),
    progress: 0,
    days: 0,
    startedDay: state.meta.day,
    attackerPower: 0,
    defenderPower: 0,
    lastDelta: 0,
    attackerLosses: 0,
    defenderLosses: 0,
    terrain: target.terrain,
  };
  state.battles[battleId] = battle;
  unit.battleId = battleId;
  unit.status = 'engaged';
  unit.path = [];
  unit.moveProgress = 0;
  unit.moveDays = 0;
  for (const d of defenders) d.battleId = battleId;
  updateBattlePowers(state, battle);
  touched.add(unit.countryId);
  touched.add(target.ownerId);

  const pid = state.meta.playerCountryId;
  if (unit.countryId === pid) {
    notifyPlayer(state, 'military', 'warning', `Battle of ${target.name} begins against ${state.countries[target.ownerId]?.name ?? 'enemy'}.`, { provinceId: target.id });
  } else if (target.ownerId === pid) {
    notifyPlayer(state, 'military', 'critical', `${state.countries[unit.countryId]?.name ?? 'Enemy'} attacks ${target.name}!`, { provinceId: target.id });
  }
  void war;
}

function updateBattlePowers(state: GameState, battle: Battle): void {
  battle.attackerPower = sideBattlePower(state, battle, 'attacker');
  battle.defenderPower = sideBattlePower(state, battle, 'defender');
}

function removeUnitFromBattle(state: GameState, battle: Battle, unit: Unit, touched: Set<string>): void {
  battle.attackerUnits = battle.attackerUnits.filter((id) => id !== unit.id);
  battle.defenderUnits = battle.defenderUnits.filter((id) => id !== unit.id);
  touched.add(unit.countryId);
}

function destroyUnit(state: GameState, unit: Unit, touched: Set<string>): void {
  const battle = unit.battleId ? state.battles[unit.battleId] : null;
  if (battle) removeUnitFromBattle(state, battle, unit, touched);
  delete state.units[unit.id];
  touched.add(unit.countryId);
}

function retreatUnit(state: GameState, unit: Unit, battleProvince: Province, touched: Set<string>): boolean {
  const world = getWorld();
  const prov = battleProvince;
  // Adjacent provinces via land first, then sea, that are friendly to the unit and not the battle province
  const candidates: string[] = [];
  const consider = (idx: number) => {
    const p = state.provinces[world.provinceByIdx[idx].id];
    if (p.id === prov.id) return;
    const friendly = p.ownerId === unit.countryId || sameWarSide(state, unit.countryId, p.ownerId);
    if (!friendly) return;
    if (!atWar(state, unit.countryId, p.ownerId) || sameWarSide(state, unit.countryId, p.ownerId)) {
      if (!candidates.includes(p.id)) candidates.push(p.id);
    }
  };
  // Retreat only along edges valid for the branch
  if (unit.branch === 'navy') {
    for (const j of world.graph.sea[prov.idx]) consider(j);
  } else {
    for (const j of world.graph.land[prov.idx]) consider(j);
    for (const j of world.graph.sea[prov.idx]) consider(j);
  }
  // Also allow retreat to any friendly neighbouring province not connected by graph edge? graph edges cover adjacency.
  if (candidates.length === 0) {
    // last resort: any owned province of the same country
    for (const id of state.provinceOrder) {
      if (state.provinces[id].ownerId === unit.countryId && id !== prov.id) {
        candidates.push(id);
        break;
      }
    }
  }
  if (candidates.length === 0) return false;
  // Prefer highest infrastructure
  candidates.sort((a, b) => state.provinces[b].infrastructure - state.provinces[a].infrastructure);
  const dest = candidates[0];
  if (unit.branch === 'navy' && seaDegree(state.provinces[dest].idx) === 0) return false;
  unit.locationId = dest;
  unit.path = [];
  unit.moveProgress = 0;
  unit.moveDays = 0;
  unit.status = 'active';
  unit.battleId = null;
  unit.morale = clamp(unit.morale - 12, 5, 100);
  touched.add(unit.countryId);
  touched.add(state.provinces[dest].ownerId);
  return true;
}

function resolveBattleDay(state: GameState, battle: Battle, touched: Set<string>): void {
  const prov = state.provinces[battle.provinceId];
  if (!prov) {
    delete state.battles[battle.id];
    return;
  }
  // purge missing units
  battle.attackerUnits = battle.attackerUnits.filter((id) => state.units[id] && state.units[id].battleId === battle.id);
  battle.defenderUnits = battle.defenderUnits.filter((id) => state.units[id] && state.units[id].battleId === battle.id);
  updateBattlePowers(state, battle);

  const A = battle.attackerPower;
  const D = battle.defenderPower;
  const atk = battle.attackerUnits.map((id) => state.units[id]).filter(Boolean);
  const def = battle.defenderUnits.map((id) => state.units[id]).filter(Boolean);

  if (atk.length === 0 && def.length === 0) {
    delete state.battles[battle.id];
    return;
  }
  if (def.length === 0) {
    // Attackers walk in
    for (const u of atk) {
      u.battleId = null;
      u.status = 'active';
      u.locationId = prov.id;
      u.morale = clamp(u.morale + 6, 0, 100);
      touched.add(u.countryId);
    }
    delete state.battles[battle.id];
    captureProvince(state, prov, battle.attackerCountryId, touched);
    return;
  }
  if (atk.length === 0) {
    for (const u of def) {
      u.battleId = null;
      u.status = 'active';
      u.morale = clamp(u.morale + 5, 0, 100);
      touched.add(u.countryId);
    }
    delete state.battles[battle.id];
    return;
  }

  // Deterministic daily progress
  const noiseFactor = 0.9 + 0.2 * noise('battle', battle.id, state.meta.day);
  const delta = clamp(14 * ((A - D) / (A + D + 1e-6)) * noiseFactor, -9, 9);
  battle.progress = clamp(battle.progress + delta, -100, 100);
  battle.lastDelta = delta;
  battle.days += 1;

  // Attrition
  const atkLossRate = 0.55 + 0.85 * (D / (A + D + 1e-6));
  const defLossRate = 0.55 + 0.85 * (A / (A + D + 1e-6));
  for (const u of atk) {
    const loss = clamp(atkLossRate * (0.8 + 0.4 * noise('al', battle.id, state.meta.day, u.id)), 0.2, 2.2);
    const frac = loss / 100;
    const persLost = Math.round(u.personnel * frac * 0.9);
    u.personnel = Math.max(0, u.personnel - persLost);
    u.strength = Math.max(0, u.strength - loss * 0.9);
    u.morale = clamp(u.morale - 0.5 - loss * 0.35, 0, 100);
    u.readiness = clamp(u.readiness - 0.3, 0, 100);
    u.experience = clamp(u.experience + 0.25, 0, 100);
    battle.attackerLosses += persLost;
    if (u.strength <= 10 || u.personnel <= 0) destroyUnit(state, u, touched);
  }
  for (const u of def) {
    const loss = clamp(defLossRate * (0.8 + 0.4 * noise('dl', battle.id, state.meta.day, u.id)), 0.2, 2.2);
    const frac = loss / 100;
    const persLost = Math.round(u.personnel * frac * 0.9);
    u.personnel = Math.max(0, u.personnel - persLost);
    u.strength = Math.max(0, u.strength - loss * 0.9);
    u.morale = clamp(u.morale - 0.5 - loss * 0.35, 0, 100);
    u.readiness = clamp(u.readiness - 0.25, 0, 100);
    u.experience = clamp(u.experience + 0.25, 0, 100);
    battle.defenderLosses += persLost;
    if (u.strength <= 10 || u.personnel <= 0) destroyUnit(state, u, touched);
  }

  battle.attackerUnits = battle.attackerUnits.filter((id) => !!state.units[id]);
  battle.defenderUnits = battle.defenderUnits.filter((id) => !!state.units[id]);

  if (battle.progress >= 100) {
    // Attacker victory
    const survivors = battle.attackerUnits.map((id) => state.units[id]).filter(Boolean);
    // Retreat or destroy defenders
    for (const uid of [...battle.defenderUnits]) {
      const u = state.units[uid];
      if (!u) continue;
      if (!retreatUnit(state, u, prov, touched)) {
        destroyUnit(state, u, touched);
      }
    }
    for (const u of survivors) {
      u.battleId = null;
      u.status = 'active';
      u.locationId = prov.id;
      u.morale = clamp(u.morale + 6, 0, 100);
      touched.add(u.countryId);
    }
    const winnerName = state.countries[battle.attackerCountryId]?.name ?? 'Attacker';
    delete state.battles[battle.id];
    captureProvince(state, prov, battle.attackerCountryId, touched);
    const pid = state.meta.playerCountryId;
    if (battle.attackerCountryId === pid) {
      notifyPlayer(state, 'military', 'good', `Victory at ${prov.name}! ${winnerName} forces have taken the province.`, { provinceId: prov.id });
    } else if (battle.defenderCountryId === pid) {
      notifyPlayer(state, 'military', 'critical', `${prov.name} has fallen to ${winnerName}.`, { provinceId: prov.id });
    }
    return;
  }
  if (battle.progress <= -100) {
    // Defender victory
    for (const u of battle.attackerUnits.map((id) => state.units[id]).filter(Boolean)) {
      u.battleId = null;
      u.status = 'active';
      u.morale = clamp(u.morale - 8, 0, 100);
      u.path = [];
      u.moveProgress = 0;
      touched.add(u.countryId);
    }
    for (const u of battle.defenderUnits.map((id) => state.units[id]).filter(Boolean)) {
      u.battleId = null;
      u.status = 'active';
      u.morale = clamp(u.morale + 6, 0, 100);
      touched.add(u.countryId);
    }
    delete state.battles[battle.id];
    const pid = state.meta.playerCountryId;
    if (battle.attackerCountryId === pid) {
      notifyPlayer(state, 'military', 'warning', `The attack on ${prov.name} was repelled.`, { provinceId: prov.id });
    } else if (battle.defenderCountryId === pid) {
      notifyPlayer(state, 'military', 'good', `Defence of ${prov.name} held! Enemy attack repelled.`, { provinceId: prov.id });
    }
    return;
  }
  updateBattlePowers(state, battle);
}

// ---------------------------------------------------------------------------
// Capture, occupation, elimination
// ---------------------------------------------------------------------------

export function captureProvince(state: GameState, prov: Province, newOwnerId: string, touched: Set<string>): void {
  const oldOwnerId = prov.ownerId;
  if (oldOwnerId === newOwnerId) return;
  clearPathCache();
  const newOwner = state.countries[newOwnerId];
  const oldOwner = state.countries[oldOwnerId];
  if (!newOwner) return;
  const day = state.meta.day;

  // Record occupation in relevant wars
  for (const w of activeWars(state)) {
    if (w.status !== 'active') continue;
    if (atWar(state, newOwnerId, oldOwnerId)) {
      const sa = warSideOf(w, newOwnerId);
      const sd = warSideOf(w, oldOwnerId);
      if (sa && sd && sa !== sd) {
        const existing = w.occupations.find((o) => o.provinceId === prov.id);
        if (existing) {
          existing.byCountryId = newOwnerId;
          existing.day = day;
        } else {
          w.occupations.push({ provinceId: prov.id, fromCountryId: oldOwnerId, byCountryId: newOwnerId, day });
        }
      }
    }
  }

  const wasCapital = prov.isCapital;
  prov.ownerId = newOwnerId;
  prov.isCapital = false;
  prov.resistance = clamp(38 + (oldOwner ? oldOwner.unrest * 0.25 : 0) + noise('resist', prov.id, day) * 12, 25, 80);
  prov.stability = Math.min(prov.stability, 28);

  touched.add(oldOwnerId);
  touched.add(newOwnerId);
  recomputeCountryTotals(state, [oldOwnerId, newOwnerId]);

  if (oldOwner) {
    oldOwner.approval = clamp(oldOwner.approval - (wasCapital ? 7 : 3), 0, 100);
    oldOwner.stability = clamp(oldOwner.stability - (wasCapital ? 8 : 3), 0, 100);
    oldOwner.trust = clamp(oldOwner.trust - 3, 0, 100);
    // relocate capital if needed
    let remaining = 0;
    let best: Province | null = null;
    for (const id of state.provinceOrder) {
      const p = state.provinces[id];
      if (p.ownerId !== oldOwnerId) continue;
      remaining++;
      if (!best || p.victoryPoints > best.victoryPoints) best = p;
    }
    if (remaining === 0) {
      eliminateCountry(state, oldOwnerId, newOwnerId);
    } else if (wasCapital || !best || !state.provinces[oldOwner.capitalProvinceId]) {
      if (best) {
        best.isCapital = true;
        oldOwner.capitalProvinceId = best.id;
        oldOwner.capitalName = best.name;
        oldOwner.capitalLat = best.lat;
        oldOwner.capitalLon = best.lon;
      }
    }
  }
  newOwner.stability = clamp(newOwner.stability - 0.5, 0, 100);
  if (!wasCapital) newOwner.approval = clamp(newOwner.approval + 0.8, 0, 100);

  // Update all war scores
  for (const w of activeWars(state)) updateWarscore(state, w);

  const pid = state.meta.playerCountryId;
  if (oldOwnerId === pid) {
    notifyPlayer(state, 'military', wasCapital ? 'critical' : 'warning', `${prov.name} captured by ${newOwner.name}.`, { provinceId: prov.id });
    if (wasCapital) {
      addEvent(state, {
        templateId: 'capital_fallen',
        title: `Capital lost: ${prov.name}`,
        description: `${newOwner.name} has captured our capital, ${prov.name}. The government has relocated${oldOwner?.alive ? ` to ${oldOwner.capitalName}` : ' into exile'}. Stability and approval have plunged.`,
        severity: 'critical',
        category: 'military',
        countryId: pid,
        modal: true,
        choices: [{ label: 'Rally the nation', effects: 'Stability and approval have already taken a hit. Fight on or seek peace.' }],
        effectsSummary: 'Approval -7, stability -8. Capital relocated.',
        provinces: [prov.id],
      });
    }
  } else if (newOwnerId === pid) {
    notifyPlayer(state, 'military', wasCapital ? 'good' : 'info', `${prov.name} captured from ${oldOwner?.name ?? 'enemy'}.`, { provinceId: prov.id });
  }
}

export function eliminateCountry(state: GameState, countryId: string, byCountryId?: string): void {
  const c = state.countries[countryId];
  if (!c || !c.alive) return;
  c.alive = false;
  c.capitalProvinceId = '';
  // Destroy units and cancel queues
  for (const u of Object.values(state.units)) {
    if (u.countryId !== countryId) continue;
    if (u.battleId) {
      const b = state.battles[u.battleId];
      if (b) {
        b.attackerUnits = b.attackerUnits.filter((id) => id !== u.id);
        b.defenderUnits = b.defenderUnits.filter((id) => id !== u.id);
      }
    }
    delete state.units[u.id];
  }
  for (const o of Object.values(state.recruitment)) if (o.countryId === countryId) delete state.recruitment[o.id];
  for (const o of Object.values(state.construction)) if (o.countryId === countryId) delete state.construction[o.id];
  for (const m of Object.values(state.intel)) if (m.countryId === countryId) delete state.intel[m.id];
  // Sanctions and access by the eliminated state are void
  for (const k of Object.keys(state.sanctions)) if (k.startsWith(`${countryId}>`)) delete state.sanctions[k];
  for (const k of Object.keys(state.access)) if (k.startsWith(`${countryId}>`)) delete state.access[k];
  // Relocate any units of other countries that were somehow in its territory? Not needed: provinces now owned by conquerors.
  // Close wars whose side has no living members
  for (const w of activeWars(state)) {
    const atkAlive = w.attackers.some((s) => state.countries[s.countryId]?.alive);
    const defAlive = w.defenders.some((s) => state.countries[s.countryId]?.alive);
    if (!atkAlive || !defAlive) {
      endWar(state, w, atkAlive ? 'Attackers victorious: enemy coalition collapsed.' : defAlive ? 'Defenders victorious: enemy coalition collapsed.' : 'War ended: no belligerents remain.');
    }
  }
  addEvent(state, {
    templateId: 'country_eliminated',
    title: `${c.name} has been conquered`,
    description: byCountryId
      ? `${c.name} has lost all of its territory and organised resistance has ended. ${state.countries[byCountryId]?.name ?? 'The victor'} controls the country. Its former lands may be granted independence in a future peace settlement.`
      : `${c.name} has collapsed and no longer controls any territory.`,
    severity: 'critical',
    category: 'world',
    countryId,
    modal: countryId === state.meta.playerCountryId,
    effectsSummary: `${c.name} is eliminated from the map.`,
  });
  if (state.meta.playerCountryId === countryId) {
    state.meta.gameOver = 'defeat';
    notifyPlayer(state, 'military', 'critical', `${c.name} has been conquered. Your government has fallen.`);
  } else {
    notifyPlayer(state, 'world', 'warning', `${c.name} has been conquered${byCountryId ? ` by ${state.countries[byCountryId]?.name}` : ''}.`);
  }
}

export function endWar(state: GameState, war: War, result: string): void {
  clearPathCache();
  war.status = 'ended';
  war.endedDay = state.meta.day;
  war.result = result;
  // Clear battles of this war
  for (const b of Object.values(state.battles)) {
    if (b.warId !== war.id) continue;
    for (const id of [...b.attackerUnits, ...b.defenderUnits]) {
      const u = state.units[id];
      if (u) {
        u.battleId = null;
        if (u.status === 'engaged') u.status = 'active';
      }
    }
    delete state.battles[b.id];
  }
  // Cancel movement orders targeting enemy provinces of this war (units simply stop)
  for (const u of Object.values(state.units)) {
    if (u.path.length > 0 && warSideOf(war, u.countryId)) {
      const last = state.provinces[u.path[u.path.length - 1]];
      if (last && atWar(state, u.countryId, last.ownerId) === false) {
        // keep path if destination now friendly
      }
    }
  }
}

/** Recompute warscore (-100..100, positive = attackers winning) from occupied territory. */
export function updateWarscore(state: GameState, war: War): void {
  const attackerIds = new Set(war.attackers.map((s) => s.countryId));
  const defenderIds = new Set(war.defenders.map((s) => s.countryId));
  // Total core value per side
  let defTotal = 0;
  let atkTotal = 0;
  let atkGain = 0;
  let defGain = 0;
  for (const id of state.provinceOrder) {
    const p = state.provinces[id];
    const core = p.coreOwnerId;
    if (defenderIds.has(core)) {
      defTotal += p.victoryPoints;
      if (attackerIds.has(p.ownerId)) atkGain += p.victoryPoints;
    } else if (attackerIds.has(core)) {
      atkTotal += p.victoryPoints;
      if (defenderIds.has(p.ownerId)) defGain += p.victoryPoints;
    }
  }
  const atkPct = defTotal > 0 ? (atkGain / defTotal) * 100 : 0;
  const defPct = atkTotal > 0 ? (defGain / atkTotal) * 100 : 0;
  let score = clamp(atkPct - defPct, -100, 100);
  // Bonus if enemy has been eliminated
  const defAlive = war.defenders.some((s) => state.countries[s.countryId]?.alive);
  const atkAlive = war.attackers.some((s) => state.countries[s.countryId]?.alive);
  if (!defAlive && atkAlive) score = 100;
  if (!atkAlive && defAlive) score = -100;
  war.warscore = Math.round(score * 10) / 10;
}

// ---------------------------------------------------------------------------
// Daily military pass
// ---------------------------------------------------------------------------

interface UpkeepContext {
  atWarNow: boolean;
  upkeepNeeded: number;
}

function dailyUnitUpkeep(state: GameState, unit: Unit, c: Country, touched: Set<string>, ctx: UpkeepContext): void {
  const day = state.meta.day;
  const def = UNIT_TYPES[unit.type];
  const atWarNow = ctx.atWarNow;
  const upkeepNeeded = ctx.upkeepNeeded;
  const spend = militarySpendActual(c);
  const ratio = upkeepNeeded > 0 ? spend / upkeepNeeded : 1.5;
  let readinessTarget = clamp(22 + 72 * Math.min(1.25, ratio), 15, 96);
  if (c.demilitarizedUntilDay > day) readinessTarget *= 0.55;
  if (atWarNow) readinessTarget = clamp(readinessTarget + 4, 15, 98);
  const moraleTarget = atWarNow ? 76 - c.warExhaustion * 0.15 : 86;
  const engaged = !!unit.battleId;
  if (!engaged) {
    unit.readiness = clamp(unit.readiness + 0.006 * (readinessTarget - unit.readiness), 5, 100);
    unit.morale = clamp(unit.morale + 0.035 * (moraleTarget - unit.morale), 5, 100);
    // Auto-reinforcement (slow) if country can afford it
    if (unit.strength < 100 && unit.personnel < unit.maxPersonnel && c.manpower > 0 && c.treasury > 0) {
      const gainStrength = Math.min(0.55, 100 - unit.strength);
      const gainPers = Math.min(unit.maxPersonnel - unit.personnel, Math.round((def.personnel * gainStrength) / 100));
      const cost = (gainStrength / 100) * def.cost * 0.012;
      if (c.manpower >= gainPers && c.treasury >= cost) {
        c.manpower -= gainPers;
        c.treasury -= cost;
        unit.personnel += gainPers;
        unit.strength = Math.min(100, unit.strength + gainStrength);
      }
    }
    // Equipment quality slowly follows research & education
    const eqTarget = clamp(0.55 + 0.3 * c.educationIndex + 0.08 * (1 - c.corruption / 100), 0.4, 0.98);
    unit.equipment = clamp(unit.equipment + 0.0006 * (eqTarget - unit.equipment) + 0.00002, 0.3, 1);
  }
  void touched;
}

/** Main daily military simulation. */
export function runDailyMilitary(state: GameState, byOwner: Map<string, Province[]>): void {
  void byOwner;
  const touched = new Set<string>();

  // 1. Recruitment queue
  for (const order of Object.values(state.recruitment)) {
    order.daysLeft -= 1;
    if (order.daysLeft <= 0) {
      completeRecruitment(state, order);
      delete state.recruitment[order.id];
      touched.add(order.countryId);
    }
  }

  // Precompute per-country upkeep and war status once per day (avoids O(units^2) lookups).
  const upkeepCtx = new Map<string, UpkeepContext>();
  for (const unit of Object.values(state.units)) {
    let ctx = upkeepCtx.get(unit.countryId);
    if (!ctx) {
      ctx = { atWarNow: false, upkeepNeeded: 0 };
      upkeepCtx.set(unit.countryId, ctx);
    }
    ctx.upkeepNeeded += UNIT_TYPES[unit.type].upkeep;
  }
  const warSet = new Set<string>();
  for (const w of activeWars(state)) {
    for (const s of w.attackers) warSet.add(s.countryId);
    for (const s of w.defenders) warSet.add(s.countryId);
  }
  for (const [cid, ctx] of upkeepCtx) {
    ctx.upkeepNeeded *= 1.55;
    ctx.atWarNow = warSet.has(cid);
  }
  const defaultCtx: UpkeepContext = { atWarNow: false, upkeepNeeded: 0 };

  // 2. Movement + upkeep
  for (const unit of Object.values(state.units)) {
    const c = state.countries[unit.countryId];
    if (!c?.alive) continue;
    if (unit.battleId) {
      // Battle upkeep handles morale; make sure battle still exists
      if (!state.battles[unit.battleId]) unit.battleId = null;
      else continue;
    }
    dailyUnitUpkeep(state, unit, c, touched, upkeepCtx.get(unit.countryId) ?? defaultCtx);
    if (unit.path.length === 0) {
      if (unit.status === 'moving') unit.status = 'active';
      continue;
    }
    if (unit.moveDays <= 0) prepareNextEdge(state, unit);
    unit.moveProgress += 1 / Math.max(0.25, unit.moveDays);
    if (unit.moveProgress >= 1) {
      const nextId = unit.path[0];
      const target = state.provinces[nextId];
      unit.path.shift();
      const hostile = target && target.ownerId !== unit.countryId && atWar(state, unit.countryId, target.ownerId) && !sameWarSide(state, unit.countryId, target.ownerId);
      if (hostile) {
        unit.moveProgress = 0;
        unit.moveDays = 0;
        engageProvince(state, unit, target, touched);
        continue;
      }
      if (target) {
        // If we arrived in a province owned by someone not friendly (e.g. access revoked), stop there only if same side/own
        unit.locationId = nextId;
        unit.moveProgress = 0;
        if (unit.path.length > 0) {
          prepareNextEdge(state, unit);
        } else {
          unit.moveDays = 0;
          unit.status = 'active';
        }
        touched.add(unit.countryId);
      } else {
        unit.path = [];
        unit.status = 'active';
      }
    }
  }

  // 3. Battles
  for (const battle of Object.values(state.battles)) {
    resolveBattleDay(state, battle, touched);
  }

  // 4. Cleanup wars where a side has no living belligerents
  for (const w of activeWars(state)) {
    const atkAlive = w.attackers.some((s) => state.countries[s.countryId]?.alive);
    const defAlive = w.defenders.some((s) => state.countries[s.countryId]?.alive);
    if (!atkAlive || !defAlive) {
      updateWarscore(state, w);
      endWar(state, w, atkAlive ? 'Attackers victorious: enemy coalition collapsed.' : defAlive ? 'Defenders victorious: enemy coalition collapsed.' : 'War ended.');
    }
  }

  if (touched.size > 0) refreshMilitaryStrength(state, touched);
}
