import type { ActionResult, Country, GameState, IntelMission } from '../types';
import { RESOURCE_DEFS } from './constants';
import { addEvent, adjustRelation, atWar, getRelation, notifyPlayer } from './core';
import { clamp, noise } from './rng';

export type IntelMissionType = IntelMission['type'];

export interface IntelMissionDef {
  type: IntelMissionType;
  name: string;
  cost: number; // base $M
  days: number;
  baseChance: number;
  needsTarget: boolean;
  description: string;
}

export const INTEL_MISSIONS: Record<IntelMissionType, IntelMissionDef> = {
  recon_economy: {
    type: 'recon_economy',
    name: 'Economic Reconnaissance',
    cost: 18,
    days: 21,
    baseChance: 0.8,
    needsTarget: true,
    description: 'Assess the target economy: output, growth, debt, trade and resource vulnerabilities.',
  },
  military_intel: {
    type: 'military_intel',
    name: 'Military Intelligence',
    cost: 24,
    days: 24,
    baseChance: 0.72,
    needsTarget: true,
    description: 'Map the target order of battle, readiness, mobilisation and war plans.',
  },
  diplomatic_intel: {
    type: 'diplomatic_intel',
    name: 'Diplomatic Intelligence',
    cost: 14,
    days: 18,
    baseChance: 0.82,
    needsTarget: true,
    description: 'Learn the target\'s treaties, alignments and attitude towards your government.',
  },
  counterintel: {
    type: 'counterintel',
    name: 'Counter-Intelligence Sweep',
    cost: 20,
    days: 20,
    baseChance: 0.78,
    needsTarget: false,
    description: 'Harden your agencies and roll up hostile networks operating inside the country.',
  },
  espionage: {
    type: 'espionage',
    name: 'Espionage Operation',
    cost: 34,
    days: 28,
    baseChance: 0.55,
    needsTarget: true,
    description: 'Steal funds or research secrets from the target. Failure risks a diplomatic incident.',
  },
};

export const INTEL_MISSION_LIST: IntelMissionDef[] = Object.values(INTEL_MISSIONS);
export const MAX_AGENCY_LEVEL = 5;

export function agencyUpgradeCost(c: Country): number {
  const scale = clamp(Math.pow(Math.max(c.gdp, 50) / 800, 0.32), 0.25, 6);
  return Math.round((60 + c.agencyLevel * 85) * scale);
}

export function upgradeAgency(state: GameState, countryId: string): ActionResult {
  const c = state.countries[countryId];
  if (!c?.alive) return { ok: false, message: 'Country is not active.' };
  if (c.agencyLevel >= MAX_AGENCY_LEVEL) return { ok: false, message: 'Intelligence agency is already at maximum capability.' };
  const cost = agencyUpgradeCost(c);
  if (c.treasury < cost) return { ok: false, message: `Treasury too small: expanding the agency costs ${cost} $M.` };
  c.treasury -= cost;
  c.agencyLevel += 1;
  return { ok: true, message: `Intelligence agency expanded to level ${c.agencyLevel} for ${cost} $M.` };
}

export function intelMissionCost(state: GameState, countryId: string, type: IntelMissionType): number {
  const c = state.countries[countryId];
  const def = INTEL_MISSIONS[type];
  const scale = clamp(Math.pow(Math.max(c.gdp, 50) / 800, 0.3), 0.3, 6);
  return Math.round(def.cost * scale * 1.15);
}

export function intelDuration(state: GameState, countryId: string, type: IntelMissionType): number {
  const c = state.countries[countryId];
  const def = INTEL_MISSIONS[type];
  return Math.max(7, Math.round(def.days * (1 - 0.06 * c.agencyLevel)));
}

export function startIntelMission(state: GameState, countryId: string, type: IntelMissionType, targetId?: string): ActionResult {
  const c = state.countries[countryId];
  if (!c?.alive) return { ok: false, message: 'Country is not active.' };
  const def = INTEL_MISSIONS[type];
  if (!def) return { ok: false, message: 'Unknown mission type.' };
  let target: Country | undefined;
  if (def.needsTarget) {
    if (!targetId || targetId === countryId) return { ok: false, message: 'Choose a foreign target country.' };
    target = state.countries[targetId];
    if (!target?.alive) return { ok: false, message: 'Target country is not active.' };
  }
  const activeSame = Object.values(state.intel).filter(
    (m) => m.countryId === countryId && m.status === 'active' && m.type === type && (m.targetId === (targetId ?? '') || type === 'counterintel'),
  );
  if (activeSame.length > 0 && type !== 'espionage') return { ok: false, message: `A ${def.name} mission is already running.` };
  const activeCount = Object.values(state.intel).filter((m) => m.countryId === countryId && m.status === 'active').length;
  const maxActive = 1 + Math.floor(c.agencyLevel / 2);
  if (activeCount >= maxActive) return { ok: false, message: `Operations desk is stretched: ${maxActive} active mission(s) maximum at agency level ${c.agencyLevel}.` };
  const cost = intelMissionCost(state, countryId, type);
  if (c.treasury < cost) return { ok: false, message: `Treasury too small: mission costs ${cost} $M.` };
  c.treasury -= cost;
  const days = intelDuration(state, countryId, type);
  const targetAgency = target ? target.agencyLevel : 2;
  const chance = clamp(def.baseChance + c.agencyLevel * 0.055 - targetAgency * 0.035 - (atWar(state, countryId, targetId ?? '') ? 0.08 : 0), 0.12, 0.94);
  const id = `int-${countryId}-${state.meta.day}-${Math.floor(noise('intel', countryId, type, state.meta.day, Object.keys(state.intel).length) * 1e9).toString(36)}`;
  state.intel[id] = {
    id,
    countryId,
    targetId: def.needsTarget ? targetId! : countryId,
    type,
    startDay: state.meta.day,
    daysLeft: days,
    totalDays: days,
    cost,
    successChance: chance,
    status: 'active',
  };
  return { ok: true, message: `${def.name} launched${target ? ` against ${target.name}` : ''}. Estimated ${days} days (${Math.round(chance * 100)}% success chance).` };
}

function economicReport(target: Country): string {
  const top = [...RESOURCE_DEFS]
    .map((r) => ({ name: r.name, net: target.resources[r.id].netTrade }))
    .sort((a, b) => b.net - a.net)
    .slice(0, 3);
  const exports = top.filter((t) => t.net > 0).map((t) => t.name);
  const imports = [...RESOURCE_DEFS]
    .map((r) => ({ name: r.name, net: target.resources[r.id].netTrade }))
    .sort((a, b) => a.net - b.net)
    .slice(0, 2)
    .filter((t) => t.net < 0)
    .map((t) => t.name);
  const debtRatio = target.gdp > 0 ? (target.debt / target.gdp) * 100 : 0;
  return [
    `GDP ${target.gdp.toFixed(0)} $M, growth ${target.gdpGrowth.toFixed(1)}%, inflation ${target.inflation.toFixed(1)}%, unemployment ${target.unemployment.toFixed(1)}%.`,
    `Public debt ${debtRatio.toFixed(0)}% of GDP; budget balance ${target.balance >= 0 ? '+' : ''}${target.balance.toFixed(0)} $M.`,
    `Unrest ${target.unrest.toFixed(0)}/100, approval ${target.approval.toFixed(0)}%, stability ${target.stability.toFixed(0)}.`,
    exports.length ? `Net resource exports: ${exports.join(', ')}.` : 'No significant net resource exports.',
    imports.length ? `Vulnerable to shortages in: ${imports.join(', ')}.` : 'Broad resource self-sufficiency.',
  ].join(' ');
}

function militaryReport(state: GameState, target: Country): string {
  const units = Object.values(state.units).filter((u) => u.countryId === target.id);
  const byBranch = { army: 0, air: 0, navy: 0 };
  for (const u of units) byBranch[u.branch]++;
  const atWarWith = Object.values(state.wars)
    .filter((w) => w.status === 'active' && (w.attackers.some((s) => s.countryId === target.id) || w.defenders.some((s) => s.countryId === target.id)))
    .map((w) => w.name);
  const avgReadiness = units.length ? units.reduce((s, u) => s + u.readiness, 0) / units.length : 0;
  return [
    `Military strength score ${target.militaryStrength.toFixed(1)}; active personnel ${target.activePersonnel.toLocaleString()} (manpower pool ${Math.round(target.manpower).toLocaleString()}).`,
    `Forces: ${byBranch.army} army, ${byBranch.air} air, ${byBranch.navy} naval formations; average readiness ${avgReadiness.toFixed(0)}%.`,
    `Defence spending ${(target.spending.military).toFixed(1)}% of GDP; war exhaustion ${target.warExhaustion.toFixed(0)}.`,
    `Doctrine: ${target.warDepartment.doctrine}, standing orders: ${target.warDepartment.standingOrders.replace('_', ' ')}.`,
    atWarWith.length ? `Currently at war: ${atWarWith.join('; ')}.` : 'Currently at peace.',
  ].join(' ');
}

function diplomaticReport(state: GameState, viewerId: string, target: Country): string {
  const treaties: string[] = [];
  for (const [key, r] of Object.entries(state.relations)) {
    const sep = key.indexOf('|');
    const a = key.slice(0, sep);
    const b = key.slice(sep + 1);
    if (a !== target.id && b !== target.id) continue;
    const other = a === target.id ? b : a;
    if (!state.countries[other]?.alive) continue;
    const tags: string[] = [];
    if (r.alliance) tags.push('ally');
    if (r.defense) tags.push('defence pact');
    if (r.nap) tags.push('non-aggression');
    if (r.trade) tags.push('trade');
    if (tags.length && (r.alliance || r.defense || r.score >= 45)) treaties.push(`${state.countries[other].name} (${tags.join(', ')})`);
  }
  const relToViewer = getRelation(state, viewerId, target.id).score;
  const rivals: string[] = [];
  for (const [key, r] of Object.entries(state.relations)) {
    const sep = key.indexOf('|');
    const a = key.slice(0, sep);
    const b = key.slice(sep + 1);
    if ((a === target.id || b === target.id) && r.score <= -50) {
      const other = a === target.id ? b : a;
      if (state.countries[other]?.alive) rivals.push(state.countries[other].name);
    }
  }
  return [
    `Attitude towards us: ${relToViewer} (${relToViewer >= 40 ? 'friendly' : relToViewer <= -40 ? 'hostile' : 'neutral'}).`,
    `Government: ${target.govt.replace(/_/g, ' ')}; foreign policy style: ${target.personality}.`,
    rivals.length ? `Hostile towards: ${rivals.slice(0, 5).join(', ')}.` : 'No major hostile relationships identified.',
    treaties.length ? `Key partnerships: ${treaties.slice(0, 6).join('; ')}.` : 'Few formal partnerships.',
  ].join(' ');
}

function resolveMission(state: GameState, mission: IntelMission, byOwner: Map<string, string[]>): void {
  const c = state.countries[mission.countryId];
  if (!c?.alive) {
    mission.status = 'done';
    mission.result = 'Mission cancelled: sponsoring government no longer in power.';
    return;
  }
  const target = state.countries[mission.targetId];
  const roll = noise('intelres', mission.id, state.meta.day, mission.countryId);
  let chance = mission.successChance;
  if (target) chance = clamp(chance - target.agencyLevel * 0.02, 0.08, 0.95);
  const success = roll < chance;
  mission.status = 'done';
  const isPlayer = c.id === state.meta.playerCountryId;

  if (mission.type === 'counterintel') {
    // Roll up hostile operations targeting the sponsor
    const caught = Object.values(state.intel).filter(
      (m) => m.status === 'active' && m.targetId === c.id && m.countryId !== c.id && noise('intelcatch', m.id, state.meta.day) < 0.35 + c.agencyLevel * 0.09,
    );
    if (success) {
      const names = caught.map((m) => state.countries[m.countryId]?.name ?? m.countryId);
      for (const m of caught) {
        m.status = 'done';
        m.daysLeft = 0;
        m.result = `Exposed and neutralised by ${c.name} counter-intelligence.`;
        m.discovered = true;
        const sponsor = state.countries[m.countryId];
        if (sponsor) adjustRelation(state, c.id, sponsor.id, -8);
      }
      mission.result = names.length
        ? `Counter-intelligence sweep successful: neutralised ${caught.length} hostile operation(s) sponsored by ${[...new Set(names)].join(', ')}.`
        : 'Counter-intelligence sweep complete: no active hostile networks found. Defences are now harder to penetrate.';
    } else {
      mission.result = 'Counter-intelligence sweep found no actionable leads; hostile services remain active.';
    }
    return;
  }

  if (!target?.alive) {
    mission.result = 'Mission aborted: target government no longer exists.';
    return;
  }

  switch (mission.type) {
    case 'recon_economy':
      if (success) {
        mission.result = `Economic reconnaissance succeeded. ${economicReport(target)}`;
      } else {
        mission.result = `Economic reconnaissance failed: our sources in ${target.name} could not verify reliable figures.`;
        if (isPlayer) adjustRelation(state, c.id, target.id, -2);
      }
      break;
    case 'military_intel':
      if (success) {
        mission.result = `Military intelligence report on ${target.name}: ${militaryReport(state, target)}`;
      } else {
        mission.result = `Military intelligence on ${target.name} was inconclusive; the target's counter-intelligence service interfered.`;
      }
      break;
    case 'diplomatic_intel':
      if (success) {
        mission.result = `Diplomatic intelligence report on ${target.name}: ${diplomaticReport(state, c.id, target)}`;
      } else {
        mission.result = `Diplomatic intelligence on ${target.name} could not be verified.`;
      }
      break;
    case 'espionage': {
      if (success) {
        const targetUnits = Object.values(state.units).filter((u) => u.countryId === target.id);
        // Prefer stealing research progress, otherwise funds
        const targetWithResearch = Object.values(state.countries).find((x) => x.id === target.id && x.research.active.length > 0);
        const stolenTech = targetWithResearch && noise('intelsteal', mission.id) < 0.55 ? targetWithResearch.research.active[0] : null;
        if (stolenTech && c.research.completed.includes(stolenTech.techId) === false && c.research.active.length < 3) {
          // Progress transfer: give the sponsor a head start on the same project
          const slot = c.research.active.find((s) => s.techId === stolenTech.techId);
          if (slot) slot.progress += 14;
          else if (c.research.active.length < 3 && !c.research.completed.includes(stolenTech.techId)) {
            c.research.active.push({ techId: stolenTech.techId, progress: Math.min(14, stolenTech.progress) });
          }
          stolenTech.progress = Math.max(0, stolenTech.progress - 8);
          mission.result = `Espionage success: ${target.name}'s research files on this project were copied, accelerating our own programme.`;
        } else {
          const amount = Math.round(Math.min(target.treasury * 0.5, target.gdp * 0.006 + 4) * 10) / 10;
          target.treasury = Math.max(0, target.treasury - amount);
          c.treasury += amount;
          target.unrest = clamp(target.unrest + 1.5, 0, 100);
          target.stability = clamp(target.stability - 0.8, 0, 100);
          mission.result = `Espionage success: ${amount.toFixed(1)} $M extracted from ${target.name}, with minor disruption to their administration.`;
        }
        void targetUnits;
      } else {
        mission.discovered = true;
        adjustRelation(state, c.id, target.id, -12);
        c.approval = clamp(c.approval - 1, 0, 100);
        mission.result = `Espionage failure: our operation in ${target.name} was uncovered. Relations have deteriorated.`;
        if (isPlayer) {
          notifyPlayer(state, 'intel', 'warning', `Operation in ${target.name} was exposed. Relations -12, approval -1.`);
        } else if (target.id === state.meta.playerCountryId) {
          notifyPlayer(state, 'intel', 'warning', `${c.name} ran an espionage operation against us. It was exposed and relations have worsened.`);
        }
      }
      break;
    }
    default:
      mission.result = 'Mission complete.';
  }
  void byOwner;
  if (isPlayer) {
    notifyPlayer(state, 'intel', success ? 'good' : 'warning', `${INTEL_MISSIONS[mission.type].name} ${success ? 'complete' : 'finished'} (${target.name}).`);
  }
}

/** Daily progress of intelligence missions for every country. */
export function runDailyIntel(state: GameState, byOwner: Map<string, { id: string }[]>): void {
  // prune old completed missions (keep the 45 most recent)
  const done = Object.values(state.intel).filter((m) => m.status === 'done');
  if (done.length > 45) {
    done.sort((a, b) => a.startDay - b.startDay);
    for (const m of done.slice(0, done.length - 45)) {
      const cur = state.intel[m.id];
      if (cur && cur.status === 'done') delete state.intel[m.id];
    }
  }
  for (const mission of Object.values(state.intel)) {
    if (mission.status !== 'active') continue;
    const sponsor = state.countries[mission.countryId];
    if (!sponsor?.alive) {
      mission.status = 'done';
      continue;
    }
    mission.daysLeft -= 1;
    if (mission.daysLeft <= 0) {
      resolveMission(state, mission, byOwner as unknown as Map<string, string[]>);
      if (sponsor.id === state.meta.playerCountryId) {
        // Surface mission results as a non-modal event so the player can read the full report later
        addEvent(state, {
          templateId: `intel_${mission.type}`,
          title: `${INTEL_MISSIONS[mission.type].name}: ${mission.discovered ? 'exposed' : 'report'}`,
          description: mission.result ?? '',
          severity: 'info',
          category: 'intel',
          countryId: sponsor.id,
          effectsSummary: mission.discovered ? 'Diplomatic incident.' : 'Intelligence report filed.',
        });
      }
    }
  }
}
