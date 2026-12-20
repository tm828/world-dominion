import type { Country, Difficulty, GameState, HistoryPoint, Province, ResourceId } from '../types';
import { DIFFICULTIES, GOVT_DEFS, RESOURCE_BY_ID } from './constants';
import { addEvent, anySanctionsOn, dateFromDay, getTechBonuses, notifyPlayer, techBonus, warsOf } from './core';
import { clamp, noise } from './rng';
import { runMonthlyResources, type ResourceMonthResult } from './resources';

export function countTradeAgreements(state: GameState, countryId: string): number {
  let n = 0;
  for (const [key, r] of Object.entries(state.relations)) {
    if (!r.trade) continue;
    const sep = key.indexOf('|');
    if (key.slice(0, sep) === countryId || key.slice(sep + 1) === countryId) n++;
  }
  return n;
}

export function countryDifficulty(state: GameState, c: Country): Difficulty {
  return c.id === state.meta.playerCountryId ? state.meta.difficulty : 'normal';
}

export function devIndex(pc: number): number {
  // 0..1 development index from GDP per capita (log scale, $350 .. $110k)
  return clamp((Math.log10(Math.max(pc, 350)) - Math.log10(350)) / (Math.log10(110000) - Math.log10(350)), 0.03, 0.98);
}

export function basePotentialFor(c: Country, popGrowthRate: number): number {
  const pc = c.population > 0 ? (c.gdp * 1e6) / c.population : 0;
  const dev = devIndex(pc);
  // Catch-up growth: lower-income economies can grow faster when institutions are stable
  return clamp(1.1 + 2.5 * dev + 0.45 * (1 - dev) * Math.max(0, popGrowthRate * 1000) + 0.6 * (1 - dev), 1.1, 6.8);
}

export function effectiveTaxBurden(c: Country): number {
  return c.taxRates.income * 0.5 + c.taxRates.corporate * 0.16 + c.taxRates.vat * 0.52 + c.taxRates.tariff * 0.1;
}

/** Government borrowing interest rate (%) including risk premium. */
export function borrowingRate(c: Country, atWarNow: boolean): number {
  const ratio = c.gdp > 0 ? c.debt / c.gdp : 0;
  const risk = clamp((ratio - 0.55) * 2.6, 0, 7) + Math.max(0, c.inflation - 5) * 0.28 + (atWarNow ? 1.3 : 0) + (c.unrest > 60 ? 1.2 : 0);
  return Math.max(0.4, c.interestRate + risk);
}

export function computeBudget(c: Country, gdp: number, importsAnnual: number, resourceRevenue: number, atWarNow: boolean, difficulty: Difficulty) {
  const diff = DIFFICULTIES[difficulty];
  const govt = GOVT_DEFS[c.govt];
  const isPlayer = difficulty !== 'normal' || true; // difficulty passed already resolved for player
  void isPlayer;
  const adminNorm = clamp(c.spending.administration / 2.2, 0.2, 2.2);
  const taxEff = (1 - c.corruption * 0.0025) * govt.taxEfficiency * diff.playerTaxEfficiency * (0.88 + 0.12 * adminNorm);
  const income = c.taxRates.income * gdp * 0.5 * taxEff;
  const corporate = c.taxRates.corporate * gdp * 0.16 * taxEff;
  const vat = c.taxRates.vat * gdp * 0.52 * taxEff;
  const tariffs = c.taxRates.tariff * Math.max(0, importsAnnual) * 0.8;
  const other = gdp * 0.03 * (1 - c.corruption * 0.003) * govt.taxEfficiency;
  const revenueBreakdown = { income, corporate, vat, tariffs, resources: resourceRevenue, other };
  const revenue = income + corporate + vat + tariffs + resourceRevenue + other;

  const interest = c.debt * (borrowingRate(c, atWarNow) / 100);
  const sp = c.spending;
  const healthcare = (sp.healthcare / 100) * gdp;
  const education = (sp.education / 100) * gdp;
  const military = (sp.military / 100) * gdp;
  const infrastructure = (sp.infrastructure / 100) * gdp;
  const welfare = (sp.welfare / 100) * gdp;
  const administration = (sp.administration / 100) * gdp;
  const research = (sp.research / 100) * gdp;
  const expenditure = healthcare + education + military + infrastructure + welfare + administration + research + interest;
  return {
    revenueBreakdown,
    revenue,
    expenditure,
    interest,
    balance: revenue - expenditure,
    parts: { healthcare, education, military, infrastructure, welfare, administration, research },
    taxEff,
  };
}

/** Apply an external shock to a country's growth and optionally inflation. */
export function applyGrowthShock(state: GameState, c: Country, delta: number, spreadMonths = 6): void {
  const perMonth = delta / Math.max(1, spreadMonths);
  c.gdpGrowth = clamp(c.gdpGrowth + perMonth, -12, 12);
  c.potentialGrowth = clamp(c.potentialGrowth + perMonth * 0.5, -8, 9);
}

export function countryHistoryPoint(state: GameState, c: Country): HistoryPoint {
  const d = dateFromDay(state.meta.day);
  return {
    day: state.meta.day,
    date: d.dateStr,
    gdp: c.gdp,
    growth: c.gdpGrowth,
    inflation: c.inflation,
    debt: c.debt,
    debtRatio: c.gdp > 0 ? (c.debt / c.gdp) * 100 : 0,
    balance: c.balance,
    revenue: c.revenue,
    expenditure: c.expenditure,
    unemployment: c.unemployment,
    approval: c.approval,
    stability: c.stability,
    treasury: c.treasury,
    population: c.population,
    militarySpend: (c.spending.military / 100) * c.gdp,
    totalSpend: c.expenditure,
  };
}

/**
 * Monthly economy + society + demography pass for every alive country.
 * Produces consistent, interconnected updates (budget -> debt -> approval -> stability -> growth...).
 */
export function runMonthlyEconomy(state: GameState, byOwner: Map<string, Province[]>): void {
  const day = state.meta.day;
  const alive = Object.values(state.countries).filter((c) => c.alive);
  const resResults: Map<string, ResourceMonthResult> = runMonthlyResources(state, byOwner);
  const playerId = state.meta.playerCountryId;
  const date = dateFromDay(day);

  // First: aggregate population and GDP from provinces (ownership may have changed).
  for (const c of alive) {
    const provs = byOwner.get(c.id) ?? [];
    let pop = 0;
    let gdp = 0;
    for (const p of provs) {
      pop += p.population;
      gdp += p.gdp;
    }
    c.population = pop;
    c.gdp = gdp;
  }

  // Global conditions (drifts monthly, deterministic)
  const globalCycle = 0.5 * Math.sin((day + 90) / 420) + 0.35 * Math.sin((day + 40) / 170);
  const priorMarketTrend = state.market.oil.trend;

  for (const c of alive) {
    const provs = byOwner.get(c.id) ?? [];
    if (provs.length === 0) continue;
    const rr = resResults.get(c.id) ?? { revenue: 0, exportValue: 0, importValue: 0, shortageDrag: 0, shortages: {} };
    const isPlayer = c.id === playerId;
    const diffId = isPlayer ? state.meta.difficulty : 'normal';
    const diff = DIFFICULTIES[diffId];
    const govt = GOVT_DEFS[c.govt];
    const tb = getTechBonuses(c);
    const wars = warsOf(state, c.id);
    const atWarNow = wars.length > 0;
    const pop = Math.max(1, c.population);
    const gdp = Math.max(1, c.gdp);
    const pc = (gdp * 1e6) / pop;
    const dev = devIndex(pc);

    // ---- Budget ----
    if (!c.revenueBreakdown) c.revenueBreakdown = { income: 0, corporate: 0, vat: 0, tariffs: 0, resources: 0, other: 0 };
    const importsAnnualPrev = c.imports > 0 ? c.imports : gdp * 0.12;
    const budget = computeBudget(c, gdp, importsAnnualPrev, rr.revenue, atWarNow, diffId);
    c.revenueBreakdown = budget.revenueBreakdown;
    c.revenue = budget.revenue;
    c.expenditure = budget.expenditure;
    c.balance = budget.balance;

    // Non-resource trade + resource trade = exports / imports
    const tradeCount = countTradeAgreements(state, c.id);
    const sanctions = anySanctionsOn(state, c.id).length;
    const tradePolicy = c.policies.trade / 100;
    const tradeBonus = 1 + Math.min(0.22, tradeCount * 0.02) + (tb.tradeEfficiency ?? 0) + (tradePolicy - 0.5) * 0.1 - Math.min(0.3, sanctions * 0.06);
    c.exports = gdp * 0.1 * tradeBonus + rr.exportValue;
    c.imports = gdp * 0.1 + rr.importValue;

    // Treasury and debt
    c.treasury += budget.balance / 12;
    if (c.treasury < 0) {
      c.debt += -c.treasury;
      c.treasury = 0;
    } else if (c.debt > 0 && c.treasury > (c.expenditure / 12) * 3) {
      // Automatic debt reduction with excess cash above a 3-month buffer
      const buffer = (c.expenditure / 12) * 3;
      const repay = Math.min(c.debt, (c.treasury - buffer) * 0.5);
      if (repay > 0) {
        c.treasury -= repay;
        c.debt -= repay;
      }
    }
    const debtRatio = c.debt / gdp;
    const deficitRatio = c.balance / gdp;

    // ---- Growth ----
    const sp = c.spending;
    const healthN = sp.healthcare / 6;
    const eduN = sp.education / 5;
    const infraN = sp.infrastructure / 3.5;
    const rndN = sp.research / 1.0;
    const adminN = sp.administration / 2.2;
    const welfareN = c.policies.welfare / 100;
    const milN = sp.military / 3;

    const popGrowthAnnual = (c.birthRate - c.deathRate + c.netMigration) / 1000;
    const basePotential = basePotentialFor(c, popGrowthAnnual);
    const effTax = effectiveTaxBurden(c);
    const taxDrag = Math.max(0, effTax - 0.36) * 0.22 + Math.max(0, effTax - 0.48) * 0.45;
    const corruptionDrag = Math.pow(c.corruption / 100, 2) * 0.9;
    const unrestDrag = Math.pow(c.unrest / 100, 2) * 1.25;
    const sanctionsDrag = Math.min(1.2, sanctions * 0.35);
    const debtOverhang = clamp((debtRatio - 1.2) * 0.55, 0, 1.0);
    let warDrag = 0;
    if (atWarNow) {
      warDrag = 0.75 + (c.warExhaustion / 100) * 0.6;
    }

    let potential =
      basePotential +
      0.7 * Math.tanh(infraN - 1) +
      0.55 * Math.tanh(eduN - 1) +
      0.45 * Math.tanh(rndN - 1) +
      0.35 * Math.tanh(healthN - 1) +
      (tb.productivity ?? 0) * 1.6 +
      (tb.growth ?? 0) * 2.2 +
      ((tb.tradeEfficiency ?? 0) * 1.2) +
      (tradePolicy - 0.5) * 0.8 +
      Math.min(0.4, tradeCount * 0.05) +
      (c.policies.business / 100 - 0.5) * 1.0 -
      (c.policies.environment / 100 - 0.5) * 0.4 -
      (c.policies.welfare / 100 - 0.5) * 0.25 -
      (c.policies.conscription / 100) * 0.6 -
      (c.policies.justice / 100 - 0.5) * 0.15 +
      (isPlayer ? diff.playerGrowth : 0) -
      taxDrag -
      corruptionDrag -
      unrestDrag -
      sanctionsDrag -
      debtOverhang -
      warDrag -
      rr.shortageDrag * 0.9 -
      (c.demilitarizedUntilDay > day ? 0.2 : 0) +
      (isPlayer ? 0 : (diff.aiEconomy - 1) * 2.2);
    potential = clamp(potential, -6, 8.5);

    const demandBoost = clamp((c.approval - 50) / 100, -0.6, 0.6) * 0.45;
    const actual = clamp(potential + demandBoost + globalCycle * 0.2 + (noise('growth', c.id, day) - 0.5) * 0.35, -8, 11);
    c.gdpGrowth = clamp(c.gdpGrowth + 0.14 * (actual - c.gdpGrowth), -9, 11);
    c.potentialGrowth = potential;

    // ---- Inflation & monetary policy ----
    const resourceInflation = clamp(priorMarketTrend * 0.16, -0.5, 0.9);
    const demandPressure = clamp((c.gdpGrowth - basePotential) * 0.22, -0.6, 1.4);
    const deficitPressure = Math.max(0, deficitRatio - 0.03) * 9;
    const rateEffect = (c.interestRate - 3) * 0.2;
    const unrestInflation = Math.max(0, c.unrest - 40) / 100 * 0.5;
    const inflationTarget = clamp(2.0 + resourceInflation + demandPressure + deficitPressure - rateEffect + unrestInflation, -2, 45);
    c.inflation = clamp(c.inflation + 0.13 * (inflationTarget - c.inflation) + (noise('infl', c.id, day) - 0.5) * 0.06, -3, 60);

    // ---- Labour market ----
    const naturalTarget = clamp(3.4 + (1 - dev) * 5.2 + (c.policies.conscription / 100) * 1.4 - (c.policies.welfare / 100 - 0.5) * 0.6, 2.2, 20);
    c.naturalUnemployment = clamp(c.naturalUnemployment + 0.12 * (naturalTarget - c.naturalUnemployment), 2, 22);
    const uTarget = clamp(
      c.naturalUnemployment - 0.38 * (c.gdpGrowth - basePotential) - (c.policies.business / 100 - 0.5) * 0.9 - (c.policies.conscription / 100) * 0.6,
      1.2,
      40,
    );
    c.unemployment = clamp(c.unemployment + 0.11 * (uTarget - c.unemployment), 1.2, 42);

    // ---- Politics: approval ----
    const hospitalCount = provs.reduce((s, p) => s + (p.buildings.hospital ?? 0), 0);
    const warWear = atWarNow ? 5 + c.warExhaustion * 0.14 : 0;
    let approvalTarget = 50;
    approvalTarget += clamp(c.gdpGrowth - 2, -4, 4) * 1.7;
    approvalTarget -= Math.max(0, c.inflation - 2.5) * 0.95;
    approvalTarget -= (c.unemployment - c.naturalUnemployment) * 1.4;
    approvalTarget += (healthN - 1) * 4 + (eduN - 1) * 2.5 + (welfareN - 0.5) * 6 + (infraN - 1) * 1.6 + (adminN - 1) * 1.2;
    approvalTarget -= (effTax - 0.3) * 42;
    approvalTarget += (isPlayer ? 0 : 0);
    approvalTarget -= c.unrest * 0.22;
    approvalTarget -= c.corruption * 0.07;
    approvalTarget += govt.id === 'one_party_state' || govt.id === 'absolute_monarchy' ? 7 : govt.id === 'military_government' ? -8 : 0;
    approvalTarget += (c.policies.environment / 100 - 0.5) * 2.4 * (0.4 + dev);
    approvalTarget -= (c.policies.immigration / 100 - 0.5) * 1.8 * (c.unemployment > 8 ? 1.6 : 0.5);
    approvalTarget += (c.policies.justice / 100 - 0.5) * 2.2;
    approvalTarget += (c.policies.conscription / 100 - 0.2) * 5;
    approvalTarget += Math.min(2, hospitalCount * 0.08);
    approvalTarget -= warWear;
    approvalTarget -= Math.min(6, Math.max(0, debtRatio - 1.4) * 3);
    approvalTarget = clamp(approvalTarget, 4, 96);
    c.approval = clamp(c.approval + 0.12 * (approvalTarget - c.approval) + (noise('appr', c.id, day) - 0.5) * 0.5, 3, 97);

    // Opposition & election popularity
    const oppTarget = clamp(100 - c.approval * 0.95 - (atWarNow ? 0 : 6) - (c.approval > 55 ? 8 : 0), 8, 88);
    c.opposition = clamp(c.opposition + 0.1 * (oppTarget - c.opposition), 5, 92);
    c.electionPopularity = clamp(c.approval - c.opposition * 0.22 + (c.trust - 50) * 0.18 + 8, 0, 100);

    // ---- Unrest ----
    const foodShortage = c.resources.food.shortage;
    const energyShortage = (c.resources.electricity.shortage + c.resources.oil.shortage + c.resources.gas.shortage) / 3;
    const unrestTarget = clamp(
      6 +
        Math.max(0, 52 - c.approval) * 0.55 +
        Math.max(0, c.inflation - 4) * 1.25 +
        Math.max(0, c.unemployment - c.naturalUnemployment) * 2.1 +
        (1 - welfareN) * 5 +
        c.corruption * 0.16 +
        (atWarNow ? 4 + c.warExhaustion * 0.32 : 0) +
        Math.max(0, 55 - c.civilLiberties) * 0.28 +
        foodShortage * 22 +
        energyShortage * 10 +
        (c.stability < 40 ? (40 - c.stability) * 0.28 : 0),
      0,
      100,
    );
    c.unrest = clamp(c.unrest + 0.15 * (unrestTarget - c.unrest), 0, 100);

    // ---- Trust, corruption, civil liberties, stability ----
    const trustTarget = clamp(42 + c.approval * 0.34 - c.corruption * 0.24 + c.stability * 0.14 + (c.policies.business / 100 - 0.5) * -4, 5, 95);
    c.trust = clamp(c.trust + 0.1 * (trustTarget - c.trust), 3, 97);

    const corrTarget = clamp(
      22 + (1 - dev) * 34 + (govt.democratic ? 0 : 7) - (adminN - 1) * 6 - (c.educationIndex - 0.5) * 16 + (c.policies.business / 100 - 0.5) * -8,
      3,
      92,
    );
    c.corruption = clamp(c.corruption + 0.06 * (corrTarget - c.corruption) + (noise('corr', c.id, day) - 0.5) * 0.15, 2, 95);

    const libTarget = clamp(
      govt.baseLiberties + (c.policies.justice / 100 - 0.5) * 14 - (c.policies.conscription / 100) * 6 + (atWarNow ? -5 : 0) - (c.unrest > 60 ? 7 : 0) + (c.educationIndex - 0.5) * 10,
      3,
      98,
    );
    c.civilLiberties = clamp(c.civilLiberties + 0.2 * (libTarget - c.civilLiberties), 2, 99);

    const stabTarget = clamp(
      58 +
        (c.approval - 50) * 0.55 +
        (c.trust - 50) * 0.2 -
        (c.unrest - 25) * 0.62 -
        c.corruption * 0.13 +
        (c.civilLiberties - 50) * 0.07 +
        govt.stabilityMod +
        (c.gdpGrowth > 3.5 ? 3 : c.gdpGrowth < 0 ? c.gdpGrowth * 2.2 : 0) -
        (atWarNow ? 6 + c.warExhaustion * 0.15 : 0) +
        (c.electionPopularity > 50 ? 2 : -1),
      4,
      99,
    );
    c.stability = clamp(c.stability + 0.15 * (stabTarget - c.stability), 3, 99);

    // ---- Human development indices ----
    const healthTarget = clamp(0.28 + 0.5 * dev + (healthN - 1) * 0.07 + (tb.health ?? 0) * 0.45 + hospitalCount * 0.0035 - (c.unrest > 60 ? 0.02 : 0), 0.12, 0.98);
    c.healthIndex = clamp(c.healthIndex + 0.06 * (healthTarget - c.healthIndex), 0.1, 0.99);

    const universities = provs.reduce((s, p) => s + (p.buildings.university ?? 0), 0);
    const eduTarget = clamp(0.24 + 0.55 * dev + (eduN - 1) * 0.085 + (tb.research ?? 0) * 0.07 + universities * 0.0045, 0.1, 0.98);
    c.educationIndex = clamp(c.educationIndex + 0.06 * (eduTarget - c.educationIndex), 0.08, 0.99);

    c.livingStandard = clamp(0.12 + 0.46 * dev + 0.2 * c.healthIndex + 0.2 * c.educationIndex + (c.approval - 50) * 0.0006 - (c.unrest / 100) * 0.04, 0.05, 0.99);

    // ---- Demography ----
    const birthTarget = clamp(27 - 17 * dev + (welfareN - 0.5) * 2.5 + (c.livingStandard - 0.5) * 5 - (c.unrest > 55 ? 1.8 : 0), 7, 45);
    c.birthRate = clamp(c.birthRate + 0.06 * (birthTarget - c.birthRate), 6, 48);
    const deathTarget = clamp(14.5 - 7.5 * dev - (healthN - 1) * 1.5 - (tb.health ?? 0) * 5.5 - (c.healthIndex - 0.5) * 4 + (c.unrest > 60 ? 1.6 : 0), 3.5, 22);
    c.deathRate = clamp(c.deathRate + 0.06 * (deathTarget - c.deathRate), 3, 24);
    const migrationTarget = clamp(
      (c.policies.immigration / 100 - 0.35) * 6 + (c.livingStandard - 0.5) * 9 + (c.gdpGrowth - 2) * 0.8 - Math.max(0, c.unrest - 30) * 0.05 - (atWarNow ? 2.5 : 0),
      -14,
      16,
    );
    c.netMigration = clamp(c.netMigration + 0.1 * (migrationTarget - c.netMigration), -16, 18);
    const popGrowth = (c.birthRate - c.deathRate + c.netMigration) / 1000; // annual
    const monthlyPopFactor = Math.max(0.95, 1 + popGrowth / 12);
    for (const p of provs) {
      p.population = Math.max(0, p.population * monthlyPopFactor);
    }
    c.population = provs.reduce((s, p) => s + p.population, 0);

    const age0T = clamp(31 - 16 * dev - (c.birthRate - 15) * 0.3, 8, 50);
    const age65T = clamp(3.5 + 15 * dev + (c.deathRate < 7.5 ? (7.5 - c.deathRate) * 1.0 : 0), 2, 37);
    c.age0 = clamp(c.age0 + 0.03 * (age0T - c.age0), 6, 52);
    c.age65 = clamp(c.age65 + 0.03 * (age65T - c.age65), 1.5, 38);
    // Age bands are stored in percent (age0 + age15 + age65 = 100).
    c.age15 = clamp(100 - c.age0 - c.age65, 15, 85);
    const participation = clamp(0.55 + 0.12 * dev + (c.policies.immigration / 100 - 0.5) * 0.04 - (c.policies.welfare / 100 - 0.5) * 0.03 + (c.policies.conscription / 100) * 0.03, 0.45, 0.72);
    c.workforce = c.population * (c.age15 / 100) * participation;

    // ---- Manpower pool ----
    const manpowerTarget = c.population * (0.012 + 0.03 * (c.policies.conscription / 100) + (atWarNow ? 0.012 : 0));
    c.manpower = Math.min(manpowerTarget * 1.3, c.manpower + (c.population * (0.005 + 0.012 * (c.policies.conscription / 100))) / 12);

    // ---- Province GDP growth ----
    const monthlyGrowth = 1 + c.gdpGrowth / 1200;
    for (const p of provs) {
      const resistPenalty = 1 - clamp(p.resistance, 0, 100) / 500;
      p.gdp = Math.max(0.01, p.gdp * monthlyGrowth * resistPenalty);
      // Province stability drifts toward country stability (occupation resistance pulls it down)
      const pTarget = clamp(c.stability - p.resistance * 0.45, 3, 99);
      p.stability = clamp(p.stability + 0.15 * (pTarget - p.stability), 2, 100);
      if (p.resistance > 0) {
        // Resistance decays faster when the owner is stable and not at war with the core owner; occupation keeps it alive
        const occupied = p.coreOwnerId !== p.ownerId;
        p.resistance = clamp(p.resistance + (occupied ? 0.15 : -0.9) * (0.6 + c.unrest / 160), 0, 100);
      }
    }
    c.gdp = provs.reduce((s, p) => s + p.gdp, 0);

    // ---- War exhaustion ----
    if (atWarNow) {
      const losing = wars.some((w) => {
        const side = w.attackers.some((s) => s.countryId === c.id) ? 1 : -1;
        return w.warscore * side > 20;
      });
      c.warExhaustion = clamp(c.warExhaustion + 1.4 + (losing ? 0.8 : 0), 0, 100);
    } else {
      c.warExhaustion = clamp(c.warExhaustion - 2.2, 0, 100);
    }

    // ---- Military strength cache is refreshed by military.refreshMilitaryStrength() after economy ----
  }

  // ---- History for the player's country ----
  const pc = state.countries[playerId];
  if (pc && pc.alive) {
    state.history.push(countryHistoryPoint(state, pc));
    if (state.history.length > 600) state.history.splice(0, state.history.length - 600);
  }

  // Election date reminder event when month boundary is close is handled in engine (daily check).

  void date;
  void RESOURCE_BY_ID;
  void notifyPlayer;
  void addEvent;
}

/** Hold an election for a democracy on its scheduled day. */
export function holdElection(state: GameState, c: Country): void {
  const govt = GOVT_DEFS[c.govt];
  if (govt.electionYears <= 0) return;
  const day = state.meta.day;
  const isPlayer = c.id === state.meta.playerCountryId;
  // Incumbent vote share combines approval, economy and a small seeded swing
  const swing = (noise('election', c.id, day) - 0.5) * 8;
  const vote = clamp(c.approval * 0.86 + c.electionPopularity * 0.1 + c.trust * 0.08 + swing - (c.unrest > 50 ? 4 : 0), 5, 92);
  const won = vote >= 48 + (c.opposition - 30) * 0.15;
  c.electionPopularity = vote;
  c.nextElectionDay = day + govt.electionYears * 365 + 1;
  const title = won ? 'Incumbent government re-elected' : 'Opposition wins election';
  const description = won
    ? `${c.name}: the governing party won ${vote.toFixed(1)}% of the vote. It has a fresh mandate for ${govt.electionYears} more years.`
    : `${c.name}: the opposition defeated the government with ${(100 - vote).toFixed(1)}% of the vote. The new administration promises a change of course.`;
  addEvent(state, {
    templateId: 'election',
    title,
    description,
    severity: won ? 'info' : 'warning',
    category: 'domestic',
    countryId: c.id,
    effectsSummary: won ? 'Approval +4, stability +2. Government continues.' : 'Approval reset to 52, stability -3. Policies shift toward the centre.',
    modal: isPlayer,
  });
  if (won) {
    c.approval = clamp(c.approval + 4, 0, 100);
    c.stability = clamp(c.stability + 2, 0, 100);
    c.opposition = clamp(c.opposition + 5, 5, 92);
  } else {
    c.approval = 52;
    c.trust = clamp(c.trust + 6, 0, 100);
    c.unrest = clamp(c.unrest - 5, 0, 100);
    c.stability = clamp(c.stability - 3, 0, 100);
    c.opposition = clamp(c.opposition - 18, 5, 92);
    // Policy correction toward the median voter
    c.taxRates.income = clamp(c.taxRates.income - 0.01, 0.05, 0.6);
    c.spending.welfare = clamp(c.spending.welfare + 0.3, 0.2, 15);
    c.spending.healthcare = clamp(c.spending.healthcare + 0.2, 0.5, 18);
  }
  if (isPlayer) {
    addEvent(state, {
      templateId: 'election_report',
      title: `Election result: ${title}`,
      description: `${description} Your government's approval is now ${c.approval.toFixed(0)}.`,
      severity: won ? 'good' : 'warning',
      category: 'domestic',
      countryId: c.id,
      effectsSummary: won ? 'Fresh mandate. Keep approval above 45 to win the next election.' : 'The new administration took office. Approval reset to 52.',
      modal: true,
      chosen: null,
      choices: [{ label: 'Form the new government', effects: won ? 'Mandate renewed.' : 'Approval reset to 52, moderate policy correction applied.' }],
    });
  }
}

void RESOURCE_BY_ID;
