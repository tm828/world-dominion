# CREDITS & DATA SOURCES

WORLD DOMINION is a browser-based grand strategy prototype. All game logic runs locally in the
browser; there is no server, tracking or external API call at runtime.

## Geographic data

- **Natural Earth** (https://www.naturalearthdata.com/) — public domain.
  - Admin 0 countries and Admin 1 states/provinces at 1:10m (`10m_cultural/` inputs).
  - Populated places are derived into `public/data/cities.json`.
  - Converted to compact GeoJSON and graph data by `scripts/build_geo.py`; raw source files are
    never modified and are not committed.

## Flags

- Country flags in `public/flags/` were fetched at build time from **flagcdn.com**
  (`scripts/fetch_flags.py`). Flags are used for identification only. Where no flag was
  available, a generated code badge is shown.

## Gameplay statistics

Real-world population and GDP baselines follow the supplied scenario seed data. All other
values — tax rates, spending ratios, corruption, unrest, military formations, personnel,
readiness, resource endowment, building productivity, technology modifiers, intelligence
capability, AI personalities, event probabilities and war outcomes — are **invented scenario
assumptions** designed for play balance. They are not real-world intelligence or forecasts.

## Software

- React, React DOM — MIT
- Vite, Vitest — MIT
- TypeScript — Apache-2.0
- MapLibre GL JS — BSD-3-Clause
- Natural Earth data via public domain sources
- Recharts — MIT
- Zustand — MIT
- sql.js (SQLite compiled to WebAssembly) — MIT / SQLite public domain
- Lucide icons (`lucide-react`) — ISC
- Fonts via `@fontsource`: Barlow Condensed, IBM Plex Sans, JetBrains Mono — SIL Open Font
  License 1.1

## Audio

Sound effects are generated procedurally at runtime with the Web Audio API; no audio files
are bundled.

## Scenario notes

- Start date: 1 January 2026 (day 0). The first 12 months of history shown in charts are
  synthesised deterministically from the starting seed data.
- Two scenarios: `modern_2026` (contemporary world) and `flashpoint_2026` (elevated tensions).
- Seven synthetic provinces (`SYN-*`) represent micro-states or territories without
  Admin-1 coverage in the source dataset.
- Amap (map and gameplay) is a simulation; any resemblance to actual events is coincidental.
