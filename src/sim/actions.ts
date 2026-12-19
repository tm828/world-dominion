import type { ActionResult, BuildingType, Country, GameState, PolicyKey, ResourceId, WarAuthorisation, WarDoctrine, StandingOrders, PeaceDirective, Proposal } from '../types';
import { POLICY_BY_KEY, RESOURCE_BY_ID } from './constants';
import { notifyPlayer } from './core';
import { cancelConstruction, startConstruction } from './construction';
import {
  breakTreaty,
  grantAccess,
  improveRelations,
  imposeSanctions,
  liftSanctions,
  proposeTreaty,
  respondToProposal as respondProposal,
  revokeAccess,
  sendAid,
  type TreatyType,
} from './diplomacy';
import { resolveEventChoice } from './events';
import { startIntelMission, upgradeAgency, type IntelMissionType } from './intel';
import { clamp } from './rng';
import { cancelResearch, startResearch } from './research';
import { tradeResource } from './resources';
import { setStockpileTarget } from './resources';
import {
  requestPeaceTalks,
  requestWarAuthorisation,
  setStandingOrders,
  setWarDirective,
  setWarDoctrine,
} from './warDepartment';

function report(state: GameState, res: ActionResult, category: Parameters<typeof notifyPlayer>[1] = 'domestic'): ActionResult {
  if (res.message) {
    notifyPlayer(state, category, res.ok ? 'good' : 'warning', res.message);
  }
  return res;
}

export function setTaxRate(state: GameState, key: keyof Country['taxRates'], value: number): ActionResult {
  const c = state.countries[state.meta.playerCountryId];
  if (!c?.alive) return { ok: false, message: 'Country is not active.' };
  const v = clamp(Math.round(value * 10) / 10, 0, key === 'income' ? 65 : 45);
  c.taxRates[key] = v;
  return { ok: true, message: `Tax rate updated.` };
}

export function setSpending(state: GameState, key: keyof Country['spending'], value: number): ActionResult {
  const c = state.countries[state.meta.playerCountryId];
  if (!c?.alive) return { ok: false, message: 'Country is not active.' };
  const max = key === 'military' ? 20 : 18;
  c.spending[key] = Math.round(clamp(value, 0.1, max) * 100) / 100;
  return { ok: true, message: 'Spending updated.' };
}

export function setPolicy(state: GameState, key: PolicyKey, value: number): ActionResult {
  const c = state.countries[state.meta.playerCountryId];
  if (!c?.alive) return { ok: false, message: 'Country is not active.' };
  c.policies[key] = Math.round(clamp(value, 0, 100));
  return { ok: true, message: `${POLICY_BY_KEY[key].name} set to ${c.policies[key]}.` };
}

export function startResearchAction(state: GameState, techId: string): ActionResult {
  return report(state, startResearch(state, state.meta.playerCountryId, techId), 'research');
}

export function cancelResearchAction(state: GameState, techId: string): ActionResult {
  return report(state, cancelResearch(state, state.meta.playerCountryId, techId), 'research');
}

export function startConstructionAction(state: GameState, provinceId: string, building: BuildingType): ActionResult {
  return report(state, startConstruction(state, state.meta.playerCountryId, provinceId, building), 'economy');
}

export function cancelConstructionAction(state: GameState, orderId: string): ActionResult {
  return report(state, cancelConstruction(state, state.meta.playerCountryId, orderId), 'economy');
}

export function startIntelAction(state: GameState, type: IntelMissionType, targetId?: string): ActionResult {
  return report(state, startIntelMission(state, state.meta.playerCountryId, type, targetId), 'intel');
}

export function upgradeAgencyAction(state: GameState): ActionResult {
  return report(state, upgradeAgency(state, state.meta.playerCountryId), 'intel');
}

export function improveRelationsAction(state: GameState, targetId: string): ActionResult {
  return report(state, improveRelations(state, state.meta.playerCountryId, targetId), 'diplomacy');
}

export function imposeSanctionsAction(state: GameState, targetId: string): ActionResult {
  return report(state, imposeSanctions(state, state.meta.playerCountryId, targetId), 'diplomacy');
}

export function liftSanctionsAction(state: GameState, targetId: string): ActionResult {
  return report(state, liftSanctions(state, state.meta.playerCountryId, targetId), 'diplomacy');
}

export function sendAidAction(state: GameState, targetId: string, amount: number): ActionResult {
  return report(state, sendAid(state, state.meta.playerCountryId, targetId, amount), 'diplomacy');
}

export function grantAccessAction(state: GameState, targetId: string): ActionResult {
  return report(state, grantAccess(state, state.meta.playerCountryId, targetId), 'diplomacy');
}

export function revokeAccessAction(state: GameState, targetId: string): ActionResult {
  return report(state, revokeAccess(state, state.meta.playerCountryId, targetId), 'diplomacy');
}

export function proposeTreatyAction(state: GameState, targetId: string, type: TreatyType): ActionResult {
  return report(state, proposeTreaty(state, state.meta.playerCountryId, targetId, type), 'diplomacy');
}

export function breakTreatyAction(state: GameState, targetId: string, type: TreatyType): ActionResult {
  return report(state, breakTreaty(state, state.meta.playerCountryId, targetId, type), 'diplomacy');
}

export function setDoctrineAction(state: GameState, doctrine: WarDoctrine): ActionResult {
  return report(state, setWarDoctrine(state, state.meta.playerCountryId, doctrine), 'military');
}

export function setStandingOrdersAction(state: GameState, orders: StandingOrders): ActionResult {
  return report(state, setStandingOrders(state, state.meta.playerCountryId, orders), 'military');
}

export function setWarDirectiveAction(
  state: GameState,
  warId: string,
  patch: { stance?: PeaceDirective; claimProvinceIds?: string[]; wantReparations?: boolean; wantDemilitarise?: boolean },
): ActionResult {
  return report(state, setWarDirective(state, state.meta.playerCountryId, warId, patch), 'military');
}

export function requestWarAuthorisationAction(
  state: GameState,
  targetId: string,
  goal: WarAuthorisation['goal'],
  provinceIds: string[],
): ActionResult {
  return report(state, requestWarAuthorisation(state, state.meta.playerCountryId, targetId, goal, provinceIds), 'military');
}

export function requestPeaceTalksAction(state: GameState, warId: string): ActionResult {
  return requestPeaceTalks(state, warId);
}

export function tradeResourceAction(state: GameState, res: ResourceId, months: number): ActionResult {
  const r = tradeResource(state, state.meta.playerCountryId, res, months);
  if (r.message) notifyPlayer(state, 'economy', r.ok ? 'good' : 'warning', r.message);
  return r;
}

export function setStockpileTargetAction(state: GameState, res: ResourceId, months: number): void {
  setStockpileTarget(state, state.meta.playerCountryId, res, months);
  notifyPlayer(state, 'economy', 'info', `${RESOURCE_BY_ID[res].name} stockpile target set to ${months} month(s).`);
}

export function resolveEventAction(state: GameState, eventId: string, choiceIndex: number): ActionResult {
  return resolveEventChoice(state, eventId, choiceIndex);
}

export function respondProposalAction(state: GameState, proposalId: string, accept: boolean): ActionResult {
  const res = respondProposal(state, proposalId, accept);
  if (res.message) notifyPlayer(state, res.message.toLowerCase().includes('declined') ? 'diplomacy' : 'diplomacy', res.ok ? 'good' : 'info', res.message);
  return res;
}

export function pendingProposalsForPlayer(state: GameState): Proposal[] {
  const pid = state.meta.playerCountryId;
  return Object.values(state.proposals).filter((p) => p.toId === pid && p.status === 'pending' && state.meta.day <= p.expiresDay);
}
