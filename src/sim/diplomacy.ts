import type {
  ActionResult,
  Country,
  GameEvent,
  GameState,
  PeaceTerms,
  Proposal,
  Relation,
  War,
  WarObjective,
  WarSide,
} from '../types';
import { GOVT_DEFS } from './constants';
import {
  activeWars,
  addEvent,
  adjustRelation,
  atWar,
  countryUnits,
  ensureRelation,
  getRelation,
  notifyPlayer,
  relKey,
  warBetween,
  warSideOf,
  warsOf,
} from './core';
import {
  clearPathCache,
  eliminateCountry,
  endWar,
  refreshMilitaryStrength,
  recomputeCountryTotals,
  updateWarscore,
} from './military';
import { clamp, noise } from './rng';

export type TreatyType = 'alliance' | 'nonAggression' | 'trade' | 'defense' | 'militaryAccess';

const TREATY_LABELS: Record<Proposal['type'], string> = {
  alliance: 'Alliance',
  nonAggression: 'Non-Aggression Pact',
  trade: 'Trade Agreement',
  defense: 'Defence Pact',
  militaryAccess: 'Military Access',
  peace: 'Peace Treaty',
  aidRequest: 'Aid Request',
};

export function treatyLabel(type: Proposal['type']): string {
  return TREATY_LABELS[type] ?? type;
}

export function relationTier(score: number): { label: string; color: string } {
  if (score >= 65) return { label: 'Allied / Friendly', color: 'var(--teal)' };
  if (score >= 30) return { label: 'Cordial', color: 'var(--green)' };
  if (score >= 10) return { label: 'Positive', color: '#9fbf7a' };
  if (score > -10) return { label: 'Neutral', color: 'var(--text-2)' };
  if (score > -30) return { label: 'Cool', color: 'var(--accent)' };
  if (score > -60) return { label: 'Hostile', color: '#e08a4a' };
  return { label: 'Rival / Enemy', color: 'var(--red)' };
}

export function isDemocratic(c: Country): boolean {
  return GOVT_DEFS[c.govt]?.democratic ?? false;
}

function relFlagKey(type: TreatyType): 'alliance' | 'nap' | 'trade' | 'defense' {
  switch (type) {
    case 'alliance':
      return 'alliance';
    case 'nonAggression':
      return 'nap';
    case 'trade':
      return 'trade';
    case 'defense':
      return 'defense';
    default:
      return 'nap';
  }
}

export function hasTreaty(state: GameState, a: string, b: string, type: TreatyType): boolean {
  if (type === 'militaryAccess') return !!state.access[`${a}>${b}`] || !!state.access[`${b}>${a}`];
  return !!getRelation(state, a, b)[relFlagKey(type)];
}

export function setTreaty(state: GameState, a: string, b: string, type: TreatyType, value: boolean): void {
  const r = ensureRelation(state, a, b);
  r[relFlagKey(type)] = value;
  r.lastActionDay = state.meta.day;
}

// ---------------------------------------------------------------------------
// Bilateral actions (player / AI shared)
// ---------------------------------------------------------------------------

function diplomaticCost(c: Country): number {
  return Math.round(clamp(c.gdp * 0.0004, 0.4, 20) * 10) / 10;
}

export function improveRelations(state: GameState, fromId: string, toId: string): ActionResult {
  const from = state.countries[fromId];
  const to = state.countries[toId];
  if (!from?.alive) return { ok: false, message: 'Country is not active.' };
  if (!to?.alive) return { ok: false, message: 'Target country is not active.' };
  if (fromId === toId) return { ok: false, message: 'Cannot improve relations with yourself.' };
  if (atWar(state, fromId, toId)) return { ok: false, message: 'Cannot improve relations while at war.' };
  const r = ensureRelation(state, fromId, toId);
  if (state.meta.day - r.lastImproveDay < 14) {
    return { ok: false, message: `Diplomatic channels are still busy with ${to.name}. Wait ${14 - (state.meta.day - r.lastImproveDay)} more day(s).` };
  }
  const cost = diplomaticCost(from);
  if (from.treasury < cost) return { ok: false, message: `Treasury too small: diplomatic initiative costs ${cost} $M.` };
  from.treasury -= cost;
  r.lastImproveDay = state.meta.day;
  r.lastActionDay = state.meta.day;
  // Warm relations improve faster; hostile pairs need more effort
  let gain = 5 + (r.alliance ? 3 : r.trade ? 2 : 0) + (NOISE_DIPLO(fromId, toId, state.meta.day) - 0.5) * 2;
  if (r.score < -40) gain *= 0.6;
  adjustRelation(state, fromId, toId, gain);
  // Third parties notice improved ties with their rivals
  return { ok: true, message: `Diplomatic initiative towards ${to.name}: relations +${gain.toFixed(1)} (now ${r.score.toFixed(0)}). Cost ${cost} $M.` };
}

function NOISE_DIPLO(a: string, b: string, day: number): number {
  return noise('diplo', a, b, day);
}

export function imposeSanctions(state: GameState, fromId: string, toId: string): ActionResult {
  const from = state.countries[fromId];
  const to = state.countries[toId];
  if (!from?.alive || !to?.alive) return { ok: false, message: 'Country is not active.' };
  if (fromId === toId) return { ok: false, message: 'Cannot sanction yourself.' };
  const key = `${fromId}>${toId}`;
  if (state.sanctions[key]) return { ok: false, message: `Sanctions on ${to.name} are already in force.` };
  if (getRelation(state, fromId, toId).alliance) return { ok: false, message: `Cannot sanction an ally (${to.name}). Break the alliance first.` };
  state.sanctions[key] = 1;
  adjustRelation(state, fromId, toId, -18);
  // Trade partners of the target frown on extraterritorial coercion
  for (const [k, r] of Object.entries(state.relations)) {
    if (!r.trade) continue;
    const sep = k.indexOf('|');
    const a = k.slice(0, sep);
    const b = k.slice(sep + 1);
    if (a === toId || b === toId) {
      const other = a === toId ? b : a;
      if (other !== fromId && state.countries[other]?.alive) adjustRelation(state, fromId, other, -2);
    }
  }
  return { ok: true, message: `Sanctions imposed on ${to.name}. Bilateral trade and finance are restricted; relations -18.` };
}

export function liftSanctions(state: GameState, fromId: string, toId: string): ActionResult {
  const key = `${fromId}>${toId}`;
  if (!state.sanctions[key]) return { ok: false, message: 'No sanctions are in force.' };
  delete state.sanctions[key];
  adjustRelation(state, fromId, toId, 6);
  return { ok: true, message: `Sanctions on ${state.countries[toId]?.name ?? toId} lifted. Relations +6.` };
}

export function sendAid(state: GameState, fromId: string, toId: string, amount: number): ActionResult {
  const from = state.countries[fromId];
  const to = state.countries[toId];
  if (!from?.alive || !to?.alive) return { ok: false, message: 'Country is not active.' };
  if (fromId === toId) return { ok: false, message: 'Cannot send aid to yourself.' };
  if (!(amount > 0)) return { ok: false, message: 'Aid amount must be positive.' };
  if (from.treasury < amount) return { ok: false, message: `Treasury too small: ${amount.toFixed(1)} $M requested, ${from.treasury.toFixed(1)} $M available.` };
  from.treasury -= amount;
  to.treasury += amount;
  const scale = Math.max(1, to.gdp * 0.004, amount);
  const gain = clamp(5 + 14 * Math.sqrt(amount / scale), 3, 28);
  adjustRelation(state, fromId, toId, gain);
  const r = ensureRelation(state, fromId, toId);
  r.lastActionDay = state.meta.day;
  if (fromId === state.meta.playerCountryId) {
    from.approval = clamp(from.approval + (amount > from.gdp * 0.002 ? 0.5 : 0), 0, 100);
  }
  return { ok: true, message: `Sent ${amount.toFixed(1)} $M in aid to ${to.name}. Relations +${gain.toFixed(0)} (now ${r.score.toFixed(0)}).` };
}

export function grantAccess(state: GameState, grantorId: string, granteeId: string): ActionResult {
  const g = state.countries[grantorId];
  const r = state.countries[granteeId];
  if (!g?.alive || !r?.alive) return { ok: false, message: 'Country is not active.' };
  if (grantorId === granteeId) return { ok: false, message: 'Invalid.' };
  if (state.access[`${grantorId}>${granteeId}`]) return { ok: false, message: `${r.name} already has military access.` };
  state.access[`${grantorId}>${granteeId}`] = 1;
  adjustRelation(state, grantorId, granteeId, 5);
  return { ok: true, message: `${r.name} granted military access through our territory.` };
}

export function revokeAccess(state: GameState, grantorId: string, granteeId: string): ActionResult {
  const key = `${grantorId}>${granteeId}`;
  if (!state.access[key]) return { ok: false, message: 'No access agreement in force.' };
  delete state.access[key];
  adjustRelation(state, grantorId, granteeId, -4);
  return { ok: true, message: `Military access for ${state.countries[granteeId]?.name ?? granteeId} revoked. Relations -4.` };
}

// ---------------------------------------------------------------------------
// Treaty evaluation & proposals
// ---------------------------------------------------------------------------

export interface TreatyDecision {
  accept: boolean;
  reason: string;
  score: number;
  threshold: number;
}

/** How an AI recipient would answer a treaty offer from `fromId`. */
export function aiTreatyDecision(state: GameState, fromId: string, toId: string, type: TreatyType): TreatyDecision {
  const from = state.countries[fromId];
  const to = state.countries[toId];
  if (!from?.alive || !to?.alive) return { accept: false, reason: 'A party no longer exists.', score: -999, threshold: 0 };
  const r = getRelation(state, fromId, toId);
  const flagKey = relFlagKey(type);

  if (type === 'militaryAccess') {
    if (state.access[`${toId}>${fromId}`]) return { accept: false, reason: 'Access is already granted.', score: -999, threshold: 0 };
    if (atWar(state, fromId, toId)) return { accept: false, reason: 'We are at war with them.', score: -999, threshold: 0 };
    if (r.alliance || r.defense) return { accept: true, reason: 'Allied forces may transit our territory.', score: 100, threshold: 0 };
    let score = r.score + (to.personality === 'diplomatic' ? 12 : to.personality === 'isolationist' ? -30 : 0);
    if (r.trade) score += 5;
    if (r.score < -20) score -= 15;
    if (state.sanctions[`${fromId}>${toId}`]) score -= 25;
    return { accept: score >= 42, reason: score >= 42 ? 'Close ties justify military access.' : 'They are not close enough to be trusted with access to our territory.', score, threshold: 42 };
  }

  if (r[flagKey] === true) {
    return { accept: false, reason: `A ${treatyLabel(type).toLowerCase()} is already in force.`, score: -999, threshold: 0 };
  }
  if (atWar(state, fromId, toId)) {
    return { accept: false, reason: 'We are at war with them.', score: -999, threshold: 0 };
  }

  let score = r.score;
  const pers = to.personality;
  let threshold = 50;
  switch (type) {
    case 'alliance':
      threshold = 52;
      score += pers === 'diplomatic' ? 12 : pers === 'isolationist' ? -28 : pers === 'militaristic' ? -10 : pers === 'economic' ? 4 : pers === 'defensive' ? 4 : 0;
      if (r.trade) score += 4;
      if (r.nap) score += 4;
      if (r.defense) score += 12;
      if (to.militaryStrength < from.militaryStrength * 0.65) score += 8;
      if (to.militaryStrength > from.militaryStrength * 2.2) score -= 8;
      if (warsOf(state, toId).length > 0) score += 6;
      if (state.sanctions[`${fromId}>${toId}`] || state.sanctions[`${toId}>${fromId}`]) score -= 30;
      if (warsOf(state, fromId).length > 0) score -= 6;
      break;
    case 'defense':
      threshold = 58;
      score += pers === 'diplomatic' ? 6 : pers === 'isolationist' ? -30 : pers === 'defensive' ? 10 : pers === 'militaristic' ? 2 : 0;
      if (r.alliance) score += 25;
      if (r.trade) score += 3;
      if (to.militaryStrength < from.militaryStrength * 0.65) score += 6;
      if (to.militaryStrength > from.militaryStrength * 2.2) score -= 8;
      if (state.sanctions[`${fromId}>${toId}`] || state.sanctions[`${toId}>${fromId}`]) score -= 30;
      break;
    case 'trade':
      threshold = 28;
      score += pers === 'economic' ? 14 : pers === 'diplomatic' ? 8 : pers === 'isolationist' ? -24 : pers === 'militaristic' ? -4 : 0;
      score += (to.policies.trade - 50) * 0.25;
      if (r.nap || r.alliance || r.defense) score += 6;
      if (state.sanctions[`${fromId}>${toId}`]) score -= 35;
      if (to.exports > 0 && Math.abs(from.gdp - to.gdp) / Math.max(from.gdp, to.gdp, 1) < 0.85) score += 4;
      break;
    case 'nonAggression':
      threshold = 8;
      score += pers === 'isolationist' ? 8 : pers === 'diplomatic' ? 8 : pers === 'expansionist' ? -18 : pers === 'militaristic' ? -8 : 0;
      if (r.trade) score += 8;
      if (warsOf(state, toId).length > 0) score += 6;
      if (warsOf(state, fromId).length > 0) score -= 10;
      if (state.sanctions[`${fromId}>${toId}`]) score -= 25;
      break;
    default:
      break;
  }
  // A neighbour that covets our land is reluctant to tie its hands
  const accept = score >= threshold;
  const reason = accept
    ? `Delegations in ${to.name} see enough common ground to sign.`
    : `${to.name} declines: relations ${Math.round(r.score)}, their foreign-policy style is ${pers}, and the offer falls short of what they require.`;
  return { accept, reason, score, threshold };
}

/** Player or AI proposes a treaty. The recipient (AI) decides immediately. */
export function proposeTreaty(state: GameState, fromId: string, toId: string, type: TreatyType): ActionResult {
  const from = state.countries[fromId];
  const to = state.countries[toId];
  if (!from?.alive || !to?.alive) return { ok: false, message: 'Country is not active.' };
  if (fromId === toId) return { ok: false, message: 'Cannot sign a treaty with yourself.' };
  if (toId === state.meta.playerCountryId) {
    return { ok: false, message: 'Incoming offers must be answered through the proposals channel.' };
  }
  const decision = aiTreatyDecision(state, fromId, toId, type);
  const label = treatyLabel(type);
  if (!decision.accept) {
    adjustRelation(state, fromId, toId, -1);
    if (fromId === state.meta.playerCountryId) {
      return { ok: false, message: `${to.name} rejected the ${label.toLowerCase()}. ${decision.reason}` };
    }
    return { ok: false, message: 'Rejected' };
  }
  if (type === 'militaryAccess') {
    state.access[`${toId}>${fromId}`] = 1; // recipient grants access to proposer
    adjustRelation(state, fromId, toId, 6);
  } else {
    setTreaty(state, fromId, toId, type, true);
    const gains: Record<TreatyType, number> = { alliance: 10, defense: 8, trade: 5, nonAggression: 4, militaryAccess: 6 };
    adjustRelation(state, fromId, toId, gains[type]);
  }
  const r = getRelation(state, fromId, toId);
  r.lastActionDay = state.meta.day;
  if (fromId === state.meta.playerCountryId) {
    return { ok: true, message: `${to.name} accepted the ${label.toLowerCase()}! Relations now ${Math.round(r.score)}.` };
  }
  if (toId === state.meta.playerCountryId) {
    return { ok: true, message: `Signed ${label.toLowerCase()} with ${from.name}.` };
  }
  return { ok: true, message: 'Accepted' };
}

/** Break a treaty the player's country is party to. */
export function breakTreaty(state: GameState, countryId: string, otherId: string, type: TreatyType): ActionResult {
  const c = state.countries[countryId];
  const o = state.countries[otherId];
  if (!c?.alive || !o?.alive) return { ok: false, message: 'Country is not active.' };
  if (type === 'militaryAccess') {
    const revoked = revokeAccess(state, countryId, otherId);
    return revoked;
  }
  const r = ensureRelation(state, countryId, otherId);
  const key = relFlagKey(type);
  if (!r[key]) return { ok: false, message: 'That treaty is not in force.' };
  r[key] = false;
  const penalties: Record<TreatyType, number> = { alliance: -30, defense: -20, trade: -10, nonAggression: -20, militaryAccess: -8 };
  adjustRelation(state, countryId, otherId, penalties[type]);
  // Reputation: other partners lose some trust
  if (type === 'alliance' || type === 'defense' || type === 'nonAggression') {
    for (const [k, rel] of Object.entries(state.relations)) {
      if (!rel.alliance && !rel.trade) continue;
      const sep = k.indexOf('|');
      const a = k.slice(0, sep);
      const b = k.slice(sep + 1);
      if ((a === countryId || b === countryId) && !(a === otherId || b === otherId)) {
        const other = a === countryId ? b : a;
        if (state.countries[other]?.alive) adjustRelation(state, countryId, other, -4);
      }
    }
  }
  return { ok: true, message: `Broke the ${treatyLabel(type).toLowerCase()} with ${o.name}. Relations ${penalties[type]}.` };
}

// ---------------------------------------------------------------------------
// Proposals & events
// ---------------------------------------------------------------------------

function nextId(state: GameState, prefix: string, salt: string): string {
  const n = Math.floor(noise(prefix, salt, state.meta.day, Object.keys(state.proposals).length, Object.keys(state.wars).length) * 1e9);
  return `${prefix}-${state.meta.day}-${n.toString(36)}`;
}

/** Create a formal proposal addressed to another government. */
export function createProposal(
  state: GameState,
  fromId: string,
  toId: string,
  type: Proposal['type'],
  text: string,
  payload: Proposal['payload'],
  expiresDays = 14,
): Proposal {
  const id = nextId(state, 'prop', `${fromId}${toId}${type}`);
  const p: Proposal = {
    id,
    fromId,
    toId,
    type,
    createdDay: state.meta.day,
    expiresDay: state.meta.day + expiresDays,
    text,
    payload,
    status: 'pending',
  };
  state.proposals[id] = p;
  if (toId === state.meta.playerCountryId) {
    const fromName = state.countries[fromId]?.name ?? fromId;
    const label = treatyLabel(type);
    const acceptEffect =
      type === 'aidRequest'
        ? `Send ${(payload?.amount ?? 0).toFixed(1)} $M in aid.`
        : type === 'peace'
          ? 'The Department of War is authorised to conclude the peace on these terms.'
          : `Sign the ${label.toLowerCase()} and improve relations.`;
    const declineEffect = type === 'peace' ? 'Fighting continues.' : 'Relations cool slightly.';
    const ev: GameEvent = {
      id: nextId(state, 'evt', `prop${id}`),
      day: state.meta.day,
      date: new Date(Date.UTC(2026, 0, 1) + state.meta.day * 86400000).toISOString().slice(0, 10),
      templateId: `proposal_${type}`,
      title: `${fromName}: ${type === 'peace' ? 'Peace offer' : type === 'aidRequest' ? 'Request for aid' : `${label} proposal`}`,
      description: text,
      severity: type === 'peace' ? 'warning' : 'info',
      category: 'diplomacy',
      countryId: state.meta.playerCountryId,
      choices: [
        { label: type === 'peace' ? 'Accept peace terms' : 'Accept', effects: acceptEffect },
        { label: 'Decline', effects: declineEffect },
      ],
      chosen: null,
      effectsSummary: `${type === 'peace' ? 'Peace settlement' : label} offer from ${fromName}.`,
      modal: true,
      proposalId: id,
    };
    state.events.push(ev);
    notifyPlayer(state, 'diplomacy', type === 'peace' ? 'warning' : 'info', `${fromName}: ${ev.title}. Open the notification to respond.`);
  }
  return p;
}

/** Resolve a proposal (accept = true/false). Used by the player and AI logic. */
export function respondToProposal(state: GameState, proposalId: string, accept: boolean): ActionResult {
  const p = state.proposals[proposalId];
  if (!p) return { ok: false, message: 'Proposal not found.' };
  if (p.status !== 'pending') return { ok: false, message: 'This proposal has already been answered.' };
  if (state.meta.day > p.expiresDay) {
    p.status = 'expired';
    return { ok: false, message: 'This proposal has expired.' };
  }
  const from = state.countries[p.fromId];
  const to = state.countries[p.toId];
  const label = treatyLabel(p.type);
  // Mark any linked events resolved
  for (const ev of state.events) {
    if (ev.proposalId === p.id && ev.chosen === null) ev.chosen = accept ? 0 : 1;
  }
  p.status = accept ? 'accepted' : 'declined';
  if (!from?.alive) return { ok: false, message: 'The proposing government no longer exists.' };

  if (p.type === 'peace') {
    const war = p.payload?.warId ? state.wars[p.payload.warId] : null;
    if (!war || war.status !== 'active') return { ok: false, message: 'That war has already ended.' };
    if (accept && p.payload?.terms) {
      return applyPeaceTerms(state, p.payload.terms, `Peace agreed: ${war.name} ends.`);
    }
    war.lastPeaceOfferDay = state.meta.day;
    if (to) adjustRelation(state, p.fromId, p.toId, -2);
    return { ok: true, message: `${war.name}: peace offer declined. The war continues.` };
  }

  if (p.type === 'aidRequest') {
    const amount = p.payload?.amount ?? 0;
    if (!accept) {
      if (to) adjustRelation(state, p.fromId, p.toId, -2);
      return { ok: true, message: `Declined ${from.name}'s request for ${amount.toFixed(1)} $M in aid.` };
    }
    if (!to?.alive) return { ok: false, message: 'Country is not active.' };
    const res = sendAid(state, p.toId, p.fromId, amount);
    if (!res.ok) {
      if (to) adjustRelation(state, p.fromId, p.toId, -3);
      return { ok: false, message: `Could not fulfil aid request: ${res.message}` };
    }
    return { ok: true, message: `Accepted. ${res.message}` };
  }

  // Treaty types
  if (!accept) {
    if (to) adjustRelation(state, p.fromId, p.toId, -1);
    return { ok: true, message: `Declined ${from.name}'s ${label.toLowerCase()} proposal.` };
  }
  if (!to?.alive) return { ok: false, message: 'Country is not active.' };
  if (p.type === 'militaryAccess') {
    // The recipient (player) grants access to the proposer
    state.access[`${p.toId}>${p.fromId}`] = 1;
    adjustRelation(state, p.fromId, p.toId, 6);
  } else {
    const tType: TreatyType = p.type === 'nonAggression' ? 'nonAggression' : p.type;
    setTreaty(state, p.fromId, p.toId, tType, true);
    const gains: Record<string, number> = { alliance: 10, defense: 8, trade: 5, nonAggression: 4 };
    adjustRelation(state, p.fromId, p.toId, gains[p.type] ?? 4);
  }
  void label;
  return { ok: true, message: `Accepted ${from.name}'s ${label.toLowerCase()}.` };
}

export function expireProposals(state: GameState): void {
  const day = state.meta.day;
  for (const p of Object.values(state.proposals)) {
    if (p.status !== 'pending') continue;
    if (day > p.expiresDay) {
      p.status = 'expired';
      for (const ev of state.events) {
        if (ev.proposalId === p.id && ev.chosen === null) ev.chosen = 1;
      }
      if (p.toId === state.meta.playerCountryId) {
        const fromName = state.countries[p.fromId]?.name ?? p.fromId;
        notifyPlayer(state, 'diplomacy', 'info', `${fromName}'s ${treatyLabel(p.type).toLowerCase()} proposal expired without an answer.`);
      }
    }
  }
  // Prune very old resolved proposals
  const resolved = Object.values(state.proposals).filter((p) => p.status !== 'pending');
  if (resolved.length > 60) {
    resolved.sort((a, b) => a.createdDay - b.createdDay);
    for (const p of resolved.slice(0, resolved.length - 60)) delete state.proposals[p.id];
  }
}

// ---------------------------------------------------------------------------
// War declaration & allies
// ---------------------------------------------------------------------------

export function warSideLeader(state: GameState, war: War, side: 'attacker' | 'defender'): string | null {
  const list = side === 'attacker' ? war.attackers : war.defenders;
  for (const s of list) if (state.countries[s.countryId]?.alive) return s.countryId;
  return null;
}

export function warSideStrength(state: GameState, war: War, side: 'attacker' | 'defender'): number {
  let sum = 0;
  for (const s of side === 'attacker' ? war.attackers : war.defenders) {
    const c = state.countries[s.countryId];
    if (c?.alive) sum += Math.max(1, c.militaryStrength);
  }
  return sum;
}

export function warTotals(state: GameState, war: War, side: 'attacker' | 'defender'): { gdp: number; vp: number; strength: number; exhaustion: number } {
  const list = side === 'attacker' ? war.attackers : war.defenders;
  let gdp = 0;
  let vp = 0;
  let strength = 0;
  let exhaustion = 0;
  let n = 0;
  for (const s of list) {
    const c = state.countries[s.countryId];
    if (!c?.alive) continue;
    gdp += Math.max(0, c.gdp);
    strength += Math.max(1, c.militaryStrength);
    exhaustion += c.warExhaustion;
    n++;
  }
  for (const id of state.provinceOrder) {
    if (list.some((s) => s.countryId === state.provinces[id].coreOwnerId)) vp += state.provinces[id].victoryPoints;
  }
  return { gdp, vp: Math.max(vp, 1), strength, exhaustion: n > 0 ? exhaustion / n : 0 };
}

/** view of the war from one belligerent side's perspective: positive = winning. */
export function warView(state: GameState, war: War, countryId: string): number {
  const side = warSideOf(war, countryId);
  if (!side) return 0;
  return side === 'attacker' ? war.warscore : -war.warscore;
}

function aiJoinsWar(state: GameState, war: War, joinerId: string, side: 'attacker' | 'defender', opponentId: string, friendId: string): boolean {
  const j = state.countries[joinerId];
  const friend = state.countries[friendId];
  const opponent = state.countries[opponentId];
  if (!j?.alive || !friend || !opponent) return false;
  if (warSideOf(war, joinerId)) return false;
  if (!j.alive) return false;

  // If the joiner is also tied to the opponent, choose the closer partner
  const rFriend = getRelation(state, joinerId, friendId);
  const rOpp = getRelation(state, joinerId, opponentId);
  const tiedToOpp = rOpp.alliance || rOpp.defense;
  if (tiedToOpp) {
    // Honour the stronger bond
    const friendBond = (rFriend.alliance ? 60 : 0) + (rFriend.defense ? 40 : 0) + rFriend.score;
    const oppBond = (rOpp.alliance ? 60 : 0) + (rOpp.defense ? 40 : 0) + rOpp.score;
    if (oppBond >= friendBond) return false;
  }

  const pers = j.personality;
  let p = 0.42;
  const pactBonus = side === 'defender' ? (rFriend.defense ? 0.28 : 0.16) : rFriend.alliance ? 0.14 : 0.04;
  p += pactBonus;
  p += clamp(rFriend.score, -100, 100) * 0.003;
  p += pers === 'diplomatic' ? 0.16 : pers === 'defensive' ? 0.12 : pers === 'isolationist' ? -0.34 : pers === 'economic' ? -0.08 : pers === 'militaristic' ? 0.1 : pers === 'expansionist' ? 0.04 : 0;
  if (warsOf(state, joinerId).length > 0) p -= 0.22;
  if (j.warExhaustion > 40) p -= 0.18;
  const friendStr = Math.max(1, friend.militaryStrength);
  const oppStr = Math.max(1, opponent.militaryStrength);
  const ratio = friendStr / (friendStr + oppStr);
  p += (ratio - 0.45) * 0.5;
  if (j.demilitarizedUntilDay > state.meta.day) p -= 0.3;
  p = clamp(p, 0.03, 0.95);
  return noise('joinwar', war.id, joinerId) < p;
}

function addToWarSide(state: GameState, war: War, countryId: string, side: 'attacker' | 'defender'): void {
  const entry: WarSide = { countryId, joinedDay: state.meta.day };
  if (side === 'attacker') war.attackers.push(entry);
  else war.defenders.push(entry);
  refreshMilitaryStrength(state, [countryId]);
}

function callAlliesForSide(state: GameState, war: War, side: 'attacker' | 'defender', opponentId: string): void {
  const leaderId = warSideLeader(state, war, side);
  if (!leaderId) return;
  const list = side === 'attacker' ? war.attackers : war.defenders;
  for (const otherId of Object.keys(state.countries)) {
    if (list.some((s) => s.countryId === otherId)) continue;
    const other = state.countries[otherId];
    if (!other?.alive) continue;
    const r = getRelation(state, leaderId, otherId);
    if (!r.alliance && !r.defense) continue;
    if (!aiJoinsWar(state, war, otherId, side, opponentId, leaderId)) continue;
    addToWarSide(state, war, otherId, side);
    adjustRelation(state, otherId, opponentId, -40);
    const ro = ensureRelation(state, otherId, opponentId);
    if (ro.alliance && otherId !== leaderId) ro.alliance = false;
    const rl = ensureRelation(state, otherId, leaderId);
    rl.lastActionDay = state.meta.day;
    const pid = state.meta.playerCountryId;
    if (otherId === pid) {
      notifyPlayer(state, 'military', 'critical', `Our alliance obligations bind us: we have entered ${war.name} on the side of ${state.countries[leaderId]?.name ?? leaderId}.`);
    } else if (opponentId === pid) {
      notifyPlayer(state, 'military', 'critical', `${other.name} joins the war against us!`);
    } else if (leaderId === pid) {
      notifyPlayer(state, 'diplomacy', 'good', `${other.name} honours our alliance and joins the war on our side.`);
    }
  }
}

/**
 * Declare war. This is normally invoked by a Department of War (player or AI)
 * rather than directly; breaking treaties triggers reputation penalties.
 */
export function declareWar(
  state: GameState,
  attackerId: string,
  defenderId: string,
  objectiveType: WarObjective['type'],
  provinceIds: string[],
  builtBy: 'player' | 'ai',
): ActionResult {
  const attacker = state.countries[attackerId];
  const defender = state.countries[defenderId];
  if (!attacker?.alive || !defender?.alive) return { ok: false, message: 'Country is not active.' };
  if (attackerId === defenderId) return { ok: false, message: 'Cannot declare war on yourself.' };
  if (atWar(state, attackerId, defenderId)) return { ok: false, message: `Already at war with ${defender.name}.` };
  if (attacker.demilitarizedUntilDay > state.meta.day) return { ok: false, message: `${attacker.name} is demilitarised by treaty.` };
  clearPathCache();

  const day = state.meta.day;
  const r = ensureRelation(state, attackerId, defenderId);
  // Tear up treaties between the belligerents
  const brokeAlliance = r.alliance;
  const brokeNap = r.nap;
  r.alliance = false;
  r.defense = false;
  r.trade = false;
  r.nap = false;
  r.lastActionDay = day;
  adjustRelation(state, attackerId, defenderId, -70);

  const id = `w-${day}-${Math.floor(noise('war', attackerId, defenderId, day, Object.keys(state.wars).length) * 1e9).toString(36)}`;
  const war: War = {
    id,
    name: `${attacker.name}–${defender.name} War`,
    startedDay: day,
    endedDay: 0,
    attackers: [{ countryId: attackerId, joinedDay: day }],
    defenders: [{ countryId: defenderId, joinedDay: day }],
    objectives: [{ type: objectiveType, provinceIds: [...provinceIds] }],
    warscore: 0,
    exhaustion: {},
    battlesWon: {},
    occupations: [],
    status: 'active',
    result: '',
    lastPeaceOfferDay: -9999,
    builtBy,
  };
  state.wars[id] = war;

  // Reputation: the international community reacts to unprovoked aggression
  for (const d of Object.values(state.countries)) {
    if (!d.alive || d.id === attackerId || d.id === defenderId) continue;
    const rd = getRelation(state, defenderId, d.id);
    const ra = getRelation(state, attackerId, d.id);
    let delta = 0;
    if (rd.alliance || rd.defense) delta -= 14;
    else if (rd.score > 30) delta -= 7;
    else if (rd.score > 0) delta -= 3;
    if (isDemocratic(d)) delta -= 4;
    if (ra.alliance) delta += 2;
    if (brokeAlliance && (ra.alliance || ra.defense)) delta -= 8;
    if (delta !== 0) adjustRelation(state, attackerId, d.id, delta);
  }

  // Call allies of both sides
  callAlliesForSide(state, war, 'defender', attackerId);
  callAlliesForSide(state, war, 'attacker', defenderId);
  updateWarscore(state, war);

  const pid = state.meta.playerCountryId;
  if (attackerId === pid) {
    notifyPlayer(state, 'military', 'warning', `War declared on ${defender.name}. ${brokeNap ? 'We tore up a non-aggression pact. ' : ''}${brokeAlliance ? 'We broke our alliance. ' : ''}The Department of War has begun operations.`);
  } else if (defenderId === pid) {
    notifyPlayer(state, 'military', 'critical', `${attacker.name} has declared war on us! The Department of War is mobilising.`);
    addEvent(state, {
      templateId: 'war_declared_on_player',
      title: `${attacker.name} declares war`,
      description: `${attacker.name} has declared war on ${defender.name}. Their stated objective: ${objectiveType === 'conquer' ? 'seize border territory' : objectiveType === 'regime' ? 'regime change' : 'punish and humiliate'}. The Department of War has assumed command of our armed forces and will report on the campaign.`,
      severity: 'critical',
      category: 'military',
      countryId: pid,
      modal: true,
      choices: [{ label: 'Acknowledge the war cabinet', effects: 'Use the Military panel to set war goals and issue directives to the Department of War.' }],
      effectsSummary: 'War has begun. Military operations are now delegated to the Department of War.',
    });
  } else {
    notifyPlayer(state, 'world', 'warning', `${attacker.name} has declared war on ${defender.name}.`);
  }
  if (builtBy === 'ai' || attackerId !== pid) {
    addEvent(state, {
      templateId: 'war_declared',
      title: `${attacker.name} declares war on ${defender.name}`,
      description: `${attacker.name} opened hostilities against ${defender.name}. Objective: ${objectiveType === 'conquer' ? 'territorial conquest' : objectiveType === 'regime' ? 'regime change' : 'punitive expedition'}.`,
      severity: 'warning',
      category: 'world',
      countryId: defenderId === pid ? pid : undefined,
      effectsSummary: 'A new war has begun. Regional tensions rise.',
    });
  }
  return { ok: true, message: `War declared: ${war.name}.`, };
}

// ---------------------------------------------------------------------------
// Peace settlement
// ---------------------------------------------------------------------------

export type PeaceKind = 'white' | 'press' | 'concede';

export function sideOfWar(state: GameState, war: War, countryId: string): 'attacker' | 'defender' | null {
  void state;
  return warSideOf(war, countryId);
}

/** Build a peace offer for the proposer side. */
export function buildPeaceTerms(state: GameState, war: War, proposerId: string, kind: PeaceKind): PeaceTerms {
  const base: PeaceTerms = {
    warId: war.id,
    transfers: [],
    reparations: [],
    demilitarise: [],
    whitePeace: kind === 'white',
    capitulation: false,
    restoreIndependence: [],
  };
  if (kind === 'white') return base;
  const side = warSideOf(war, proposerId);
  if (!side) return base;
  const oppSide = side === 'attacker' ? 'defender' : 'attacker';
  const propLeader = warSideLeader(state, war, side) ?? proposerId;
  const oppLeader = warSideLeader(state, war, oppSide);
  const propMembers = new Set((side === 'attacker' ? war.attackers : war.defenders).map((s) => s.countryId));
  const oppMembers = new Set((side === 'attacker' ? war.defenders : war.attackers).map((s) => s.countryId));
  const view = warView(state, war, proposerId);
  const days = state.meta.day - war.startedDay;

  if (kind === 'press') {
    // Occupied enemy-core provinces change hands to their occupier
    const transfers: PeaceTerms['transfers'] = [];
    for (const pid of state.provinceOrder) {
      const p = state.provinces[pid];
      if (!oppMembers.has(p.coreOwnerId)) continue;
      if (!propMembers.has(p.ownerId)) continue;
      transfers.push({ provinceId: p.id, toCountryId: p.ownerId });
    }
    // If the war is decisively won, annex the rest of a single-province or collapsed foe via occupation only; keep transfers to occupied land.
    base.transfers = transfers;
    if (oppLeader) {
      const opp = state.countries[oppLeader];
      if (opp?.alive) base.reparations.push({ fromCountryId: oppLeader, toCountryId: propLeader, amount: Math.round(opp.gdp * 0.05 * 10) / 10 });
    }
    if (view >= 80 && oppLeader && !base.demilitarise.includes(oppLeader)) base.demilitarise.push(oppLeader);
    // Liberate third-party nations swallowed by the losing side
    for (const c of Object.values(state.countries)) {
      if (c.alive || propMembers.has(c.id) || oppMembers.has(c.id)) continue;
      const heldByLoser = state.provinceOrder.some((pid) => {
        const p = state.provinces[pid];
        return p.coreOwnerId === c.id && oppMembers.has(p.ownerId);
      });
      if (heldByLoser) base.restoreIndependence.push(c.id);
    }
    if (view >= 90 && days > 30) base.capitulation = true;
    return base;
  }

  // kind === 'concede': the proposer is suing for peace and offers occupied homeland + reparations
  const transfers: PeaceTerms['transfers'] = [];
  for (const pid of state.provinceOrder) {
    const p = state.provinces[pid];
    if (!propMembers.has(p.coreOwnerId)) continue;
    if (!oppMembers.has(p.ownerId)) continue;
    transfers.push({ provinceId: p.id, toCountryId: p.ownerId });
  }
  base.transfers = transfers;
  const payer = warSideLeader(state, war, side) ?? proposerId;
  if (oppLeader) {
    const payerC = state.countries[payer];
    if (payerC?.alive) base.reparations.push({ fromCountryId: payer, toCountryId: oppLeader, amount: Math.round(payerC.gdp * 0.05 * 10) / 10 });
  }
  if (view <= -80 && payer && !base.demilitarise.includes(payer)) base.demilitarise.push(payer);
  // Return independence to nations swallowed by the proposer's side
  for (const c of Object.values(state.countries)) {
    if (c.alive || propMembers.has(c.id) || oppMembers.has(c.id)) continue;
    const heldByProposerSide = state.provinceOrder.some((pid) => {
      const p = state.provinces[pid];
      return p.coreOwnerId === c.id && propMembers.has(p.ownerId);
    });
    if (heldByProposerSide) base.restoreIndependence.push(c.id);
  }
  return base;
}

export interface PeaceEvaluation {
  accept: boolean;
  reason: string;
  view: number;
  demandPenalty: number;
}

/** Would the AI side opposite `proposerId` accept these terms? */
export function evaluatePeaceAcceptance(state: GameState, war: War, proposerId: string, terms: PeaceTerms): PeaceEvaluation {
  const propSide = warSideOf(war, proposerId);
  if (!propSide) return { accept: false, reason: 'Not a belligerent.', view: 0, demandPenalty: 0 };
  const oppSide = propSide === 'attacker' ? 'defender' : 'attacker';
  const oppLeader = warSideLeader(state, war, oppSide);
  if (!oppLeader) return { accept: true, reason: 'No opposing government remains to continue the war.', view: 100, demandPenalty: 0 };
  const view = oppSide === 'attacker' ? war.warscore : -war.warscore;
  const days = state.meta.day - war.startedDay;
  const oppMembers = new Set((oppSide === 'attacker' ? war.attackers : war.defenders).map((s) => s.countryId));
  const propMembers = new Set((propSide === 'attacker' ? war.attackers : war.defenders).map((s) => s.countryId));
  const totals = warTotals(state, war, oppSide);
  const propTotals = warTotals(state, war, propSide);
  void totals;

  // Severity of demands against the opponent side
  let lostVP = 0;
  for (const t of terms.transfers) {
    const p = state.provinces[t.provinceId];
    if (!p) continue;
    if (oppMembers.has(p.coreOwnerId)) lostVP += p.victoryPoints;
    else if (propMembers.has(p.coreOwnerId)) lostVP -= p.victoryPoints * 0.5;
  }
  const oppVpTotal = Math.max(1, warTotals(state, war, oppSide).vp);
  const vpPenalty = clamp((lostVP / oppVpTotal) * 100 * 0.85, 0, 85);
  let oppRep = 0;
  for (const rp of terms.reparations) if (oppMembers.has(rp.fromCountryId)) oppRep += rp.amount;
  const oppGdp = Math.max(1, warTotals(state, war, oppSide).gdp);
  const repPenalty = clamp((oppRep / oppGdp) * 100 * 0.9, 0, 20);
  const demilPenalty = terms.demilitarise.some((id) => oppMembers.has(id)) ? 10 : 0;
  const capitaPenalty = terms.capitulation ? 12 : 0;
  const demandPenalty = vpPenalty + repPenalty + demilPenalty + capitaPenalty;

  const oppExhaustion = warTotals(state, war, oppSide).exhaustion;
  const hasNoTroops = countryUnits(state, oppLeader).length === 0;
  const propHasNoTroops = [...propMembers].every((id) => !state.countries[id]?.alive || countryUnits(state, id).length === 0);

  // White peace / no meaningful demands
  if (terms.transfers.length === 0 && oppRep === 0 && terms.demilitarise.length === 0) {
    if (view <= 8 || days >= 180 || oppExhaustion >= 45 || hasNoTroops) {
      return { accept: true, reason: 'The front has settled into a stalemate; a white peace is acceptable.', view, demandPenalty };
    }
    return { accept: false, reason: `${state.countries[oppLeader]?.name ?? 'They'} still believes it can win better terms on the battlefield.`, view, demandPenalty };
  }

  if (propHasNoTroops && view > -20) {
    return { accept: false, reason: 'They see no need to pay for a peace they can impose by force.', view, demandPenalty };
  }
  if (view - demandPenalty <= -10) {
    return { accept: true, reason: 'The terms reflect the balance of forces on the ground; further fighting would only worsen their position.', view, demandPenalty };
  }
  return {
    accept: false,
    reason: `${state.countries[oppLeader]?.name ?? 'They'} rejects the terms: from their perspective the war score is ${view >= 0 ? '+' : ''}${view.toFixed(0)} and the demands are worth ${demandPenalty.toFixed(0)} points of concession.`,
    view,
    demandPenalty,
  };
}

/** Propose peace to the opposing side; if accepted the settlement is applied. */
export function proposePeace(state: GameState, proposerId: string, warId: string, kind: PeaceKind): { result: ActionResult; evaluation?: PeaceEvaluation; terms?: PeaceTerms } {
  const war = state.wars[warId];
  const c = state.countries[proposerId];
  if (!c?.alive) return { result: { ok: false, message: 'Country is not active.' } };
  if (!war || war.status !== 'active') return { result: { ok: false, message: 'War is not active.' } };
  if (!warSideOf(war, proposerId)) return { result: { ok: false, message: 'Not a belligerent in this war.' } };
  const terms = buildPeaceTerms(state, war, proposerId, kind);
  const ev = evaluatePeaceAcceptance(state, war, proposerId, terms);
  war.lastPeaceOfferDay = state.meta.day;
  if (!ev.accept) {
    return { result: { ok: false, message: ev.reason }, evaluation: ev, terms };
  }
  const label = kind === 'white' ? 'White peace' : kind === 'press' ? 'Peace on the government\'s terms' : 'Peace settlement';
  const res = applyPeaceTerms(state, terms, `${label} concluded ${war.name}.`);
  return { result: res, evaluation: ev, terms };
}

export function applyPeaceTerms(state: GameState, terms: PeaceTerms, resultText?: string): ActionResult {
  const war = state.wars[terms.warId];
  if (!war) return { ok: false, message: 'War not found.' };
  if (war.status !== 'active') return { ok: false, message: 'That war has already ended.' };
  clearPathCache();
  const day = state.meta.day;
  const touched = new Set<string>();
  const oldOwners = new Set<string>();

  // 1. Transfer provinces
  for (const t of terms.transfers) {
    const p = state.provinces[t.provinceId];
    const to = state.countries[t.toCountryId];
    if (!p || !to?.alive) continue;
    if (p.ownerId === t.toCountryId) {
      // Already owned; just confirm the core
      p.coreOwnerId = t.toCountryId;
      continue;
    }
    const oldOwnerId = p.ownerId;
    oldOwners.add(oldOwnerId);
    if (p.coreOwnerId !== t.toCountryId) {
      // Annexation: core changes to the new owner (old core claims are extinguished)
      p.coreOwnerId = t.toCountryId;
    }
    p.ownerId = t.toCountryId;
    p.isCapital = false;
    p.resistance = Math.min(p.resistance, 12);
    p.stability = Math.min(p.stability, 45);
    touched.add(oldOwnerId);
    touched.add(to.id);
  }
  if (touched.size > 0) recomputeCountryTotals(state, touched);

  // Relocate units stranded in transferred provinces and check for collapsed states
  for (const oldOwnerId of oldOwners) {
    const oldOwner = state.countries[oldOwnerId];
    if (!oldOwner?.alive) continue;
    // Move units out of provinces that are no longer theirs
    for (const u of Object.values(state.units)) {
      if (u.countryId !== oldOwnerId) continue;
      const loc = state.provinces[u.locationId];
      if (loc && loc.ownerId === oldOwnerId) continue;
      // find a new home province
      let home: string | null = null;
      if (oldOwner.capitalProvinceId && state.provinces[oldOwner.capitalProvinceId]?.ownerId === oldOwnerId) home = oldOwner.capitalProvinceId;
      if (!home) {
        for (const pid of state.provinceOrder) {
          if (state.provinces[pid].ownerId === oldOwnerId) {
            home = pid;
            break;
          }
        }
      }
      if (home) {
        u.locationId = home;
        u.path = [];
        u.moveProgress = 0;
        u.moveDays = 0;
        u.battleId = null;
        u.status = 'active';
      } else {
        delete state.units[u.id];
      }
    }
    let capitalValid = oldOwner.capitalProvinceId && state.provinces[oldOwner.capitalProvinceId]?.ownerId === oldOwnerId;
    if (!capitalValid) {
      let best: string | null = null;
      let bestVp = -1;
      for (const pid of state.provinceOrder) {
        const p = state.provinces[pid];
        if (p.ownerId !== oldOwnerId) continue;
        if (p.victoryPoints > bestVp) {
          bestVp = p.victoryPoints;
          best = pid;
        }
      }
      if (!best) {
        const victor = terms.transfers.find((t) => state.provinces[t.provinceId])?.toCountryId;
        eliminateCountry(state, oldOwnerId, victor);
      } else {
        const wasCap = !!oldOwner.capitalProvinceId && !capitalValid;
        oldOwner.capitalProvinceId = best;
        state.provinces[best].isCapital = true;
        oldOwner.capitalName = state.provinces[best].name;
        oldOwner.capitalLat = state.provinces[best].lat;
        oldOwner.capitalLon = state.provinces[best].lon;
        if (wasCap) {
          oldOwner.stability = clamp(oldOwner.stability - 4, 0, 100);
          oldOwner.approval = clamp(oldOwner.approval - 2, 0, 100);
        }
      }
    }
  }

  // 2. Reparations
  for (const rp of terms.reparations) {
    const from = state.countries[rp.fromCountryId];
    const to = state.countries[rp.toCountryId];
    if (!from?.alive || !to?.alive) continue;
    const amount = clamp(rp.amount, 0, Math.max(0, from.gdp * 0.2));
    if (amount <= 0) continue;
    from.treasury -= amount;
    if (from.treasury < 0) {
      from.debt += -from.treasury;
      from.treasury = 0;
    }
    to.treasury += amount;
    touched.add(from.id);
    touched.add(to.id);
  }

  // 3. Demilitarisation
  for (const id of terms.demilitarise) {
    const c = state.countries[id];
    if (!c?.alive) continue;
    c.demilitarizedUntilDay = Math.max(c.demilitarizedUntilDay, day + 730);
    // Cancel pending recruitment
    for (const o of Object.values(state.recruitment)) {
      if (o.countryId === id) delete state.recruitment[o.id];
    }
  }

  // 4. Restore independence
  for (const id of terms.restoreIndependence) {
    const c = state.countries[id];
    if (!c) continue;
    const cores: string[] = [];
    for (const pid of state.provinceOrder) {
      const p = state.provinces[pid];
      if (p.coreOwnerId === id && p.ownerId !== id) {
        p.ownerId = id;
        p.resistance = 0;
        p.stability = Math.max(p.stability, 35);
        p.isCapital = false;
        cores.push(pid);
      } else if (p.coreOwnerId === id && p.ownerId === id) {
        cores.push(pid);
      }
    }
    if (cores.length > 0) {
      // Any occupier units in these provinces are pulled back
      const restored = new Set(cores);
      for (const u of Object.values(state.units)) {
        if (!restored.has(u.locationId)) continue;
        if (u.countryId === id) continue;
        let fallback: string | null = null;
        for (const pid of state.provinceOrder) {
          if (state.provinces[pid].ownerId === u.countryId) {
            fallback = pid;
            break;
          }
        }
        if (fallback) {
          u.locationId = fallback;
          u.path = [];
          u.battleId = null;
          u.status = 'active';
        } else {
          delete state.units[u.id];
        }
      }
      if (!c.alive) {
        c.alive = true;
        c.approval = 58;
        c.stability = 48;
        c.unrest = clamp(c.unrest, 15, 45);
        c.warExhaustion = 25;
        c.demilitarizedUntilDay = 0;
        c.nextElectionDay = -1;
        touched.add(id);
      }
      let cap = cores.find((pid) => state.provinces[pid].isCapital) ?? null;
      if (!cap) {
        cap = cores.reduce((best, pid) => (state.provinces[pid].victoryPoints > state.provinces[best].victoryPoints ? pid : best), cores[0]);
      }
      c.capitalProvinceId = cap;
      state.provinces[cap].isCapital = true;
      c.capitalName = state.provinces[cap].name;
      c.capitalLat = state.provinces[cap].lat;
      c.capitalLon = state.provinces[cap].lon;
    }
  }

  // 5. End the war
  war.lastPeaceOfferDay = day;
  const termsSummaryParts: string[] = [];
  if (terms.transfers.length) {
    termsSummaryParts.push(
      `${terms.transfers.length} province(s) transferred: ${terms.transfers
        .slice(0, 4)
        .map((t) => `${state.provinces[t.provinceId]?.name ?? t.provinceId} → ${state.countries[t.toCountryId]?.name ?? t.toCountryId}`)
        .join(', ')}${terms.transfers.length > 4 ? '…' : ''}`,
    );
  }
  if (terms.reparations.length) {
    termsSummaryParts.push(
      `reparations: ${terms.reparations.map((r) => `${(state.countries[r.fromCountryId]?.name ?? r.fromCountryId) as string} pays ${r.amount.toFixed(1)} $M to ${state.countries[r.toCountryId]?.name ?? r.toCountryId}`).join('; ')}`,
    );
  }
  if (terms.demilitarise.length) {
    termsSummaryParts.push(`demilitarised for 24 months: ${terms.demilitarise.map((id) => state.countries[id]?.name ?? id).join(', ')}`);
  }
  if (terms.restoreIndependence.length) {
    termsSummaryParts.push(`independence restored: ${terms.restoreIndependence.map((id) => state.countries[id]?.name ?? id).join(', ')}`);
  }
  if (termsSummaryParts.length === 0) termsSummaryParts.push('white peace — no territorial changes');
  if (terms.capitulation) termsSummaryParts.push('the defeated side capitulated');
  const summary = resultText ?? `${war.name} ended: ${termsSummaryParts.join('; ')}.`;
  const result = `${summary} Terms: ${termsSummaryParts.join('; ')}.`;
  endWar(state, war, result);

  if (touched.size > 0) {
    recomputeCountryTotals(state, touched);
    refreshMilitaryStrength(state, touched);
  }
  // Keep war scores of other wars accurate
  for (const w of activeWars(state)) updateWarscore(state, w);

  const pid = state.meta.playerCountryId;
  const playerWasInvolved = war.attackers.some((s) => s.countryId === pid) || war.defenders.some((s) => s.countryId === pid);
  if (playerWasInvolved) {
    addEvent(state, {
      templateId: 'peace_signed',
      title: `Peace signed: ${war.name} ends`,
      description: result,
      severity: 'info',
      category: 'military',
      countryId: pid,
      effectsSummary: termsSummaryParts.join('; '),
      modal: true,
      choices: [{ label: 'Acknowledge the settlement', effects: 'The Department of War has signed the peace.' }],
    });
    notifyPlayer(state, 'military', 'info', `Peace signed: ${war.name}. ${termsSummaryParts.join('; ')}`);
  } else {
    addEvent(state, {
      templateId: 'peace_signed_world',
      title: `${war.name} ends`,
      description: result,
      severity: 'info',
      category: 'world',
      effectsSummary: termsSummaryParts.join('; '),
    });
  }
  return { ok: true, message: result };
}
