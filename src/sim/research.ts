import type { ActionResult, Country, GameState, Province } from '../types';
import { TECHS, TECH_BY_ID, type TechDef } from './constants';
import { getTechBonuses, notifyPlayer } from './core';
import { clamp, noise } from './rng';

/** Research capacity contributed by buildings in owned provinces. */
export function researchCapacity(provs: Province[]): number {
  let c = 0;
  for (const p of provs) {
    c += 2.2 * (p.buildings.researchCentre ?? 0) + 1.4 * (p.buildings.university ?? 0);
  }
  return c;
}

/** Number of simultaneous research projects a country can run. */
export function researchSlots(c: Country): number {
  let slots = 1;
  if (c.educationIndex >= 0.62) slots += 1;
  if (c.gdp >= 1500 || c.research.completed.length >= 3) slots += 1;
  return clamp(slots, 1, 3);
}

/** One-off money cost to begin a tech (scaled to economy size). */
export function techMoneyCost(c: Country, tech: TechDef): number {
  const scale = clamp(Math.pow(Math.max(c.gdp, 50) / 800, 0.35), 0.2, 9);
  return Math.round(tech.moneyCost * scale);
}

/** Monthly research points produced by a country. */
export function monthlyResearchPoints(state: GameState, c: Country, provs: Province[]): number {
  const tb = getTechBonuses(c);
  const base = 0.7 + 1.8 * c.educationIndex + 0.45 * c.spending.research + researchCapacity(provs);
  const gov = GOVT_RESEARCH_MOD[c.govt] ?? 1;
  const stabF = 0.7 + 0.3 * (clamp(c.stability, 0, 100) / 100);
  const warF = c.demilitarizedUntilDay > state.meta.day ? 0.92 : 1;
  return Math.max(0.15, base * stabF * (1 + (tb.research ?? 0) * 2.2) * warF * gov);
}

const GOVT_RESEARCH_MOD: Record<string, number> = {
  democracy: 1.04,
  presidential_republic: 1.0,
  parliamentary_republic: 1.02,
  constitutional_monarchy: 1.0,
  absolute_monarchy: 0.9,
  one_party_state: 0.96,
  military_government: 0.85,
  technocracy: 1.18,
};

export function isTechAvailable(c: Country, tech: TechDef): boolean {
  if (c.research.completed.includes(tech.id)) return false;
  if (c.research.active.some((s) => s.techId === tech.id)) return false;
  if (tech.prereq && !c.research.completed.includes(tech.prereq)) return false;
  return true;
}

export function availableTechs(c: Country): TechDef[] {
  return TECHS.filter((t) => isTechAvailable(c, t));
}

export function canStartResearch(state: GameState, countryId: string, techId: string): ActionResult {
  const c = state.countries[countryId];
  if (!c?.alive) return { ok: false, message: 'Country is not active.' };
  const tech = TECH_BY_ID[techId];
  if (!tech) return { ok: false, message: 'Unknown technology.' };
  if (c.research.completed.includes(techId)) return { ok: false, message: 'Already researched.' };
  if (c.research.active.some((s) => s.techId === techId)) return { ok: false, message: 'Already being researched.' };
  if (tech.prereq && !c.research.completed.includes(tech.prereq)) {
    return { ok: false, message: `Requires ${TECH_BY_ID[tech.prereq]?.name ?? tech.prereq} first.` };
  }
  if (c.research.active.length >= researchSlots(c)) {
    return { ok: false, message: `All ${researchSlots(c)} research slots are in use. Complete or cancel a project first.` };
  }
  const cost = techMoneyCost(c, tech);
  if (c.treasury < cost) return { ok: false, message: `Treasury too small: starting ${tech.name} costs ${cost} $M.` };
  return { ok: true, message: 'Ready' };
}

export function startResearch(state: GameState, countryId: string, techId: string): ActionResult {
  const chk = canStartResearch(state, countryId, techId);
  if (!chk.ok) return chk;
  const c = state.countries[countryId];
  const tech = TECH_BY_ID[techId];
  const cost = techMoneyCost(c, tech);
  c.treasury -= cost;
  c.research.active.push({ techId, progress: 0 });
  return { ok: true, message: `Research started: ${tech.name} (setup cost ${cost} $M).` };
}

export function cancelResearch(state: GameState, countryId: string, techId: string): ActionResult {
  const c = state.countries[countryId];
  if (!c?.alive) return { ok: false, message: 'Country is not active.' };
  const idx = c.research.active.findIndex((s) => s.techId === techId);
  if (idx < 0) return { ok: false, message: 'That technology is not being researched.' };
  const tech = TECH_BY_ID[techId];
  const refund = tech ? Math.round(techMoneyCost(c, tech) * 0.4) : 0;
  c.research.active.splice(idx, 1);
  c.treasury += refund;
  return { ok: true, message: `Research cancelled: ${tech?.name ?? techId}. Refunded ${refund} $M.` };
}

/** Pick a sensible next technology for an AI (or suggestion for the player). */
export function autoPickTech(state: GameState, c: Country): TechDef | null {
  const avail = availableTechs(c);
  if (avail.length === 0) return null;
  const atWarNow = Object.values(state.wars).some(
    (w) => w.status === 'active' && (w.attackers.some((s) => s.countryId === c.id) || w.defenders.some((s) => s.countryId === c.id)),
  );
  const weights: Record<string, number> = {
    industrial: 1.1,
    agricultural: 0.7,
    energy: 0.8,
    medical: 0.7,
    military: atWarNow ? 1.8 : 0.8 * (c.spending.military >= 2 ? 1.3 : 1),
    naval: 0.5,
    aviation: 0.6,
    electronics: 0.9,
    computing: 0.9,
    communications: 0.85,
  };
  let best: TechDef | null = null;
  let bestScore = -1;
  for (const t of avail) {
    const tierBias = t.tier === 1 ? 1.25 : t.tier === 2 ? 1.0 : 0.85;
    const score = (weights[t.category] ?? 0.7) * tierBias * (0.7 + 0.6 * noise('techpick', c.id, t.id, state.meta.day));
    if (score > bestScore) {
      bestScore = score;
      best = t;
    }
  }
  return best;
}

/**
 * Daily research progress. AI countries automatically keep their slots filled;
 * the player starts projects explicitly through actions / UI.
 */
export function runDailyResearch(state: GameState, byOwner: Map<string, Province[]>): void {
  const dailyFactor = 1 / 30.4375;
  for (const c of Object.values(state.countries)) {
    if (!c.alive) continue;
    const isPlayer = c.id === state.meta.playerCountryId;
    const provs = byOwner.get(c.id) ?? [];

    // AI: keep research slots busy
    if (!isPlayer) {
      const slots = researchSlots(c);
      let guard = 0;
      while (c.research.active.length < slots && guard < 3) {
        guard++;
        const next = autoPickTech(state, c);
        if (!next) break;
        const cost = techMoneyCost(c, next);
        if (c.treasury < cost + Math.max(2, c.gdp * 0.005)) break;
        const r = startResearch(state, c.id, next.id);
        if (!r.ok) break;
      }
    }

    if (c.research.active.length === 0) continue;
    const points = monthlyResearchPoints(state, c, provs) * dailyFactor;
    const share = points / c.research.active.length;
    const done: string[] = [];
    for (const slot of c.research.active) {
      slot.progress += share;
      const tech = TECH_BY_ID[slot.techId];
      if (tech && slot.progress >= tech.cost) done.push(slot.techId);
    }
    if (done.length > 0) {
      for (const techId of done) {
        c.research.active = c.research.active.filter((s) => s.techId !== techId);
        if (!c.research.completed.includes(techId)) c.research.completed.push(techId);
        const tech = TECH_BY_ID[techId];
        if (isPlayer && tech) {
          notifyPlayer(state, 'research', 'good', `Research complete: ${tech.name}. ${tech.description}`);
        }
      }
      c.techCount = c.research.completed.length;
    }
  }
}
