import type {
  Battle,
  Country,
  EventCategory,
  GameEvent,
  GameState,
  Notification,
  Province,
  Relation,
  Severity,
  Unit,
  War,
} from '../types';
import { TECH_BY_ID, type TechEffectKey } from './constants';
import { clamp, nextRand } from './rng';
import { getWorld } from './worldData';

// ---------------------------------------------------------------------------
// Calendar (day 0 = 1 January 2026, UTC arithmetic, no browser refresh dependency)
// ---------------------------------------------------------------------------

export const EPOCH_MS = Date.UTC(2026, 0, 1);
export const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const MONTH_FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export interface DateParts {
  y: number;
  m: number; // 1..12
  d: number;
  dateStr: string; // YYYY-MM-DD
  label: string; // "1 Jan 2026"
  labelLong: string; // "1 January 2026"
}

export function dateFromDay(day: number): DateParts {
  const dt = new Date(EPOCH_MS + day * 86400000);
  const y = dt.getUTCFullYear();
  const m = dt.getUTCMonth() + 1;
  const d = dt.getUTCDate();
  const p2 = (n: number) => String(n).padStart(2, '0');
  return {
    y,
    m,
    d,
    dateStr: `${y}-${p2(m)}-${p2(d)}`,
    label: `${d} ${MONTH_NAMES[m - 1]} ${y}`,
    labelLong: `${d} ${MONTH_FULL[m - 1]} ${y}`,
  };
}

export function dayFromDate(y: number, m: number, d: number): number {
  return Math.round((Date.UTC(y, m - 1, d) - EPOCH_MS) / 86400000);
}

export function isMonthBoundary(day: number): boolean {
  return day > 0 && dateFromDay(day).d === 1;
}

export function isYearBoundary(day: number): boolean {
  return day > 0 && dateFromDay(day).m === 1 && dateFromDay(day).d === 1;
}

// ---------------------------------------------------------------------------
// Relations & treaties
// ---------------------------------------------------------------------------

export function relKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

const DEFAULT_RELATION: Relation = Object.freeze({
  score: 0,
  nap: false,
  alliance: false,
  trade: false,
  defense: false,
  lastImproveDay: -9999,
  lastActionDay: -9999,
});

export function blankRelation(): Relation {
  return { score: 0, nap: false, alliance: false, trade: false, defense: false, lastImproveDay: -9999, lastActionDay: -9999 };
}

export function getRelation(state: GameState, a: string, b: string): Relation {
  if (a === b) return DEFAULT_RELATION;
  return state.relations[relKey(a, b)] ?? DEFAULT_RELATION;
}

export function ensureRelation(state: GameState, a: string, b: string): Relation {
  const k = relKey(a, b);
  let r = state.relations[k];
  if (!r) {
    r = blankRelation();
    state.relations[k] = r;
  }
  return r;
}

export function adjustRelation(state: GameState, a: string, b: string, delta: number): Relation {
  const r = ensureRelation(state, a, b);
  r.score = clamp(r.score + delta, -100, 100);
  return r;
}

export function haveAccess(state: GameState, grantor: string, grantee: string): boolean {
  if (grantor === grantee) return true;
  if (state.access[`${grantor}>${grantee}`]) return true;
  return getRelation(state, grantor, grantee).alliance;
}

export function isSanctioned(state: GameState, imposer: string, target: string): boolean {
  return !!state.sanctions[`${imposer}>${target}`];
}

export function anySanctionsOn(state: GameState, target: string): string[] {
  const out: string[] = [];
  for (const k of Object.keys(state.sanctions)) {
    const [imposer, tgt] = k.split('>');
    if (tgt === target) out.push(imposer);
  }
  return out;
}

export function activeWars(state: GameState): War[] {
  return Object.values(state.wars).filter((w) => w.status === 'active');
}

export function warSideOf(war: War, countryId: string): 'attacker' | 'defender' | null {
  if (war.attackers.some((s) => s.countryId === countryId)) return 'attacker';
  if (war.defenders.some((s) => s.countryId === countryId)) return 'defender';
  return null;
}

export function atWar(state: GameState, a: string, b: string): boolean {
  if (a === b) return false;
  for (const w of Object.values(state.wars)) {
    if (w.status !== 'active') continue;
    const sa = warSideOf(w, a);
    if (!sa) continue;
    const sb = warSideOf(w, b);
    if (sb && sb !== sa) return true;
  }
  return false;
}

export function warBetween(state: GameState, a: string, b: string): War | null {
  for (const w of Object.values(state.wars)) {
    if (w.status !== 'active') continue;
    const sa = warSideOf(w, a);
    if (!sa) continue;
    const sb = warSideOf(w, b);
    if (sb && sb !== sa) return w;
  }
  return null;
}

export function sameWarSide(state: GameState, a: string, b: string): boolean {
  if (a === b) return true;
  for (const w of Object.values(state.wars)) {
    if (w.status !== 'active') continue;
    const sa = warSideOf(w, a);
    if (sa && warSideOf(w, b) === sa) return true;
  }
  return false;
}

export function warsOf(state: GameState, countryId: string): War[] {
  return Object.values(state.wars).filter((w) => w.status === 'active' && warSideOf(w, countryId) !== null);
}

export function enemiesOf(state: GameState, countryId: string): string[] {
  const set = new Set<string>();
  for (const w of warsOf(state, countryId)) {
    const side = warSideOf(w, countryId) === 'attacker' ? w.defenders : w.attackers;
    for (const s of side) set.add(s.countryId);
  }
  return [...set];
}

export function alliesOfWarSide(war: War, side: 'attacker' | 'defender'): string[] {
  return (side === 'attacker' ? war.attackers : war.defenders).map((s) => s.countryId);
}

// ---------------------------------------------------------------------------
// Countries, provinces, lookup helpers
// ---------------------------------------------------------------------------

export function ownedProvinces(state: GameState, countryId: string): Province[] {
  const out: Province[] = [];
  for (const id of state.provinceOrder) {
    const p = state.provinces[id];
    if (p.ownerId === countryId) out.push(p);
  }
  return out;
}

export function provincesByOwner(state: GameState): Map<string, Province[]> {
  const map = new Map<string, Province[]>();
  for (const cid of Object.keys(state.countries)) map.set(cid, []);
  for (const id of state.provinceOrder) {
    const p = state.provinces[id];
    const arr = map.get(p.ownerId);
    if (arr) arr.push(p);
  }
  return map;
}

export function provinceOwnerAlive(state: GameState, p: Province): boolean {
  return !!state.countries[p.ownerId]?.alive;
}

export function unitsAt(state: GameState, provinceId: string, countryId?: string): Unit[] {
  const out: Unit[] = [];
  for (const u of Object.values(state.units)) {
    if (u.locationId !== provinceId) continue;
    if (countryId && u.countryId !== countryId) continue;
    out.push(u);
  }
  return out;
}

export function countryUnits(state: GameState, countryId: string): Unit[] {
  return Object.values(state.units).filter((u) => u.countryId === countryId);
}

export function battlesOfWar(state: GameState, warId: string): Battle[] {
  return Object.values(state.battles).filter((b) => b.warId === warId);
}

export function countryBattles(state: GameState, countryId: string): Battle[] {
  return Object.values(state.battles).filter((b) => b.attackerCountryId === countryId || b.defenderCountryId === countryId);
}

export function findCountryByIso2(state: GameState, iso2: string): Country | undefined {
  return Object.values(state.countries).find((c) => c.iso2 === iso2);
}

// ---------------------------------------------------------------------------
// Technology bonuses (cached per country object; completed array replaced on change)
// ---------------------------------------------------------------------------

const techCache = new WeakMap<Country, { ref: string[]; bonus: Record<string, number> }>();

export function getTechBonuses(c: Country): Record<string, number> {
  const cached = techCache.get(c);
  if (cached && cached.ref === c.research.completed) return cached.bonus;
  const bonus: Record<string, number> = {};
  for (const id of c.research.completed) {
    const t = TECH_BY_ID[id];
    if (!t) continue;
    for (const [k, v] of Object.entries(t.effects)) {
      bonus[k] = (bonus[k] ?? 0) + (v ?? 0);
    }
  }
  techCache.set(c, { ref: c.research.completed, bonus });
  return bonus;
}

export function techBonus(c: Country, key: TechEffectKey): number {
  return getTechBonuses(c)[key] ?? 0;
}

// ---------------------------------------------------------------------------
// Notifications & events
// ---------------------------------------------------------------------------

function shortId(state: GameState, prefix: string): string {
  const r = Math.floor(nextRand(state) * 0xffffffff)
    .toString(36)
    .padStart(6, '0');
  return `${prefix}-${state.meta.day}-${r}`;
}

export function notify(
  state: GameState,
  category: EventCategory,
  severity: Severity,
  text: string,
  extra: { countryId?: string; provinceId?: string } = {},
): Notification {
  const n: Notification = {
    id: shortId(state, 'ntf'),
    day: state.meta.day,
    category,
    severity,
    text,
    countryId: extra.countryId,
    provinceId: extra.provinceId,
  };
  state.notifications.push(n);
  if (state.notifications.length > 160) state.notifications.splice(0, state.notifications.length - 160);
  return n;
}

export function notifyPlayer(
  state: GameState,
  category: EventCategory,
  severity: Severity,
  text: string,
  extra: { provinceId?: string } = {},
): Notification {
  return notify(state, category, severity, text, { ...extra, countryId: state.meta.playerCountryId });
}

export interface NewEventInput {
  templateId: string;
  title: string;
  description: string;
  severity: Severity;
  category: EventCategory;
  countryId?: string;
  choices?: { label: string; description?: string; effects: string }[];
  effectsSummary?: string;
  provinces?: string[];
  modal?: boolean;
  chosen?: number | null;
}

export function addEvent(state: GameState, input: NewEventInput): GameEvent {
  const day = state.meta.day;
  const ev: GameEvent = {
    id: shortId(state, 'evt'),
    day,
    date: dateFromDay(day).dateStr,
    templateId: input.templateId,
    title: input.title,
    description: input.description,
    severity: input.severity,
    category: input.category,
    countryId: input.countryId,
    choices: input.choices,
    chosen: input.chosen !== undefined ? input.chosen : input.choices ? null : 0,
    effectsSummary: input.effectsSummary,
    provinces: input.provinces,
    modal: input.modal,
  };
  state.events.push(ev);
  // Keep memory bounded; never drop unresolved player events.
  if (state.events.length > 450) {
    const playerId = state.meta.playerCountryId;
    let excess = state.events.length - 450;
    state.events = state.events.filter((e) => {
      if (excess > 0 && !(e.countryId === playerId && e.chosen === null)) {
        excess--;
        return false;
      }
      return true;
    });
  }
  return ev;
}

export function unresolvedPlayerEvents(state: GameState): GameEvent[] {
  const pid = state.meta.playerCountryId;
  return state.events.filter((e) => e.countryId === pid && e.chosen === null);
}

// ---------------------------------------------------------------------------
// Misc
// ---------------------------------------------------------------------------

export function countryLabel(state: GameState, id: string): string {
  return state.countries[id]?.name ?? id;
}

export function provinceCount(state: GameState, countryId: string): number {
  let n = 0;
  for (const id of state.provinceOrder) if (state.provinces[id].ownerId === countryId) n++;
  return n;
}

export function coreProvinceCount(state: GameState, countryId: string): number {
  let n = 0;
  for (const id of state.provinceOrder) if (state.provinces[id].coreOwnerId === countryId) n++;
  return n;
}

export function staticProvinceCount(countryId: string): number {
  const w = getWorld();
  let n = 0;
  for (const p of w.seed.provinces) if (p.countryId === countryId) n++;
  return n;
}

export function gdpPerCapita(gdpM: number, population: number): number {
  if (population <= 0) return 0;
  return (gdpM * 1e6) / population;
}
