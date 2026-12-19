-- WORLD DOMINION persistence schema.
-- The browser build stores each save as a JSON document row inside a SQLite
-- database (sql.js) persisted to IndexedDB. The normalised tables below are
-- the PostgreSQL-friendly target schema for a future server backend and mirror
-- the document structure written by the client.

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

-- Normalised server-side schema (reference):
-- CREATE TABLE games (
--   id TEXT PRIMARY KEY,
--   name TEXT NOT NULL,
--   updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
--   scenario_id TEXT NOT NULL,
--   difficulty TEXT NOT NULL,
--   player_country_id TEXT NOT NULL,
--   day INTEGER NOT NULL DEFAULT 0,
--   paused BOOLEAN NOT NULL DEFAULT true,
--   speed INTEGER NOT NULL DEFAULT 1
-- );
-- CREATE TABLE countries_state (
--   game_id TEXT REFERENCES games(id) ON DELETE CASCADE,
--   country_id TEXT NOT NULL,
--   alive BOOLEAN NOT NULL,
--   gdp DOUBLE PRECISION NOT NULL,
--   treasury DOUBLE PRECISION NOT NULL,
--   debt DOUBLE PRECISION NOT NULL,
--   approval DOUBLE PRECISION NOT NULL,
--   stability DOUBLE PRECISION NOT NULL,
--   data JSONB NOT NULL,
--   PRIMARY KEY (game_id, country_id)
-- );
-- CREATE TABLE provinces_state (
--   game_id TEXT REFERENCES games(id) ON DELETE CASCADE,
--   province_id TEXT NOT NULL,
--   owner_id TEXT NOT NULL,
--   core_owner_id TEXT NOT NULL,
--   population DOUBLE PRECISION NOT NULL,
--   gdp DOUBLE PRECISION NOT NULL,
--   infrastructure DOUBLE PRECISION NOT NULL,
--   stability DOUBLE PRECISION NOT NULL,
--   data JSONB NOT NULL,
--   PRIMARY KEY (game_id, province_id)
-- );
-- CREATE TABLE wars_state (
--   game_id TEXT REFERENCES games(id) ON DELETE CASCADE,
--   war_id TEXT NOT NULL,
--   status TEXT NOT NULL,
--   warscore DOUBLE PRECISION NOT NULL,
--   data JSONB NOT NULL,
--   PRIMARY KEY (game_id, war_id)
-- );
-- CREATE TABLE events_log (
--   id BIGSERIAL PRIMARY KEY,
--   game_id TEXT REFERENCES games(id) ON DELETE CASCADE,
--   day INTEGER NOT NULL,
--   category TEXT NOT NULL,
--   severity TEXT NOT NULL,
--   payload JSONB NOT NULL
-- );
