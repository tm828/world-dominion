import type { BuildingType, Country, GameState, MarketState, Province, ResourceId, ResourceState } from '../types';
import { RESOURCE_DEFS, RESOURCE_IDS, RESOURCE_BY_ID } from './constants';
import { getTechBonuses } from './core';
import { clamp, noise } from './rng';

export interface ResourceMonthResult {
  revenue: number; // annualised government resource revenue $M
  exportValue: number; // annualised $M
  importValue: number; // annualised $M
  shortageDrag: number; // 0..1 weighted shortage index
  shortages: Partial<Record<ResourceId, number>>;
}

const EXTRACTIVE_MINERALS: ResourceId[] = ['coal', 'iron', 'copper', 'uranium', 'rareEarth'];
const FUEL_RESOURCES: ResourceId[] = ['oil', 'gas'];

/** Building multiplier for a resource in a province. */
export function buildingResourceMultiplier(prov: Province, res: ResourceId): number {
  const b = prov.buildings;
  switch (res) {
    case 'coal':
    case 'iron':
    case 'copper':
    case 'uranium':
    case 'rareEarth':
      return 1 + 0.2 * (b.mine ?? 0);
    case 'food':
      return 1 + 0.2 * (b.farm ?? 0);
    case 'oil':
    case 'gas':
      return 1 + 0.18 * (b.refinery ?? 0);
    case 'electricity':
      return 1 + 0.22 * (b.powerPlant ?? 0);
    default:
      return 1 + 0.1 * (b.mine ?? 0);
  }
}

/** Tech multiplier for a resource. */
export function techResourceMultiplier(owner: Country, res: ResourceId): number {
  const tb = getTechBonuses(owner);
  if (res === 'electricity') return 1 + (tb.energyEfficiency ?? 0);
  if (res === 'food') return 1 + (tb.foodOutput ?? 0);
  return 1 + (tb.resourceEfficiency ?? 0);
}

/** Actual annual production of a resource in a province (units/year). */
export function provinceResourceOutput(prov: Province, owner: Country, res: ResourceId): number {
  const base = prov.resources[res] ?? 0;
  if (base <= 0) return 0;
  const infraF = 0.55 + 0.45 * (prov.infrastructure / 100);
  const stabF = 0.72 + 0.28 * (clamp(prov.stability, 0, 100) / 100);
  const resistF = 1 - clamp(prov.resistance, 0, 100) / 150;
  return base * infraF * stabF * resistF * buildingResourceMultiplier(prov, res) * techResourceMultiplier(owner, res);
}

/** Consumption units/year for a country given its GDP, population and living standard. */
export function resourceConsumption(c: Country, res: ResourceId): number {
  const def = RESOURCE_BY_ID[res];
  let v = Math.max(0, c.gdp) * def.consRate;
  if (res === 'electricity') {
    // poorer countries consume less per dollar of GDP
    v *= 0.72 + 0.4 * clamp(c.livingStandard, 0, 1);
  }
  return v;
}

/** Building cost in resources (units) to start construction. */
export function buildingResourceCost(prov: Province, res: ResourceId, amount: number): number {
  return amount * (1 + 0.0 * (prov.buildings.mine ?? 0));
}

function emptyResourceState(targetMonths: number): ResourceState {
  return { stockpile: 0, production: 0, consumption: 0, netTrade: 0, shortage: 0, targetMonths };
}

export function blankResources(): Record<ResourceId, ResourceState> {
  const out = {} as Record<ResourceId, ResourceState>;
  for (const def of RESOURCE_DEFS) out[def.id] = emptyResourceState(def.stockTarget);
  return out;
}

export function initMarket(): Record<ResourceId, MarketState> {
  const out = {} as Record<ResourceId, MarketState>;
  for (const def of RESOURCE_DEFS) {
    out[def.id] = { price: def.basePrice, basePrice: def.basePrice, supply: 0, demand: 0, trend: 0 };
  }
  return out;
}

/**
 * Monthly resource production, trade and market clearing for every alive country.
 * Mutates country.resources, country.exports/imports later set by economy, and state.market.
 */
export function runMonthlyResources(state: GameState, byOwner: Map<string, Province[]>): Map<string, ResourceMonthResult> {
  const results = new Map<string, ResourceMonthResult>();
  const alive = Object.values(state.countries).filter((c) => c.alive);

  // Trade agreement counts per country
  const tradeCounts: Record<string, number> = {};
  for (const [key, r] of Object.entries(state.relations)) {
    if (!r.trade) continue;
    const sep = key.indexOf('|');
    const a = key.slice(0, sep);
    const b = key.slice(sep + 1);
    tradeCounts[a] = (tradeCounts[a] ?? 0) + 1;
    tradeCounts[b] = (tradeCounts[b] ?? 0) + 1;
  }

  // sanctions counts
  const sanctionCounts: Record<string, number> = {};
  for (const key of Object.keys(state.sanctions)) {
    const target = key.slice(key.indexOf('>') + 1);
    sanctionCounts[target] = (sanctionCounts[target] ?? 0) + 1;
  }

  // 1. Production and consumption per country and resource
  for (const def of RESOURCE_DEFS) {
    const res = def.id;
    let totalSupply = 0;
    let totalDemand = 0;
    const prod: Record<string, number> = {};
    const cons: Record<string, number> = {};
    for (const c of alive) {
      const provs = byOwner.get(c.id) ?? [];
      let p = 0;
      for (const prov of provs) p += provinceResourceOutput(prov, c, res);
      // Fuel shortage feedback for electricity happens through market clearing next month.
      const cn = resourceConsumption(c, res);
      prod[c.id] = p;
      cons[c.id] = cn;
      totalSupply += p;
      totalDemand += cn;
    }

    const market = state.market[res];
    const prevPrice = market.price;
    const ratio = totalDemand / Math.max(totalSupply, 1e-6);
    const targetPrice = clamp(def.basePrice * Math.pow(clamp(ratio, 0.25, 4), 0.65), def.basePrice * 0.45, def.basePrice * 2.6);
    // Prices move gradually (0.22 per month toward equilibrium) plus a small commodity cycle
    const cycle = 1 + 0.022 * Math.sin((state.meta.day + 30 * (res.length * 7 + res.charCodeAt(0))) / 210);
    const newPrice = clamp((prevPrice + 0.22 * (targetPrice - prevPrice)) * cycle, def.basePrice * 0.4, def.basePrice * 2.8);
    market.price = Math.max(0.01, newPrice);
    market.trend = prevPrice > 0 ? ((market.price - prevPrice) / prevPrice) * 100 : 0;
    market.supply = totalSupply;
    market.demand = totalDemand;

    // Global availability: if supply is short of demand, imports are rationed.
    const globalAvail = totalSupply >= totalDemand ? 1 : clamp(totalSupply / Math.max(totalDemand, 1e-6), 0.35, 1);
    const exportDiscount = clamp(Math.pow(Math.max(ratio, 0.05), 0.45), 0.72, 1.3); // scarcity raises prices

    // 2. Per-country stockpile and trade flows
    for (const c of alive) {
      const rs = c.resources[res];
      const P = prod[c.id] ?? 0;
      const C = cons[c.id] ?? 0;
      const monthlyP = P / 12;
      const monthlyC = C / 12;
      const target = Math.max(0, rs.targetMonths) * monthlyC * (res === 'electricity' ? 0.5 : 1);
      const sanctioned = (sanctionCounts[c.id] ?? 0) > 0;
      const friction = sanctioned ? 1 + Math.min(0.35, 0.07 * (sanctionCounts[c.id] ?? 0)) : 1;
      let net = monthlyP - monthlyC;
      let imported = 0;
      let exported = 0;
      let shortageUnits = 0;

      if (net > 0) {
        // Fill stockpile toward target, export the rest
        const room = Math.max(0, target - rs.stockpile);
        const toStock = Math.min(net, room);
        rs.stockpile += toStock;
        net -= toStock;
        exported = net;
        // slowly bleed excess stockpile above target
        if (rs.stockpile > target * 1.25) {
          exported += (rs.stockpile - target) * 0.1;
          rs.stockpile -= (rs.stockpile - target) * 0.1;
        }
      } else {
        let need = -net;
        const fromStock = Math.min(rs.stockpile, need);
        rs.stockpile -= fromStock;
        need -= fromStock;
        if (need > 0) {
          const canImport = need * globalAvail;
          imported = canImport;
          shortageUnits = need - canImport;
        }
      }

      const exportPrice = market.price / exportDiscount; // exporters in surplus get slightly less when glutted
      const importPrice = market.price * exportDiscount * friction;
      const exportValue = exported * 12 * exportPrice;
      const importValue = imported * 12 * importPrice;

      rs.production = P;
      rs.consumption = C;
      rs.netTrade = (exported - imported) * 12;
      rs.shortage = monthlyC > 0 ? clamp(shortageUnits / monthlyC, 0, 1) : 0;

      // Government resource revenue: royalty on production value
      const productionValue = P * market.price;
      const royalty = productionValue * (res === 'electricity' ? 0.22 : 0.3) * (1 - 0.25 * clamp(sanctionCounts[c.id] ?? 0, 0, 3) / 3);

      let r = results.get(c.id);
      if (!r) {
        r = { revenue: 0, exportValue: 0, importValue: 0, shortageDrag: 0, shortages: {} };
        results.set(c.id, r);
      }
      r.revenue += royalty;
      r.exportValue += exportValue;
      r.importValue += importValue;
      if (rs.shortage > 0.01) r.shortages[res] = rs.shortage;
    }
  }

  // 3. Shortage drag index on growth
  const weights: Partial<Record<ResourceId, number>> = {
    oil: 0.2,
    gas: 0.14,
    coal: 0.08,
    electricity: 0.2,
    iron: 0.08,
    copper: 0.08,
    food: 0.14,
    uranium: 0.02,
    timber: 0.03,
    rareEarth: 0.03,
  };
  for (const c of alive) {
    const r = results.get(c.id)!;
    let drag = 0;
    for (const def of RESOURCE_DEFS) {
      const s = c.resources[def.id].shortage;
      if (s > 0) drag += (weights[def.id] ?? 0.03) * s;
    }
    r.shortageDrag = clamp(drag, 0, 1);
  }

  return results;
}

/** Player action: buy or sell `months` of consumption at market price. */
export function tradeResource(
  state: GameState,
  countryId: string,
  res: ResourceId,
  months: number, // positive = buy/import, negative = sell/export
): { ok: boolean; message: string } {
  const c = state.countries[countryId];
  const rs = c.resources[res];
  const market = state.market[res];
  const monthlyC = Math.max((rs.consumption || resourceConsumption(c, res)) / 12, 0.001);
  const units = months * monthlyC;
  const pricePerUnit = market.price * (months > 0 ? 1.06 : 0.94);
  const value = Math.abs(units) * pricePerUnit; // $M
  if (months > 0) {
    if (c.treasury < value) return { ok: false, message: `Treasury cannot cover import (${value.toFixed(1)} $M).` };
    c.treasury -= value;
    rs.stockpile += units;
    return { ok: true, message: `Imported ${units.toFixed(1)} ${RESOURCE_BY_ID[res].unit} ${RESOURCE_BY_ID[res].name} for ${value.toFixed(1)} $M.` };
  }
  const sellUnits = Math.min(rs.stockpile, Math.abs(units));
  if (sellUnits <= 0.0001) return { ok: false, message: `No ${RESOURCE_BY_ID[res].name} stockpile to export.` };
  const gain = sellUnits * market.price * 0.94;
  rs.stockpile -= sellUnits;
  c.treasury += gain;
  return { ok: true, message: `Exported ${sellUnits.toFixed(1)} ${RESOURCE_BY_ID[res].unit} ${RESOURCE_BY_ID[res].name} for ${gain.toFixed(1)} $M.` };
}

export function setStockpileTarget(state: GameState, countryId: string, res: ResourceId, months: number): void {
  state.countries[countryId].resources[res].targetMonths = clamp(months, 0, 18);
}

export function resourceShortageSummary(c: Country): { res: ResourceId; shortage: number }[] {
  const out: { res: ResourceId; shortage: number }[] = [];
  for (const res of RESOURCE_IDS) {
    const s = c.resources[res].shortage;
    if (s > 0.02) out.push({ res, shortage: s });
  }
  return out;
}
