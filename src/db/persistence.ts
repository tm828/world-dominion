import initSqlJs, { type Database } from 'sql.js';
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url';
import type { GameState } from '../types';

export interface SaveSummary {
  id: string;
  name: string;
  updatedAt: string;
  countryId: string;
  countryName: string;
  day: number;
  scenarioId: string;
  difficulty: string;
  autosave: boolean;
}

const IDB_NAME = 'world-dominion-db';
const IDB_STORE = 'sqlite';
const IDB_KEY = 'main.sqlite';
const AUTOSAVE_ID = 'autosave';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS saves (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  country_id TEXT,
  country_name TEXT,
  day INTEGER,
  scenario_id TEXT,
  difficulty TEXT,
  state_json TEXT NOT NULL
);
`;

let dbPromise: Promise<Database> | null = null;

function openIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not available in this environment.'));
      return;
    }
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) db.createObjectStore(IDB_STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB.'));
  });
}

async function idbGet(key: string): Promise<Uint8Array | null> {
  const db = await openIdb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readonly');
    const req = tx.objectStore(IDB_STORE).get(key);
    req.onsuccess = () => resolve((req.result as Uint8Array | undefined) ?? null);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB read failed.'));
  });
}

async function idbPut(key: string, value: Uint8Array): Promise<void> {
  const db = await openIdb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB write failed.'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB write aborted.'));
  });
}

async function getDb(): Promise<Database> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const SQL = await initSqlJs({ locateFile: () => wasmUrl });
      const bytes = await idbGet(IDB_KEY);
      const db = bytes ? new SQL.Database(bytes) : new SQL.Database();
      db.run(SCHEMA);
      return db;
    })();
    dbPromise.catch(() => {
      dbPromise = null;
    });
  }
  return dbPromise;
}

async function persist(db: Database): Promise<void> {
  const bytes = db.export();
  await idbPut(IDB_KEY, bytes);
}

function queryRows(db: Database, sql: string, params: (string | number | null)[] = []): Record<string, unknown>[] {
  const stmt = db.prepare(sql);
  stmt.bind(params);
  const rows: Record<string, unknown>[] = [];
  while (stmt.step()) rows.push(stmt.getAsObject());
  stmt.free();
  return rows;
}

function rowToSummary(r: Record<string, unknown>): SaveSummary {
  const id = String(r.id ?? '');
  return {
    id,
    name: String(r.name ?? 'Save'),
    updatedAt: String(r.updated_at ?? ''),
    countryId: String(r.country_id ?? ''),
    countryName: String(r.country_name ?? ''),
    day: Number(r.day ?? 0),
    scenarioId: String(r.scenario_id ?? 'modern_2026'),
    difficulty: String(r.difficulty ?? 'normal'),
    autosave: id === AUTOSAVE_ID,
  };
}

export async function initPersistence(): Promise<void> {
  try {
    await getDb();
  } catch (err) {
    console.warn('Persistence unavailable:', err);
  }
}

export async function listSaves(): Promise<SaveSummary[]> {
  try {
    const db = await getDb();
    const rows = queryRows(db, 'SELECT id, name, updated_at, country_id, country_name, day, scenario_id, difficulty FROM saves ORDER BY updated_at DESC');
    return rows.map(rowToSummary);
  } catch (err) {
    console.warn('listSaves failed:', err);
    return [];
  }
}

export async function saveGame(id: string, name: string, state: GameState): Promise<void> {
  const db = await getDb();
  const player = state.countries[state.meta.playerCountryId];
  const stmt = db.prepare(
    `INSERT INTO saves (id, name, updated_at, country_id, country_name, day, scenario_id, difficulty, state_json)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET name=excluded.name, updated_at=excluded.updated_at, country_id=excluded.country_id,
       country_name=excluded.country_name, day=excluded.day, scenario_id=excluded.scenario_id,
       difficulty=excluded.difficulty, state_json=excluded.state_json`,
  );
  try {
    stmt.run([
      id,
      name,
      new Date().toISOString(),
      state.meta.playerCountryId,
      player?.name ?? state.meta.playerCountryId,
      state.meta.day,
      state.meta.scenarioId,
      state.meta.difficulty,
      JSON.stringify(state),
    ]);
  } finally {
    stmt.free();
  }
  await persist(db);
}

export async function loadGame(id: string): Promise<GameState | null> {
  try {
    const db = await getDb();
    const rows = queryRows(db, 'SELECT state_json FROM saves WHERE id = ?', [id]);
    if (rows.length === 0) return null;
    const json = String(rows[0].state_json ?? '');
    if (!json) return null;
    return JSON.parse(json) as GameState;
  } catch (err) {
    console.warn('loadGame failed:', err);
    return null;
  }
}

export async function deleteSave(id: string): Promise<void> {
  const db = await getDb();
  const stmt = db.prepare('DELETE FROM saves WHERE id = ?');
  try {
    stmt.run([id]);
  } finally {
    stmt.free();
  }
  await persist(db);
}

export async function autosaveGame(state: GameState): Promise<void> {
  const p = state.countries[state.meta.playerCountryId];
  const name = `Autosave — ${p?.name ?? state.meta.playerCountryId}`;
  try {
    await saveGame(AUTOSAVE_ID, name, state);
  } catch (err) {
    console.warn('Autosave failed:', err);
  }
}

export async function manualSaveGame(state: GameState, name?: string): Promise<string> {
  const p = state.countries[state.meta.playerCountryId];
  const id = `save-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
  const label = name?.trim() || `${p?.name ?? 'Game'} — day ${state.meta.day}`;
  await saveGame(id, label, state);
  return id;
}

export async function exportSaveJson(state: GameState): Promise<string> {
  return JSON.stringify(state);
}

export const AUTOSAVE_SLOT = AUTOSAVE_ID;
