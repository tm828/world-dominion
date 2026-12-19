import { create } from 'zustand';
import type { Difficulty, GameState, MapMode, PanelId, ScenarioId, Screen } from './types';
import { createInitialState } from './sim/init';
import { advanceDay } from './sim/engine';
import { resolveEventChoice } from './sim/events';
import { respondToProposal } from './sim/diplomacy';
import { getPendingPlayerEvent } from './sim/events';
import { deleteSave, listSaves, loadGame, manualSaveGame, autosaveGame, type SaveSummary } from './db/persistence';
import { playSound, type UiSound } from './audio';

export interface Settings {
  audio: boolean;
  volume: number;
  autosave: boolean;
  compactNumbers: boolean;
  showMapLabels: boolean;
}

const DEFAULT_SETTINGS: Settings = {
  audio: true,
  volume: 0.5,
  autosave: true,
  compactNumbers: true,
  showMapLabels: true,
};

const SETTINGS_KEY = 'world-dominion-settings-v1';

/** On narrow/tablet viewports the context sidebar overlays the map, so keep it closed until requested. */
function defaultRightOpen(): boolean {
  return typeof window === 'undefined' || window.innerWidth > 1080;
}

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<Settings>) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

function persistSettings(s: Settings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {
    // ignore storage errors
  }
}

export interface Toast {
  id: number;
  text: string;
  ok: boolean;
}

export interface AppState {
  screen: Screen;
  prevScreen: Screen | null;
  game: GameState | null;
  selectedProvinceId: string | null;
  selectedCountryId: string | null;
  mapMode: MapMode;
  panel: PanelId;
  leftCollapsed: boolean;
  rightOpen: boolean;
  bottomOpen: boolean;
  modal: 'save' | 'tutorial' | null;
  settings: Settings;
  saves: SaveSummary[];
  toast: Toast | null;
  savedFlash: number;
  showEventLog: boolean;

  setScreen: (s: Screen) => void;
  updateSettings: (patch: Partial<Settings>) => void;
  refreshSaves: () => Promise<void>;
  startNewGame: (countryId: string, difficulty: Difficulty, scenarioId: ScenarioId) => void;
  loadSave: (id: string) => Promise<boolean>;
  saveNow: (name?: string) => Promise<boolean>;
  deleteSaveById: (id: string) => Promise<void>;
  returnToMenu: () => void;
  tick: (days: number) => void;
  setPaused: (paused: boolean) => void;
  togglePause: () => void;
  setSpeed: (speed: number) => void;
  selectProvince: (id: string | null) => void;
  selectCountry: (id: string | null) => void;
  setMapMode: (mode: MapMode) => void;
  setPanel: (panel: PanelId) => void;
  toggleLeft: () => void;
  toggleRight: () => void;
  toggleBottom: () => void;
  setModal: (m: 'save' | 'tutorial' | null) => void;
  showToast: (text: string, ok?: boolean) => void;
  sound: (kind: UiSound) => void;
  resolveEvent: (eventId: string, choice: number) => void;
  answerProposal: (proposalId: string, accept: boolean) => void;
}

let toastSeq = 0;

export const useApp = create<AppState>((set, get) => ({
  screen: 'menu',
  prevScreen: null,
  game: null,
  selectedProvinceId: null,
  selectedCountryId: null,
  mapMode: 'political',
  panel: 'overview',
  leftCollapsed: false,
  rightOpen: defaultRightOpen(),
  bottomOpen: false,
  modal: null,
  settings: loadSettings(),
  saves: [],
  toast: null,
  savedFlash: 0,
  showEventLog: false,

  setScreen: (screen) => {
    const current = get().screen;
    set({ prevScreen: current === screen ? get().prevScreen : current, screen });
  },
  updateSettings: (patch) => {
    const settings = { ...get().settings, ...patch };
    persistSettings(settings);
    set({ settings });
  },
  refreshSaves: async () => {
    const saves = await listSaves();
    set({ saves });
  },
  startNewGame: (countryId, difficulty, scenarioId) => {
    const game = createInitialState(countryId, difficulty, scenarioId);
    const pc = game.countries[countryId];
    set({
      game,
      screen: 'game',
      selectedProvinceId: pc?.capitalProvinceId || null,
      selectedCountryId: countryId,
      mapMode: 'political',
      panel: 'overview',
      modal: null,
      rightOpen: defaultRightOpen(),
      bottomOpen: false,
    });
    get().sound('confirm');
  },
  loadSave: async (id) => {
    const game = await loadGame(id);
    if (!game) {
      get().showToast('Could not load that save.', false);
      return false;
    }
    const pc = game.countries[game.meta.playerCountryId];
    set({
      game,
      screen: 'game',
      selectedProvinceId: pc?.capitalProvinceId ?? null,
      selectedCountryId: game.meta.playerCountryId,
      modal: null,
      panel: 'overview',
      rightOpen: defaultRightOpen(),
    });
    get().sound('confirm');
    return true;
  },
  saveNow: async (name) => {
    const g = get().game;
    if (!g) return false;
    try {
      await manualSaveGame(g, name);
      set({ savedFlash: Date.now(), toast: { id: ++toastSeq, text: 'Game saved.', ok: true } });
      await get().refreshSaves();
      get().sound('save');
      return true;
    } catch (err) {
      get().showToast(`Save failed: ${err instanceof Error ? err.message : String(err)}`, false);
      return false;
    }
  },
  deleteSaveById: async (id) => {
    await deleteSave(id);
    await get().refreshSaves();
  },
  returnToMenu: () => {
    set({ screen: 'menu', modal: null, toast: null });
    void get().refreshSaves();
  },
  tick: (days) => {
    const g = get().game;
    if (!g || g.meta.gameOver) return;
    const n = Math.max(1, Math.floor(days));
    let next: GameState = g;
    for (let i = 0; i < n; i++) {
      if (next.meta.gameOver) break;
      next = { ...next };
      advanceDay(next);
      if (getPendingPlayerEvent(next)) {
        next.meta = { ...next.meta, paused: true };
        break;
      }
      if (next.meta.gameOver) {
        next.meta = { ...next.meta, paused: true, speed: 1 };
        break;
      }
    }
    set({ game: next });
    if (next.meta.gameOver) get().sound('war');
    const s = get().settings;
    if (s.autosave && next.meta.autosaveCounter > 0 && next.meta.autosaveCounter % 30 === 0 && !next.meta.gameOver) {
      void autosaveGame(next).then(() => set({ savedFlash: Date.now() }));
    }
  },
  setPaused: (paused) => {
    const g = get().game;
    if (!g) return;
    g.meta.paused = paused;
    set({ game: { ...g } });
  },
  togglePause: () => {
    const g = get().game;
    if (!g || g.meta.gameOver) return;
    g.meta.paused = !g.meta.paused;
    get().sound('click');
    set({ game: { ...g } });
  },
  setSpeed: (speed) => {
    const g = get().game;
    if (!g) return;
    g.meta.speed = speed;
    set({ game: { ...g } });
    get().sound('click');
  },
  selectProvince: (id) => {
    const g = get().game;
    if (!id || !g?.provinces[id]) {
      set({ selectedProvinceId: null });
      return;
    }
    set({ selectedProvinceId: id, selectedCountryId: g.provinces[id].ownerId, rightOpen: true });
  },
  selectCountry: (id) => {
    set({ selectedCountryId: id, selectedProvinceId: null, rightOpen: true });
  },
  setMapMode: (mode) => {
    set({ mapMode: mode });
    get().sound('click');
  },
  setPanel: (panel) => {
    set({ panel, leftCollapsed: false });
    get().sound('click');
  },
  toggleLeft: () => set({ leftCollapsed: !get().leftCollapsed }),
  toggleRight: () => set({ rightOpen: !get().rightOpen }),
  toggleBottom: () => set({ bottomOpen: !get().bottomOpen }),
  setModal: (modal) => set({ modal }),
  showToast: (text, ok = true) => set({ toast: { id: ++toastSeq, text, ok } }),
  sound: (kind) => {
    const s = get().settings;
    playSound(kind, s.audio, s.volume);
  },
  resolveEvent: (eventId, choice) => {
    const g = get().game;
    if (!g) return;
    const next = { ...g };
    const res = resolveEventChoice(next, eventId, choice);
    set({ game: next });
    get().sound(res.ok ? 'click' : 'error');
    if (res.ok) get().showToast(res.message, true);
  },
  answerProposal: (proposalId, accept) => {
    const g = get().game;
    if (!g) return;
    const next = { ...g };
    const res = respondToProposal(next, proposalId, accept);
    set({ game: next });
    get().sound(accept ? 'confirm' : 'click');
    get().showToast(res.message || (accept ? 'Accepted.' : 'Declined.'), res.ok);
  },
}));

export function isModalEventOpen(state: GameState | null): boolean {
  return state ? getPendingPlayerEvent(state) !== null : false;
}
