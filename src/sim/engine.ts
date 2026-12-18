import type { GameState } from '../types';
import { activeWars, provincesByOwner, dateFromDay } from './core';
import { runDailyConstruction } from './construction';
import { holdElection, runMonthlyEconomy } from './economy';
import { runDailyEvents } from './events';
import { runDailyIntel } from './intel';
import { runDailyAI } from './ai';
import { runDailyMilitary, refreshMilitaryStrength, updateWarscore } from './military';
import { runDailyResearch } from './research';
import { expireProposals } from './diplomacy';
import { runDailyWarDepartment } from './warDepartment';

function runElections(state: GameState): void {
  const day = state.meta.day;
  for (const c of Object.values(state.countries)) {
    if (!c.alive) continue;
    if (c.nextElectionDay >= 0 && day >= c.nextElectionDay) holdElection(state, c);
  }
}

/**
 * Advance the simulation by exactly one day. Ordering matters:
 * production/research/intel/military first, then campaign decisions and AI,
 * then monthly economy on the first day of each month.
 */
export function advanceDay(state: GameState): void {
  if (state.meta.gameOver) return;
  const pid = state.meta.playerCountryId;
  const player = state.countries[pid];
  if (!player?.alive) {
    state.meta.gameOver = 'defeat';
    return;
  }
  state.meta.day += 1;
  state.meta.autosaveCounter += 1;
  const day = state.meta.day;
  const byOwner = provincesByOwner(state);

  // Daily systems
  runDailyConstruction(state, byOwner);
  runDailyResearch(state, byOwner);
  runDailyIntel(state, byOwner);
  runDailyMilitary(state, byOwner);
  runDailyWarDepartment(state, byOwner);
  runDailyAI(state, byOwner);
  expireProposals(state);
  runDailyEvents(state);

  // Monthly systems on the 1st of each month
  const dt = dateFromDay(day);
  if (dt.d === 1) {
    const owners = provincesByOwner(state);
    runMonthlyEconomy(state, owners);
    refreshMilitaryStrength(state);
    runElections(state);
    for (const w of activeWars(state)) updateWarscore(state, w);
  }

  // Defeat check
  if (!state.countries[pid]?.alive) {
    state.meta.gameOver = 'defeat';
  }
}

export function advanceDays(state: GameState, days: number): void {
  const n = Math.max(0, Math.floor(days));
  for (let i = 0; i < n; i++) {
    if (state.meta.gameOver) break;
    advanceDay(state);
  }
}
