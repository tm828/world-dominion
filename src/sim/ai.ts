import type { BuildingType, Country, GameState, Province, WarAuthorisation } from '../types';
import { BUILDING_DEFS, DIFFICULTIES, SCENARIOS } from './constants';
import { activeWars, atWar, getRelation, ownedProvinces, warsOf } from './core';
import { aiTreatyDecision, createProposal, imposeSanctions, improveRelations, proposeTreaty, treatyLabel, type TreatyType } from './diplomacy';
import { computeBudget } from './economy';
import { startConstruction } from './construction';
import { requestWarAuthorisation } from './warDepartment';
import { clamp, hashStr, noise } from './rng';
import { getWorld } from './worldData';

/** Every 9 days: tune the budget, start a sensible construction project, and conduct diplomacy. */
function aiThink(state: GameState, c: Country, byOwner: Map<string, Province[]>): void {
  const day = state.meta.day;
  if (c.id === state.meta.playerCountryId || !c.alive) return;

  // ---- Budget tuning ----
  const gdp = Math.max(1, c.gdp);
  const atWarNow = warsOf(state, c.id).length > 0;
  const resourceRev = Math.max(0, c.revenueBreakdown?.resources ?? 0);
  const budget = computeBudget(c, gdp, c.imports > 0 ? c.imports : gdp * 0.12, resourceRev, atWarNow, 'normal');
  const bal = budget.balance / gdp;
  const round1 = (v: number) => Math.round(v * 10) / 10;

  if (atWarNow && c.spending.military < 9) {
    c.spending.military = round1(clamp(c.spending.military + 0.2, 0.4, 12));
  } else if (!atWarNow && c.spending.military > 0.6 + (c.personality === 'militaristic' ? 1.5 : 0)) {
    // Peace dividend: trim slowly toward a sustainable level
    c.spending.military = round1(clamp(c.spending.military - 0.1, 0.4, 12));
  }
  if (bal < -0.012) {
    // Consolidate: cut welfare/admin first, raise VAT unless inflation is high
    if (c.spending.welfare > 1.2) c.spending.welfare = round1(clamp(c.spending.welfare - 0.2, 0.6, 16));
    if (c.spending.administration > 0.8) c.spending.administration = round1(clamp(c.spending.administration - 0.1, 0.6, 4));
    if (c.inflation < 9 && c.taxRates.vat < 24) c.taxRates.vat = round1(clamp(c.taxRates.vat + 0.2, 2, 28));
    else if (c.taxRates.income < 48) c.taxRates.income = round1(clamp(c.taxRates.income + 0.2, 8, 55));
    if (bal < -0.03 && c.spending.military > 1) c.spending.military = round1(clamp(c.spending.military - 0.2, 0.4, 12));
  } else if (bal > 0.012) {
    if (bal > 0.025 && c.taxRates.vat > 6 && c.approval < 55) c.taxRates.vat = round1(clamp(c.taxRates.vat - 0.1, 2, 28));
    else if (c.debt / gdp < 0.85) {
      c.spending.infrastructure = round1(clamp(c.spending.infrastructure + 0.1, 0.5, 6));
      if (c.spending.education < 7) c.spending.education = round1(clamp(c.spending.education + 0.1, 1, 10));
      if (c.spending.research < 2.6) c.spending.research = Math.round((c.spending.research + 0.05) * 100) / 100;
    }
  }
  if (c.unrest > 45) {
    if (c.spending.welfare < 15) c.spending.welfare = round1(clamp(c.spending.welfare + 0.2, 0.6, 16));
    if (c.spending.healthcare < 11) c.spending.healthcare = round1(clamp(c.spending.healthcare + 0.1, 1, 12));
  }
  if (c.corruption > 55 && c.spending.administration < 3.8) {
    c.spending.administration = round1(clamp(c.spending.administration + 0.1, 0.6, 4));
  }
  if (c.approval < 35 && c.spending.welfare < 12 && bal > -0.02) {
    c.spending.welfare = round1(clamp(c.spending.welfare + 0.1, 0.6, 16));
  }
  // ---- Construction: at most one active project per country ----
  const active = Object.values(state.construction).filter((o) => o.countryId === c.id).length;
  if (active === 0 && c.gdp > 60 && noise('aicons', c.id, day) < 0.6) {
    const provs = byOwner.get(c.id) ?? [];
    if (provs.length > 0) {
      const sorted = provs.slice().sort((a, b) => b.population * (0.5 + b.infrastructure / 100) - a.population * (0.5 + a.infrastructure / 100));
      const prov = sorted[Math.floor(noise('aiconsp', c.id, day) * Math.min(3, sorted.length)) % Math.min(3, sorted.length)];
      // Pick a building based on needs
      let wanted: BuildingType;
      const shortages = (['electricity', 'food'] as const).filter((r) => c.resources[r].shortage > 0.08);
      if (shortages.includes('electricity') && noise('aib', c.id, day) < 0.6) wanted = 'powerPlant';
      else if (shortages.includes('food') && noise('aib', c.id, day) < 0.5) wanted = 'farm';
      else if (c.unemployment > c.naturalUnemployment + 2.5 && noise('aib', c.id, day) < 0.6) wanted = 'civilianFactory';
      else if ((c.spending.research > 0.7 || c.educationIndex > 0.55) && noise('aib', c.id, day) < 0.45) wanted = 'researchCentre';
      else if (c.healthIndex < 0.62 && noise('aib', c.id, day) < 0.4) wanted = 'hospital';
      else if (noise('aib', c.id, day) < 0.5) wanted = 'university';
      else wanted = 'civilianFactory';
      const order: BuildingType[] = [wanted, 'university', 'hospital', 'road', 'civilianFactory', 'farm', 'mine'];
      for (const b of order) {
        const def = BUILDING_DEFS[b];
        if (c.treasury < def.cost * 7) continue;
        if ((prov.buildings[b] ?? 0) >= def.max) continue;
        if (b === wanted && c.spending.military > 6 && atWarNow) continue;
        const res = startConstruction(state, c.id, prov.id, b);
        if (res.ok) break;
      }
    }
  }

  // ---- Diplomacy ----
  if (noise('aidiplo', c.id, day) > 0.55) return;
  const others = Object.values(state.countries).filter((o) => o.alive && o.id !== c.id);
  if (others.length === 0) return;
  // Sanctions on hostile rivals
  for (let i = 0; i < 2; i++) {
    const o = others[Math.floor(noise('aisanc', c.id, day, i) * others.length) % others.length];
    const r = getRelation(state, c.id, o.id);
    if (r.score <= -55 && !r.alliance && !state.sanctions[`${c.id}>${o.id}`] && atWar(state, c.id, o.id) === false) {
      if (noise('aisancp', c.id, o.id, day) < 0.28) {
        imposeSanctions(state, c.id, o.id);
        break;
      }
    }
  }
  // Treaty offers
  const playerId = state.meta.playerCountryId;
  const target = others[Math.floor(noise('aitarget', c.id, day, state.meta.seed) * others.length) % others.length];
  if (!target) return;
  const rel = getRelation(state, c.id, target.id);
  if (atWar(state, c.id, target.id)) return;
  const candidates: TreatyType[] = [];
  if (!rel.trade && rel.score >= 30) candidates.push('trade');
  if (!rel.nap && rel.score >= 18) candidates.push('nonAggression');
  if (!rel.alliance && rel.score >= 62) candidates.push('alliance');
  if (rel.alliance && !rel.defense && rel.score >= 72) candidates.push('defense');
  if (rel.defense && rel.score >= 62 && !state.access[`${c.id}>${target.id}`]) candidates.push('militaryAccess');
  if (candidates.length > 0) {
    const type = candidates[Math.floor(noise('aitreaty', c.id, target.id, day) * candidates.length) % candidates.length];
    if (target.id === playerId) {
      const pendingToPlayer = Object.values(state.proposals).filter((p) => p.toId === playerId && p.status === 'pending');
      if (pendingToPlayer.length < 3 && !pendingToPlayer.some((p) => p.fromId === c.id)) {
        if (noise('aioffer', c.id, target.id, day) < 0.22) {
          const label = treatyLabel(type);
          const text = `${c.name} proposes a ${label.toLowerCase()} with your government. Relations stand at ${Math.round(rel.score)} and their foreign-policy style is ${c.personality}.`;
          createProposal(state, c.id, playerId, type, text, {}, 21);
        }
      }
    } else {
      // AI-to-AI: offer only when the recipient would accept, with some randomness
      const decision = aiTreatyDecision(state, c.id, target.id, type);
      if (decision.accept && noise('aiprop', c.id, target.id, day) < 0.3) {
        proposeTreaty(state, c.id, target.id, type);
      }
    }
  } else if (rel.score > -10 && rel.score < 45 && noise('aiimp', c.id, day) < 0.25) {
    // Friendly diplomatic initiative towards a neutral country
    improveRelations(state, c.id, target.id);
  }
}

/** Build country adjacency graph (land + short sea links). */
function buildAdjacency(state: GameState): Map<string, Set<string>> {
  const world = getWorld();
  const adj = new Map<string, Set<string>>();
  const link = (a: string, b: string) => {
    if (a === b) return;
    let sa = adj.get(a);
    if (!sa) adj.set(a, (sa = new Set()));
    sa.add(b);
    let sb = adj.get(b);
    if (!sb) adj.set(b, (sb = new Set()));
    sb.add(a);
  };
  const addEdges = (edges: number[][]) => {
    for (const e of edges) {
      const pa = world.provinceByIdx[e[0]];
      const pb = world.provinceByIdx[e[1]];
      if (!pa || !pb) continue;
      const oa = state.provinces[pa.id]?.ownerId;
      const ob = state.provinces[pb.id]?.ownerId;
      if (oa && ob && oa !== ob) link(oa, ob);
    }
  };
  addEdges(world.graph.land);
  // Sea adjacency only for countries with a coast (any sea edge connects coastal provinces)
  addEdges(world.graph.sea);
  return adj;
}

function borderTargets(state: GameState, attackerId: string, targetId: string): string[] {
  const world = getWorld();
  const adjIdx = new Map<number, number[]>();
  const add = (edges: number[][]) => {
    for (const e of edges) {
      const [a, b] = e;
      const arr = adjIdx.get(a);
      if (arr) arr.push(b);
      else adjIdx.set(a, [b]);
    }
  };
  add(world.graph.land);
  add(world.graph.sea);
  const attackerProvs = ownedProvinces(state, attackerId);
  const bordering = new Set<string>();
  for (const ap of attackerProvs) {
    for (const n of adjIdx.get(ap.idx) ?? []) {
      const sp = world.provinceByIdx[n];
      if (!sp) continue;
      const p = state.provinces[sp.id];
      if (p && p.coreOwnerId === targetId) bordering.add(p.id);
    }
  }
  const list = [...bordering].map((id) => state.provinces[id]).filter(Boolean) as Province[];
  list.sort((a, b) => b.victoryPoints + (b.isCapital ? 20 : 0) - (a.victoryPoints + (a.isCapital ? 20 : 0)));
  if (list.length === 0) {
    const target = state.countries[targetId];
    if (target?.capitalProvinceId && state.provinces[target.capitalProvinceId]) return [target.capitalProvinceId];
  }
  return list.slice(0, 2).map((p) => p.id);
}

/** Every 5 days: consider war authorisation requests (routed through the Department of War). */
function aiMilitary(state: GameState, c: Country, adj: Map<string, Set<string>>): void {
  const day = state.meta.day;
  if (c.id === state.meta.playerCountryId || !c.alive) return;
  if (day < 46) return;
  const scenario = SCENARIOS[state.meta.scenarioId];
  const diff = DIFFICULTIES[state.meta.difficulty];
  const pers = c.personality;
  if (!['expansionist', 'opportunistic', 'militaristic', 'defensive', 'economic'].includes(pers)) return;
  if (c.demilitarizedUntilDay > day) return;
  if (c.warExhaustion > 38) return;
  if (warsOf(state, c.id).length >= (pers === 'expansionist' || pers === 'opportunistic' ? 2 : 1)) return;
  if (c.treasury < Math.max(10, c.gdp * 0.01)) return;
  if (ownedProvinces(state, c.id).length === 0) return;
  const activeCount = activeWars(state).length;
  if (activeCount >= 14) return;
  const neighbors = [...(adj.get(c.id) ?? [])];
  if (neighbors.length === 0) return;
  const playerId = state.meta.playerCountryId;

  const aggression = (pers === 'expansionist' ? 1.15 : pers === 'opportunistic' ? 0.9 : pers === 'militaristic' ? 0.75 : pers === 'defensive' ? 0.4 : 0.3) * scenario.aggression * diff.aiAggression;
  const warChance = 0.16 * aggression;
  if (noise('aidecl', c.id, day, state.meta.seed) > warChance) return;

  let best: { target: Country; score: number; ratio: number } | null = null;
  for (const tid of neighbors) {
    const t = state.countries[tid];
    if (!t?.alive || tid === c.id) continue;
    if (atWar(state, c.id, tid)) continue;
    const r = getRelation(state, c.id, tid);
    if (r.alliance || r.defense) continue;
    // Non-aggression pacts are respected except by the most aggressive leaders facing an implacable rival
    if (r.nap && !(pers === 'expansionist' && r.score <= -70)) continue;
    if (warsOf(state, tid).length >= 2) continue;
    if (t.demilitarizedUntilDay > day) continue;
    if (r.score > (pers === 'defensive' ? -60 : -42)) continue;
    if (tid === playerId) {
      const grace = diff.aiGraceDays + (state.meta.scenarioId === 'flashpoint_2026' ? 0 : 30);
      if (day < grace) continue;
    }
    // Strength ratio: own + allies vs target + their allies (risk adjusted)
    const { own, enemy } = roughStrength(state, c.id, tid);
    const ratio = own / enemy;
    const needed = pers === 'defensive' ? 1.55 : pers === 'economic' ? 1.35 : pers === 'expansionist' ? 1.12 : 1.2;
    if (ratio < needed) continue;
    const score = -r.score + ratio * 15 - (tid === playerId ? 12 : 0) + (pers === 'expansionist' ? 20 : 0);
    if (!best || score > best.score) best = { target: t, score, ratio };
  }
  if (!best) return;
  const target = best.target;
  let goal: WarAuthorisation['goal'];
  const claims = borderTargets(state, c.id, target.id);
  if (pers === 'expansionist' || pers === 'opportunistic') goal = claims.length > 0 ? 'conquer' : 'punitive';
  else if (pers === 'militaristic') goal = noise('aigoal', c.id, target.id, day) < 0.5 ? 'regime' : 'punitive';
  else goal = 'punitive';
  if (goal === 'conquer' && claims.length === 0) goal = 'punitive';
  requestWarAuthorisation(state, c.id, target.id, goal, goal === 'conquer' ? claims : []);
}

function roughStrength(state: GameState, countryId: string, targetId: string): { own: number; enemy: number } {
  const c = state.countries[countryId];
  const t = state.countries[targetId];
  let own = Math.max(1, c.militaryStrength);
  let enemy = Math.max(1, t.militaryStrength);
  for (const [key, r] of Object.entries(state.relations)) {
    const sep = key.indexOf('|');
    const a = key.slice(0, sep);
    const b = key.slice(sep + 1);
    if (a !== targetId && b !== targetId) continue;
    const other = a === targetId ? b : a;
    if (!state.countries[other]?.alive || other === countryId) continue;
    if (r.alliance) enemy += state.countries[other].militaryStrength * 0.55;
    else if (r.defense) enemy += state.countries[other].militaryStrength * 0.35;
  }
  for (const [key, r] of Object.entries(state.relations)) {
    if (!r.alliance) continue;
    const sep = key.indexOf('|');
    const a = key.slice(0, sep);
    const b = key.slice(sep + 1);
    if (a !== countryId && b !== countryId) continue;
    const other = a === countryId ? b : a;
    if (!state.countries[other]?.alive || other === targetId) continue;
    if (atWar(state, other, targetId)) continue;
    own += state.countries[other].militaryStrength * 0.35;
  }
  return { own, enemy };
}

/** Daily AI pass. Deterministic scheduling by country id hash. */
export function runDailyAI(state: GameState, byOwner: Map<string, Province[]>): void {
  const day = state.meta.day;
  if (day === 0) return;
  let adj: Map<string, Set<string>> | null = null;
  const active = Object.values(state.countries).filter((c) => c.alive && c.id !== state.meta.playerCountryId);
  for (const c of active) {
    if ((day + (hashStr(c.id) % 9)) % 9 === 0) {
      aiThink(state, c, byOwner);
    }
    if (day > 45 && (day + (hashStr(`mil:${c.id}`) % 5)) % 5 === 0) {
      if (!adj) adj = buildAdjacency(state);
      aiMilitary(state, c, adj);
    }
  }
}
