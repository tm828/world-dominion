# PROJECT: WORLD DOMINION
## Full MVP Development Specification

Build a fully playable, browser-based grand strategy game called WORLD DOMINION.

The player takes control of a country and manages its government, economy, population, military, diplomacy, territory, industries and international relations.

The game should combine the depth of Hearts of Iron IV, the country management of Power & Revolution, and the accessibility of a modern web-based strategy game.

This must be an actual functioning game with interconnected simulation systems, persistent game state, AI-controlled countries and an interactive geographic world map.

Do not build a static dashboard, mockup or collection of non-functional buttons.

---

# 1. TECHNOLOGY STACK

Use the following recommended technologies:

Frontend:
- React
- TypeScript
- Vite
- Tailwind CSS
- Lucide icons

Map:
- MapLibre GL JS or another suitable geographic rendering library.
- GeoJSON for geographic features.
- Natural Earth datasets supplied by the user.

Backend:
- Node.js
- Express
- TypeScript

Database:
- SQLite for the initial MVP.
- Design database structures so migration to PostgreSQL is straightforward.

State management:
- Zustand or an equivalent lightweight state-management solution.

Charts:
- Recharts.

The game must run in a normal desktop web browser and be responsive enough to work on tablets.

---

# 2. MAP SYSTEM — THE MOST IMPORTANT FEATURE

The geographic map is the central gameplay environment.

Use the Natural Earth geographic datasets supplied by the user.

The user has downloaded geographic map files. Inspect the supplied project files and locate:
- Admin 0 Countries.
- Admin 1 States and Provinces.
- Populated Places.
- Other available geographic layers.

Do not assume the filenames or directory structure. Inspect the actual files before implementing the map.

If the data is supplied as Shapefiles, convert it into GeoJSON.

Preserve country and province identifiers and geographic properties.

Create a reliable mapping system connecting geographic features to internal game entities.

## Map requirements

The map must:
- Display all available countries.
- Display internal provinces where geographic data exists.
- Support smooth zooming.
- Support panning.
- Allow selection of countries.
- Allow selection of provinces.
- Highlight selected territories.
- Show country borders.
- Show province borders.
- Display cities and capitals.
- Change colours dynamically according to ownership.
- Update ownership immediately following territorial changes.
- Support different geographic map modes.

Never use a static PNG as the playable map.

Every territory must be an actual selectable geographic feature.

## Map controls

Implement:
- Mouse-wheel zoom.
- Click and drag to pan.
- Left-click to select a territory.
- Hover to show a territory tooltip.
- Search countries and cities.
- Double-click to focus on a country.
- A reset-camera button.

## Map modes

Create a map-mode selector with:

1. Political: country ownership and national borders.
2. Economic: GDP and economic development.
3. Population: population density.
4. Military: armies, fleets and military bases.
5. Resources: oil, gas, minerals, food and other resources.
6. Diplomatic: alliances, enemies and relations.
7. Stability: unrest, approval and political stability.
8. Infrastructure: roads, railways, ports and development.
9. Terrain: geographical terrain where available.

Each map mode must have a meaningful visual difference.

## Territory ownership

Every country and province should have:
- Unique identifier.
- Name.
- Current owner.
- Original owner.
- Population.
- GDP contribution.
- Infrastructure.
- Resource deposits.
- Stability.
- Military presence.
- Terrain classification where available.

Territorial ownership must be stored in the game database, not hardcoded into the geographic map.

This allows countries to conquer and exchange territories without modifying the original geographic data.

When a province changes ownership, update its map colour immediately.

---

# 3. GAME START AND COUNTRY SELECTION

Create a new-game screen.

The player should be able to:
- Start a new game.
- Select a country directly from the world map.
- Search for a country.
- Inspect its starting statistics.
- Choose a difficulty level.
- Choose a starting scenario.

Country selection should show:
- Country name.
- Flag.
- Capital.
- Population.
- GDP.
- Government type.
- Military strength.
- National stability.
- Starting treasury.
- International relationships.

Include difficulty options:
- Easy.
- Normal.
- Hard.
- Expert.

Create an initial modern-day scenario using a consistent historical starting snapshot.

Do not pretend the simulation's invented starting statistics are verified real-world data. Clearly distinguish scenario assumptions from historical data.

Allow the player to control any country available in the dataset.

If a country has no province-level boundaries, allow country-level territorial gameplay rather than inventing geographic subdivisions.

---

# 4. MAIN GAME INTERFACE

Create a polished, dark geopolitical command-centre interface.

Layout:

TOP BAR:
- Country flag.
- Country name.
- Current date.
- Treasury.
- GDP.
- Population.
- Stability.
- Government approval.
- Time controls.

LEFT SIDEBAR:
- Overview.
- Government.
- Economy.
- Military.
- Diplomacy.
- Intelligence.
- Research.
- Industry.
- Infrastructure.
- Population.
- Trade.
- Statistics.

CENTRE:
- Large interactive world map.

RIGHT SIDEBAR:
- Selected country information.
- Selected province information.
- Army information.
- Fleet information.
- Diplomatic information.
- Available actions.

BOTTOM:
- Event notifications.
- Active wars.
- Economic graphs.
- Military alerts.
- Important diplomatic developments.

Allow panels to collapse to give the map more screen space.

All panels must be functional.

---

# 5. TIME AND SIMULATION ENGINE

Implement a real-time simulation with pause and speed controls.

Time controls:
- Pause.
- 1x speed.
- 2x speed.
- 5x speed.
- 10x speed.

The simulation should use a consistent in-game clock rather than relying on browser refreshes.

Simulation updates:
- Military movement updates daily.
- Economic accounting updates monthly.
- Population statistics update monthly.
- Political events can occur dynamically.
- Construction progresses over time.
- Research progresses over time.
- Diplomatic relationships change over time.
- AI countries make decisions continuously.

Provide a clear date display.

Make sure pausing the game genuinely stops the simulation.

The game should continue to behave correctly when the player switches between interface panels.

---

# 6. ECONOMY SYSTEM

Create a detailed but manageable national economy.

Each country must have:
- GDP.
- GDP growth.
- Treasury.
- Government revenue.
- Government expenditure.
- National debt.
- Inflation.
- Unemployment.
- Interest rates.
- Tax revenue.
- Consumer spending.
- Government spending.
- Imports.
- Exports.
- Trade balance.

## Government budget

Allow the player to manage:

Revenue:
- Income taxes.
- Corporate taxes.
- VAT or sales taxes.
- Resource revenue.
- Tariffs.
- Other revenue.

Expenditure:
- Healthcare.
- Education.
- Military.
- Infrastructure.
- Welfare.
- Public administration.
- Research.
- Interest on debt.

Players must be able to change budget allocations.

Budget decisions should affect the economy and population.

Examples:
- Higher taxes increase government revenue but can reduce approval and economic activity.
- More healthcare spending improves long-term health and productivity.
- Higher education spending improves workforce quality.
- Military spending increases readiness and military capacity.
- Excessive borrowing increases debt and interest payments.

Create functional economic charts:
- GDP over time.
- Inflation.
- Debt.
- Budget balance.
- Unemployment.
- Government spending.

Use simulated values with consistent formulas.

Avoid random changes that make economic indicators meaningless.

---

# 7. GOVERNMENT AND DOMESTIC POLITICS

Create a government management system.

Government types:
- Democracy.
- Presidential republic.
- Parliamentary republic.
- Constitutional monarchy.
- Absolute monarchy.
- One-party state.
- Military government.
- Other configurable regimes.

The player should manage:
- Government approval.
- Political stability.
- Public trust.
- Corruption.
- Civil liberties.
- Political opposition.
- Election popularity.
- Public unrest.

Create policy decisions covering:
- Taxation.
- Healthcare.
- Education.
- Immigration.
- Trade.
- Welfare.
- Environmental regulations.
- Business regulations.
- Military conscription.
- Criminal justice.

Allow the player to change policies.

Decisions must have consequences.

Create political events:
- Elections.
- Cabinet reshuffles.
- Parliamentary crises.
- Public demonstrations.
- Strikes.
- Corruption scandals.
- Government approval changes.
- Leadership challenges.

For the MVP, elections and parliamentary systems can be simplified but must produce meaningful gameplay.

---

# 8. MILITARY SYSTEM

Create a functioning military management system.

Military branches:

ARMY:
- Infantry.
- Mechanised infantry.
- Armoured divisions.
- Artillery.
- Special forces.
- Support units.

AIR FORCE:
- Fighters.
- Bombers.
- Transport aircraft.
- Reconnaissance aircraft.

NAVY:
- Frigates.
- Destroyers.
- Submarines.
- Aircraft carriers.
- Support vessels.

Each military unit should have:
- Unique ID.
- Name.
- Country.
- Unit type.
- Personnel.
- Equipment.
- Strength.
- Morale.
- Readiness.
- Location.
- Movement orders.

Create an army management interface.

Players must be able to:
- Recruit units.
- Disband units.
- Assign generals.
- Move units.
- Station units in provinces.
- View military statistics.
- Monitor maintenance costs.
- Reinforce damaged units.

Military units should be visible on the geographic map.

Do not allow armies to move instantaneously between territories.

Use terrain, infrastructure, distance and supply to influence movement.

---

# 9. WAR AND TERRITORIAL CONQUEST

Implement a functioning warfare system.

Players should be able to:
- Declare war.
- Select war objectives.
- Mobilise forces.
- Move armies across friendly and hostile territories.
- Establish fronts.
- Attack enemy provinces.
- Defend territory.
- Capture provinces.
- Occupy territories.
- Negotiate peace.
- Annex territory through peace agreements.

War declarations should consider diplomatic relationships and game rules.

## Battle system

Battles should calculate outcomes using:
- Personnel.
- Equipment.
- Unit strength.
- Morale.
- Readiness.
- Terrain.
- Infrastructure.
- Supply.
- Command bonuses.
- Defensive advantages.

Use deterministic or seeded calculations so results are explainable and reproducible.

Show battle information:
- Attacking force.
- Defending force.
- Current progress.
- Territorial control.
- Estimated battle strength.
- Outcome.

Battles should be visible on the map.

## War interface

Create an active wars panel displaying:
- Belligerents.
- War duration.
- Territories occupied.
- Frontlines.
- Military strength.
- War objectives.
- War progress.
- Peace negotiation options.

Peace agreements should allow:
- Territorial transfers.
- Reparations.
- Demilitarisation.
- Ceasefires.
- Independence agreements.
- Capitulation.

Do not implement war as a single button that automatically awards territory.

---

# 10. DIPLOMACY SYSTEM

Create an interactive international relations system.

Every country should have diplomatic relationships with other countries.

Diplomatic actions:
- Improve relations.
- Reduce relations.
- Form alliances.
- Break alliances.
- Sign non-aggression pacts.
- Establish trade agreements.
- Sign defence agreements.
- Offer military access.
- Impose sanctions.
- Send diplomatic proposals.
- Request financial assistance.
- Negotiate peace.

Diplomatic relationships should be represented numerically.

Create an international relations screen.

Include:
- Allies.
- Rivals.
- Neutral countries.
- Hostile countries.
- Active treaties.
- Diplomatic reputation.

AI countries must react to player actions.

For example:
- An aggressive expansionist country may create regional opposition.
- Allies may support a defensive war.
- Sanctions may damage trade.
- Strong economic relationships may improve diplomacy.

---

# 11. TRADE AND RESOURCES

Create a national resource and international trade system.

Resources:
- Oil.
- Natural gas.
- Coal.
- Iron.
- Copper.
- Uranium.
- Food.
- Timber.
- Rare earth minerals.
- Electricity.

Every country should have:
- Resource production.
- Domestic consumption.
- Resource stockpiles.
- Imports.
- Exports.

Allow the player to:
- Import resources.
- Export resources.
- Create trade agreements.
- Set tariffs.
- Monitor shortages.
- Build strategic stockpiles.

Resource availability must influence industrial production, energy security and military readiness.

Prices should respond to supply and demand within reasonable simulation limits.

---

# 12. INDUSTRY AND INFRASTRUCTURE

Allow players to develop their country.

Buildings:
- Civilian factories.
- Military factories.
- Power plants.
- Oil refineries.
- Mines.
- Farms.
- Ports.
- Airports.
- Railways.
- Roads.
- Research centres.
- Universities.
- Hospitals.

Every province should have construction capacity and infrastructure statistics.

Construction requires:
- Money.
- Time.
- Resources.
- Available construction capacity.

Create a construction queue.

Buildings should have meaningful economic or military effects.

---

# 13. RESEARCH AND TECHNOLOGY

Create a research tree.

Research categories:
- Industrial technology.
- Agricultural technology.
- Energy technology.
- Medical technology.
- Military technology.
- Naval technology.
- Aviation technology.
- Electronics.
- Computing.
- Communications.

Research should require:
- Research points.
- Money.
- Time.

Technology should provide meaningful improvements.

Examples:
- Improved manufacturing increases industrial productivity.
- Better logistics increases military supply efficiency.
- Advanced aircraft improve air force effectiveness.
- Improved energy technology increases electricity production efficiency.

---

# 14. POPULATION AND SOCIETY

Track national population.

Statistics:
- Total population.
- Birth rate.
- Death rate.
- Immigration.
- Emigration.
- Age distribution.
- Workforce.
- Unemployment.
- Education.
- Income.
- Living standards.

Policies and economic conditions should affect population outcomes.

Include events such as:
- Labour shortages.
- Migration increases.
- Housing crises.
- Demographic changes.
- Public health emergencies.

Population should be linked to the economy and military recruitment.

---

# 15. INTELLIGENCE SYSTEM

Create a simplified intelligence system.

Players can:
- Establish intelligence agencies.
- Gather information about other countries.
- Investigate military strength.
- Discover diplomatic activity.
- Conduct counterintelligence.
- Attempt espionage missions.

Missions should have:
- Cost.
- Duration.
- Success probability.
- Consequences if discovered.

Keep intelligence gameplay abstract and strategy-focused.

---

# 16. AI COUNTRIES

This is essential.

Every country not controlled by the player must be controlled by AI.

AI countries should:
- Manage their economies.
- Set budgets.
- Develop infrastructure.
- Recruit military units.
- Research technology.
- Negotiate diplomatic agreements.
- Form alliances.
- Respond to threats.
- Participate in wars.
- Defend their territories.
- Negotiate peace.
- Make strategic decisions.

Give AI countries personalities:
- Expansionist.
- Defensive.
- Diplomatic.
- Economic-focused.
- Isolationist.
- Militaristic.
- Opportunistic.

AI countries must have objectives and make decisions based on their resources and circumstances.

Avoid having every country behave identically.

For the MVP, implement a scalable AI decision system with configurable priorities and decision intervals.

---

# 17. EVENTS AND NOTIFICATIONS

Create a dynamic event system.

Events should include:
- Economic recessions.
- Natural disasters.
- Resource shortages.
- Diplomatic crises.
- Military incidents.
- Elections.
- Protests.
- Trade disputes.
- Industrial breakthroughs.
- International conflicts.

Every event should have:
- Title.
- Description.
- Date.
- Severity.
- Relevant country.
- Player choices where appropriate.
- Effects on the simulation.

Provide notification settings.

Allow players to review historical events.

---

# 18. SAVE AND LOAD

The game must support persistent saves.

Implement:
- New game.
- Save game.
- Load game.
- Autosave.
- Multiple save slots.
- Delete save.
- Resume previous game.

Save all relevant game state:
- Country data.
- Province ownership.
- Military units.
- Wars.
- Diplomatic relations.
- Economy.
- Research.
- Construction.
- Population.
- Current date.
- Event history.

The player must be able to close the browser and return to their saved game.

---

# 19. GAME MENU AND SETTINGS

Create:
- Main menu.
- New game.
- Continue.
- Load game.
- Settings.
- Credits.

Settings:
- Sound volume.
- Music volume.
- Map labels.
- Map detail.
- Animation quality.
- Autosave frequency.
- Interface scaling.
- Simulation speed.

Provide a clear tutorial for new players.

---

# 20. VISUAL DESIGN

Use a professional dark geopolitical strategy aesthetic.

Visual direction:
- Dark navy and charcoal backgrounds.
- Muted country colours.
- Clear national borders.
- Subtle map textures.
- Clean typography.
- Compact information panels.
- High-quality charts.
- Consistent icons.
- Clear visual hierarchy.

Avoid:
- Cartoon graphics.
- Excessive gradients.
- Oversized buttons.
- Generic admin-dashboard appearance.
- Excessive empty space.
- Unnecessary animations.

The geographic map should dominate the interface.

Make it feel like a sophisticated national command centre.

---

# 21. GAME BALANCING AND SIMULATION INTEGRITY

All game systems must be interconnected.

Examples:

Increasing military expenditure:
- Increases military capacity.
- Increases government expenditure.
- Can increase national debt.
- May reduce funding for other services.

Increasing taxes:
- Increases government revenue.
- Can reduce household disposable income.
- May affect economic growth.
- May reduce government approval.

Capturing territory:
- Changes territorial ownership.
- Transfers control of local resources.
- Changes national population and GDP.
- May create resistance.
- Can affect diplomatic relations.

Building infrastructure:
- Costs money.
- Requires time.
- Improves productivity and logistics.

Do not use isolated statistics that have no effect on gameplay.

Use centralised simulation formulas so economic and military calculations remain consistent.

---

# 22. PERFORMANCE REQUIREMENTS

The game must support a large world map.

Optimise:
- GeoJSON loading.
- Map rendering.
- Province selection.
- AI processing.
- Economic calculations.
- Simulation updates.

Use simplified geometry for distant zoom levels where appropriate.

Avoid recalculating every country and every province unnecessarily.

The game should remain responsive when displaying hundreds or thousands of territories.

Separate the geographic map data from the mutable simulation state.

---

# 23. MVP DEVELOPMENT PRIORITIES

Do not attempt to implement every advanced feature at full depth immediately.

Build in the following phases.

PHASE 1 — PLAYABLE FOUNDATION:
- Main menu.
- Country selection.
- Geographic world map.
- Country ownership.
- Province selection.
- Basic country statistics.
- Real-time clock.
- Pause and speed controls.
- Save and load.

PHASE 2 — NATIONAL MANAGEMENT:
- Economy.
- Government budget.
- Population.
- Construction.
- Resources.
- Research.

PHASE 3 — INTERNATIONAL GAMEPLAY:
- AI countries.
- Diplomacy.
- Alliances.
- Trade.
- Military management.

PHASE 4 — WARFARE:
- Unit movement.
- Frontlines.
- Battles.
- Occupation.
- Territorial conquest.
- Peace negotiations.

PHASE 5 — POLISH:
- Events.
- Intelligence.
- Advanced map modes.
- Performance optimisation.
- Tutorial.
- UI improvements.

Every phase must produce a functioning build.

Do not create placeholder buttons for future features and present them as completed functionality.

---

# 24. ACCEPTANCE CRITERIA

The MVP is not complete until the following tests pass:

1. The player can launch the game in a browser.
2. The player can start a new game.
3. The player can select a country from the interactive world map.
4. The map correctly loads the supplied geographic data.
5. The player can select individual provinces where available.
6. The player can inspect province statistics.
7. The player can pause and resume simulation.
8. The economy updates consistently.
9. Government budget changes affect national finances.
10. The player can recruit military units.
11. Military units can move between valid territories.
12. The player can declare war.
13. Battles can occur and resolve.
14. Territories can change ownership.
15. Country colours update after territorial transfers.
16. AI countries can make independent decisions.
17. Diplomacy actions have consequences.
18. The player can save and reload their game.
19. The game continues correctly after loading.
20. No major gameplay controls are non-functional.

---

# 25. FINAL DEVELOPMENT INSTRUCTIONS

Start by inspecting the existing project directory and the geographic datasets supplied by the user.

Do not discard or overwrite the downloaded map files.

Before building the interface, verify:
- Which geographic datasets are available.
- Their file formats.
- Their coordinate reference systems.
- Their country and province identifiers.
- Whether any countries are missing province-level coverage.

Then implement the map rendering and geographic-to-game-data mapping.

Build the application incrementally.

Use real application state and database persistence.

Do not fabricate successful gameplay actions.

Do not use hardcoded mock data for core gameplay once a functional simulation exists.

For countries whose real-world economic and military data is unavailable, use clearly identified balanced scenario values.

Prioritise a playable, coherent experience over superficial feature count.

The finished MVP should allow a player to choose a country, govern it, develop its economy, interact with other nations, build a military, fight wars and change the political map through territorial conquest.

**The ultimate goal: a fully playable browser-based grand strategy country simulator with a dynamic, interactive world map.**

---

# 26. IMPLEMENTATION STATUS & HOW TO RUN

## Quick start

Requirements: Node.js 22+ and npm.

```bash
npm install        # install dependencies
npm run dev        # start the Vite dev server (http://localhost:5173)
npm run typecheck  # strict TypeScript check
npm test           # Vitest simulation test suite
npm run build      # typecheck + production bundle into dist/
npm run preview    # serve the production build locally
```

The game is a pure client-side app: no backend or API keys are needed. All simulation and
save data live in the browser (sql.js SQLite database persisted to IndexedDB).

Data regeneration (only needed if the geography changes; requires Python with pyshp/shapely):

```bash
npm run geo     # Natural Earth -> public/data/*.geojson, cities.json, graph.json, seed.json
npm run flags   # public/flags/*.svg
```

Raw Natural Earth files under `10m_cultural/` are source inputs and are never modified;
they stay untracked. Only compact derived layers are committed.

## Architecture

- `src/sim/` — deterministic, framework-free simulation core (no DOM, no `Math.random`):
  - `init.ts` builds a fresh `GameState` from static world data + country seed stats.
  - `engine.ts` advances one day at a time in a fixed order: construction, research, intel,
    department of war, AI, proposals, events, then monthly economy/resources on day 1.
  - `economy.ts`, `resources.ts`, `military.ts`, `construction.ts`, `research.ts`,
    `intel.ts`, `diplomacy.ts`, `ai.ts`, `events.ts`, `warDepartment.ts`, `actions.ts`.
  - RNG is seeded (`rng.ts`) so identical commands produce identical outcomes.
- `src/db/persistence.ts` — sql.js (SQLite WASM) database persisted as bytes to IndexedDB;
  save slots hold a JSON snapshot of the full `GameState`. `src/db/schema.sql` contains the
  PostgreSQL-friendly relational schema for a future server backend.
- `src/store.ts` — Zustand app state: active screen, game, clock, selections, modals, settings,
  save list and actions that delegate to `src/sim/` and persistence.
- `src/components/` — React UI: main menu, New Game country picker, Load/Settings/Credits/Tutorial
  screens, the game shell (`TopBar`, `BottomBar`, `RightSidebar`, `GameModals`, `MapView`) and
  the 12 ministry panels under `src/components/panels/`.
- `src/components/MapView.tsx` — MapLibre GL JS vector world map driven by GeoJSON in
  `public/data/`: country/province selection, 9 map modes, city/battle/unit overlays, search,
  reset camera, hover tooltips.
- `src/styles.css` — complete design system and responsive layout (desktop + tablet).

## Delegated military command

The player is head of government, not commander-in-chief. The Department of War is an AI
ministry that declares war, moves and recruits formations, and negotiates/executes peace.
The player shapes military policy only through:

- **Doctrine** (defensive / balanced / offensive) and **standing orders**
  (hold / defend / advance / all-out).
- **War authorisation requests** against a target country, with a war goal
  (punitive / conquer with selected claimed provinces / regime change). The department
  reviews casus belli, force correlation, treasury and existing fronts, then approves or
  refuses and records its reasoning.
- **War directives** for each active war: peace stance (seek peace / press aims / fight on),
  claimed provinces, reparations and demilitarisation goals.
- **Peace requests**: the department evaluates the current front and directive, opens
  negotiations and accepts/refuses settlements on the government's behalf.

There are deliberately no player buttons to order units, recruit directly, declare war
directly or impose peace terms directly.

## Save, load and continue

- Manual snapshots and an autosave slot (every 30 simulated days) are stored in SQLite
  (sql.js) and persisted to IndexedDB. Saves can be listed, loaded, deleted or exported.
- The main menu shows **CONTINUE** when any save exists; **LOAD GAME** lists all slots.
- In-game speed controls: pause (pauses the simulation completely), 1×, 2×, 5×, 10×.
- Settings (audio toggle/volume, map detail, autosave) persist in localStorage.

## Cloudflare Pages

Build command `npm run build`, output directory `dist`, framework preset Vite, Node 22.
`vite.config.ts` uses `base: './'` so the static bundle also works from any sub-path.
No environment variables or server functions are required.

## Data and licences

See `CREDITS.md` for full source and licence notes. In short: boundaries and populated places
derive from Natural Earth (public domain); flags come from flagcdn.com at build time; icons
from Lucide (ISC); fonts under the SIL Open Font License. All invented economic/military
statistics are scenario assumptions for gameplay, not real-world intelligence.

---

# 27. MVP CHECKLIST

Mirrors GitHub Issue #1. Checked items are implemented and verified.

## M1 — Playable prototype
- [x] Map data pipeline (Natural Earth → countries/provinces/cities/graph, flags)
- [x] App scaffold, design tokens, boot screen, green production build
- [x] Simulation core: deterministic init, daily/monthly engine, resources, economy, military, research, construction, intel, events
- [x] Delegated military: Department of War (head of government sets doctrine, standing orders, war goals, peace directives; department declares war, commands units, recruits, negotiates peace)
- [x] AI countries: budgets, research, construction, procurement, diplomacy, war declarations, peace settlements
- [x] Zustand store + day clock (pause / 1× / 2× / 5× / 10×; pause fully stops simulation)
- [x] Map screen: MapLibre world map, 9 map modes, selection, tooltips, search, reset camera, units/battles
- [x] New Game flow: interactive country picker, stats, search, 4 difficulties, 2 scenarios
- [x] Core panels: Overview, Government, Economy, Military (War Dept), Diplomacy, Intelligence, Research, Industry, Infrastructure, Population, Trade, Statistics
- [x] Contextual right sidebar, bottom notification/chart bar, event/choice modals
- [x] Save/load: SQLite (sql.js) snapshot ↔ IndexedDB slots, autosave, manual slots, continue
- [x] Cloudflare Pages deployment green (Vite preset, `npm run build`, output `dist`)

## M2 — Complete MVP
- [x] All 9 map modes tuned and verified; double-click focus; cities/capitals toggle; map detail setting
- [x] Full diplomacy actions: treaties, sanctions, aid, access, proposals, reputation, break treaty
- [x] Peace settlement options: province transfers, reparations, demilitarisation, independence restoration, capitulation
- [x] Dynamic events with choices across all categories + elections
- [x] Full research UI (10 categories × 3 tiers) and construction queue UI (13 building types)
- [x] Intelligence missions + agency upgrades UI
- [x] Guided tutorial, Settings (sound/map detail), Credits, audio
- [x] Main menu, Load screen, multiple save slots, delete/overwrite
- [x] Vitest suite covering acceptance criteria (economy, budget, capture transfers, movement, war→battle→capture, AI, diplomacy, save/load round-trip, determinism)
- [x] README, CREDITS, DATA_SOURCES (Natural Earth public domain, scenario assumptions, pipeline commands)
- [x] Browser verification (desktop + tablet responsive), bug fixes, polish pass

## Data / legal notes
- Raw Natural Earth `10m_cultural/` stays untracked; derived compact layers in `public/data/`.
- All invented gameplay statistics are labelled as scenario assumptions in-game and in docs.

## Acceptance criteria mapping (Section 24)
1. Browser launch — `npm run dev` / static `dist/` build. 2. New game — New Game screen with 258 countries,
   4 difficulties, 2 scenarios. 3. Country selection — map click or country list. 4. Map data loads —
   MapLibre renders Natural Earth derived GeoJSON. 5. Province selection — click a province. 6. Province
   stats — right sidebar details and map tooltip. 7. Pause/resume — clock controls; pause halts ticks.
   8. Economy updates — monthly budget, resources, growth and history. 9. Budget changes affect finances —
   tax/spending/policy actions feed `computeBudget`. 10–14. Recruitment, movement, declaration of war,
   battles and ownership transfer are executed by the Department of War on the player's behalf and by AI
   countries; covered in `src/sim/sim.test.ts`. 15. Country colours follow ownership via map modes.
   16. AI countries act daily. 17. Diplomacy actions adjust relations, treaties, sanctions and trade.
   18–19. Save/reload and post-load continuation via SQLite-to-IndexedDB snapshots. 20. All visible controls
   call real store/sim actions; no placeholder buttons.
