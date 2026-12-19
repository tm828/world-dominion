# DATA SOURCES & PIPELINE

WORLD DOMINION ships with derived, compact data in `public/` so the game runs entirely in the
browser with no backend or runtime network calls. Raw Natural Earth inputs are kept locally
under `10m_cultural/` and are never modified or committed.

## 1. Geographic inputs (Natural Earth, public domain)

Source: Natural Earth (https://www.naturalearthdata.com/) — 1:10m cultural vectors, WGS84.

- `10m_cultural/10m_cultural/ne_10m_admin_0_countries.shp` — country boundaries.
- `10m_cultural/10m_cultural/ne_10m_admin_1_states_provinces.shp` — first-level admin units
  (provinces); seven synthetic `SYN-*` provinces cover micro-states/territories without
  Admin-1 geometry so every country remains playable.
- `10m_cultural/10m_cultural/ne_10m_populated_places_simple.shp` — capitals and cities.

### Build command

```powershell
python scripts/build_geo.py
```

Outputs in `public/data/` (committed):

| File | Contents |
| --- | --- |
| `countries.geojson` | Country polygons (`idx`, `id`, `name`, `iso2`) |
| `provinces.geojson` | Detailed province polygons (`idx`, `id`, `name`, `countryId`) |
| `provinces_low.geojson` | Simplified province polygons, same feature order/`idx` (used by the map) |
| `cities.json` | Populated places (capitals + cities) with coordinates and population |
| `seed.json` | Static starting snapshot: 258 countries, 4,603 provinces, population/GDP baselines |
| `graph.json` | Province adjacency by feature `idx`: `land` and `sea` route lists |

`scripts/build_geo.py` requires Python 3 with `pyshp` (`shapefile`) and `shapely`.

## 2. Flags (fetched once at build time)

```powershell
python scripts/fetch_flags.py
```

Downloads small SVG flags for every Natural Earth admin-0 entity from flagcdn.com into
`public/flags/<adm0_a3>.svg` (ISO 3166-1 alpha-3 filenames) and writes generated code badges
for codes with no flag available. Flags are used for identification only. The game never calls
the network at runtime.

## 3. Scenario assumptions vs. real data

- **From source data:** country/province geometry, names, coordinates, capital locations,
  baseline population and GDP magnitudes (as supplied in the seed/scenario inputs).
- **Invented scenario assumptions (for play balance, not real-world intelligence or
  forecasts):** tax rates and spending ratios, corruption, unrest, approval and stability
  formulas, treasury/debt setup, military formations, personnel, readiness and morale,
  resource endowment and prices, building and technology modifiers, intelligence capability,
  AI personalities, event probabilities, war outcomes and the 12-month synthetic history chart
  backfill.
- The start date is 1 January 2026 (day 0) under the `modern_2026` scenario; `flashpoint_2026`
  raises starting tensions. All gameplay statistics are labelled as scenario assumptions
  in-game and in `CREDITS.md`.

## 4. Licences

- Natural Earth data — public domain.
- Flags — flagcdn.com (used for country identification; fallback badges are generated locally).
- Open-source libraries and fonts — see `CREDITS.md`.
