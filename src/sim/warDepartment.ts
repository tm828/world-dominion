import type {
  ActionResult,
  Country,
  GameState,
  PeaceTerms,
  PeaceDirective,
  Province,
  StandingOrders,
  Unit,
  UnitType,
  War,
  WarAuthorisation,
  WarDirective,
  WarDoctrine,
} from '../types';
import { UNIT_TYPES } from './constants';
import {
  activeWars,
  addEvent,
  atWar,
  countryUnits,
  getRelation,
  notifyPlayer,
  warSideOf,
  warsOf,
} from './core';
import {
  applyPeaceTerms,
  buildPeaceTerms,
  declareWar,
  evaluatePeaceAcceptance,
  sideOfWar,
  warSideLeader,
  warView,
} from './diplomacy';
import { homePort, isCoastalProvince, orderMove, recruitUnit, recruitmentCost, findPath } from './military';
import { clamp } from './rng';
import { getWorld } from './worldData';

// ---------------------------------------------------------------------------
// Directive accessors
// ---------------------------------------------------------------------------

export function defaultDirective(state: GameState, war: War, countryId: string): WarDirective {
  const c = state.countries[countryId];
  const pers = c?.personality ?? 'defensive';
  const stance: PeaceDirective = pers === 'expansionist' || pers === 'militaristic' ? 'press_aims' : 'press_aims';
  const claimProvinceIds: string[] = [];
  // AI expansionists claim the enemy capital / most valuable border province they can reach
  if (c && (pers === 'expansionist' || pers === 'opportunistic')) {
    const side = warSideOf(war, countryId);
    const opp = side === 'attacker' ? war.defenders : war.attackers;
    const oppIds = new Set(opp.map((s) => s.countryId));
    const candidates = state.provinceOrder
      .map((id) => state.provinces[id])
      .filter((p) => oppIds.has(p.coreOwnerId))
      .sort((a, b) => b.victoryPoints - a.victoryPoints);
    if (candidates.length > 0) claimProvinceIds.push(candidates[0].id);
  }
  void stance;
  return {
    stance: c?.id === state.meta.playerCountryId ? 'press_aims' : 'press_aims',
    claimProvinceIds,
    wantReparations: pers !== 'diplomatic',
    wantDemilitarise: pers === 'expansionist' || pers === 'militaristic',
    updatedDay: state.meta.day,
  };
}

export function getWarDirective(state: GameState, warId: string, countryId: string): WarDirective | null {
  const war = state.wars[warId];
  const c = state.countries[countryId];
  if (!war || !c) return null;
  const stored = c.warDepartment.warDirectives[warId];
  if (stored) return stored;
  const d = defaultDirective(state, war, countryId);
  c.warDepartment.warDirectives[warId] = d;
  return d;
}

export function setWarDoctrine(state: GameState, countryId: string, doctrine: WarDoctrine): ActionResult {
  const c = state.countries[countryId];
  if (!c?.alive) return { ok: false, message: 'Country is not active.' };
  c.warDepartment.doctrine = doctrine;
  return {
    ok: true,
    message: `Doctrine set to ${doctrine}. The Department of War will plan campaigns accordingly.`,
  };
}

export function setStandingOrders(state: GameState, countryId: string, orders: StandingOrders): ActionResult {
  const c = state.countries[countryId];
  if (!c?.alive) return { ok: false, message: 'Country is not active.' };
  c.warDepartment.standingOrders = orders;
  const labels: Record<StandingOrders, string> = {
    hold: 'Hold — forces remain in garrison and do not provoke neighbours.',
    defend: 'Defend — forces protect the homeland and respond to incursions.',
    advance: 'Advance — forces seize favourable opportunities and mobilise reserves.',
    all_out: 'All-out — the department mobilises for maximum military effort.',
  };
  return { ok: true, message: `Standing orders updated. ${labels[orders]}` };
}

export function setWarDirective(
  state: GameState,
  countryId: string,
  warId: string,
  patch: Partial<Omit<WarDirective, 'updatedDay'>>,
): ActionResult {
  const c = state.countries[countryId];
  const war = state.wars[warId];
  if (!c?.alive) return { ok: false, message: 'Country is not active.' };
  if (!war || war.status !== 'active') return { ok: false, message: 'That war is not active.' };
  const side = warSideOf(war, countryId);
  if (!side) return { ok: false, message: 'Not a belligerent in this war.' };
  const cur = { ...(getWarDirective(state, warId, countryId) as WarDirective) };
  if (patch.stance) cur.stance = patch.stance;
  if (patch.wantReparations !== undefined) cur.wantReparations = patch.wantReparations;
  if (patch.wantDemilitarise !== undefined) cur.wantDemilitarise = patch.wantDemilitarise;
  if (patch.claimProvinceIds) {
    const oppSide = side === 'attacker' ? 'defender' : 'attacker';
    const oppMembers = new Set((oppSide === 'attacker' ? war.attackers : war.defenders).map((s) => s.countryId));
    const valid: string[] = [];
    for (const pid of patch.claimProvinceIds) {
      const p = state.provinces[pid];
      if (p && oppMembers.has(p.coreOwnerId) && !valid.includes(pid)) valid.push(pid);
    }
    cur.claimProvinceIds = valid;
  }
  cur.updatedDay = state.meta.day;
  c.warDepartment.warDirectives[warId] = cur;
  const label = cur.stance === 'seek_peace' ? 'seek peace' : cur.stance === 'press_aims' ? 'press our war aims' : 'fight on';
  return {
    ok: true,
    message: `Directive sent to the Department of War on ${war.name}: ${label}, ${cur.claimProvinceIds.length} claimed province(s), reparations ${cur.wantReparations ? 'yes' : 'no'}, demilitarisation ${cur.wantDemilitarise ? 'yes' : 'no'}.`,
  };
}

// ---------------------------------------------------------------------------
// War authorisation (government asks, department decides & declares)
// ---------------------------------------------------------------------------

const GOAL_REQUIRED_RATIO: Record<WarAuthorisation['goal'], number> = {
  punitive: 0.55,
  conquer: 0.8,
  regime: 1.05,
};

function estimateSideStrength(state: GameState, countryId: string, targetId: string): { own: number; enemy: number } {
  const c = state.countries[countryId];
  const t = state.countries[targetId];
  let own = Math.max(1, c.militaryStrength + countryUnits(state, countryId).length * 0.5);
  let enemy = Math.max(1, t.militaryStrength + countryUnits(state, targetId).length * 0.5);
  // Allies of the target are likely to join; count half their strength as a risk premium
  for (const [key, r] of Object.entries(state.relations)) {
    if (!r.alliance && !r.defense) continue;
    const sep = key.indexOf('|');
    const a = key.slice(0, sep);
    const b = key.slice(sep + 1);
    const other = a === targetId ? b : b === targetId ? a : '';
    if (!other || other === countryId) continue;
    const oc = state.countries[other];
    if (oc?.alive) enemy += oc.militaryStrength * (r.alliance ? 0.55 : 0.35);
  }
  for (const [key, r] of Object.entries(state.relations)) {
    if (!r.alliance) continue;
    const sep = key.indexOf('|');
    const a = key.slice(0, sep);
    const b = key.slice(sep + 1);
    const other = a === countryId ? b : b === countryId ? a : '';
    if (!other || other === targetId) continue;
    if (atWar(state, other, targetId)) continue;
    const oc = state.countries[other];
    if (oc?.alive) own += oc.militaryStrength * 0.35;
  }
  return { own, enemy };
}

function decideAuthorisation(state: GameState, countryId: string, auth: WarAuthorisation): WarAuthorisation {
  const c = state.countries[countryId];
  const target = state.countries[auth.targetId];
  const day = state.meta.day;
  auth.decidedDay = day;
  if (!c?.alive || !target?.alive) {
    auth.status = 'refused';
    auth.response = 'The target government no longer exists.';
    return auth;
  }
  if (atWar(state, countryId, auth.targetId)) {
    auth.status = 'refused';
    auth.response = 'We are already at war with that country.';
    return auth;
  }
  if (c.demilitarizedUntilDay > day) {
    auth.status = 'refused';
    auth.response = 'The armed forces are capped by treaty (demilitarised). The department cannot plan offensive operations.';
    return auth;
  }
  const units = countryUnits(state, countryId);
  if (units.length === 0) {
    auth.status = 'refused';
    auth.response = 'There are no deployable formations. The department cannot wage a war without an army.';
    return auth;
  }
  if (warsOf(state, countryId).length >= (state.meta.playerCountryId === countryId ? 4 : 3)) {
    auth.status = 'refused';
    auth.response = 'The armed forces are already committed on too many fronts.';
    return auth;
  }
  const rel = getRelation(state, countryId, auth.targetId).score;
  const hasCb = auth.goal === 'punitive' || rel <= 25 || getRelation(state, countryId, auth.targetId).alliance === false && rel <= 10;
  if (!hasCb) {
    auth.status = 'refused';
    auth.response = `No casus belli: relations with ${target.name} are still cordial (${Math.round(rel)}). Diplomatic pressure, sanctions or a breakdown in relations is needed before the department will support open war.`;
    return auth;
  }
  if (getRelation(state, countryId, auth.targetId).alliance) {
    auth.status = 'refused';
    auth.response = 'We are bound by an alliance with that country. The department will not authorise an unprovoked attack on an ally.';
    return auth;
  }
  const { own, enemy } = estimateSideStrength(state, countryId, auth.targetId);
  const ratio = own / enemy;
  const required = GOAL_REQUIRED_RATIO[auth.goal] * (state.meta.difficulty === 'easy' && countryId === state.meta.playerCountryId ? 0.85 : 1);
  if (ratio < required) {
    auth.status = 'refused';
    auth.response = `The correlation of forces is unfavourable (our ${own.toFixed(1)} vs their estimated ${enemy.toFixed(1)}, ratio ${ratio.toFixed(2)}; the department requires ${required.toFixed(2)} for this objective). Build up the armed forces or choose a more limited aim.`;
    return auth;
  }
  if (c.treasury < Math.max(10, c.gdp * 0.002)) {
    auth.status = 'refused';
    auth.response = 'The treasury cannot sustain a war effort. The department refuses to sign mobilisation orders without funds.';
    return auth;
  }
  auth.status = 'approved';
  auth.response = `Authorised. The department will open hostilities against ${target.name} with a ${auth.goal === 'conquer' ? 'territorial conquest' : auth.goal === 'regime' ? 'regime-change' : 'punitive'} objective.`;
  const objectiveType = auth.goal === 'punitive' ? 'humiliate' : auth.goal === 'regime' ? 'regime' : 'conquer';
  const res = declareWar(state, countryId, auth.targetId, objectiveType, auth.provinceIds, 'ai');
  if (!res.ok) {
    auth.status = 'refused';
    auth.response = `The department could not execute the order: ${res.message}`;
    return auth;
  }
  // Attach war goals as the initial directive
  const war = Object.values(state.wars).find(
    (w) => w.status === 'active' && w.startedDay === day && (w.attackers.some((s) => s.countryId === countryId) || w.defenders.some((s) => s.countryId === countryId)) && (w.attackers.some((s) => s.countryId === auth.targetId) || w.defenders.some((s) => s.countryId === auth.targetId)),
  );
  if (war) {
    c.warDepartment.warDirectives[war.id] = {
      stance: 'press_aims',
      claimProvinceIds: auth.goal === 'conquer' ? [...auth.provinceIds] : [],
      wantReparations: true,
      wantDemilitarise: auth.goal === 'regime',
      updatedDay: day,
    };
  }
  return auth;
}

/** Government issues a war authorisation request. The department reviews, decides, and if approved declares war itself. */
export function requestWarAuthorisation(
  state: GameState,
  countryId: string,
  targetId: string,
  goal: WarAuthorisation['goal'],
  provinceIds: string[] = [],
): ActionResult {
  const c = state.countries[countryId];
  const target = state.countries[targetId];
  if (!c?.alive) return { ok: false, message: 'Country is not active.' };
  if (!target?.alive) return { ok: false, message: 'Target country is not active.' };
  if (countryId === targetId) return { ok: false, message: 'Cannot request a war against yourself.' };
  const wd = c.warDepartment;
  if (wd.authorisations.some((a) => a.targetId === targetId && a.status === 'pending')) {
    return { ok: false, message: 'A request regarding this country is already before the department.' };
  }
  if (wd.authorisations.some((a) => a.targetId === targetId && a.status === 'approved' && state.meta.day - a.issuedDay < 10)) {
    return { ok: false, message: 'A war authorisation for this country was just issued.' };
  }
  let claims: string[] = [];
  if (goal === 'conquer') {
    const ids = [...new Set(provinceIds)].filter((pid) => state.provinces[pid]?.coreOwnerId === targetId);
    if (ids.length === 0) {
      return { ok: false, message: 'Select at least one province of the target country as a war goal.' };
    }
    claims = ids;
  }
  const auth: WarAuthorisation = {
    targetId,
    goal,
    provinceIds: claims,
    issuedDay: state.meta.day,
    status: 'pending',
    response: '',
  };
  wd.authorisations.unshift(auth);
  if (wd.authorisations.length > 16) wd.authorisations.length = 16;
  decideAuthorisation(state, countryId, auth);
  if (auth.status === 'approved') {
    notifyPlayer(state, 'military', 'warning', `The Department of War has approved the request and declared war on ${target.name}.`);
  } else {
    notifyPlayer(state, 'military', 'info', `The Department of War refused the request against ${target.name}: ${auth.response}`);
  }
  return { ok: auth.status === 'approved', message: auth.response };
}

/** Resolve any pending authorisations for a country (called daily). */
export function processAuthorisations(state: GameState, countryId: string): void {
  const c = state.countries[countryId];
  if (!c?.alive) return;
  for (const auth of c.warDepartment.authorisations) {
    if (auth.status === 'pending') decideAuthorisation(state, countryId, auth);
  }
}

// ---------------------------------------------------------------------------
// Peace terms built from a directive
// ---------------------------------------------------------------------------

function getOppMembers(war: War, side: 'attacker' | 'defender'): Set<string> {
  return new Set((side === 'attacker' ? war.defenders : war.attackers).map((s) => s.countryId));
}

export function buildDirectivePeaceTerms(state: GameState, war: War, proposerId: string): PeaceTerms {
  const side = warSideOf(war, proposerId);
  const directive = getWarDirective(state, war.id, proposerId) as WarDirective;
  const base = buildPeaceTerms(state, war, proposerId, 'press');
  if (!side) return base;
  const oppSide = side === 'attacker' ? 'defender' : 'attacker';
  const propMembers = new Set((side === 'attacker' ? war.attackers : war.defenders).map((s) => s.countryId));
  const oppMembers = new Set((oppSide === 'attacker' ? war.attackers : war.defenders).map((s) => s.countryId));
  const propLeader = warSideLeader(state, war, side) ?? proposerId;
  const oppLeader = warSideLeader(state, war, oppSide);
  const view = warView(state, war, proposerId);

  const transfers: PeaceTerms['transfers'] = [];
  const seen = new Set<string>();
  const addTransfer = (provinceId: string, toCountryId: string) => {
    if (seen.has(provinceId)) return;
    const p = state.provinces[provinceId];
    if (!p) return;
    seen.add(provinceId);
    transfers.push({ provinceId, toCountryId });
  };
  // Occupied enemy-core provinces stay with their occupier
  for (const pid of state.provinceOrder) {
    const p = state.provinces[pid];
    if (oppMembers.has(p.coreOwnerId) && propMembers.has(p.ownerId) && p.ownerId !== p.coreOwnerId) {
      addTransfer(pid, p.ownerId);
    }
  }
  // Government's claimed provinces: ceded if occupied or if the war is being won decisively
  for (const pid of directive.claimProvinceIds) {
    const p = state.provinces[pid];
    if (!p || !oppMembers.has(p.coreOwnerId)) continue;
    if (propMembers.has(p.ownerId)) {
      // occupied by our side
      addTransfer(pid, p.ownerId === propLeader ? propLeader : p.ownerId);
    } else if (view >= 55) {
      addTransfer(pid, propLeader);
    }
  }
  base.transfers = transfers;

  base.reparations = [];
  if (directive.wantReparations && oppLeader) {
    const opp = state.countries[oppLeader];
    if (opp?.alive) {
      const frac = clamp(0.03 + Math.max(0, view) / 1600, 0.02, 0.08);
      base.reparations.push({ fromCountryId: oppLeader, toCountryId: propLeader, amount: Math.round(opp.gdp * frac * 10) / 10 });
    }
  }
  base.demilitarise = [];
  if (directive.wantDemilitarise && oppLeader && (view >= 45 || war.warscore >= 60 || war.warscore <= -60)) {
    if (state.countries[oppLeader]?.alive) base.demilitarise.push(oppLeader);
  }
  base.capitulation = view >= 92 && state.meta.day - war.startedDay > 30;
  return base;
}

/** Would the player's Department of War accept these terms from an opponent? */
export function departmentAcceptsPeace(state: GameState, proposerId: string, warId: string, terms: PeaceTerms): { accept: boolean; reason: string } {
  const war = state.wars[warId];
  const playerId = state.meta.playerCountryId;
  if (!war || war.status !== 'active') return { accept: false, reason: 'War is not active.' };
  const side = warSideOf(war, proposerId);
  if (!side) return { accept: false, reason: 'Not a belligerent.' };
  const oppSide = side === 'attacker' ? 'defender' : 'attacker';
  const oppLeader = warSideLeader(state, war, oppSide);
  if (!oppLeader || !state.countries[oppLeader]?.alive) return { accept: true, reason: 'No opposing government remains.' };
  const viewForPlayer = warView(state, war, playerId);
  const player = state.countries[playerId];
  if (!player) return { accept: false, reason: 'Country not found.' };
  const directive = getWarDirective(state, warId, playerId) as WarDirective;
  const ev = evaluatePeaceAcceptance(state, war, proposerId, terms);
  const exhaustion = player.warExhaustion;
  const hasTroops = countryUnits(state, playerId).length > 0;
  let occupierOfOurCore = 0;
  let ourCoreVpTotal = 0;
  const playerSide = warSideOf(war, playerId);
  const playerMembers = new Set((playerSide === 'attacker' ? war.attackers : war.defenders).map((s) => s.countryId));
  for (const pid of state.provinceOrder) {
    const p = state.provinces[pid];
    if (!playerMembers.has(p.coreOwnerId)) continue;
    ourCoreVpTotal += p.victoryPoints;
    if (!playerMembers.has(p.ownerId)) occupierOfOurCore += p.victoryPoints;
  }
  const lostVpFrac = ourCoreVpTotal > 0 ? occupierOfOurCore / ourCoreVpTotal : 0;
  const oppMembers = getOppMembers(war, playerSide ?? 'defender');
  let reparationsPct = 0;
  for (const rp of terms.reparations) {
    if (rp.fromCountryId === playerId && player.gdp > 0) reparationsPct += rp.amount / player.gdp;
  }
  const catastrophic = lostVpFrac > 0.45 || reparationsPct > 0.12 || terms.capitulation;
  const isWhite = terms.transfers.length === 0 && terms.reparations.length === 0 && terms.demilitarise.length === 0;

  // Directive guidance
  if (directive.stance === 'fight_on') {
    if (viewForPlayer <= -55 || (!hasTroops && viewForPlayer <= -25) || catastrophic) {
      return { accept: true, reason: 'The department advises that further resistance is futile and accepts the settlement.' };
    }
    return { accept: false, reason: 'Under the government\'s directive to fight on, the department rejects the offer.' };
  }
  if (directive.stance === 'seek_peace') {
    if (catastrophic && viewForPlayer > -65 && war.startedDay < state.meta.day - 20) {
      // still likely better than fighting on? accept only if no hope
      if (viewForPlayer > -45) return { accept: false, reason: 'The terms are punitive; the department believes a better settlement is achievable.' };
    }
    if (viewForPlayer >= -42 || isWhite || ev.accept || exhaustion > 60) {
      return { accept: true, reason: 'In line with the directive to seek peace, the department accepts the settlement.' };
    }
    return { accept: false, reason: 'The terms would be a humiliation; the department will keep fighting for a more honourable peace.' };
  }
  // press_aims
  if (isWhite && (viewForPlayer <= 10 || war.startedDay < state.meta.day - 180 || exhaustion > 55 || !hasTroops)) {
    return { accept: true, reason: 'The front is stalemated; the department accepts a white peace.' };
  }
  if (ev.accept || (viewForPlayer <= -35 && !catastrophic)) {
    return { accept: true, reason: 'The department judges the terms acceptable given the balance of forces.' };
  }
  return { accept: false, reason: 'The department believes our war aims can still be achieved and rejects the offer.' };
}

// ---------------------------------------------------------------------------
// Daily department operations: recruitment, campaigns, peace feelers
// ---------------------------------------------------------------------------

function pickRecruitType(state: GameState, c: Country, atWarNow: boolean, prefetchedUnits?: Unit[]): UnitType | null {
  // Peacetime build-up only when the government has ordered an advance posture
  const orders = c.warDepartment.standingOrders;
  if (!atWarNow && orders !== 'advance' && orders !== 'all_out') return null;
  const port = homePort(state, c.id);
  if (!atWarNow) {
    const units = prefetchedUnits ?? countryUnits(state, c.id);
    let army = 0, air = 0, navy = 0;
    for (const u of units) {
      if (u.branch === 'army') army++;
      else if (u.branch === 'air') air++;
      else navy++;
    }
    if (army < 6) return 'infantry';
    if (air < 2) return 'fighter';
    if (port && navy < 2) return 'frigate';
    if (army < 12) return 'infantry';
    return null;
  }
  const units = prefetchedUnits ?? countryUnits(state, c.id);
  let army = 0, air = 0, navy = 0;
  for (const u of units) {
    if (u.branch === 'army') army++;
    else if (u.branch === 'air') air++;
    else navy++;
  }
  if (army < 4) return 'infantry';
  if (army < 10 && army <= air * 2 + navy * 2) return c.gdp > 200000 && army > 5 ? 'mechanised' : 'infantry';
  if (air < 3) return 'fighter';
  if (port && navy < 3) return 'frigate';
  if (army < 16) return c.educationIndex > 0.55 ? 'armoured' : 'infantry';
  if (air < 6) return 'fighter';
  return null;
}

function manageRecruitment(state: GameState, c: Country, atWarNow: boolean, prefetchedUnits?: Unit[]): void {
  if (c.demilitarizedUntilDay > state.meta.day) return;
  const active = Object.values(state.recruitment).filter((r) => r.countryId === c.id);
  const maxActive = atWarNow ? 2 : 1;
  if (active.length >= maxActive) return;
  const type = pickRecruitType(state, c, atWarNow, prefetchedUnits);
  if (!type) return;
  const rc = recruitmentCost(state, c, type);
  const buffer = atWarNow ? 1.8 : 3.5;
  if (c.treasury < rc.cost * buffer) return;
  if (c.manpower < rc.personnel) return;
  const unitCount = (prefetchedUnits ?? countryUnits(state, c.id)).length;
  if (unitCount > (atWarNow ? 48 : 28)) return;
  const provinceId =
    type === 'frigate' || UNIT_TYPES[type].branch === 'navy'
      ? homePort(state, c.id)?.id
      : c.capitalProvinceId && state.provinces[c.capitalProvinceId]?.ownerId === c.id
        ? c.capitalProvinceId
        : undefined;
  const res = recruitUnit(state, c.id, type, provinceId);
  if (res.ok && c.id === state.meta.playerCountryId) {
    // Department handles procurement silently; periodic report covers it.
  }
}

function ownedProvinceIdSet(state: GameState, countryId: string): Set<string> {
  const out = new Set<string>();
  for (const pid of state.provinceOrder) if (state.provinces[pid].ownerId === countryId) out.add(pid);
  return out;
}

function pickTargetsForWar(
  state: GameState,
  war: War,
  countryId: string,
  directive: WarDirective,
  aggression: number,
  byOwner?: Map<string, Province[]>,
): string[] {
  const side = warSideOf(war, countryId);
  if (!side) return [];
  const oppSide = side === 'attacker' ? 'defender' : 'attacker';
  const oppMembers = new Set((oppSide === 'attacker' ? war.attackers : war.defenders).map((s) => s.countryId));
  const propMembers = new Set((side === 'attacker' ? war.attackers : war.defenders).map((s) => s.countryId));
  // The coalition war leader runs the offensive campaign; other members defend their own territory.
  const isLeader = warSideLeader(state, war, side) === countryId;
  const targets: string[] = [];
  const add = (pid: string) => {
    if (!targets.includes(pid)) targets.push(pid);
  };
  const owners = byOwner ?? new Map<string, Province[]>();
  const world = getWorld();
  const landAdj = world.graph.land;
  const seaAdj = world.graph.sea;
  const provAt = (idx: number): Province | undefined => state.provinces[world.provinceByIdx[idx]?.id];

  // Own/allied provinces and enemy-occupied provinces, grouped from byOwner.
  const enemyOwned: Province[] = [];
  for (const oid of oppMembers) {
    const list = owners.get(oid);
    if (list) enemyOwned.push(...list);
  }
  // 1. Retake our own core provinces occupied by the enemy.
  // Non-leading coalition members only defend their own territory and do not run a global offensive.
  if (!isLeader) {
    for (const p of enemyOwned) {
      if (propMembers.has(p.coreOwnerId)) add(p.id);
    }
    return targets;
  }
  const ownSideProvs: Province[] = [];
  for (const cid of propMembers) {
    const list = owners.get(cid);
    if (list) ownSideProvs.push(...list);
  }
  // The war leader also retakes coalition core provinces occupied by the enemy.
  for (const p of enemyOwned) {
    if (targets.length >= 6) break;
    if (propMembers.has(p.coreOwnerId)) add(p.id);
  }

  // 2. Front-line enemy provinces: enemy-held provinces adjacent (land or sea) to our side.
  const frontier = new Set<string>();
  for (const p of ownSideProvs) {
    const scan = (adj: number[][]) => {
      const arr = adj[p.idx];
      if (!arr) return;
      for (let k = 0; k < arr.length; k++) {
        const np = provAt(arr[k]);
        if (np && oppMembers.has(np.ownerId) && !propMembers.has(np.ownerId)) frontier.add(np.id);
      }
    };
    scan(landAdj);
    scan(seaAdj);
  }
  for (const pid of directive.claimProvinceIds) {
    if (frontier.has(pid)) add(pid);
  }
  if (aggression >= 0 && isLeader) {
    const list = [...frontier]
      .map((id) => state.provinces[id])
      .filter((p): p is Province => !!p && !targets.includes(p.id))
      .sort((a, b) => b.victoryPoints + (b.isCapital ? 25 : 0) - (a.victoryPoints + (a.isCapital ? 25 : 0)));
    for (const p of list.slice(0, 4)) add(p.id);
  }
  // Fallback: if no front province was found (e.g. isolated islands with incomplete graph), aim for the enemy capital.
  if (targets.length === 0) {
    for (const oid of oppMembers) {
      const cap = state.countries[oid]?.capitalProvinceId;
      if (cap && state.provinces[cap] && oppMembers.has(state.provinces[cap].ownerId)) {
        add(cap);
        break;
      }
    }
  }
  return targets;
}

function commandCampaign(
  state: GameState,
  c: Country,
  atWarNow: boolean,
  prefetchedUnits?: Unit[],
  prefetchedWars?: War[],
  byOwner?: Map<string, Province[]>,
): void {
  if (!atWarNow) return;
  const allUnits = prefetchedUnits ?? countryUnits(state, c.id);
  const units = allUnits.filter((u) => !u.battleId && u.path.length === 0 && u.status !== 'moving');
  if (units.length === 0) return;
  const wd = c.warDepartment;
  for (const war of prefetchedWars ?? warsOf(state, c.id)) {
    if (war.status !== 'active') continue;
    const directive = getWarDirective(state, war.id, c.id) as WarDirective;
    const view = warView(state, war, c.id);
    const days = state.meta.day - war.startedDay;
    let aggression = 0;
    if (wd.doctrine === 'offensive') aggression += 2;
    else if (wd.doctrine === 'defensive') aggression -= 2;
    if (wd.standingOrders === 'hold') aggression -= 2;
    else if (wd.standingOrders === 'defend') aggression -= 1;
    else if (wd.standingOrders === 'advance') aggression += 1;
    else if (wd.standingOrders === 'all_out') aggression += 2;
    if (directive.stance === 'fight_on') aggression += 1;
    else if (directive.stance === 'seek_peace') aggression -= 2;
    if (view >= 20) aggression += 1;
    if (view <= -25) aggression -= 1;
    // The opening weeks are always active: the department probes and defends
    if (days < 14) aggression = Math.max(aggression, 0);
    const targets = pickTargetsForWar(state, war, c.id, directive, aggression, byOwner);
    if (targets.length === 0) continue;
    const frontTargets = targets.map((tid) => state.provinces[tid]).filter((p): p is Province => !!p);
    const idle = units.filter((u) => !u.path.length && !u.battleId);
    if (idle.length === 0) break;
    // Allocate units across targets; prefer not to leave the capital undefended when on the defensive
    const maxCommit = aggression >= 1 ? idle.length : aggression === 0 ? Math.max(1, Math.ceil(idle.length * 0.7)) : idle.filter((u) => frontTargets.some((t) => t.ownerId !== c.id)).length;
    let sent = 0;
    for (let i = 0; i < idle.length && sent < maxCommit; i++) {
      const u = idle[i];
      if (u.path.length > 0 || u.battleId) continue;
      const seaUnit = u.branch === 'navy' || UNIT_TYPES[u.type].seaOnly;
      const unitTargets = seaUnit ? frontTargets.filter((t) => isCoastalProvince(t)) : frontTargets;
      if (unitTargets.length === 0) continue;
      let ordered = false;
      for (let t = 0; t < unitTargets.length && !ordered; t++) {
        const target = unitTargets[(i + t) % unitTargets.length];
        if (target.id === u.locationId) continue;
        const res = orderMove(state, u.id, target.id);
        if (res.ok) ordered = true;
      }
      if (ordered) sent++;
    }
    break; // one war at a time for this country's idle units
  }
}

function attemptPeace(state: GameState, c: Country, war: War, byOwner: Map<string, Province[]>): boolean {
  const day = state.meta.day;
  if (day - war.lastPeaceOfferDay < 18) return false;
  const directive = getWarDirective(state, war.id, c.id) as WarDirective;
  if (directive.stance === 'fight_on') return false;
  const view = warView(state, war, c.id);
  const days = day - war.startedDay;
  const side = warSideOf(war, c.id);
  if (!side) return false;
  // Only the leading power on each side may negotiate a settlement that binds the whole coalition.
  if (warSideLeader(state, war, side) !== c.id) return false;
  const oppSide = side === 'attacker' ? 'defender' : 'attacker';
  const oppLeader = warSideLeader(state, war, oppSide);
  if (!oppLeader || !state.countries[oppLeader]?.alive) return false;

  interface Attempt {
    terms: PeaceTerms;
    label: string;
  }
  const attempts: Attempt[] = [];
  const addAttempt = (kind: 'white' | 'press' | 'concede', label: string) => {
    let terms: PeaceTerms;
    if (kind === 'press') terms = buildDirectivePeaceTerms(state, war, c.id);
    else terms = buildPeaceTerms(state, war, c.id, kind);
    attempts.push({ terms, label });
  };

  if (directive.stance === 'seek_peace') {
    addAttempt('white', 'white peace');
    if (view >= 30) addAttempt('press', 'peace on our terms');
    else if (view <= -45) addAttempt('concede', 'settlement');
  } else {
    // press_aims
    const readyToSettle = view >= 18 || (days >= 75 && view >= -8) || days >= 170 || c.warExhaustion > 62;
    if (readyToSettle) addAttempt('press', 'peace on our terms');
    if ((view <= -30 && days >= 45) || c.warExhaustion > 78) addAttempt('white', 'white peace');
    if ((view <= -65 && days >= 70) || c.warExhaustion > 90) addAttempt('concede', 'settlement');
  }

  war.lastPeaceOfferDay = day;
  for (const attempt of attempts) {
    let accepted = false;
    let reason = '';
    if (oppLeader === state.meta.playerCountryId) {
      const r = departmentAcceptsPeace(state, c.id, war.id, attempt.terms);
      accepted = r.accept;
      reason = r.reason;
    } else {
      const ev = evaluatePeaceAcceptance(state, war, c.id, attempt.terms);
      accepted = ev.accept;
      reason = ev.reason;
    }
    if (accepted) {
      const res = applyPeaceTerms(state, attempt.terms, `${c.name} and ${state.countries[oppLeader]?.name ?? oppLeader} concluded ${war.name}: ${attempt.label}.`);
      if (c.id === state.meta.playerCountryId) {
        c.warDepartment.lastReportDay = day;
        c.warDepartment.lastReport = `Peace concluded with ${state.countries[oppLeader]?.name ?? oppLeader} (${attempt.label}). ${res.message}`;
      }
      return true;
    }
    if (c.id === state.meta.playerCountryId) {
      c.warDepartment.lastReportDay = day;
      c.warDepartment.lastReport = `Peace overture to ${state.countries[oppLeader]?.name ?? oppLeader} (${attempt.label}) was rejected: ${reason}`;
    }
  }
  void byOwner;
  return false;
}

/** Player asks the department to open peace talks immediately under the current directive. */
export function requestPeaceTalks(state: GameState, warId: string): ActionResult {
  const c = state.countries[state.meta.playerCountryId];
  const war = state.wars[warId];
  if (!c?.alive) return { ok: false, message: 'Country is not active.' };
  if (!war || war.status !== 'active') return { ok: false, message: 'That war is not active.' };
  if (!warSideOf(war, c.id)) return { ok: false, message: 'Not a belligerent in this war.' };
  const side = warSideOf(war, c.id);
  const leaderId = side ? warSideLeader(state, war, side) : null;
  if (leaderId && leaderId !== c.id) {
    return { ok: false, message: `Only the leading power on our side can negotiate a settlement. ${state.countries[leaderId]?.name ?? 'Our ally'} leads these talks.` };
  }
  const d = getWarDirective(state, warId, c.id) as WarDirective;
  if (d.stance === 'fight_on') {
    return { ok: false, message: 'The current directive is to fight on. Change the war directive to seek peace or press our aims before requesting talks.' };
  }
  war.lastPeaceOfferDay = -999;
  const ended = attemptPeace(state, c, war, new Map());
  if (ended) {
    notifyPlayer(state, 'diplomacy', 'good', c.warDepartment.lastReport);
    return { ok: true, message: c.warDepartment.lastReport };
  }
  notifyPlayer(state, 'diplomacy', 'info', c.warDepartment.lastReport || 'The department made a peace overture, but no settlement was reached.');
  return { ok: true, message: c.warDepartment.lastReport || 'The department made a peace overture, but no settlement was reached.' };
}

function updatePlayerReport(state: GameState, c: Country): void {
  const day = state.meta.day;
  const wars = warsOf(state, c.id);
  const units = countryUnits(state, c.id);
  const byBranch = { army: 0, air: 0, navy: 0 };
  for (const u of units) byBranch[u.branch]++;
  const recruiting = Object.values(state.recruitment).filter((r) => r.countryId === c.id).length;
  let report = '';
  if (wars.length === 0) {
    report = `Department of War report: no active wars. Forces: ${byBranch.army} army, ${byBranch.air} air, ${byBranch.navy} naval formations${recruiting ? `, ${recruiting} unit(s) in training` : ''}. Doctrine: ${c.warDepartment.doctrine}; standing orders: ${c.warDepartment.standingOrders}.`;
  } else {
    const parts = wars.map((w) => {
      const v = warView(state, w, c.id);
      const d = getWarDirective(state, w.id, c.id) as WarDirective;
      const stance = d.stance === 'seek_peace' ? 'seeking peace' : d.stance === 'press_aims' ? 'pressing war aims' : 'fighting on';
      return `${w.name}: war score ${v >= 0 ? '+' : ''}${v.toFixed(0)} from our side, day ${day - w.startedDay}; ${stance}${d.claimProvinceIds.length ? `; claims: ${d.claimProvinceIds.map((pid) => state.provinces[pid]?.name ?? pid).join(', ')}` : ''}`;
    });
    report = `Department of War report: ${parts.join(' | ')}. Forces: ${byBranch.army} army, ${byBranch.air} air, ${byBranch.navy} naval formations; ${recruiting} unit(s) in training.`;
  }
  c.warDepartment.lastReport = report;
  c.warDepartment.lastReportDay = day;
}

function addWar(map: Map<string, War[]>, countryId: string, war: War): void {
  const arr = map.get(countryId);
  if (!arr) map.set(countryId, [war]);
  else if (!arr.includes(war)) arr.push(war);
}

/** Run one day of Department of War activity for every active country. */
export function runDailyWarDepartment(state: GameState, byOwner: Map<string, Province[]>): void {
  const day = state.meta.day;
  // Index units and active wars by country once per day instead of rescanning for every country.
  const unitsByCountry = new Map<string, Unit[]>();
  for (const u of Object.values(state.units)) {
    const arr = unitsByCountry.get(u.countryId);
    if (arr) arr.push(u);
    else unitsByCountry.set(u.countryId, [u]);
  }
  const warsByCountry = new Map<string, War[]>();
  for (const w of Object.values(state.wars)) {
    if (w.status !== 'active') continue;
    for (const s of w.attackers) addWar(warsByCountry, s.countryId, w);
    for (const s of w.defenders) addWar(warsByCountry, s.countryId, w);
  }
  for (const c of Object.values(state.countries)) {
    if (!c.alive) continue;
    const myUnits = unitsByCountry.get(c.id) ?? [];
    const myWars = warsByCountry.get(c.id) ?? [];
    processAuthorisations(state, c.id);
    // Drop directives for wars that have ended
    for (const wid of Object.keys(c.warDepartment.warDirectives)) {
      const w = state.wars[wid];
      if (!w || w.status !== 'active') delete c.warDepartment.warDirectives[wid];
    }
    // New wars: initialise directives
    for (const w of myWars) {
      if (!c.warDepartment.warDirectives[w.id]) {
        if (c.id === state.meta.playerCountryId) {
          // Default to a defensive posture with no claims until the government sets goals
          c.warDepartment.warDirectives[w.id] = {
            stance: 'press_aims',
            claimProvinceIds: [],
            wantReparations: true,
            wantDemilitarise: false,
            updatedDay: day,
          };
        } else {
          c.warDepartment.warDirectives[w.id] = defaultDirective(state, w, c.id);
        }
      }
    }
    const atWarNow = myWars.length > 0;
    // Peace feelers first (may end wars before orders are issued)
    for (const w of myWars) {
      if (w.status !== 'active') continue;
      attemptPeace(state, c, w, byOwner);
    }
    const stillAtWar = myWars.some((w) => w.status === 'active');
    // Mobilisation is AI-managed; only run daily recruitment when due to avoid order spam
    if (day > 0) manageRecruitment(state, c, stillAtWar, myUnits);
    commandCampaign(state, c, stillAtWar, myUnits, myWars, byOwner);
    if (c.id === state.meta.playerCountryId && (day === 0 || day - c.warDepartment.lastReportDay >= 7)) {
      updatePlayerReport(state, c);
    }
  }
  // Cleanup directives for player wars that ended too
  const pid = state.meta.playerCountryId;
  const pc = state.countries[pid];
  if (pc) {
    for (const wid of Object.keys(pc.warDepartment.warDirectives)) {
      const w = state.wars[wid];
      if (!w || w.status !== 'active') delete pc.warDepartment.warDirectives[wid];
    }
  }
  void activeWars;
  void addEvent;
  void sideOfWar;
  void findPath;
  void clamp;
}

// ---------------------------------------------------------------------------
// Selectors used by UI
// ---------------------------------------------------------------------------

export function targetableProvinces(state: GameState, targetId: string): Province[] {
  return state.provinceOrder
    .map((id) => state.provinces[id])
    .filter((p) => p.coreOwnerId === targetId)
    .sort((a, b) => b.victoryPoints - a.victoryPoints || a.name.localeCompare(b.name));
}

export function warDirectiveSummary(state: GameState, warId: string, countryId: string): string {
  const w = state.wars[warId];
  const c = state.countries[countryId];
  if (!w || !c) return '';
  const d = getWarDirective(state, warId, countryId);
  if (!d) return '';
  const side = warSideOf(w, countryId);
  const stance = d.stance === 'seek_peace' ? 'Seek peace' : d.stance === 'press_aims' ? 'Press war aims' : 'Fight on';
  return `${stance} · ${d.claimProvinceIds.length} claim(s) · reparations ${d.wantReparations ? 'yes' : 'no'} · demilitarise ${d.wantDemilitarise ? 'yes' : 'no'}${side ? '' : ''}`;
}

export function unitLocationName(state: GameState, u: Unit): string {
  return state.provinces[u.locationId]?.name ?? u.locationId;
}
