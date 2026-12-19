import { beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import type { GameState, SeedCity, SeedData, WorldGraph } from '../types';
import { setWorldData } from './worldData';
import { createInitialState } from './init';
import { advanceDay, advanceDays } from './engine';
import { computeBudget } from './economy';
import { availableTechs, canStartResearch } from './research';
import { BUILDING_DEFS } from './constants';
import { activeWars, countryUnits, getRelation, ownedProvinces } from './core';
import {
  breakTreatyAction,
  cancelConstructionAction,
  cancelResearchAction,
  grantAccessAction,
  improveRelationsAction,
  imposeSanctionsAction,
  liftSanctionsAction,
  proposeTreatyAction,
  requestPeaceTalksAction,
  requestWarAuthorisationAction,
  resolveEventAction,
  respondProposalAction,
  revokeAccessAction,
  sendAidAction,
  setDoctrineAction,
  setPolicy,
  setSpending,
  setStandingOrdersAction,
  setStockpileTargetAction,
  setTaxRate,
  setWarDirectiveAction,
  startConstructionAction,
  startIntelAction,
  startResearchAction,
  tradeResourceAction,
  upgradeAgencyAction,
} from './actions';
import { createProposal } from './diplomacy';
import { getPendingPlayerEvent } from './events';
import { warSideOf } from './core';
import { targetableProvinces } from './warDepartment';

function loadJson<T>(name: string): T {
  const p = path.resolve(process.cwd(), 'public', 'data', name);
  return JSON.parse(fs.readFileSync(p, 'utf8')) as T;
}

beforeAll(() => {
  setWorldData(loadJson<SeedData>('seed.json'), loadJson<WorldGraph>('graph.json'), loadJson<SeedCity[]>('cities.json'));
});

function fresh(player = 'USA', difficulty: 'easy' | 'normal' | 'hard' | 'expert' = 'normal'): GameState {
  return createInitialState(player, difficulty, 'modern_2026');
}

void advanceDay;

function stripMeta(state: GameState): string {
  const { createdAt: _createdAt, ...meta } = state.meta;
  void _createdAt;
  return JSON.stringify({ ...state, meta });
}

describe('world bootstrapping', () => {
  it('creates a full deterministic world for the player country', () => {
    const a = fresh();
    const b = fresh();
    expect(Object.keys(a.countries).length).toBe(258);
    expect(Object.keys(a.provinces).length).toBe(4603);
    expect(a.meta.playerCountryId).toBe('USA');
    expect(a.meta.day).toBe(0);
    expect(a.countries.USA.alive).toBe(true);
    expect(a.countries.USA.capitalProvinceId).toBeTruthy();
    expect(a.provinces[a.countries.USA.capitalProvinceId].ownerId).toBe('USA');
    expect(a.history.length).toBeGreaterThan(0);
    expect(stripMeta(a)).toBe(stripMeta(b));
    // Population & GDP are derived from owned provinces.
    const usa = a.countries.USA;
    const provs = ownedProvinces(a, 'USA');
    expect(provs.length).toBeGreaterThan(20);
    const provPop = provs.reduce((s, p) => s + p.population, 0);
    const provGdp = provs.reduce((s, p) => s + p.gdp, 0);
    expect(usa.population).toBeCloseTo(provPop, 0);
    expect(Math.abs(usa.gdp - provGdp)).toBeLessThan(1e-3 * Math.max(1, provGdp) + 1);
  });

  it('rejects unknown player countries', () => {
    expect(() => fresh('ZZZ')).toThrow();
  });

  it('advances the simulation deterministically with finite totals', () => {
    const a = fresh();
    const b = fresh();
    advanceDays(a, 45);
    advanceDays(b, 45);
    expect(a.meta.day).toBe(45);
    expect(stripMeta(a)).toBe(stripMeta(b));
    for (const id of ['USA', 'CHN', 'RUS', 'FRA', 'BRA']) {
      const c = a.countries[id];
      expect(c.alive).toBe(true);
      expect(Number.isFinite(c.treasury)).toBe(true);
      expect(Number.isFinite(c.gdp)).toBe(true);
      expect(c.gdp).toBeGreaterThan(0);
      expect(Number.isFinite(c.population)).toBe(true);
      expect(c.population).toBeGreaterThan(0);
    }
  });

  it('tracks the UTC calendar from day zero', () => {
    const s = fresh();
    advanceDays(s, 31);
    expect(s.meta.day).toBe(31);
    expect(s.history.length).toBeGreaterThan(0);
  });
});

describe('budget, taxes and spending', () => {
  it('adjusts tax rates within bounds and raises projected revenue', () => {
    const s = fresh();
    const c = s.countries.USA;
    // Use a direct budget comparison at two income tax rates.
    const before = c.taxRates.income;
    const low = computeBudget({ ...c, taxRates: { ...c.taxRates, income: 10 } }, c.gdp, 100, 0, false, 'normal');
    const high = computeBudget({ ...c, taxRates: { ...c.taxRates, income: 40 } }, c.gdp, 100, 0, false, 'normal');
    expect(high.revenue).toBeGreaterThan(low.revenue);
    const res = setTaxRate(s, 'income', 40);
    expect(res.ok).toBe(true);
    expect(c.taxRates.income).toBe(40);
    setTaxRate(s, 'income', 999);
    expect(c.taxRates.income).toBeLessThanOrEqual(65);
    setTaxRate(s, 'income', before);
  });

  it('changes spending and policy through actions', () => {
    const s = fresh();
    const c = s.countries.USA;
    expect(setSpending(s, 'military', 3.5).ok).toBe(true);
    expect(c.spending.military).toBeCloseTo(3.5, 2);
    setSpending(s, 'military', 100);
    expect(c.spending.military).toBeLessThanOrEqual(20);
    expect(setPolicy(s, 'trade', 75).ok).toBe(true);
    expect(c.policies.trade).toBe(75);
    setPolicy(s, 'trade', -20);
    expect(c.policies.trade).toBe(0);
  });

  it('collects monthly revenue and updates history', () => {
    const s = fresh();
    const c = s.countries.USA;
    const histBefore = s.history.length;
    const gdpBefore = c.gdp;
    advanceDays(s, 32);
    const histAfter = s.history.length;
    expect(histAfter).toBeGreaterThan(histBefore);
    expect(Number.isFinite(c.treasury)).toBe(true);
    expect(c.gdp).toBeGreaterThan(gdpBefore * 0.9);
  });
});

describe('construction, research and intelligence', () => {
  it('starts, progresses and completes a building project', () => {
    const s = fresh();
    const c = s.countries.USA;
    c.treasury = 5000;
    const prov = ownedProvinces(s, 'USA').find((p) => (p.buildings.road ?? 0) < BUILDING_DEFS.road.max)!;
    expect(prov).toBeTruthy();
    const treasuryBefore = c.treasury;
    const roadsBefore = prov.buildings.road ?? 0;
    const res = startConstructionAction(s, prov.id, 'road');
    expect(res.ok).toBe(true);
    expect(c.treasury).toBeLessThan(treasuryBefore);
    const orderId = Object.values(s.construction).find((o) => o.countryId === 'USA' && o.provinceId === prov.id)!.id;
    advanceDays(s, 60);
    expect(s.construction[orderId]).toBeUndefined();
    expect(s.provinces[prov.id].buildings.road ?? 0).toBe(roadsBefore + 1);
  });

  it('cancels construction with a partial refund', () => {
    const s = fresh();
    const c = s.countries.USA;
    c.treasury = 5000;
    const prov = ownedProvinces(s, 'USA').find((p) => (p.buildings.airport ?? 0) < BUILDING_DEFS.airport.max)!;
    const res = startConstructionAction(s, prov.id, 'airport');
    const order = Object.values(s.construction).find((o) => o.countryId === 'USA' && o.provinceId === prov.id)!;
    const treasury = c.treasury;
    const cancel = cancelConstructionAction(s, order.id);
    expect(cancel.ok).toBe(true);
    expect(c.treasury).toBeGreaterThan(treasury);
    expect(s.construction[order.id]).toBeUndefined();
  });

  it('starts, progresses and completes research; rejects unavailable techs', () => {
    const s = fresh();
    const c = s.countries.USA;
    c.treasury = 100000;
    const tech = availableTechs(c)[0];
    expect(tech).toBeTruthy();
    expect(canStartResearch(s, 'USA', tech.id).ok).toBe(true);
    // Unknown tech is rejected.
    expect(startResearchAction(s, 'no-such-tech').ok).toBe(false);
    expect(startResearchAction(s, tech.id).ok).toBe(true);
    expect(c.research.active.some((r) => r.techId === tech.id)).toBe(true);
    // The same tech cannot be queued twice.
    expect(startResearchAction(s, tech.id).ok).toBe(false);
    // Finish via direct progress injection then daily research tie-up.
    const slot = c.research.active.find((r) => r.techId === tech.id)!;
    slot.progress = 999999;
    advanceDays(s, 3);
    expect(c.research.completed).toContain(tech.id);
  });

  it('cancels research with a partial refund', () => {
    const s = fresh();
    const c = s.countries.USA;
    c.treasury = 100000;
    const tech = availableTechs(c)[0];
    expect(startResearchAction(s, tech.id).ok).toBe(true);
    const t = c.treasury;
    expect(cancelResearchAction(s, tech.id).ok).toBe(true);
    expect(c.research.active.length).toBe(0);
    expect(c.treasury).toBeGreaterThan(t);
  });

  it('runs intel missions and upgrades the agency', () => {
    const s = fresh();
    const c = s.countries.USA;
    c.treasury = 10000;
    const lvl = c.agencyLevel;
    c.agencyLevel = 1;
    const up = upgradeAgencyAction(s);
    expect(up.ok).toBe(true);
    expect(c.agencyLevel).toBe(2);
    c.agencyLevel = lvl;
    c.treasury = 10000;
    const res = startIntelAction(s, 'recon_economy', 'MEX');
    expect(res.ok).toBe(true);
    const mission = Object.values(s.intel).find((m) => m.countryId === 'USA')!;
    expect(mission).toBeTruthy();
    advanceDays(s, 40);
    const done = s.intel[mission.id];
    expect(done?.status ?? 'pruned').toBe('done');
    if (done) {
      expect(done.daysLeft).toBeLessThanOrEqual(0);
      expect(done.result).toBeTruthy();
    }
    // A missing target is rejected for targeted missions.
    expect(startIntelAction(s, 'recon_economy').ok).toBe(false);
  });
});

describe('diplomacy and proposals', () => {
  it('improves relations, applies sanctions and sends aid', () => {
    const s = fresh();
    const c = s.countries.USA;
    c.treasury = 5000;
    const before = getRelation(s, 'USA', 'MEX').score;
    const imp = improveRelationsAction(s, 'MEX');
    expect(imp.ok).toBe(true);
    expect(getRelation(s, 'USA', 'MEX').score).toBeGreaterThan(before);

    const san = imposeSanctionsAction(s, 'MEX');
    expect(san.ok).toBe(true);
    expect(s.sanctions['USA>MEX']).toBe(1);
    expect(imposeSanctionsAction(s, 'MEX').ok).toBe(false);
    expect(liftSanctionsAction(s, 'MEX').ok).toBe(true);
    expect(s.sanctions['USA>MEX']).toBeUndefined();

    const treasury = c.treasury;
    const aid = sendAidAction(s, 'MEX', 50);
    expect(aid.ok).toBe(true);
    expect(c.treasury).toBeLessThan(treasury);
  });

  it('grants and revokes military access', () => {
    const s = fresh();
    expect(grantAccessAction(s, 'MEX').ok).toBe(true);
    expect(s.access['USA>MEX']).toBe(1);
    expect(revokeAccessAction(s, 'MEX').ok).toBe(true);
    expect(s.access['USA>MEX']).toBeUndefined();
  });

  it('proposes treaties and handles incoming proposals', () => {
    const s = fresh();
    // The USA has friendly relations with the UK: a trade agreement should be acceptable.
    const res = proposeTreatyAction(s, 'GBR', 'trade');
    expect(res.ok).toBe(true);
    expect(getRelation(s, 'USA', 'GBR').trade).toBe(true);
    const broken = breakTreatyAction(s, 'GBR', 'trade');
    expect(broken.ok).toBe(true);
    expect(getRelation(s, 'USA', 'GBR').trade).toBe(false);

    // Incoming proposal channel.
    const prop = createProposal(s, 'MEX', 'USA', 'nonAggression', 'Mexico offers a non-aggression pact.', {});
    const incoming = Object.values(s.proposals).filter((p) => p.toId === 'USA' && p.status === 'pending');
    expect(incoming.some((p) => p.id === prop.id)).toBe(true);
    const accepted = respondProposalAction(s, prop.id, true);
    expect(accepted.ok).toBe(true);
    expect(s.proposals[prop.id].status).toBe('accepted');
    expect(getRelation(s, 'USA', 'MEX').nap).toBe(true);
  });
});

describe('Department of War delegation', () => {
  it('sets doctrine and standing orders; declares war only after the department approves', () => {
    const s = fresh();
    const c = s.countries.USA;
    c.treasury = 50000;
    expect(setDoctrineAction(s, 'offensive').ok).toBe(true);
    expect(c.warDepartment.doctrine).toBe('offensive');
    expect(setStandingOrdersAction(s, 'advance').ok).toBe(true);
    expect(c.warDepartment.standingOrders).toBe('advance');

    // Conquering requires explicit claims.
    expect(requestWarAuthorisationAction(s, 'MEX', 'conquer', []).ok).toBe(false);
    const claims = targetableProvinces(s, 'MEX').slice(0, 2).map((p) => p.id);
    expect(claims.length).toBeGreaterThan(0);
    const warCountBefore = activeWars(s).length;
    const res = requestWarAuthorisationAction(s, 'MEX', 'conquer', claims);
    expect(res.ok).toBe(true);
    expect(activeWars(s).length).toBeGreaterThan(warCountBefore);
    const auth = c.warDepartment.authorisations[0];
    expect(auth.status).toBe('approved');
    expect(auth.goal).toBe('conquer');

    const war = activeWars(s).find((w) => w.attackers.some((x) => x.countryId === 'USA') || w.defenders.some((x) => x.countryId === 'USA'))!;
    expect(war).toBeTruthy();
    const directive = c.warDepartment.warDirectives[war.id];
    expect(directive).toBeTruthy();
    expect(directive.claimProvinceIds.sort()).toEqual(claims.slice().sort());

    // Directive changes are routed through the department API.
    const upd = setWarDirectiveAction(s, war.id, { stance: 'press_aims', claimProvinceIds: claims, wantReparations: true, wantDemilitarise: false });
    expect(upd.ok).toBe(true);
    expect(c.warDepartment.warDirectives[war.id].wantReparations).toBe(true);
    expect(c.warDepartment.warDirectives[war.id].stance).toBe('press_aims');
  });

  it('refuses authorisation without casus belli against a friendly ally and keeps the refusal on record', () => {
    const s = fresh();
    const c = s.countries.USA;
    c.treasury = 50000;
    // The UK is a close ally of the USA; an unprovoked punitive war should be refused.
    const res = requestWarAuthorisationAction(s, 'GBR', 'punitive', []);
    expect(res.ok).toBe(false);
    const auth = c.warDepartment.authorisations[0];
    expect(auth.status).toBe('refused');
    expect(auth.response.length).toBeGreaterThan(0);
    expect(activeWars(s).some((w) => w.attackers.some((x) => x.countryId === 'USA') && w.defenders.some((x) => x.countryId === 'GBR'))).toBe(false);
  });

  it('runs a war with department-commanded units and captures provinces', () => {
    const s = fresh();
    const c = s.countries.USA;
    c.treasury = 50000;
    expect(countryUnits(s, 'USA').length).toBeGreaterThan(0);
    const claims = targetableProvinces(s, 'MEX').slice(0, 2).map((p) => p.id);
    const res = requestWarAuthorisationAction(s, 'MEX', 'conquer', claims);
    expect(res.ok).toBe(true);
    const war = activeWars(s).find((w) => w.attackers.some((x) => x.countryId === 'USA') && w.defenders.some((x) => x.countryId === 'MEX'))!;
    expect(war).toBeTruthy();
    const directiveBefore = c.warDepartment.warDirectives[war.id].wantReparations;
    void directiveBefore;

    // Run the war day by day: the department should move units, fight battles and take claimed ground.
    let sawBattle = false;
    let captured = 0;
    for (let d = 0; d < 120 && s.wars[war.id]?.status === 'active'; d++) {
      c.treasury = Math.max(c.treasury, 2000);
      advanceDay(s);
      if (Object.values(s.battles).some((b) => b.warId === war.id)) sawBattle = true;
      captured = claims.filter((pid) => s.provinces[pid].ownerId === 'USA').length;
      if (sawBattle && captured > 0) break;
    }
    expect(sawBattle).toBe(true);
    expect(captured).toBeGreaterThan(0);
    expect(c.warDepartment.lastReport).toContain(war.name);
    expect(Number.isFinite(c.warExhaustion)).toBe(true);
    // Requesting peace is routed through the department as a request and never throws.
    const peace = requestPeaceTalksAction(s, war.id);
    expect(typeof peace.ok).toBe('boolean');
    expect(typeof peace.message).toBe('string');
  });

  it('executes a negotiated peace when seeking peace through the department', () => {
    const s = fresh();
    const c = s.countries.USA;
    c.treasury = 50000;
    const claims = targetableProvinces(s, 'MEX').slice(0, 1).map((p) => p.id);
    const auth = requestWarAuthorisationAction(s, 'MEX', 'conquer', claims);
    expect(auth.ok).toBe(true);
    const war = activeWars(s).find((w) => w.defenders.some((x) => x.countryId === 'MEX'))!;
    expect(war).toBeTruthy();
    expect(setWarDirectiveAction(s, war.id, { stance: 'seek_peace' }).ok).toBe(true);
    // The department opens talks; a white peace is acceptable to both sides at the outset.
    const peace = requestPeaceTalksAction(s, war.id);
    expect(peace.ok).toBe(true);
    expect(s.wars[war.id].status).toBe('ended');
    expect(s.wars[war.id].result).toBeTruthy();
    expect(activeWars(s).some((w) => w.id === war.id)).toBe(false);
    // The state remains coherent and finite after the settlement.
    expect(Number.isFinite(c.treasury)).toBe(true);
    expect(Number.isFinite(s.countries.MEX.treasury)).toBe(true);
  });
});

describe('events and resources', () => {
  it('resolves pending player events through the action API', () => {
    const s = fresh();
    advanceDays(s, 40);
    const ev = getPendingPlayerEvent(s);
    if (ev) {
      const before = s.events.filter((e) => e.id === ev.id).length;
      const res = resolveEventAction(s, ev.id, 0);
      expect(res.ok).toBe(true);
      expect(s.events.find((e) => e.id === ev.id)?.chosen).toBe(0);
      expect(before).toBe(1);
    }
    // Even without a pending event, resolving an unknown id fails gracefully.
    expect(resolveEventAction(s, 'nope', 0).ok).toBe(false);
  });

  it('trades resources and updates stockpile targets', () => {
    const s = fresh();
    const c = s.countries.USA;
    setStockpileTargetAction(s, 'oil', 6);
    expect(c.resources.oil.targetMonths).toBe(6);
    const monthlyOil = Math.max(c.resources.oil.consumption / 12, 0.001);
    c.treasury = Math.max(c.treasury, 2 * monthlyOil * s.market.oil.price * 2);
    const before = c.resources.oil.stockpile;
    const res = tradeResourceAction(s, 'oil', 2);
    expect(res.ok).toBe(true);
    expect(c.resources.oil.stockpile).toBeGreaterThan(before);
    // Trading zero months is rejected.
    expect(tradeResourceAction(s, 'oil', 0).ok).toBe(false);
  });
});

describe('save serialization', () => {
  it('round-trips through JSON and resumes identically', () => {
    const a = fresh();
    advanceDays(a, 20);
    const json = JSON.stringify(a);
    const loaded = JSON.parse(json) as GameState;
    expect(stripMeta(loaded)).toBe(stripMeta(a));
    advanceDays(a, 15);
    advanceDays(loaded, 15);
    expect(stripMeta(loaded)).toBe(stripMeta(a));
  });
});
