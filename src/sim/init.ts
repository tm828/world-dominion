import type {
  BuildingType,
  Country,
  Difficulty,
  GameState,
  General,
  GovtType,
  HistoryPoint,
  Personality,
  Province,
  ResourceId,
  ScenarioId,
  SeedCountry,
  SeedProvince,
  Terrain,
  Unit,
  UnitType,
  WarDepartmentState,
} from '../types';
import {
  DIFFICULTIES,
  GAME_VERSION,
  GOVT_DEFS,
  GOVT_OVERRIDES,
  INITIAL_ALLIANCES,
  INITIAL_DEFENSE_PACTS,
  INITIAL_PARTNERSHIPS,
  INITIAL_RIVALRIES,
  INITIAL_TRADE_AGREEMENTS,
  MILITARY_OVERRIDES,
  PERSONALITY_IDS,
  RESOURCE_BY_ID,
  RESOURCE_DEFS,
  RESOURCE_ENDOWMENT,
  RESOURCE_IDS,
  SCENARIOS,
  TECHS,
  UNIT_TYPES,
} from './constants';
import { dateFromDay, dayFromDate, ensureRelation } from './core';
import { basePotentialFor, computeBudget, devIndex } from './economy';
import { refreshMilitaryStrength, homePort } from './military';
import { blankResources, initMarket, resourceConsumption, type ResourceMonthResult } from './resources';
import { clamp, hashStr, noise } from './rng';
import { getWorld } from './worldData';

const EU = ['FRA', 'DEU', 'ITA', 'ESP', 'PRT', 'NLD', 'BEL', 'LUX', 'DNK', 'IRL', 'POL', 'CZE', 'SVK', 'HUN', 'ROU', 'BGR', 'GRC', 'SVN', 'HRV', 'EST', 'LVA', 'LTU', 'MLT', 'CYP', 'AUT', 'FIN', 'SWE'];
const EEA = ['NOR', 'ISL', 'LIE'];
const ASEAN = ['IDN', 'MYS', 'SGP', 'THA', 'VNM', 'PHL', 'KHM', 'LAO', 'MMR', 'BRN'];
const MERCOSUR = ['ARG', 'BRA', 'PRY', 'URY', 'BOL'];

const TOKEN_GROUPS: Record<string, string[]> = {
  EU,
  EEA,
  ASEAN,
  MERCOSUR,
  LATAM_TRADE: ['CHL', 'COL', 'ECU', 'PER'],
  GCC: ['SAU', 'ARE', 'QAT', 'KWT', 'BHR', 'OMN'],
  ECOWAS: ['NGA', 'GHA', 'SEN', 'CIV', 'MLI', 'NER', 'BFA', 'GIN', 'SLE', 'LBR', 'TGO', 'BEN', 'CPV', 'GMB', 'GNB'],
  EAEU: ['RUS', 'BLR', 'KAZ', 'KGZ', 'TJK', 'ARM'],
};

const SURNAMES = [
  'Abernathy', 'Achebe', 'Adeyemi', 'Alvarez', 'Andersson', 'Aoki', 'Arslan', 'Bakker', 'Baldwin', 'Bauer', 'Beaumont', 'Bennett',
  'Bergstrom', 'Bhatt', 'Bianchi', 'Blackwood', 'Bonnet', 'Brennan', 'Brooks', 'Cabrera', 'Caldwell', 'Cardenas', 'Castillo', 'Chambers',
  'Chen', 'Cho', 'Clarke', 'Costa', 'Cruz', 'Dalton', 'Das', 'Delgado', 'Diallo', 'Dimitrov', 'Dubois', 'Duarte', 'Eriksen', 'Esposito',
  'Falk', 'Farouk', 'Fernandes', 'Fischer', 'Fletcher', 'Fonseca', 'Fujita', 'Gallagher', 'Garcia', 'Garrison', 'Ghosh', 'Gomez',
  'Grant', 'Haas', 'Haddad', 'Halloran', 'Hansen', 'Hargreaves', 'Hassan', 'Hayashi', 'Herrera', 'Hoffmann', 'Holland', 'Hughes',
  'Ibrahim', 'Ivanov', 'Jansen', 'Jensen', 'Jimenez', 'Johansson', 'Kane', 'Kapoor', 'Karlsson', 'Keller', 'Khan', 'Kim', 'Klein',
  'Kobayashi', 'Kowalski', 'Kruger', 'Kumar', 'Larsen', 'Laurent', 'Lee', 'Lemaire', 'Lindqvist', 'Lopez', 'Lund', 'Mackenzie',
  'Mahmoud', 'Maldonado', 'Marchetti', 'Marsh', 'Mbeki', 'Medina', 'Mendoza', 'Meyer', 'Mikhailov', 'Miller', 'Mills', 'Mironov',
  'Molina', 'Monroe', 'Mori', 'Morozov', 'Murphy', 'Nakamura', 'Navarro', 'Ncube', 'Nelson', 'Nguyen', 'Novak', 'Nwosu', 'Okafor',
  'Olsen', 'Ortiz', 'Owusu', 'Palmer', 'Pandey', 'Park', 'Pereira', 'Petrov', 'Porter', 'Quinn', 'Rahman', 'Ramirez', 'Ramos',
  'Reyes', 'Richter', 'Rios', 'Roche', 'Rossi', 'Roux', 'Russo', 'Saito', 'Salazar', 'Sanchez', 'Sato', 'Schmidt', 'Schneider',
  'Serrano', 'Sharma', 'Silva', 'Sinclair', 'Singh', 'Sorensen', 'Soto', 'Stein', 'Suzuki', 'Tanaka', 'Taylor', 'Thorne', 'Torres',
  'Tran', 'Turner', 'Vargas', 'Vasquez', 'Vega', 'Verma', 'Volkov', 'Wagner', 'Walker', 'Walsh', 'Watanabe', 'Weber', 'Weston',
  'Whitfield', 'Winters', 'Wojcik', 'Yamamoto', 'Yilmaz', 'Zaman', 'Zhang', 'Zielinski', 'Zimmermann',
];

const PERSONALITY_OVERRIDES: Record<string, Personality> = {
  USA: 'diplomatic', CHN: 'economic', RUS: 'expansionist', IND: 'defensive', GBR: 'diplomatic', FRA: 'diplomatic', DEU: 'economic',
  JPN: 'economic', PRK: 'militaristic', ISR: 'defensive', IRN: 'expansionist', SAU: 'economic', TUR: 'opportunistic', UKR: 'defensive',
  POL: 'defensive', BRA: 'diplomatic', AUS: 'diplomatic', CAN: 'diplomatic', KOR: 'defensive', ZAF: 'diplomatic', NGA: 'opportunistic',
  MEX: 'diplomatic', IDN: 'diplomatic', VNM: 'defensive', PAK: 'defensive', EGY: 'opportunistic',
};

const PERSONALITY_WEIGHTS: [Personality, number][] = [
  ['expansionist', 0.11],
  ['defensive', 0.2],
  ['diplomatic', 0.15],
  ['economic', 0.22],
  ['isolationist', 0.1],
  ['militaristic', 0.1],
  ['opportunistic', 0.12],
];

const RESOURCE_AFFINITY: Record<ResourceId, Partial<Record<Terrain, number>>> = {
  oil: { desert: 1.7, tundra: 1.25, plains: 0.85, hills: 0.65, forest: 0.45, jungle: 0.5, mountains: 0.35, urban: 0.2 },
  gas: { desert: 1.6, tundra: 1.45, plains: 0.85, hills: 0.65, forest: 0.45, jungle: 0.5, mountains: 0.35, urban: 0.2 },
  coal: { hills: 1.2, plains: 1.1, tundra: 1.0, forest: 0.9, mountains: 0.8, desert: 0.6, jungle: 0.5, urban: 0.3 },
  iron: { hills: 1.35, mountains: 1.3, desert: 1.0, tundra: 0.95, forest: 0.75, plains: 0.7, jungle: 0.55, urban: 0.2 },
  copper: { mountains: 1.55, hills: 1.3, desert: 1.2, tundra: 0.85, forest: 0.65, plains: 0.6, jungle: 0.55, urban: 0.2 },
  uranium: { mountains: 1.4, desert: 1.35, tundra: 1.1, hills: 1.05, forest: 0.7, plains: 0.6, jungle: 0.5, urban: 0.15 },
  food: { plains: 1.55, hills: 0.95, forest: 0.75, jungle: 0.7, desert: 0.2, tundra: 0.12, mountains: 0.25, urban: 0.1 },
  timber: { forest: 1.8, jungle: 1.6, hills: 0.9, mountains: 0.7, plains: 0.45, tundra: 0.5, desert: 0.15, urban: 0.1 },
  rareEarth: { hills: 1.3, mountains: 1.45, desert: 1.2, tundra: 1.05, forest: 0.65, plains: 0.55, jungle: 0.55, urban: 0.2 },
  electricity: { urban: 2.4, plains: 1.15, hills: 0.95, forest: 0.85, desert: 0.8, jungle: 0.7, mountains: 0.65, tundra: 0.55 },
};

const BUILDING_ADJ: Record<string, string> = {
  infantry: 'Infantry', mechanised: 'Mechanised', armoured: 'Armoured', artillery: 'Artillery', special_forces: 'Special Forces', support: 'Support',
  fighter: 'Fighter', bomber: 'Bomber', transport: 'Transport', recon: 'Recon', frigate: 'Frigate', destroyer: 'Destroyer', submarine: 'Submarine', carrier: 'Carrier', support_vessel: 'Support Vessel',
};

function tierFromIncome(incomeGroup: string): number {
  if (incomeGroup.startsWith('1.')) return 5;
  if (incomeGroup.startsWith('2.')) return 4.2;
  if (incomeGroup.startsWith('3.')) return 3.2;
  if (incomeGroup.startsWith('4.')) return 2.2;
  if (incomeGroup.startsWith('5.')) return 1.2;
  return 2.5;
}

function inferGovt(sc: SeedCountry, tier: number): GovtType {
  const o = GOVT_OVERRIDES[sc.id];
  if (o) return o;
  const r = noise('govt', sc.id);
  if (tier >= 4.5) return r < 0.45 ? 'parliamentary_republic' : r < 0.8 ? 'presidential_republic' : 'constitutional_monarchy';
  if (tier >= 3) return r < 0.35 ? 'presidential_republic' : r < 0.55 ? 'parliamentary_republic' : r < 0.7 ? 'constitutional_monarchy' : r < 0.82 ? 'technocracy' : 'one_party_state';
  if (tier >= 2) return r < 0.38 ? 'presidential_republic' : r < 0.5 ? 'military_government' : r < 0.68 ? 'one_party_state' : r < 0.82 ? 'absolute_monarchy' : 'technocracy';
  return r < 0.3 ? 'presidential_republic' : r < 0.5 ? 'military_government' : r < 0.7 ? 'one_party_state' : r < 0.86 ? 'absolute_monarchy' : 'technocracy';
}

function inferPersonality(id: string): Personality {
  const o = PERSONALITY_OVERRIDES[id];
  if (o) return o;
  const r = noise('pers', id);
  let acc = 0;
  for (const [p, w] of PERSONALITY_WEIGHTS) {
    acc += w;
    if (r < acc) return p;
  }
  return PERSONALITY_IDS[PERSONALITY_IDS.length - 1];
}

function roundTo(v: number, digits = 1): number {
  const f = 10 ** digits;
  return Math.round(v * f) / f;
}

function terrainFor(sc: SeedCountry, sp: SeedProvince, isCapital: boolean, popDensity: number): Terrain {
  const absLat = Math.abs(sp.lat);
  const r = noise('terrain', sp.id, sc.continent);
  const r2 = noise('terrain2', sp.id);
  if (absLat > 66 || (absLat > 59 && r < 0.45) || (absLat > 55 && r < 0.25)) return 'tundra';
  if (popDensity > 160 && (isCapital || r < 0.5)) return 'urban';
  if (absLat < 14 && r2 > 0.35) return r < 0.5 ? 'jungle' : 'forest';
  if (absLat > 14 && absLat < 34 && r2 < 0.28) return 'desert';
  if (r < 0.16) return 'mountains';
  if (r < 0.34) return 'hills';
  if (r2 > 0.66) return 'forest';
  if (absLat < 24 && r2 > 0.55) return 'jungle';
  return 'plains';
}

function capitalOf(seedProvs: SeedProvince[], sc: SeedCountry): SeedProvince {
  if (seedProvs.length === 1) return seedProvs[0];
  let best = seedProvs[0];
  let bestD = Infinity;
  for (const p of seedProvs) {
    const dx = (p.lon - sc.capitalLon) * Math.cos(((p.lat + sc.capitalLat) / 2) * (Math.PI / 180));
    const dy = p.lat - sc.capitalLat;
    const d = dx * dx + dy * dy;
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return best;
}

function makeGenerals(sc: SeedCountry, tier: number): General[] {
  const count = sc.gdp > 500000 ? 5 : sc.gdp > 50000 ? 3 : 2;
  const out: General[] = [];
  for (let i = 0; i < count; i++) {
    const name = SURNAMES[Math.floor(noise('gen', sc.id, i) * SURNAMES.length) % SURNAMES.length];
    const attack = roundTo(clamp(0.05 + noise('ga', sc.id, i) * 0.2 + tier * 0.008, 0.05, 0.3), 2);
    const defense = roundTo(clamp(0.05 + noise('gd', sc.id, i) * 0.2 + tier * 0.008, 0.05, 0.3), 2);
    const logistics = roundTo(clamp(0.05 + noise('gl', sc.id, i) * 0.22 + tier * 0.006, 0.05, 0.3), 2);
    out.push({ id: `gen-${sc.id}-${i + 1}`, name: `${sc.id === 'USA' ? 'Gen.' : 'Gen.'} ${name}`, attack, defense, logistics });
  }
  return out;
}

function makeWarDepartment(sc: SeedCountry, personality: Personality): WarDepartmentState {
  const minister = SURNAMES[Math.floor(noise('mindef', sc.id) * SURNAMES.length) % SURNAMES.length];
  const doctrine = personality === 'expansionist' || personality === 'militaristic' ? 'offensive' : personality === 'defensive' || personality === 'isolationist' ? 'defensive' : 'balanced';
  return {
    ministerName: `Minister ${minister}`,
    doctrine,
    standingOrders: 'defend',
    authorisations: [],
    warDirectives: {},
    lastReportDay: -1,
    lastReport: 'Department of War established. Armed forces are under departmental command; the government issues directives.',
    lastRecommendationDay: -1,
  };
}

function initialTechs(sc: SeedCountry, dev: number): string[] {
  const out: string[] = [];
  for (const t of TECHS) {
    if (t.tier === 1 && dev > 0.3 + noise('tech', sc.id, t.id) * 0.35) out.push(t.id);
    if (t.tier === 2 && dev > 0.78 + noise('tech2', sc.id, t.id) * 0.12) out.push(t.id);
  }
  return out;
}

function ensureRelationEntry(state: GameState, a: string, b: string) {
  return ensureRelation(state, a, b);
}

function expandGroup(token: string, valid: Set<string>): string[] {
  const group = TOKEN_GROUPS[token];
  if (group) return group.filter((id) => valid.has(id));
  return valid.has(token) ? [token] : [];
}

function initRelations(state: GameState, ids: Set<string>, scenarioId: ScenarioId): void {
  const scenario = SCENARIOS[scenarioId];
  const add = (a: string, b: string, delta: number) => {
    if (a === b || !ids.has(a) || !ids.has(b)) return;
    const r = ensureRelationEntry(state, a, b);
    r.score = clamp(r.score + delta, -100, 100);
  };
  const pairs = (group: string[], fn: (a: string, b: string) => void) => {
    const list = [...new Set(group)].filter((id) => ids.has(id));
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) fn(list[i], list[j]);
    }
  };
  for (const group of INITIAL_ALLIANCES) {
    const members = [...new Set(group.flatMap((g) => expandGroup(g, ids)))];
    pairs(members, (a, b) => {
      const r = ensureRelationEntry(state, a, b);
      r.alliance = true;
      add(a, b, 42);
    });
  }
  for (const group of INITIAL_DEFENSE_PACTS) {
    const members = [...new Set(group.flatMap((g) => expandGroup(g, ids)))];
    pairs(members, (a, b) => {
      const r = ensureRelationEntry(state, a, b);
      r.defense = true;
      add(a, b, 26);
    });
  }
  for (const group of INITIAL_TRADE_AGREEMENTS) {
    const members = [...new Set(group.flatMap((g) => expandGroup(g, ids)))];
    pairs(members, (a, b) => {
      const r = ensureRelationEntry(state, a, b);
      if (!r.trade) {
        r.trade = true;
        add(a, b, 10);
      }
    });
  }
  for (const [ga, gb, score] of INITIAL_PARTNERSHIPS) {
    const as = expandGroup(ga, ids);
    const bs = expandGroup(gb, ids);
    for (const a of as) for (const b of bs) if (a !== b) add(a, b, score * 0.55);
  }
  for (const [ga, gb, score] of INITIAL_RIVALRIES) {
    const as = expandGroup(ga, ids);
    const bs = expandGroup(gb, ids);
    for (const a of as) for (const b of bs) if (a !== b) add(a, b, score + scenario.rivalryShift);
  }
}

/** Build a fresh game state. Deterministic for a given (playerId, difficulty, scenarioId, world data). */
export function createInitialState(
  playerId: string,
  difficulty: Difficulty = 'normal',
  scenarioId: ScenarioId = 'modern_2026',
): GameState {
  const world = getWorld();
  const { seed } = world;
  const valid = new Set(seed.countries.map((c) => c.id));
  if (!valid.has(playerId)) throw new Error(`Unknown country: ${playerId}`);
  const diff = DIFFICULTIES[difficulty] ? difficulty : 'normal';
  const scenId = SCENARIOS[scenarioId] ? scenarioId : 'modern_2026';
  const scenario = SCENARIOS[scenId];

  const state: GameState = {
    meta: {
      version: GAME_VERSION,
      scenarioId: scenId,
      scenarioName: scenario.name,
      difficulty: diff,
      playerCountryId: playerId,
      startDay: 0,
      day: 0,
      paused: true,
      speed: 1,
      rngState: hashStr(`wd:${playerId}:${diff}:${scenId}`) | 1,
      seed: 20260101,
      autosaveCounter: 0,
      createdAt: new Date().toISOString(),
    },
    countries: {},
    provinces: {},
    provinceOrder: [],
    relations: {},
    access: {},
    sanctions: {},
    wars: {},
    units: {},
    battles: {},
    recruitment: {},
    construction: {},
    intel: {},
    proposals: {},
    events: [],
    notifications: [],
    market: initMarket(),
    history: [],
  };

  // Seed provinces grouped by owner
  const provByCountry = new Map<string, SeedProvince[]>();
  for (const sp of seed.provinces) {
    const arr = provByCountry.get(sp.countryId);
    if (arr) arr.push(sp);
    else provByCountry.set(sp.countryId, [sp]);
  }

  // Per-country build data needed later for units
  const ownedIdx = new Map<string, string[]>();

  for (const sc of seed.countries) {
    const seedProvs = (provByCountry.get(sc.id) ?? []).slice().sort((a, b) => a.idx - b.idx);
    const tier = tierFromIncome(sc.incomeGroup);
    const q = tier / 5;
    const pc = sc.pop > 0 ? (sc.gdp * 1e6) / sc.pop : 0;
    const dev = sc.gdp > 0 && sc.pop > 0 ? devIndex(pc) : clamp((tier - 1) / 4, 0.1, 0.9);
    const govt = inferGovt(sc, tier);
    const gdef = GOVT_DEFS[govt];
    const personality = inferPersonality(sc.id);
    const capProv = seedProvs.length ? capitalOf(seedProvs, sc) : null;
    const living = clamp(0.18 + 0.62 * dev, 0.08, 0.9);
    const totalPop = Math.max(0, sc.pop);
    const totalGdp = Math.max(0, sc.gdp);
    const activePop = totalPop > 0 ? totalPop / Math.max(1, seedProvs.length * 180000) : 0;

    const income = roundTo(clamp(0.11 + 0.3 * q + (noise('taxi', sc.id) - 0.5) * 0.03, 0.08, 0.48), 1);
    const corporate = roundTo(clamp(0.1 + 0.2 * q + (noise('taxc', sc.id) - 0.5) * 0.03, 0.08, 0.35), 1);
    const vat = roundTo(clamp(0.04 + 0.19 * q + (noise('taxv', sc.id) - 0.5) * 0.03, 0.02, 0.27), 1);
    const tariff = roundTo(clamp(0.11 - 0.065 * q + (noise('taxt', sc.id) - 0.5) * 0.02, 0.015, 0.2), 1);

    const policies = {
      immigration: roundTo(clamp(30 + 35 * q + (noise('polimm', sc.id) - 0.5) * 20, 5, 95), 0),
      trade: roundTo(clamp(35 + 38 * q + (noise('poltr', sc.id) - 0.5) * 14, 5, 95), 0),
      welfare: roundTo(clamp(28 + 40 * q + (noise('polwe', sc.id) - 0.5) * 12, 5, 95), 0),
      environment: roundTo(clamp(32 + 30 * q + (noise('polen', sc.id) - 0.5) * 16, 5, 95), 0),
      business: roundTo(clamp(42 + 22 * q + (noise('polbu', sc.id) - 0.5) * 16, 10, 92), 0),
      conscription: roundTo(clamp(8 + (personality === 'militaristic' || personality === 'expansionist' ? 24 : 0) + noise('polco', sc.id) * 10 + (scenId === 'flashpoint_2026' ? 8 : 0), 0, 80), 0),
      justice: roundTo(clamp(38 + 16 * q + (noise('polju', sc.id) - 0.5) * 16, 10, 92), 0),
    };

    const completed = initialTechs(sc, dev);

    const c: Country = {
      id: sc.id,
      idx: sc.idx,
      name: sc.name,
      iso2: sc.iso2,
      iso3: sc.iso3,
      continent: sc.continent,
      subregion: sc.subregion,
      flag: `flags/${sc.iso3.toLowerCase()}.svg`,
      govt,
      leaderTitle: gdef.leaderTitle,
      personality,
      alive: true,
      capitalProvinceId: '',
      capitalName: sc.capital,
      capitalLat: sc.capitalLat,
      capitalLon: sc.capitalLon,
      gdp: totalGdp,
      gdpGrowth: 2 + dev,
      potentialGrowth: 2 + dev,
      treasury: 0,
      debt: 0,
      inflation: 2.2 + (1 - dev) * 2 + noise('infl', sc.id) * 1.5,
      unemployment: 4 + (1 - dev) * 6 + noise('unemp', sc.id) * 2,
      naturalUnemployment: 4 + (1 - dev) * 6,
      interestRate: 3,
      taxRates: { income, corporate, vat, tariff },
      spending: {
        healthcare: roundTo(clamp(2.2 + 4.2 * q + noise('sp_h', sc.id) * 0.6, 1, 9), 1),
        education: roundTo(clamp(1.8 + 3.6 * q + noise('sp_e', sc.id) * 0.5, 1, 8), 1),
        military: roundTo(clamp((0.7 + 1.4 * q + (personality === 'militaristic' || personality === 'expansionist' ? 1.2 : 0) + noise('sp_m', sc.id) * 0.4) * scenario.militarySpendMult, 0.4, 8), 1),
        infrastructure: roundTo(clamp(1.4 + 1.2 * q + noise('sp_i', sc.id) * 0.5, 0.8, 4.5), 1),
        welfare: roundTo(clamp(2.5 + 6.0 * q + noise('sp_w', sc.id) * 0.6, 1, 14), 1),
        administration: roundTo(clamp(1.2 + 1.0 * q + noise('sp_a', sc.id) * 0.3, 0.7, 3.5), 1),
        research: roundTo(clamp(0.2 + 0.9 * q + noise('sp_r', sc.id) * 0.2, 0.1, 2.2), 2),
      },
      revenue: 0,
      expenditure: 0,
      balance: 0,
      revenueBreakdown: { income: 0, corporate: 0, vat: 0, tariffs: 0, resources: 0, other: 0 },
      exports: totalGdp * 0.11,
      imports: totalGdp * 0.13,
      approval: clamp(46 + dev * 16 + (noise('appr', sc.id) - 0.5) * 14, 20, 82),
      stability: 55,
      trust: 48,
      corruption: clamp(14 + (1 - dev) * 34 + (gdef.democratic ? 0 : 8) + (noise('corr', sc.id) - 0.5) * 10, 4, 90),
      civilLiberties: gdef.baseLiberties,
      unrest: clamp(8 + (1 - dev) * 12 + scenario.unrestShift + (noise('unrest', sc.id) - 0.5) * 6, 2, 80),
      electionPopularity: 50,
      opposition: 40,
      nextElectionDay: -1,
      policies,
      birthRate: 27 - 17 * dev,
      deathRate: 14.5 - 7.5 * dev,
      netMigration: clamp((policies.immigration / 100 - 0.35) * 6 + (living - 0.5) * 9, -6, 8),
      age0: clamp(31 - 16 * dev, 8, 48),
      age15: 65,
      age65: clamp(3.5 + 15 * dev, 2, 35),
      educationIndex: clamp(0.24 + 0.55 * dev, 0.1, 0.96),
      healthIndex: clamp(0.28 + 0.5 * dev, 0.12, 0.96),
      livingStandard: living,
      workforce: 0,
      population: totalPop,
      manpower: 0,
      activePersonnel: 0,
      readiness: 70,
      warExhaustion: 0,
      generals: makeGenerals(sc, tier),
      warDepartment: makeWarDepartment(sc, personality),
      research: { active: [], completed },
      agencyLevel: clamp(1 + Math.floor(dev * 3 + noise('agency', sc.id) * 1.8), 1, 5),
      resources: blankResources(),
      demilitarizedUntilDay: 0,
      mobilised: false,
      militaryStrength: 0,
      techCount: completed.length,
    };
    // Age bands are stored in percent (age0 + age15 + age65 = 100).
    c.age15 = clamp(100 - c.age0 - c.age65, 15, 85);
    c.stability = clamp(56 + dev * 18 + gdef.stabilityMod + (noise('stab', sc.id) - 0.5) * 12 - (scenId === 'flashpoint_2026' ? 5 : 0), 22, 94);
    c.approval = clamp(c.approval + gdef.stabilityMod * 0.3, 15, 88);
    c.electionPopularity = clamp(c.approval - c.opposition * 0.22 + 8, 0, 100);
    c.opposition = clamp(100 - c.approval * 0.95 - 6, 8, 88);
    c.trust = clamp(40 + c.approval * 0.2 - c.corruption * 0.15 + c.stability * 0.15, 10, 92);
    if (gdef.electionYears > 0) {
      c.nextElectionDay = dayFromDate(2026 + gdef.electionYears, 1, 1) + Math.floor(noise('elect', sc.id) * 350);
    }
    const participation = clamp(0.55 + 0.12 * dev, 0.45, 0.7);
    c.workforce = c.population * (c.age15 / 100) * participation;
    c.manpower = c.population * (0.012 + 0.03 * (c.policies.conscription / 100));

    // ---- Provinces ----
    const tb = techBonusFor(c);
    const provIds: string[] = [];
    if (seedProvs.length > 0) {
      let capProvinceId = '';
      // weights
      const weights = seedProvs.map((sp) => {
        const isCap = capProv === sp;
        let w = Math.pow(Math.max(sp.areaSqKm, 1), 0.26) * (0.55 + 0.9 * noise('pw', sp.id));
        if (isCap) w *= 2.4;
        if (sp.synthetic) w = 1;
        return Math.max(0.0001, w);
      });
      const wSum = weights.reduce((s, w) => s + w, 0);
      let assignedPop = 0;
      let assignedGdp = 0;
      const builtProvs: Province[] = [];
      for (let i = 0; i < seedProvs.length; i++) {
        const sp = seedProvs[i];
        const isCap = capProv === sp;
        const share = weights[i] / wSum;
        const isLast = i === seedProvs.length - 1;
        const pop = isLast ? Math.max(0, totalPop - assignedPop) : totalPop * share;
        const gdp = isLast ? Math.max(0, totalGdp - assignedGdp) : totalGdp * share;
        assignedPop += pop;
        assignedGdp += gdp;
        const terrain = terrainFor(sc, sp, isCap, (pop * share) / Math.max(1, sp.areaSqKm) + activePop * 0);
        // simpler urban rule: capital of large country can be urban
        const finalTerrain: Terrain = isCap && totalPop > 2_500_000 && sp.areaSqKm > 0 && totalPop / Math.max(sp.areaSqKm, 1) > 40 ? 'urban' : terrain;
        const infra = clamp(14 + 56 * dev + (isCap ? 8 : 0) + (noise('infra', sp.id) - 0.5) * 12, 6, 96);
        const stability = clamp(c.stability + (noise('pstab', sp.id) - 0.5) * 10 + (isCap ? 4 : 0), 18, 98);
        const provPopShare = totalPop > 0 ? pop / totalPop : 0;
        const provGdpShare = totalGdp > 0 ? gdp / totalGdp : 0;
        const vp = clamp(2 + 28 * provPopShare + 20 * provGdpShare + (isCap ? 12 : 0), 1, 60);
        const prov: Province = {
          idx: sp.idx,
          id: sp.id,
          name: sp.name,
          type: sp.type,
          ownerId: sc.id,
          coreOwnerId: sc.id,
          lat: sp.lat,
          lon: sp.lon,
          areaSqKm: sp.areaSqKm,
          synthetic: sp.synthetic,
          population: pop,
          gdp,
          infrastructure: infra,
          stability,
          terrain: finalTerrain,
          resources: blankResourcesBase(),
          buildings: {},
          resistance: 0,
          isCapital: isCap,
          victoryPoints: roundTo(vp, 1),
        };
        builtProvs.push(prov);
        provIds.push(prov.id);
        if (isCap) {
          capProvinceId = prov.id;
          c.capitalProvinceId = prov.id;
          c.capitalName = prov.name;
          c.capitalLat = prov.lat;
          c.capitalLon = prov.lon;
        }
        state.provinces[prov.id] = prov;
        state.provinceOrder.push(prov.id);
      }
      if (!capProvinceId) {
        c.capitalProvinceId = provIds[0];
        state.provinces[provIds[0]].isCapital = true;
      }
      ownedIdx.set(sc.id, provIds);

      // ---- Resources ----
      for (const rdef of RESOURCE_DEFS) {
        const res = rdef.id;
        const livingF = res === 'electricity' ? 0.72 + 0.4 * clamp(living, 0, 1) : 1;
        const cons = Math.max(0, totalGdp) * rdef.consRate * livingF;
        const factor = RESOURCE_ENDOWMENT[res][sc.id] ?? (res === 'electricity' ? 1.04 : res === 'food' ? 0.86 : 0.12);
        let targetProd = cons * factor;
        if (sc.gdp <= 0 || totalGdp <= 0) targetProd = 0;
        // Tech multiplier
        const techMult = 1 + (res === 'electricity' ? tb.energyEfficiency ?? 0 : res === 'food' ? tb.foodOutput ?? 0 : tb.resourceEfficiency ?? 0);
        // Affinity weights across provinces
        const affs = builtProvs.map((p) => {
          const base = RESOURCE_AFFINITY[res][p.terrain] ?? 0.5;
          return Math.max(0.02, base * (0.55 + 0.9 * noise('aff', res, p.id)) * (p.synthetic ? 0.2 : 1));
        });
        const affSum = affs.reduce((s, a) => s + a, 0);
        for (let i = 0; i < builtProvs.length; i++) {
          const p = builtProvs[i];
          const infraF = 0.55 + 0.45 * (p.infrastructure / 100);
          const stabF = 0.72 + 0.28 * (clamp(p.stability, 0, 100) / 100);
          const denom = Math.max(0.05, infraF * stabF * techMult);
          const shareProd = (affs[i] / affSum) * targetProd;
          p.resources[res] = shareProd / denom;
        }
      }
    }

    state.countries[c.id] = c;

    // ---- Resource states (stockpiles, consumption, production) ----
    for (const rdef of RESOURCE_DEFS) {
      const res = rdef.id;
      const rs = c.resources[res];
      const cons = resourceConsumptionInitial(c, res, living);
      let prod = 0;
      for (const pid of provIds) {
        const p = state.provinces[pid];
        const infraF = 0.55 + 0.45 * (p.infrastructure / 100);
        const stabF = 0.72 + 0.28 * (clamp(p.stability, 0, 100) / 100);
        const techMult = 1 + (res === 'electricity' ? tb.energyEfficiency ?? 0 : res === 'food' ? tb.foodOutput ?? 0 : tb.resourceEfficiency ?? 0);
        prod += p.resources[res] * infraF * stabF * techMult;
      }
      rs.production = prod;
      rs.consumption = cons;
      rs.netTrade = prod - cons;
      rs.shortage = 0;
      rs.stockpile = Math.max(0, rs.targetMonths) * (cons / 12) * (res === 'electricity' ? 0.5 : 1);
    }
  }

  // ---- Relations ----
  initRelations(state, valid, scenId);

  // ---- Finances & budget calibration ----
  for (const c of Object.values(state.countries)) {
    const diffId = c.id === playerId ? diff : 'normal';
    const gdp = Math.max(1, c.gdp);
    const tier = tierOfCountry(c);
    const q = tier / 5;
    const resourceRevenue = estimateResourceRevenue(c);
    let budget = computeBudget(c, gdp, gdp * 0.13, resourceRevenue, false, diffId);
    // Calibrate welfare so the starting budget is close to balance (slight surplus for rich, slight deficit for poor)
    const desiredBalance = gdp * (tier >= 4 ? 0.002 : -0.004);
    const gapPct = ((desiredBalance - budget.balance) / gdp) * 100;
    c.spending.welfare = roundTo(clamp(c.spending.welfare + gapPct, 0.6, 16), 1);
    budget = computeBudget(c, gdp, gdp * 0.13, resourceRevenue, false, diffId);
    c.revenueBreakdown = budget.revenueBreakdown;
    c.revenue = budget.revenue;
    c.expenditure = budget.expenditure;
    c.balance = budget.balance;
    c.treasury = Math.round(gdp * (0.025 + 0.025 * q + noise('treas', c.id) * 0.015) * 10) / 10;
    c.debt = Math.round(gdp * clamp(0.28 + 0.45 * q + (noise('debt', c.id) - 0.5) * 0.3, 0.05, 1.9) * 10) / 10;
    c.interestRate = roundTo(clamp(1.8 + q * 1.6 + Math.max(0, c.debt / gdp - 0.55) * 2.2 + (1 - q) * 1.2, 1, 16), 2);
    const growthBase = basePotentialFor(c, (c.birthRate - c.deathRate + c.netMigration) / 1000);
    c.potentialGrowth = clamp(growthBase + (c.id === playerId ? DIFFICULTIES[diff].playerGrowth : 0) - Math.max(0, c.debt / gdp - 1.1) * 0.5, -2, 8.5);
    c.gdpGrowth = clamp(c.potentialGrowth * 0.82 + (noise('g0', c.id) - 0.5) * 0.8, -4, 9);
    c.militaryStrength = 0;
  }

  // ---- Military units ----
  let unitSeq = 0;
  for (const sc of seed.countries) {
    const c = state.countries[sc.id];
    const provIds = ownedIdx.get(sc.id) ?? [];
    if (!c.alive || provIds.length === 0) continue;
    const tier = tierOfCountry(c);
    const q = clamp((tier - 1) / 4, 0, 1);
    const dev = clamp((Math.log10(Math.max(c.population > 0 ? (c.gdp * 1e6) / c.population : 1000, 350)) - Math.log10(350)) / (Math.log10(110000) - Math.log10(350)), 0.05, 0.95);
    const counts: Partial<Record<UnitType, number>> = {};
    const override = MILITARY_OVERRIDES[sc.id];
    const mult = scenario.militarySpendMult;
    if (override) {
      for (const [ut, n] of Object.entries(override.units) as [UnitType, number][]) {
        if (n > 0) counts[ut] = Math.max(1, Math.round(n * (mult > 1 ? mult : 1)));
      }
      const targetPersonnel = override.personnel * (mult > 1 ? mult : 1);
      c.manpower = Math.max(c.manpower, targetPersonnel * 2.2);
    } else {
      const milSpend = (c.spending.military / 100) * c.gdp;
      const up = Math.max(0, milSpend) * 0.55;
      if (up > 0.8) {
        const port = homePort(state, c.id);
        const inf = clamp(Math.floor((up * 0.5) / 70), 0, 8);
        const arm = clamp(Math.floor((up * 0.18) / 260), 0, 3);
        const art = clamp(Math.floor((up * 0.12) / 110), 0, 3);
        const sup = clamp(Math.floor((up * 0.1) / 55), 0, 3);
        const sf = up > 1200 ? clamp(Math.floor((up * 0.06) / 95), 0, 2) : 0;
        const ftr = clamp(Math.floor((up * 0.16) / 230), 0, 4);
        const bmb = up > 3000 ? clamp(Math.floor((up * 0.08) / 330), 0, 2) : 0;
        const trn = up > 1500 ? clamp(Math.floor((up * 0.05) / 100), 0, 2) : 0;
        const rcn = up > 900 ? clamp(Math.floor((up * 0.04) / 75), 0, 2) : 0;
        let frg = 0, dst = 0, sub = 0, supv = 0;
        if (port) {
          frg = clamp(Math.floor((up * 0.1) / 170), 0, 2);
          dst = up > 2500 ? clamp(Math.floor((up * 0.08) / 260), 0, 2) : 0;
          sub = up > 2500 ? clamp(Math.floor((up * 0.06) / 190), 0, 1) : 0;
          supv = up > 1500 ? 1 : 0;
        }
        let total = inf + arm + art + sup + sf + ftr + bmb + trn + rcn + frg + dst + sub + supv;
        // keep generic forces capped so armies stay meaningful
        if (total > 16) {
          const scale = 16 / total;
          counts.infantry = Math.max(1, Math.floor(inf * scale));
          if (arm) counts.armoured = Math.floor(arm * scale);
          if (art) counts.artillery = Math.floor(art * scale);
          if (sup) counts.support = Math.floor(sup * scale);
          if (ftr) counts.fighter = Math.floor(ftr * scale);
          if (frg) counts.frigate = Math.floor(frg * scale);
          total = Object.values(counts).reduce((s, n) => s + (n ?? 0), 0);
        } else {
          if (inf) counts.infantry = inf;
          if (arm) counts.armoured = arm;
          if (art) counts.artillery = art;
          if (sup) counts.support = sup;
          if (sf) counts.special_forces = sf;
          if (ftr) counts.fighter = ftr;
          if (bmb) counts.bomber = bmb;
          if (trn) counts.transport = trn;
          if (rcn) counts.recon = rcn;
          if (frg) counts.frigate = frg;
          if (dst) counts.destroyer = dst;
          if (sub) counts.submarine = sub;
          if (supv) counts.support_vessel = supv;
        }
        if (total === 0 && milSpend > 2 && c.gdp > 80) counts.infantry = 1;
      }
    }

    const port = homePort(state, c.id);
    const capital = c.capitalProvinceId && state.provinces[c.capitalProvinceId]?.ownerId === c.id ? c.capitalProvinceId : provIds[0];
    const second = provIds.length > 1 ? provIds.find((p) => p !== capital) ?? capital : capital;
    const third = provIds.length > 2 ? provIds[provIds.length - 1] : second;
    const landLocations = [capital, second, third];
    let unitIndexByCountry = 0;
    let armyGeneralIdx = 0;
    for (const ut of Object.keys(counts) as UnitType[]) {
      const n = counts[ut] ?? 0;
      if (n <= 0) continue;
      const def = UNIT_TYPES[ut];
      for (let i = 0; i < n; i++) {
        unitSeq += 1;
        const id = `u-${sc.id}-${unitIndexByCountry + 1}`;
        let location = def.branch === 'navy' ? port?.id ?? capital : landLocations[unitIndexByCountry % Math.min(3, landLocations.length)];
        if (!state.provinces[location] || state.provinces[location].ownerId !== c.id) location = capital;
        const generalId =
          def.branch === 'army' && c.generals.length > 0 ? c.generals[armyGeneralIdx++ % c.generals.length].id : null;
        const equip = clamp(0.42 + 0.38 * dev + (override ? 0.08 : 0) + (noise('ueq', id) - 0.5) * 0.1, 0.25, 0.98);
        const unit: Unit = {
          id,
          name: `${sc.id} ${BUILDING_ADJ[ut] ?? def.short} ${i + 1}`,
          countryId: sc.id,
          type: ut,
          branch: def.branch,
          maxPersonnel: def.personnel,
          personnel: def.personnel,
          equipment: roundTo(equip, 2),
          strength: 100,
          morale: roundTo(clamp(68 + dev * 14 + noise('umor', id) * 8, 50, 96), 0),
          readiness: roundTo(clamp(62 + dev * 16 + noise('urd', id) * 10, 45, 95), 0),
          experience: roundTo(clamp(12 + dev * 16 + (override ? 10 : 0) + noise('uexp', id) * 10, 5, 70), 0),
          locationId: location,
          path: [],
          moveProgress: 0,
          moveDays: 0,
          battleId: null,
          generalId,
          status: 'active',
          createdDay: 0,
        };
        state.units[id] = unit;
        unitIndexByCountry += 1;
      }
    }
    void q;
  }

  refreshMilitaryStrength(state);

  // ---- Backfilled 12-month estimated history for the player ----
  const pc = state.countries[playerId];
  if (pc) {
    const g = Math.max(-0.05, pc.gdpGrowth / 100);
    const popG = (pc.birthRate - pc.deathRate + pc.netMigration) / 1000;
    const points: HistoryPoint[] = [];
    for (let m = 12; m >= 0; m--) {
      const day = m === 0 ? 0 : -m * 30;
      const dd = dateFromDay(day);
      const gdp = pc.gdp / Math.pow(1 + g, m / 12);
      const pop = pc.population / Math.pow(1 + popG, m / 12);
      const debt = pc.debt * (1 - m * 0.004);
      points.push({
        day,
        date: dd.dateStr,
        gdp: Math.round(gdp * 10) / 10,
        growth: roundTo(pc.gdpGrowth + (noise('hg', m) - 0.5) * 0.8, 2),
        inflation: roundTo(pc.inflation + (noise('hi', m) - 0.5) * 0.5, 2),
        debt: Math.max(0, Math.round(debt * 10) / 10),
        debtRatio: gdp > 0 ? (Math.max(0, debt) / gdp) * 100 : 0,
        balance: roundTo(pc.balance * (0.9 + noise('hb', m) * 0.2), 1),
        revenue: roundTo(pc.revenue * (0.94 + noise('hr', m) * 0.1), 1),
        expenditure: roundTo(pc.expenditure * (0.94 + noise('he', m) * 0.1), 1),
        unemployment: roundTo(pc.unemployment + (noise('hu', m) - 0.5) * 0.6, 2),
        approval: roundTo(clamp(pc.approval + (noise('ha', m) - 0.5) * 6, 5, 95), 1),
        stability: roundTo(clamp(pc.stability + (noise('hs', m) - 0.5) * 5, 5, 98), 1),
        treasury: Math.max(0, roundTo(pc.treasury * (0.8 + 0.2 * (1 - m / 12)), 1)),
        population: Math.round(pop),
        militarySpend: roundTo((pc.spending.military / 100) * gdp, 1),
        totalSpend: roundTo(pc.expenditure * (0.94 + noise('he2', m) * 0.1), 1),
      });
    }
    state.history = points;
  }

  return state;
}

function tierOfCountry(c: Country): number {
  if (c.gdp <= 0) return 2.5;
  const pc = c.population > 0 ? (c.gdp * 1e6) / c.population : 0;
  const dev = devIndex(pc);
  return clamp(1 + dev * 4, 1, 5);
}

function techBonusFor(c: Country): Record<string, number> {
  return getTechBonusesLocal(c);
}

import { getTechBonuses } from './core';

function getTechBonusesLocal(c: Country): Record<string, number> {
  return getTechBonuses(c);
}

function blankResourcesBase(): Record<ResourceId, number> {
  const out = {} as Record<ResourceId, number>;
  for (const id of RESOURCE_IDS) out[id] = 0;
  return out;
}

function resourceConsumptionInitial(c: Country, res: ResourceId, living: number): number {
  const def = RESOURCE_BY_ID[res];
  const livingF = res === 'electricity' ? 0.72 + 0.4 * clamp(living, 0, 1) : 1;
  return Math.max(0, c.gdp) * def.consRate * livingF;
}

function estimateResourceRevenue(c: Country): number {
  let total = 0;
  for (const rdef of RESOURCE_DEFS) {
    const rs = c.resources[rdef.id];
    const royalty = rdef.id === 'electricity' ? 0.22 : 0.3;
    total += rs.production * rdef.basePrice * royalty;
  }
  return total;
}

export type { ResourceMonthResult };
export type { BuildingType };
