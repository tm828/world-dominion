import type {
  Branch,
  BuildingType,
  Difficulty,
  EventCategory,
  GovtType,
  Personality,
  ResourceId,
  ScenarioId,
  Terrain,
  UnitType,
} from '../types';

export const GAME_VERSION = 1;
export const START_YEAR = 2026;
export const START_MONTH = 1;
export const START_DAY_OF_MONTH = 1;

// ---------------------------------------------------------------------------
// Resources
// ---------------------------------------------------------------------------

export interface ResourceDef {
  id: ResourceId;
  name: string;
  unit: string;
  basePrice: number; // $M per unit
  consRate: number; // annual consumption units per $M of GDP
  stockTarget: number; // default stockpile target in months of consumption
  color: string;
  description: string;
}

export const RESOURCE_DEFS: ResourceDef[] = [
  { id: 'oil', name: 'Oil', unit: 'Mbbl', basePrice: 70, consRate: 0.00011, stockTarget: 3, color: '#c9863a', description: 'Transport and petrochemical feedstock. Fuels military mobility.' },
  { id: 'gas', name: 'Natural Gas', unit: 'bcm-eq', basePrice: 35, consRate: 0.00007, stockTarget: 3, color: '#5aa9c9', description: 'Power generation and heating. Critical for electricity output.' },
  { id: 'coal', name: 'Coal', unit: 'Mt-eq', basePrice: 12, consRate: 0.00006, stockTarget: 2, color: '#6f7680', description: 'Heavy industry and baseload power.' },
  { id: 'iron', name: 'Iron', unit: 'Mt-eq', basePrice: 10, consRate: 0.00016, stockTarget: 2, color: '#9a7b6b', description: 'Steel input for factories and construction.' },
  { id: 'copper', name: 'Copper', unit: 'kt-eq', basePrice: 85, consRate: 0.000035, stockTarget: 2, color: '#c97b4a', description: 'Electrification, electronics and grid construction.' },
  { id: 'uranium', name: 'Uranium', unit: 't-eq', basePrice: 60, consRate: 0.000004, stockTarget: 4, color: '#8fd15a', description: 'Nuclear fuel for advanced power plants.' },
  { id: 'food', name: 'Food', unit: 'Mt', basePrice: 300, consRate: 0.000025, stockTarget: 2, color: '#d9b64a', description: 'Feeds the population. Shortages cause unrest.' },
  { id: 'timber', name: 'Timber', unit: 'Mm3-eq', basePrice: 5, consRate: 0.00003, stockTarget: 2, color: '#6f9a5a', description: 'Construction material and paper.' },
  { id: 'rareEarth', name: 'Rare Earths', unit: 'kt-eq', basePrice: 150, consRate: 0.000006, stockTarget: 4, color: '#b07ad1', description: 'High-tech and defence electronics.' },
  { id: 'electricity', name: 'Electricity', unit: 'TWh-eq', basePrice: 9, consRate: 0.00022, stockTarget: 0.5, color: '#7ad1d9', description: 'Powers industry, cities and military bases.' },
];

export const RESOURCE_IDS: ResourceId[] = RESOURCE_DEFS.map((r) => r.id);
export const RESOURCE_BY_ID: Record<ResourceId, ResourceDef> = Object.fromEntries(
  RESOURCE_DEFS.map((r) => [r.id, r]),
) as Record<ResourceId, ResourceDef>;

// ---------------------------------------------------------------------------
// Terrain
// ---------------------------------------------------------------------------

export interface TerrainDef {
  id: Terrain;
  name: string;
  moveCost: number;
  defenseBonus: number; // multiplier on defender power
  attackPenalty: number; // multiplier on attacker power
  color: string;
  description: string;
}

export const TERRAIN_DEFS: Record<Terrain, TerrainDef> = {
  plains: { id: 'plains', name: 'Plains', moveCost: 1.0, defenseBonus: 1.0, attackPenalty: 1.0, color: '#6f8f5a', description: 'Open farmland and steppe. Fast movement, little cover.' },
  hills: { id: 'hills', name: 'Hills', moveCost: 1.35, defenseBonus: 1.15, attackPenalty: 0.93, color: '#8a7a4f', description: 'Rolling high ground. Favours defenders.' },
  mountains: { id: 'mountains', name: 'Mountains', moveCost: 1.9, defenseBonus: 1.38, attackPenalty: 0.8, color: '#8b8f99', description: 'Rugged terrain. Slow movement, strong defensive bonus.' },
  forest: { id: 'forest', name: 'Forest', moveCost: 1.35, defenseBonus: 1.12, attackPenalty: 0.9, color: '#3f6b4a', description: 'Dense woodland. Slows manoeuvre and concealment.' },
  jungle: { id: 'jungle', name: 'Jungle', moveCost: 1.65, defenseBonus: 1.2, attackPenalty: 0.82, color: '#2f6b3f', description: 'Tropical rainforest. Attrition and slow movement.' },
  desert: { id: 'desert', name: 'Desert', moveCost: 1.3, defenseBonus: 1.0, attackPenalty: 0.95, color: '#b39a63', description: 'Arid terrain. Supply is harder to sustain.' },
  tundra: { id: 'tundra', name: 'Tundra', moveCost: 1.5, defenseBonus: 1.08, attackPenalty: 0.9, color: '#7e94a3', description: 'Frozen north. Harsh logistics.' },
  urban: { id: 'urban', name: 'Urban', moveCost: 1.25, defenseBonus: 1.3, attackPenalty: 0.85, color: '#9a8f86', description: 'Dense cities. Strong defensive cover, high value.' },
};

export const TERRAIN_KINDS: Terrain[] = Object.keys(TERRAIN_DEFS) as Terrain[];

// ---------------------------------------------------------------------------
// Military units
// ---------------------------------------------------------------------------

export interface UnitTypeDef {
  id: UnitType;
  name: string;
  short: string;
  branch: Branch;
  personnel: number;
  cost: number; // $M procurement
  upkeep: number; // $M / year
  attack: number;
  defense: number;
  speed: number; // higher = faster
  trainingDays: number;
  terrainIgnore?: boolean;
  seaOnly?: boolean;
  description: string;
}

export const UNIT_TYPES: Record<UnitType, UnitTypeDef> = {
  infantry: { id: 'infantry', name: 'Infantry Division', short: 'INF', branch: 'army', personnel: 12000, cost: 300, upkeep: 70, attack: 12, defense: 16, speed: 0.5, trainingDays: 24, description: 'Backbone of any army. Cheap, resilient, holds ground.' },
  mechanised: { id: 'mechanised', name: 'Mechanised Infantry', short: 'MECH', branch: 'army', personnel: 14000, cost: 750, upkeep: 150, attack: 22, defense: 22, speed: 0.7, trainingDays: 30, description: 'Motorised infantry with armoured carriers.' },
  armoured: { id: 'armoured', name: 'Armoured Division', short: 'ARM', branch: 'army', personnel: 10000, cost: 1350, upkeep: 260, attack: 36, defense: 24, speed: 0.95, trainingDays: 38, description: 'Main battle tanks. Decisive in open terrain, fast.' },
  artillery: { id: 'artillery', name: 'Artillery Brigade', short: 'ART', branch: 'army', personnel: 7000, cost: 550, upkeep: 110, attack: 28, defense: 12, speed: 0.45, trainingDays: 24, description: 'Long-range fire support. Strong attacker, fragile defender.' },
  special_forces: { id: 'special_forces', name: 'Special Forces', short: 'SF', branch: 'army', personnel: 4000, cost: 420, upkeep: 95, attack: 26, defense: 14, speed: 0.65, trainingDays: 45, terrainIgnore: true, description: 'Elite light troops. Terrain penalties reduced.' },
  support: { id: 'support', name: 'Support Command', short: 'SUP', branch: 'army', personnel: 6000, cost: 250, upkeep: 55, attack: 6, defense: 10, speed: 0.55, trainingDays: 16, description: 'Logistics and engineers. Improves supply for the stack.' },
  fighter: { id: 'fighter', name: 'Fighter Wing', short: 'FTR', branch: 'air', personnel: 2500, cost: 1300, upkeep: 230, attack: 42, defense: 14, speed: 2.6, trainingDays: 36, terrainIgnore: true, description: 'Air superiority. Adds striking power to any battle in range.' },
  bomber: { id: 'bomber', name: 'Bomber Wing', short: 'BMB', branch: 'air', personnel: 2200, cost: 1700, upkeep: 330, attack: 58, defense: 8, speed: 1.8, trainingDays: 42, terrainIgnore: true, description: 'Strategic strike. Devastating attacker, vulnerable on the ground.' },
  transport: { id: 'transport', name: 'Transport Wing', short: 'TRN', branch: 'air', personnel: 1500, cost: 600, upkeep: 100, attack: 4, defense: 4, speed: 2.2, trainingDays: 24, terrainIgnore: true, description: 'Air mobility and logistics.' },
  recon: { id: 'recon', name: 'Reconnaissance Wing', short: 'RCN', branch: 'air', personnel: 900, cost: 450, upkeep: 75, attack: 10, defense: 8, speed: 2.8, trainingDays: 28, terrainIgnore: true, description: 'Eyes in the sky. Cheap, fast, boosts initiative.' },
  frigate: { id: 'frigate', name: 'Frigate Squadron', short: 'FFG', branch: 'navy', personnel: 1400, cost: 950, upkeep: 170, attack: 26, defense: 18, speed: 0.8, trainingDays: 34, seaOnly: true, description: 'Versatile escorts for sea lanes.' },
  destroyer: { id: 'destroyer', name: 'Destroyer Squadron', short: 'DDG', branch: 'navy', personnel: 2200, cost: 1500, upkeep: 260, attack: 42, defense: 26, speed: 0.85, trainingDays: 40, seaOnly: true, description: 'Missile-armed surface combatants.' },
  submarine: { id: 'submarine', name: 'Submarine Flotilla', short: 'SSK', branch: 'navy', personnel: 900, cost: 1300, upkeep: 190, attack: 46, defense: 14, speed: 0.7, trainingDays: 42, seaOnly: true, description: 'Silent hunters. Deadly attacker, weak in defence.' },
  carrier: { id: 'carrier', name: 'Aircraft Carrier Group', short: 'CVN', branch: 'navy', personnel: 4500, cost: 4500, upkeep: 780, attack: 68, defense: 22, speed: 0.65, trainingDays: 60, seaOnly: true, description: 'Power projection flagship. Costs a fortune to operate.' },
  support_vessel: { id: 'support_vessel', name: 'Support Vessel Group', short: 'AOR', branch: 'navy', personnel: 1000, cost: 480, upkeep: 85, attack: 6, defense: 8, speed: 0.6, trainingDays: 22, seaOnly: true, description: 'Replenishment and amphibious lift.' },
};

export const UNIT_TYPE_LIST: UnitTypeDef[] = Object.values(UNIT_TYPES);
export const UNIT_TYPES_BY_BRANCH: Record<Branch, UnitTypeDef[]> = {
  army: UNIT_TYPE_LIST.filter((u) => u.branch === 'army'),
  air: UNIT_TYPE_LIST.filter((u) => u.branch === 'air'),
  navy: UNIT_TYPE_LIST.filter((u) => u.branch === 'navy'),
};

export const MILITARY_RANKS = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th', '10th', '11th', '12th'];

// ---------------------------------------------------------------------------
// Buildings
// ---------------------------------------------------------------------------

export interface BuildingDef {
  id: BuildingType;
  name: string;
  cost: number; // $M
  work: number; // base construction days at capacity 1
  max: number; // max per province
  needs: Partial<Record<ResourceId, number>>;
  effect: string;
  category: 'industry' | 'energy' | 'extraction' | 'infrastructure' | 'research' | 'society';
}

export const BUILDING_DEFS: Record<BuildingType, BuildingDef> = {
  civilianFactory: { id: 'civilianFactory', name: 'Civilian Factory', cost: 450, work: 110, max: 6, needs: { iron: 6, copper: 3 }, effect: '+0.28 construction capacity, +2% province output', category: 'industry' },
  militaryFactory: { id: 'militaryFactory', name: 'Military Factory', cost: 650, work: 140, max: 6, needs: { iron: 8, copper: 4 }, effect: 'Cuts unit training time and procurement cost', category: 'industry' },
  powerPlant: { id: 'powerPlant', name: 'Power Plant', cost: 900, work: 170, max: 4, needs: { copper: 7, iron: 4 }, effect: '+22% electricity output in province', category: 'energy' },
  refinery: { id: 'refinery', name: 'Oil Refinery', cost: 1100, work: 190, max: 3, needs: { iron: 8, copper: 3 }, effect: '+18% oil & gas output in province', category: 'energy' },
  mine: { id: 'mine', name: 'Mine', cost: 320, work: 85, max: 6, needs: { iron: 2 }, effect: '+20% mineral & coal output in province', category: 'extraction' },
  farm: { id: 'farm', name: 'Agricultural Complex', cost: 180, work: 65, max: 6, needs: { timber: 1 }, effect: '+20% food output in province', category: 'extraction' },
  port: { id: 'port', name: 'Naval Port', cost: 520, work: 130, max: 2, needs: { iron: 4 }, effect: '+5% trade efficiency, naval base', category: 'infrastructure' },
  airport: { id: 'airport', name: 'Air Base', cost: 480, work: 120, max: 2, needs: { copper: 2 }, effect: '+air unit readiness, +2% province output', category: 'infrastructure' },
  railway: { id: 'railway', name: 'Railway', cost: 380, work: 100, max: 3, needs: { iron: 4, timber: 2 }, effect: '+6 infrastructure, +3% province output', category: 'infrastructure' },
  road: { id: 'road', name: 'Highway', cost: 160, work: 55, max: 4, needs: { timber: 1 }, effect: '+4 infrastructure', category: 'infrastructure' },
  researchCentre: { id: 'researchCentre', name: 'Research Centre', cost: 700, work: 150, max: 2, needs: { copper: 2 }, effect: '+2.2 research points per month', category: 'research' },
  university: { id: 'university', name: 'University', cost: 560, work: 140, max: 3, needs: {}, effect: '+1.4 research points, +0.25% education', category: 'research' },
  hospital: { id: 'hospital', name: 'Hospital', cost: 420, work: 110, max: 4, needs: {}, effect: '+0.3% health, +0.15 approval per month', category: 'society' },
};

export const BUILDING_LIST: BuildingDef[] = Object.values(BUILDING_DEFS);

// ---------------------------------------------------------------------------
// Research
// ---------------------------------------------------------------------------

export type TechCategory = 'industrial' | 'agricultural' | 'energy' | 'medical' | 'military' | 'naval' | 'aviation' | 'electronics' | 'computing' | 'communications';

export interface TechCategoryDef {
  id: TechCategory;
  name: string;
  color: string;
}

export const TECH_CATEGORIES: TechCategoryDef[] = [
  { id: 'industrial', name: 'Industrial', color: '#d9a441' },
  { id: 'agricultural', name: 'Agricultural', color: '#8fbf5a' },
  { id: 'energy', name: 'Energy', color: '#5ab6d9' },
  { id: 'medical', name: 'Medical', color: '#e07a8a' },
  { id: 'military', name: 'Military', color: '#d96a4a' },
  { id: 'naval', name: 'Naval', color: '#4a8fd9' },
  { id: 'aviation', name: 'Aviation', color: '#9a8fe0' },
  { id: 'electronics', name: 'Electronics', color: '#5ad9c0' },
  { id: 'computing', name: 'Computing', color: '#c0c8d9' },
  { id: 'communications', name: 'Communications', color: '#d9c05a' },
];

export type TechEffectKey =
  | 'productivity'
  | 'construction'
  | 'foodOutput'
  | 'energyEfficiency'
  | 'health'
  | 'growth'
  | 'armyAttack'
  | 'armyDefense'
  | 'navalPower'
  | 'airPower'
  | 'research'
  | 'stability'
  | 'tradeEfficiency'
  | 'resourceEfficiency';

export interface TechDef {
  id: string;
  name: string;
  category: TechCategory;
  tier: 1 | 2 | 3;
  prereq: string | null;
  cost: number; // research points
  moneyCost: number; // base $M, scaled by economy size
  effects: Partial<Record<TechEffectKey, number>>;
  description: string;
}

function tech(
  category: TechCategory,
  tier: 1 | 2 | 3,
  id: string,
  name: string,
  effects: Partial<Record<TechEffectKey, number>>,
  description: string,
): TechDef {
  return {
    id,
    name,
    category,
    tier,
    prereq: tier === 1 ? null : `${category}${tier - 1}`,
    cost: [0, 45, 100, 175][tier],
    moneyCost: [0, 160, 380, 700][tier],
    effects,
    description,
  };
}

export const TECHS: TechDef[] = [
  tech('industrial', 1, 'industrial1', 'Assembly Line Modernisation', { productivity: 0.05, construction: 0.06 }, 'Standardised production lifts industrial output and construction speed.'),
  tech('industrial', 2, 'industrial2', 'Automated Manufacturing', { productivity: 0.07, construction: 0.08 }, 'Robotics and CNC machining raise productivity across factories.'),
  tech('industrial', 3, 'industrial3', 'Advanced Robotics', { productivity: 0.1, construction: 0.1 }, 'Lights-out factories and additive manufacturing.'),
  tech('agricultural', 1, 'agricultural1', 'Crop Science', { foodOutput: 0.12 }, 'Improved seeds and fertiliser raise food output.'),
  tech('agricultural', 2, 'agricultural2', 'Precision Agriculture', { foodOutput: 0.16, productivity: 0.02 }, 'Sensor-guided irrigation and machinery.'),
  tech('agricultural', 3, 'agricultural3', 'Agri-Tech & Aquaculture', { foodOutput: 0.18, growth: 0.15 }, 'Vertical farms and aquaculture boost food security.'),
  tech('energy', 1, 'energy1', 'Grid Modernisation', { energyEfficiency: 0.1, productivity: 0.02 }, 'Smart grids cut transmission losses.'),
  tech('energy', 2, 'energy2', 'Combined-Cycle Gas', { energyEfficiency: 0.12, resourceEfficiency: 0.05 }, 'High-efficiency turbines reduce fuel needs.'),
  tech('energy', 3, 'energy3', 'Next-Gen Nuclear & Renewables', { energyEfficiency: 0.16, productivity: 0.03 }, 'Advanced reactors and storage transform power supply.'),
  tech('medical', 1, 'medical1', 'Public Health Systems', { health: 0.1, growth: 0.1 }, 'Universal clinics and vaccination programmes.'),
  tech('medical', 2, 'medical2', 'Modern Pharmaceuticals', { health: 0.12, growth: 0.08 }, 'Domestic drug production and better treatments.'),
  tech('medical', 3, 'medical3', 'Genomic Medicine', { health: 0.15, productivity: 0.03 }, 'Targeted therapies extend healthy working lives.'),
  tech('military', 1, 'military1', 'Modern Infantry Doctrine', { armyAttack: 0.08, armyDefense: 0.08 }, 'Small-unit tactics and professional NCO corps.'),
  tech('military', 2, 'military2', 'Combined Arms', { armyAttack: 0.1, armyDefense: 0.08, airPower: 0.05 }, 'Tanks, infantry, artillery and air power fight as one.'),
  tech('military', 3, 'military3', 'Network-Centric Warfare', { armyAttack: 0.12, armyDefense: 0.1, airPower: 0.08 }, 'Battlefield data links shorten the kill chain.'),
  tech('naval', 1, 'naval1', 'Blue-Water Fleet', { navalPower: 0.1 }, 'Replenishment at sea and long-range patrols.'),
  tech('naval', 2, 'naval2', 'Missile Destroyers', { navalPower: 0.12, armyDefense: 0.03 }, 'Vertical launch systems and area air defence.'),
  tech('naval', 3, 'naval3', 'Carrier Strike Groups', { navalPower: 0.15, airPower: 0.05 }, 'Integrated carrier aviation and escorts.'),
  tech('aviation', 1, 'aviation1', 'Jet Propulsion', { airPower: 0.1 }, 'Turbojet and turbofan engines.'),
  tech('aviation', 2, 'aviation2', 'Multi-Role Fighters', { airPower: 0.12, armyAttack: 0.04 }, 'Swing-role combat aircraft.'),
  tech('aviation', 3, 'aviation3', 'Stealth & Drones', { airPower: 0.15, armyAttack: 0.06 }, 'Low-observable aircraft and armed UAVs.'),
  tech('electronics', 1, 'electronics1', 'Semiconductor Fabrication', { research: 0.08, productivity: 0.03 }, 'Domestic chip foundries.'),
  tech('electronics', 2, 'electronics2', 'Radar & Sensors', { airPower: 0.06, navalPower: 0.06, armyDefense: 0.05 }, 'AESA radars and modern sensor suites.'),
  tech('electronics', 3, 'electronics3', 'Photonics & Advanced Chips', { research: 0.12, productivity: 0.05 }, 'Compound semiconductors and optical computing.'),
  tech('computing', 1, 'computing1', 'Mainframe Computing', { research: 0.08, construction: 0.04 }, 'Centralised computing for state and industry.'),
  tech('computing', 2, 'computing2', 'Cloud & Data Centres', { research: 0.1, productivity: 0.04 }, 'Elastic compute for every sector.'),
  tech('computing', 3, 'computing3', 'Artificial Intelligence', { research: 0.15, productivity: 0.06, armyAttack: 0.04 }, 'Machine learning accelerates research and planning.'),
  tech('communications', 1, 'communications1', 'Fibre Networks', { tradeEfficiency: 0.08, stability: 0.02, growth: 0.08 }, 'Broadband links connect producers and consumers.'),
  tech('communications', 2, 'communications2', '5G & Satellites', { tradeEfficiency: 0.1, research: 0.05, growth: 0.1 }, 'Low-latency mobile networks and orbital relays.'),
  tech('communications', 3, 'communications3', 'Global Information Grid', { tradeEfficiency: 0.12, stability: 0.04, research: 0.06 }, 'Resilient global connectivity.'),
];

export const TECH_BY_ID: Record<string, TechDef> = Object.fromEntries(TECHS.map((t) => [t.id, t]));
export const TECH_EFFECT_KEYS: TechEffectKey[] = [
  'productivity', 'construction', 'foodOutput', 'energyEfficiency', 'health', 'growth',
  'armyAttack', 'armyDefense', 'navalPower', 'airPower', 'research', 'stability', 'tradeEfficiency', 'resourceEfficiency',
];

// ---------------------------------------------------------------------------
// Government, personalities, policies
// ---------------------------------------------------------------------------

export interface GovtDef {
  id: GovtType;
  name: string;
  leaderTitle: string;
  electionYears: number; // 0 = no elections
  baseLiberties: number;
  stabilityMod: number;
  growthMod: number;
  taxEfficiency: number; // multiplier adjustment
  description: string;
  democratic: boolean;
}

export const GOVT_DEFS: Record<GovtType, GovtDef> = {
  democracy: { id: 'democracy', name: 'Democracy', leaderTitle: 'President', electionYears: 4, baseLiberties: 80, stabilityMod: 0, growthMod: 0, taxEfficiency: 1.0, description: 'Competitive multi-party democracy.', democratic: true },
  presidential_republic: { id: 'presidential_republic', name: 'Presidential Republic', leaderTitle: 'President', electionYears: 4, baseLiberties: 70, stabilityMod: 0, growthMod: 0, taxEfficiency: 1.0, description: 'Elected president heads the executive.', democratic: true },
  parliamentary_republic: { id: 'parliamentary_republic', name: 'Parliamentary Republic', leaderTitle: 'Prime Minister', electionYears: 4, baseLiberties: 76, stabilityMod: 2, growthMod: 0, taxEfficiency: 1.0, description: 'Government rests on parliamentary confidence.', democratic: true },
  constitutional_monarchy: { id: 'constitutional_monarchy', name: 'Constitutional Monarchy', leaderTitle: 'Prime Minister', electionYears: 4, baseLiberties: 72, stabilityMod: 4, growthMod: 0, taxEfficiency: 1.0, description: 'Elected government under a ceremonial monarch.', democratic: true },
  absolute_monarchy: { id: 'absolute_monarchy', name: 'Absolute Monarchy', leaderTitle: 'Monarch', electionYears: 0, baseLiberties: 22, stabilityMod: 6, growthMod: -0.2, taxEfficiency: 0.95, description: 'Sovereign rules directly without elections.', democratic: false },
  one_party_state: { id: 'one_party_state', name: 'One-Party State', leaderTitle: 'General Secretary', electionYears: 0, baseLiberties: 16, stabilityMod: 4, growthMod: -0.1, taxEfficiency: 1.05, description: 'A single party monopolises political power.', democratic: false },
  military_government: { id: 'military_government', name: 'Military Government', leaderTitle: 'Chairman of the Junta', electionYears: 0, baseLiberties: 10, stabilityMod: -4, growthMod: -0.5, taxEfficiency: 0.95, description: 'Armed forces rule by decree.', democratic: false },
  technocracy: { id: 'technocracy', name: 'Technocracy', leaderTitle: 'Chief Administrator', electionYears: 0, baseLiberties: 42, stabilityMod: 0, growthMod: 0.4, taxEfficiency: 1.0, description: 'Governance by appointed technical experts.', democratic: false },
};

export const GOVT_TYPES = Object.keys(GOVT_DEFS) as GovtType[];

export interface PersonalityDef {
  id: Personality;
  name: string;
  description: string;
  aggression: number; // 0..1
  diplomacy: number; // 0..1
  economyFocus: number; // 0..1
  militaryFocus: number; // 0..1
  expansion: number; // 0..1
  isolation: number; // 0..1
}

export const PERSONALITIES: Record<Personality, PersonalityDef> = {
  expansionist: { id: 'expansionist', name: 'Expansionist', description: 'Seeks territory and regional dominance.', aggression: 0.85, diplomacy: 0.25, economyFocus: 0.4, militaryFocus: 0.8, expansion: 0.95, isolation: 0.05 },
  defensive: { id: 'defensive', name: 'Defensive', description: 'Prioritises security of the homeland.', aggression: 0.15, diplomacy: 0.5, economyFocus: 0.5, militaryFocus: 0.75, expansion: 0.05, isolation: 0.3 },
  diplomatic: { id: 'diplomatic', name: 'Diplomatic', description: 'Builds alliances and trades rather than fights.', aggression: 0.1, diplomacy: 0.95, economyFocus: 0.6, militaryFocus: 0.35, expansion: 0.05, isolation: 0.05 },
  economic: { id: 'economic', name: 'Economic', description: 'Focused on growth, trade and industry.', aggression: 0.2, diplomacy: 0.6, economyFocus: 0.95, militaryFocus: 0.3, expansion: 0.15, isolation: 0.1 },
  isolationist: { id: 'isolationist', name: 'Isolationist', description: 'Avoids foreign entanglements.', aggression: 0.15, diplomacy: 0.15, economyFocus: 0.45, militaryFocus: 0.5, expansion: 0.05, isolation: 0.95 },
  militaristic: { id: 'militaristic', name: 'Militaristic', description: 'Large armed forces and willingness to use them.', aggression: 0.7, diplomacy: 0.25, economyFocus: 0.3, militaryFocus: 0.95, expansion: 0.55, isolation: 0.2 },
  opportunistic: { id: 'opportunistic', name: 'Opportunistic', description: 'Strikes when rivals are weak.', aggression: 0.55, diplomacy: 0.45, economyFocus: 0.55, militaryFocus: 0.55, expansion: 0.6, isolation: 0.1 },
};

export const PERSONALITY_IDS = Object.keys(PERSONALITIES) as Personality[];

export type PolicyKey = 'immigration' | 'trade' | 'welfare' | 'environment' | 'business' | 'conscription' | 'justice';

export interface PolicyDef {
  key: PolicyKey;
  name: string;
  lowLabel: string;
  highLabel: string;
  description: string;
}

export const POLICY_DEFS: PolicyDef[] = [
  { key: 'immigration', name: 'Immigration', lowLabel: 'Closed borders', highLabel: 'Open borders', description: 'Open immigration raises labour supply and innovation; closed borders reduce social tension and emigration.' },
  { key: 'trade', name: 'Trade Policy', lowLabel: 'Protectionist', highLabel: 'Free trade', description: 'Free trade raises growth and trade efficiency. Protectionism shelters domestic industry at a cost to consumers.' },
  { key: 'welfare', name: 'Welfare Generosity', lowLabel: 'Minimal safety net', highLabel: 'Comprehensive', description: 'Generous welfare reduces unrest and raises approval; it slightly slows growth and costs approval from high earners if taxes rise.' },
  { key: 'environment', name: 'Environmental Rules', lowLabel: 'Deregulated', highLabel: 'Strict', description: 'Strict rules improve health and long-term sustainability but add costs to industry.' },
  { key: 'business', name: 'Business Regulation', lowLabel: 'Heavy regulation', highLabel: 'Free market', description: 'Lighter regulation boosts growth and business confidence; heavy regulation protects workers and raises approval.' },
  { key: 'conscription', name: 'Military Conscription', lowLabel: 'Volunteer force', highLabel: 'Universal service', description: 'Conscription expands the manpower pool and lowers recruitment cost, but is unpopular and weakens the economy.' },
  { key: 'justice', name: 'Criminal Justice', lowLabel: 'Lenient', highLabel: 'Harsh', description: 'Harsh sentencing improves perceived order but erodes civil liberties and can raise unrest among marginalised groups.' },
];

export const POLICY_BY_KEY: Record<PolicyKey, PolicyDef> = Object.fromEntries(POLICY_DEFS.map((p) => [p.key, p])) as Record<PolicyKey, PolicyDef>;

// ---------------------------------------------------------------------------
// Difficulty & scenarios
// ---------------------------------------------------------------------------

export interface DifficultyDef {
  id: Difficulty;
  name: string;
  description: string;
  playerGrowth: number; // added to potential growth (pp)
  playerTaxEfficiency: number; // multiplier
  playerMilitaryCost: number; // multiplier
  aiEconomy: number; // AI economic performance multiplier
  aiAggression: number; // AI war declaration multiplier
  aiResearch: number;
  aiGraceDays: number; // days AI will not declare war on player without provocation
}

export const DIFFICULTIES: Record<Difficulty, DifficultyDef> = {
  easy: { id: 'easy', name: 'Easy', description: 'Forgiving economy, cautious AI, 2-year grace period.', playerGrowth: 0.8, playerTaxEfficiency: 1.08, playerMilitaryCost: 0.88, aiEconomy: 0.94, aiAggression: 0.55, aiResearch: 0.9, aiGraceDays: 730 },
  normal: { id: 'normal', name: 'Normal', description: 'Balanced simulation with plausible AI behaviour.', playerGrowth: 0, playerTaxEfficiency: 1.0, playerMilitaryCost: 1.0, aiEconomy: 1.0, aiAggression: 1.0, aiResearch: 1.0, aiGraceDays: 365 },
  hard: { id: 'hard', name: 'Hard', description: 'Stronger AI economies, assertive neighbours, thinner margins.', playerGrowth: -0.3, playerTaxEfficiency: 0.95, playerMilitaryCost: 1.08, aiEconomy: 1.06, aiAggression: 1.3, aiResearch: 1.08, aiGraceDays: 240 },
  expert: { id: 'expert', name: 'Expert', description: 'Ruthless AI, fast research, little patience for weakness.', playerGrowth: -0.6, playerTaxEfficiency: 0.92, playerMilitaryCost: 1.15, aiEconomy: 1.12, aiAggression: 1.65, aiResearch: 1.18, aiGraceDays: 120 },
};

export const DIFFICULTY_IDS: Difficulty[] = ['easy', 'normal', 'hard', 'expert'];

export interface ScenarioDef {
  id: ScenarioId;
  name: string;
  subtitle: string;
  description: string;
  assumptions: string[];
  aggression: number;
  rivalryShift: number;
  militarySpendMult: number;
  unrestShift: number;
}

export const SCENARIOS: Record<ScenarioId, ScenarioDef> = {
  modern_2026: {
    id: 'modern_2026',
    name: 'Modern World 2026',
    subtitle: 'Balanced start · 1 January 2026',
    description: 'A conventional starting snapshot. Existing alliances, trade blocs and rivalries are modelled as scenario assumptions on top of Natural Earth geography and population/GDP estimates.',
    assumptions: ['Alliances and rivalries reflect a simplified 2026 fictional snapshot.', 'Military forces, budgets, resources and politics are balanced game values, not verified data.', 'No wars are active at start.'],
    aggression: 1.0,
    rivalryShift: 0,
    militarySpendMult: 1.0,
    unrestShift: 0,
  },
  flashpoint_2026: {
    id: 'flashpoint_2026',
    name: 'Flashpoint 2026',
    subtitle: 'High tension · 1 January 2026',
    description: 'An alternate, deliberately tense starting snapshot. Rivalries are sharper, militaries are larger and populations are restive. Clearly fictional scenario conditions.',
    assumptions: ['Rivalry scores are 15 points harsher and AI aggression is 50% higher.', 'Military spending and force sizes are 25% larger.', 'Unrest starts 6 points higher everywhere.'],
    aggression: 1.5,
    rivalryShift: -15,
    militarySpendMult: 1.25,
    unrestShift: 6,
  },
};

export const SCENARIO_IDS: ScenarioId[] = ['modern_2026', 'flashpoint_2026'];

// ---------------------------------------------------------------------------
// Starting diplomatic blocs (scenario assumptions)
// ---------------------------------------------------------------------------

const NATO = ['USA', 'CAN', 'GBR', 'FRA', 'DEU', 'ITA', 'ESP', 'PRT', 'NLD', 'BEL', 'LUX', 'DNK', 'NOR', 'ISL', 'POL', 'CZE', 'SVK', 'HUN', 'ROU', 'BGR', 'GRC', 'TUR', 'EST', 'LVA', 'LTU', 'SVN', 'HRV', 'ALB', 'MNE', 'MKD', 'FIN', 'SWE'];
const CSTO = ['RUS', 'BLR', 'KAZ', 'KGZ', 'TJK'];
const EU = ['FRA', 'DEU', 'ITA', 'ESP', 'PRT', 'NLD', 'BEL', 'LUX', 'DNK', 'IRL', 'POL', 'CZE', 'SVK', 'HUN', 'ROU', 'BGR', 'GRC', 'SVN', 'HRV', 'EST', 'LVA', 'LTU', 'MLT', 'CYP', 'AUT', 'FIN', 'SWE'];
const EEA = ['NOR', 'ISL', 'LIE'];
const ASEAN = ['IDN', 'MYS', 'SGP', 'THA', 'VNM', 'PHL', 'KHM', 'LAO', 'MMR', 'BRN'];
const MERCOSUR = ['ARG', 'BRA', 'PRY', 'URY', 'BOL'];
const LATAM_TRADE = ['CHL', 'COL', 'ECU', 'PER'];
const GCC = ['SAU', 'ARE', 'QAT', 'KWT', 'BHR', 'OMN'];
const ECOWAS = ['NGA', 'GHA', 'SEN', 'CIV', 'MLI', 'NER', 'BFA', 'GIN', 'SLE', 'LBR', 'TGO', 'BEN', 'CPV', 'GMB', 'GNB'];
const EAEU = ['RUS', 'BLR', 'KAZ', 'KGZ', 'TJK', 'ARM'];

export const INITIAL_ALLIANCES: string[][] = [
  NATO,
  CSTO,
  ['CHN', 'PRK'],
  ['RUS', 'ARM'],
  ['USA', 'JPN', 'AUS', 'NZL', 'GBR', 'CAN'], // Five Eyes / bilateral defence network
  ['USA', 'KOR'],
  ['USA', 'PHL'],
  ['CHN', 'PAK'],
];

export const INITIAL_DEFENSE_PACTS: string[][] = [
  ['USA', 'ISR'],
  ['FRA', 'GRC'],
  ['FRA', 'ARE'],
  ['GBR', 'JPN'],
  ['GBR', 'NOR'],
  ['TUR', 'AZE'],
  ['SAU', 'PAK'],
];

export const INITIAL_TRADE_AGREEMENTS: string[][] = [
  EU,
  EEA,
  ['GBR', 'EU'], // handled specially below
  ['USA', 'CAN', 'MEX'],
  ASEAN,
  MERCOSUR,
  LATAM_TRADE,
  GCC,
  ECOWAS,
  EAEU,
  ['CHN', 'IDN', 'MYS', 'THA', 'VNM', 'PHL', 'SGP'],
  ['USA', 'AUS'], ['USA', 'KOR'], ['USA', 'ISR'], ['USA', 'SGP'], ['USA', 'CHL'], ['USA', 'COL'], ['USA', 'PER'],
  ['CHN', 'PAK'], ['CHN', 'RUS'], ['CHN', 'IRN'], ['CHN', 'BRA'], ['CHN', 'SAU'],
  ['IND', 'JPN'], ['IND', 'AUS'], ['IND', 'KOR'], ['IND', 'ARE'],
  ['JPN', 'AUS'], ['JPN', 'EU'], ['JPN', 'KOR'], ['JPN', 'ASEAN'],
  ['KOR', 'EU'], ['KOR', 'CAN'], ['KOR', 'AUS'],
  ['EU', 'CAN'], ['EU', 'MEX'], ['EU', 'UKR'], ['EU', 'TUR'], ['EU', 'JPN'], ['EU', 'KOR'], ['EU', 'CHL'], ['EU', 'MERCOSUR'],
  ['GBR', 'JPN'], ['GBR', 'AUS'], ['GBR', 'KOR'], ['GBR', 'CAN'], ['GBR', 'MEX'], ['GBR', 'SGP'], ['GBR', 'VNM'], ['GBR', 'CHE'], ['GBR', 'NOR'], ['GBR', 'TUR'], ['GBR', 'UKR'], ['GBR', 'AUS'],
  ['TUR', 'AZE'], ['TUR', 'RUS'], ['TUR', 'UKR'],
  ['AUS', 'NZL'], ['AUS', 'ASEAN'],
  ['RUS', 'IND'], ['RUS', 'IRN'], ['RUS', 'VNM'], ['RUS', 'TUR'],
  ['USA', 'TWN'], ['USA', 'IND'], ['USA', 'BRA'], ['USA', 'SAU'], ['USA', 'ARE'],
  ['SAU', 'IND'], ['SAU', 'EGY'], ['SAU', 'JOR'],
  ['ISR', 'IND'], ['ISR', 'ARE'], ['ISR', 'BHR'],
  ['BRA', 'IND'], ['BRA', 'ZAF'], ['BRA', 'ARG'],
  ['ZAF', 'IND'], ['ZAF', 'NGA'], ['NGA', 'IND'],
  ['MEX', 'CHL'], ['MEX', 'PER'], ['CHL', 'PER'], ['COL', 'CHL'], ['COL', 'PER'],
  ['CHN', 'ZAF'], ['CHN', 'NGA'], ['CHN', 'ETH'], ['CHN', 'KEN'], ['CHN', 'EGY'],
];

export const INITIAL_PARTNERSHIPS: [string, string, number][] = [
  ['RUS', 'CHN', 70], ['RUS', 'IND', 65], ['RUS', 'IRN', 60], ['RUS', 'VNM', 55], ['RUS', 'PRK', 55],
  ['CHN', 'IRN', 55], ['CHN', 'SAU', 50], ['CHN', 'BRA', 50], ['CHN', 'ZAF', 50], ['CHN', 'ETH', 50],
  ['USA', 'IND', 55], ['USA', 'SAU', 55], ['USA', 'EGY', 55], ['USA', 'JOR', 60], ['USA', 'COL', 55], ['USA', 'UKR', 65], ['USA', 'TWN', 60], ['USA', 'MAR', 50],
  ['EU', 'UKR', 65], ['GBR', 'UKR', 65], ['POL', 'UKR', 70], ['TUR', 'UKR', 55],
  ['ISR', 'USA', 80], ['ISR', 'EGY', 45], ['ISR', 'JOR', 45], ['ISR', 'IND', 55], ['ISR', 'ARE', 45],
  ['SAU', 'IND', 45], ['JPN', 'IND', 55], ['JPN', 'AUS', 65], ['JPN', 'KOR', 40], ['AUS', 'IND', 55],
  ['BRA', 'IND', 45], ['ZAF', 'IND', 45], ['TUR', 'PAK', 55], ['AZE', 'TUR', 70], ['AZE', 'ISR', 55],
  ['UKR', 'EST', 55], ['UKR', 'LVA', 55], ['UKR', 'LTU', 55],
  ['FRA', 'MAR', 55], ['FRA', 'DZA', 35], ['GBR', 'NOR', 60], ['NOR', 'SWE', 60], ['SWE', 'FIN', 60], ['DNK', 'NOR', 60], ['DNK', 'SWE', 60],
  ['EGY', 'ARE', 55], ['EGY', 'SAU', 60], ['PAK', 'SAU', 60], ['PAK', 'TUR', 55],
  ['NGA', 'GHA', 50], ['KEN', 'ETH', 45], ['RWA', 'UGA', 45],
  ['IDN', 'AUS', 45], ['VNM', 'USA', 45], ['PHL', 'USA', 60], ['THA', 'USA', 50],
];

export const INITIAL_RIVALRIES: [string, string, number][] = [
  ['USA', 'RUS', -70], ['USA', 'CHN', -55], ['USA', 'IRN', -80], ['USA', 'PRK', -85], ['USA', 'CUB', -65], ['USA', 'VEN', -55],
  ['RUS', 'UKR', -92], ['RUS', 'POL', -70], ['RUS', 'GBR', -55], ['RUS', 'DEU', -45], ['RUS', 'FRA', -40], ['RUS', 'TUR', -35], ['RUS', 'JPN', -50], ['RUS', 'AZE', -40], ['RUS', 'GEO', -55], ['RUS', 'MDA', -45], ['RUS', 'EST', -50], ['RUS', 'LVA', -50], ['RUS', 'LTU', -50], ['RUS', 'CZE', -45], ['RUS', 'SWE', -35], ['RUS', 'FIN', -40],
  ['CHN', 'IND', -55], ['CHN', 'JPN', -45], ['CHN', 'TWN', -85], ['CHN', 'PHL', -45], ['CHN', 'AUS', -35], ['CHN', 'KOR', -25], ['CHN', 'VNM', -30], ['CHN', 'LTU', -35],
  ['PRK', 'KOR', -90], ['PRK', 'JPN', -70],
  ['IND', 'PAK', -85], ['IND', 'BGD', -25],
  ['ISR', 'IRN', -90], ['ISR', 'PSE', -65], ['ISR', 'LBN', -60], ['ISR', 'SYR', -55],
  ['IRN', 'SAU', -65], ['IRN', 'ARE', -35], ['IRN', 'PAK', -30], ['IRN', 'EGY', -35], ['IRN', 'JOR', -30],
  ['SAU', 'QAT', -15], ['SAU', 'TUR', -10],
  ['TUR', 'GRC', -40], ['TUR', 'CYP', -45], ['TUR', 'ARM', -50], ['TUR', 'ISR', -35], ['TUR', 'EGY', -25],
  ['UKR', 'BLR', -65], ['UKR', 'HUN', -25],
  ['ARM', 'AZE', -75], ['AZE', 'IRN', -25],
  ['VEN', 'COL', -45], ['VEN', 'GUY', -50],
  ['ETH', 'ERI', -50], ['ETH', 'EGY', -35], ['EGY', 'SDN', -25], ['DZA', 'MAR', -50],
  ['RWA', 'COD', -35], ['COD', 'RWA', -35],
  ['SRB', 'KOS', -70],
  ['GRC', 'ALB', -15], ['CYP', 'TUR', -40],
  ['KOR', 'JPN', -15],
];

// ---------------------------------------------------------------------------
// Data quality / country metadata helpers used by init
// ---------------------------------------------------------------------------

// Scenario government-type assignments for well-known countries. Everything else is
// deterministically inferred from income level and region in init.ts.
export const GOVT_OVERRIDES: Record<string, GovtType> = {
  USA: 'presidential_republic', CAN: 'parliamentary_republic', MEX: 'presidential_republic', BRA: 'presidential_republic', ARG: 'presidential_republic', CHL: 'presidential_republic', COL: 'presidential_republic', PER: 'presidential_republic', URY: 'presidential_republic', PRY: 'presidential_republic', ECU: 'presidential_republic', BOL: 'presidential_republic', VEN: 'presidential_republic', CUB: 'one_party_state', NIC: 'presidential_republic', GTM: 'presidential_republic', HND: 'presidential_republic', SLV: 'presidential_republic', CRI: 'presidential_republic', PAN: 'presidential_republic', DOM: 'presidential_republic', HTI: 'presidential_republic',
  GBR: 'parliamentary_republic', FRA: 'presidential_republic', DEU: 'parliamentary_republic', ITA: 'parliamentary_republic', ESP: 'parliamentary_republic', PRT: 'parliamentary_republic', NLD: 'parliamentary_republic', BEL: 'parliamentary_republic', LUX: 'constitutional_monarchy', DNK: 'constitutional_monarchy', NOR: 'constitutional_monarchy', SWE: 'constitutional_monarchy', FIN: 'parliamentary_republic', ISL: 'parliamentary_republic', IRL: 'parliamentary_republic', AUT: 'parliamentary_republic', CHE: 'democracy', POL: 'parliamentary_republic', CZE: 'parliamentary_republic', SVK: 'parliamentary_republic', HUN: 'parliamentary_republic', ROU: 'presidential_republic', BGR: 'parliamentary_republic', GRC: 'parliamentary_republic', TUR: 'presidential_republic', EST: 'parliamentary_republic', LVA: 'parliamentary_republic', LTU: 'parliamentary_republic', SVN: 'parliamentary_republic', HRV: 'parliamentary_republic', BIH: 'parliamentary_republic', SRB: 'presidential_republic', MNE: 'parliamentary_republic', MKD: 'parliamentary_republic', ALB: 'parliamentary_republic', UKR: 'presidential_republic', BLR: 'presidential_republic', RUS: 'presidential_republic', MDA: 'presidential_republic', GEO: 'parliamentary_republic', ARM: 'parliamentary_republic', AZE: 'presidential_republic', CYP: 'presidential_republic', MLT: 'parliamentary_republic',
  CHN: 'one_party_state', PRK: 'one_party_state', VNM: 'one_party_state', LAO: 'one_party_state',
  JPN: 'parliamentary_republic', KOR: 'presidential_republic', IND: 'parliamentary_republic', PAK: 'parliamentary_republic', BGD: 'parliamentary_republic', LKA: 'presidential_republic', NPL: 'parliamentary_republic', BTN: 'constitutional_monarchy', THA: 'constitutional_monarchy', MYS: 'constitutional_monarchy', IDN: 'presidential_republic', PHL: 'presidential_republic', SGP: 'parliamentary_republic', KHM: 'constitutional_monarchy', MMR: 'military_government', BRN: 'absolute_monarchy', TWN: 'presidential_republic', MNG: 'parliamentary_republic', KAZ: 'presidential_republic', UZB: 'presidential_republic', TKM: 'presidential_republic', KGZ: 'presidential_republic', TJK: 'presidential_republic', AFG: 'technocracy', IRN: 'one_party_state', IRQ: 'parliamentary_republic', SYR: 'technocracy', LBN: 'parliamentary_republic', JOR: 'constitutional_monarchy', ISR: 'parliamentary_republic', PSE: 'presidential_republic', SAU: 'absolute_monarchy', ARE: 'absolute_monarchy', QAT: 'absolute_monarchy', KWT: 'constitutional_monarchy', BHR: 'constitutional_monarchy', OMN: 'absolute_monarchy', YEM: 'presidential_republic',
  EGY: 'presidential_republic', LBY: 'technocracy', TUN: 'presidential_republic', DZA: 'presidential_republic', MAR: 'constitutional_monarchy', SDN: 'military_government', SSD: 'presidential_republic', ETH: 'parliamentary_republic', ERI: 'one_party_state', DJI: 'presidential_republic', SOM: 'presidential_republic', KEN: 'presidential_republic', UGA: 'presidential_republic', TZA: 'presidential_republic', RWA: 'presidential_republic', BDI: 'presidential_republic', COD: 'presidential_republic', COG: 'presidential_republic', GAB: 'presidential_republic', CMR: 'presidential_republic', CAF: 'presidential_republic', TCD: 'military_government', NER: 'military_government', MLI: 'military_government', BFA: 'military_government', GIN: 'military_government', SEN: 'presidential_republic', GMB: 'presidential_republic', GNB: 'presidential_republic', SLE: 'presidential_republic', LBR: 'presidential_republic', CIV: 'presidential_republic', GHA: 'presidential_republic', TGO: 'presidential_republic', BEN: 'presidential_republic', NGA: 'presidential_republic', CPV: 'parliamentary_republic', STP: 'presidential_republic', GNQ: 'presidential_republic', AGO: 'presidential_republic', ZMB: 'presidential_republic', MWI: 'presidential_republic', MOZ: 'presidential_republic', ZWE: 'presidential_republic', BWA: 'parliamentary_republic', NAM: 'presidential_republic', ZAF: 'parliamentary_republic', LSO: 'constitutional_monarchy', SWZ: 'absolute_monarchy', MDG: 'presidential_republic', MUS: 'parliamentary_republic', SYC: 'presidential_republic', COM: 'presidential_republic',
  AUS: 'parliamentary_republic', NZL: 'parliamentary_republic', PNG: 'parliamentary_republic', FJI: 'parliamentary_republic', SLB: 'parliamentary_republic', VUT: 'parliamentary_republic', WSM: 'parliamentary_republic', TON: 'constitutional_monarchy',
};

export const MAJOR_POWERS = ['USA', 'CHN', 'RUS', 'IND', 'GBR', 'FRA', 'DEU', 'JPN', 'SAU', 'BRA', 'KOR', 'AUS', 'CAN', 'ITA', 'TUR', 'IRN', 'ISR', 'IDN', 'MEX', 'ESP'];

// Curated resource endowments. Each entry is an export propensity multiplier:
// production = domestic consumption * multiplier. Values above 1 mean net exporter.
export const RESOURCE_ENDOWMENT: Record<ResourceId, Record<string, number>> = {
  oil: { SAU: 9, RUS: 5.5, IRQ: 8, IRN: 5, ARE: 7, KWT: 10, QAT: 6, OMN: 6, KAZ: 5, NOR: 5, CAN: 3.2, USA: 1.45, MEX: 1.4, BRA: 1.6, COL: 2.2, VEN: 7, NGA: 4.5, DZA: 5.5, LBY: 7, AGO: 6.5, AZE: 6, TKM: 3.5, BRN: 7, SSD: 6, TCD: 3, ECU: 3.5, GUY: 5, ARG: 1.25, GBR: 1.15, IDN: 1.3, MYS: 1.4, VNM: 1.2, THA: 1.05, EGY: 0.85, SYR: 0.8, YEM: 0.7, COG: 3.5, GAB: 5, GNQ: 7, TTO: 4.5, BOL: 1.1, PER: 0.9, CHN: 0.8, IND: 0.7, DEU: 0.6, FRA: 0.55, ITA: 0.6, JPN: 0.5, KOR: 0.5, TUR: 0.6, PAK: 0.65, POL: 0.6, UKR: 0.65, ROM: 0.85, UZB: 0.75, AUS: 1.5 },
  gas: { RUS: 5.2, USA: 1.55, QAT: 9, IRN: 5, TKM: 7, CAN: 3, AUS: 4, SAU: 2.2, NOR: 5.5, DZA: 5, NGA: 3.5, EGY: 2.2, ARE: 2.5, OMN: 3.5, AZE: 4.5, KAZ: 2.5, UZB: 2.5, BRN: 6, MYS: 2.5, IDN: 2.3, MMR: 3.5, BOL: 3.5, TTO: 5, ARG: 1.35, BRA: 0.8, MEX: 0.9, VEN: 2.5, IRQ: 1.8, LBY: 2.5, MZ: 4, TZA: 1.8, SEN: 1.6, NLD: 1.35, GBR: 0.85, CHN: 0.7, IND: 0.55, DEU: 0.5, FRA: 0.45, ITA: 0.5, JPN: 0.45, KOR: 0.45, TUR: 0.5, PAK: 0.6, UKR: 0.65, POL: 0.6 },
  coal: { CHN: 2.4, IND: 1.25, USA: 1.3, AUS: 4.2, RUS: 2.4, IDN: 4.2, ZAF: 2.6, COL: 4.5, KAZ: 2.2, POL: 1.3, DEU: 0.9, MNG: 5, MOZ: 3.5, VNM: 1.6, CAN: 1.1, TUR: 1.1, UKR: 1.1, CZE: 1.1, SRB: 1.5, BGR: 1.2, GRC: 1.1, THA: 1.1, PHL: 1.0, BRA: 0.55, MEX: 0.75, PAK: 0.7, BGD: 0.6, JPN: 0.45, KOR: 0.45, ZWE: 1.8, BWA: 1.5, NZL: 1.1 },
  iron: { AUS: 5.5, BRA: 3.6, CHN: 0.85, IND: 0.95, RUS: 1.8, ZAF: 2.4, UKR: 2.6, CAN: 2.2, IRN: 1.6, SWE: 3.2, KAZ: 2.2, PER: 1.8, CHL: 1.6, MRT: 5, MNG: 4.5, USA: 0.75, VEN: 1.4, MEX: 0.95, TUR: 1.1, DZA: 1.2, NOR: 1.5, AUT: 1.2, FIN: 1.1 },
  copper: { CHL: 9, PER: 5.5, CHN: 0.75, COD: 6.5, USA: 0.85, AUS: 1.9, ZMB: 7, IDN: 2.2, MEX: 1.9, CAN: 1.7, RUS: 1.4, POL: 1.6, KAZ: 1.9, ZAF: 0.9, MNG: 3.5, IRN: 1.2, ESP: 1.2, SWE: 1.1, FIN: 1.1, PNG: 4, BGR: 1.8, SRB: 1.9, TUR: 0.9, BRA: 1.1 },
  uranium: { KAZ: 12, CAN: 5.5, AUS: 4.5, NAM: 6, RUS: 2.2, NER: 8, UZB: 4.5, CHN: 0.9, USA: 0.75, FRA: 0.7, UKR: 1.2, ZAF: 1.5, IND: 0.6, ARG: 0.8, CZE: 1.6, GAB: 2, MWI: 2, MNG: 1.5, JOR: 1.2 },
  food: { USA: 1.85, CHN: 1.05, IND: 0.95, BRA: 2.3, RUS: 2.2, FRA: 2.2, IDN: 1.15, ARG: 4.2, CAN: 2.8, AUS: 2.6, UKR: 4.8, PAK: 0.85, NGA: 0.75, THA: 2.5, VNM: 2.4, MYS: 0.8, PHL: 0.65, MEX: 1.15, ESP: 1.6, ITA: 1.05, DEU: 0.95, NLD: 1.9, POL: 1.5, TUR: 1.05, KAZ: 2.2, UZB: 0.8, ETH: 0.75, KEN: 0.7, EGY: 0.45, SAU: 0.25, ARE: 0.15, IRN: 0.9, IRQ: 0.5, DZA: 0.35, MAR: 0.95, ZAF: 1.15, NZL: 3.2, URY: 4.2, PRY: 3.6, BOL: 1.6, PER: 1.2, CHL: 2.2, COL: 1.25, ECU: 2.2, GBR: 0.7, IRL: 1.8, DNK: 1.7, SWE: 0.95, NOR: 0.65, FIN: 0.85, GRC: 0.75, ROU: 2, BGR: 1.9, HUN: 1.9, SRB: 1.4, CZE: 1.1, SVK: 1.0, AUT: 0.85, CHE: 0.55, BEL: 0.7, PRT: 0.9, JPN: 0.4, KOR: 0.45, PRK: 0.5 },
  timber: { RUS: 2.2, BRA: 1.9, CAN: 3.6, USA: 1.35, CHN: 0.8, AUS: 0.85, COD: 1.6, IDN: 1.9, PER: 1.3, SWE: 2.6, FIN: 3.4, MYS: 1.6, CHL: 1.8, NZL: 2.4, GAB: 2.2, COG: 2.2, CMR: 2.0, CIV: 1.5, GHA: 1.6, LBR: 1.6, PNG: 2.2, ARG: 1.2, BOL: 1.3, COL: 1.1, MEX: 0.9, THA: 1.2, VNM: 1.2, LAO: 1.8, MMR: 2.2, KHM: 1.5, POL: 1.15, DEU: 0.85, FRA: 0.95, ESP: 0.75, PRT: 1.2, ITA: 0.6, JPN: 0.45, KOR: 0.4, GBR: 0.55, NOR: 1.1, AUT: 1.15, CZE: 1.1, SVK: 1.05, SVN: 1.3, HRV: 1.2, BIH: 1.4, SRB: 1.1, BGR: 1.2, ROU: 1.3, UKR: 1.1, BLR: 1.3, EST: 1.5, LVA: 1.7, LTU: 1.4 },
  rareEarth: { CHN: 7.5, USA: 1.4, AUS: 3.2, MMR: 4.5, VNM: 2.4, BRA: 1.6, IND: 1.3, RUS: 1.6, MYS: 1.8, COD: 1.5, CAN: 1.3, ZAF: 1.3, TZA: 1.8, MDG: 2.4, THA: 1.6, MNG: 1.6, KOR: 0.4, JPN: 0.3, DEU: 0.4, FRA: 0.4 },
  electricity: {},
};

// Curated military profiles for major powers: [activePersonnel, militarisation multiplier].
// Everyone else gets values derived from population, GDP and personality.
export const MILITARY_OVERRIDES: Record<string, { personnel: number; units: Partial<Record<UnitType, number>> }> = {
  USA: { personnel: 1320000, units: { infantry: 6, mechanised: 3, armoured: 3, artillery: 2, special_forces: 2, support: 3, fighter: 5, bomber: 2, transport: 2, recon: 1, destroyer: 5, submarine: 3, carrier: 4, frigate: 2, support_vessel: 3 } },
  CHN: { personnel: 2035000, units: { infantry: 10, mechanised: 4, armoured: 4, artillery: 3, special_forces: 1, support: 3, fighter: 4, bomber: 2, transport: 1, recon: 1, destroyer: 4, submarine: 3, carrier: 2, frigate: 3, support_vessel: 2 } },
  RUS: { personnel: 1150000, units: { infantry: 9, mechanised: 4, armoured: 4, artillery: 3, special_forces: 2, support: 2, fighter: 3, bomber: 2, transport: 1, recon: 1, destroyer: 2, submarine: 3, frigate: 2, support_vessel: 1 } },
  IND: { personnel: 1450000, units: { infantry: 9, mechanised: 2, armoured: 3, artillery: 3, special_forces: 1, support: 2, fighter: 3, bomber: 1, transport: 1, recon: 1, destroyer: 2, submarine: 1, carrier: 1, frigate: 2, support_vessel: 1 } },
  GBR: { personnel: 190000, units: { infantry: 3, mechanised: 1, armoured: 1, artillery: 1, special_forces: 1, support: 1, fighter: 2, bomber: 1, transport: 1, recon: 1, destroyer: 2, submarine: 2, frigate: 2, carrier: 1, support_vessel: 1 } },
  FRA: { personnel: 205000, units: { infantry: 3, mechanised: 1, armoured: 1, artillery: 1, special_forces: 1, support: 1, fighter: 2, bomber: 1, transport: 1, recon: 1, destroyer: 2, submarine: 2, frigate: 2, carrier: 1, support_vessel: 1 } },
  DEU: { personnel: 183000, units: { infantry: 3, mechanised: 1, armoured: 1, artillery: 1, special_forces: 1, support: 1, fighter: 2, transport: 1, recon: 1, frigate: 2, submarine: 1, support_vessel: 1 } },
  JPN: { personnel: 247000, units: { infantry: 3, mechanised: 1, armoured: 1, artillery: 1, support: 1, fighter: 2, bomber: 1, transport: 1, recon: 1, destroyer: 3, submarine: 1, frigate: 2, carrier: 1, support_vessel: 1 } },
  KOR: { personnel: 500000, units: { infantry: 6, mechanised: 2, armoured: 2, artillery: 2, support: 2, fighter: 3, bomber: 1, transport: 1, destroyer: 2, submarine: 1, frigate: 2, carrier: 1, support_vessel: 1 } },
  PRK: { personnel: 1280000, units: { infantry: 10, mechanised: 2, armoured: 2, artillery: 4, special_forces: 2, support: 1, fighter: 2, bomber: 1, recon: 1, submarine: 2, frigate: 1 } },
  TUR: { personnel: 355000, units: { infantry: 5, mechanised: 2, armoured: 2, artillery: 2, special_forces: 1, support: 1, fighter: 2, bomber: 1, transport: 1, destroyer: 1, submarine: 1, frigate: 2, support_vessel: 1 } },
  ISR: { personnel: 170000, units: { infantry: 4, mechanised: 2, armoured: 2, artillery: 1, special_forces: 1, support: 1, fighter: 3, bomber: 1, recon: 1, destroyer: 1, submarine: 2, frigate: 1 } },
  IRN: { personnel: 610000, units: { infantry: 7, mechanised: 2, armoured: 2, artillery: 2, special_forces: 1, support: 1, fighter: 2, bomber: 1, recon: 1, destroyer: 1, submarine: 1, frigate: 2 } },
  SAU: { personnel: 257000, units: { infantry: 4, mechanised: 2, armoured: 2, artillery: 1, support: 1, fighter: 3, bomber: 1, transport: 1, recon: 1, destroyer: 1, frigate: 2, support_vessel: 1 } },
  PAK: { personnel: 654000, units: { infantry: 7, mechanised: 2, armoured: 2, artillery: 2, special_forces: 1, support: 1, fighter: 2, bomber: 1, transport: 1, destroyer: 1, submarine: 1, frigate: 2 } },
  EGY: { personnel: 438000, units: { infantry: 6, mechanised: 2, armoured: 2, artillery: 2, support: 1, fighter: 2, bomber: 1, transport: 1, destroyer: 1, frigate: 2, submarine: 1 } },
  BRA: { personnel: 366000, units: { infantry: 5, mechanised: 1, armoured: 1, artillery: 1, support: 1, fighter: 1, transport: 1, recon: 1, frigate: 2, submarine: 1, carrier: 1, support_vessel: 1 } },
  ITA: { personnel: 165000, units: { infantry: 2, mechanised: 1, armoured: 1, artillery: 1, special_forces: 1, support: 1, fighter: 2, bomber: 1, transport: 1, destroyer: 1, submarine: 1, frigate: 2, carrier: 1, support_vessel: 1 } },
  AUS: { personnel: 58000, units: { infantry: 2, mechanised: 1, armoured: 1, artillery: 1, special_forces: 1, fighter: 1, transport: 1, recon: 1, destroyer: 1, submarine: 1, frigate: 1, support_vessel: 1 } },
  CAN: { personnel: 68000, units: { infantry: 2, mechanised: 1, armoured: 1, artillery: 1, support: 1, fighter: 1, transport: 1, recon: 1, frigate: 2, submarine: 1, support_vessel: 1 } },
  IDN: { personnel: 400000, units: { infantry: 5, mechanised: 1, armoured: 1, artillery: 1, support: 1, fighter: 2, transport: 1, recon: 1, frigate: 2, submarine: 1, support_vessel: 1 } },
  UKR: { personnel: 700000, units: { infantry: 8, mechanised: 3, armoured: 2, artillery: 3, special_forces: 1, support: 2, fighter: 1, transport: 1, recon: 1, frigate: 1, support_vessel: 1 } },
  POL: { personnel: 200000, units: { infantry: 3, mechanised: 2, armoured: 2, artillery: 1, support: 1, fighter: 1, transport: 1, recon: 1, frigate: 1, submarine: 1, support_vessel: 1 } },
  TWN: { personnel: 170000, units: { infantry: 3, mechanised: 1, armoured: 1, artillery: 1, support: 1, fighter: 2, recon: 1, destroyer: 1, frigate: 2, submarine: 1 } },
  VNM: { personnel: 482000, units: { infantry: 6, mechanised: 1, armoured: 1, artillery: 1, support: 1, fighter: 1, recon: 1, frigate: 2, submarine: 1 } },
  THA: { personnel: 360000, units: { infantry: 4, mechanised: 1, armoured: 1, artillery: 1, support: 1, fighter: 1, transport: 1, frigate: 2, carrier: 1, support_vessel: 1 } },
  MEX: { personnel: 216000, units: { infantry: 4, mechanised: 1, artillery: 1, support: 1, fighter: 1, transport: 1, recon: 1, frigate: 2, support_vessel: 1 } },
  ESP: { personnel: 122000, units: { infantry: 2, mechanised: 1, armoured: 1, artillery: 1, support: 1, fighter: 1, transport: 1, frigate: 2, submarine: 1, carrier: 1, support_vessel: 1 } },
  NLD: { personnel: 42000, units: { infantry: 1, mechanised: 1, armoured: 1, support: 1, fighter: 1, transport: 1, frigate: 2, submarine: 1, support_vessel: 1 } },
  GRC: { personnel: 142000, units: { infantry: 4, mechanised: 1, armoured: 1, artillery: 1, support: 1, fighter: 2, frigate: 2, submarine: 1 } },
  SWE: { personnel: 24000, units: { infantry: 1, mechanised: 1, artillery: 1, support: 1, fighter: 1, recon: 1, submarine: 1, support_vessel: 1 } },
  NOR: { personnel: 23000, units: { infantry: 1, artillery: 1, support: 1, fighter: 1, recon: 1, frigate: 1, submarine: 1 } },
  FIN: { personnel: 24000, units: { infantry: 2, artillery: 1, support: 1, fighter: 1, recon: 1 } },
  CHE: { personnel: 21000, units: { infantry: 2, mechanised: 1, artillery: 1, support: 1, fighter: 1 } },
  SGP: { personnel: 51000, units: { infantry: 2, mechanised: 1, armoured: 1, artillery: 1, support: 1, fighter: 2, frigate: 1, submarine: 1 } },
  ARE: { personnel: 63000, units: { infantry: 2, mechanised: 1, armoured: 1, support: 1, fighter: 2, recon: 1, frigate: 1, support_vessel: 1 } },
  QAT: { personnel: 16000, units: { infantry: 1, armoured: 1, fighter: 1, frigate: 1 } },
  KWT: { personnel: 17000, units: { infantry: 1, armoured: 1, fighter: 1, frigate: 1 } },
  OMN: { personnel: 42000, units: { infantry: 2, artillery: 1, fighter: 1, frigate: 2 } },
  IRQ: { personnel: 193000, units: { infantry: 4, mechanised: 1, armoured: 1, artillery: 1, support: 1, fighter: 1, recon: 1, frigate: 1 } },
  SYR: { personnel: 130000, units: { infantry: 3, mechanised: 1, armoured: 1, artillery: 1, support: 1, fighter: 1 } },
  JOR: { personnel: 100000, units: { infantry: 3, mechanised: 1, armoured: 1, artillery: 1, support: 1, fighter: 1 } },
  LBN: { personnel: 60000, units: { infantry: 2, artillery: 1, support: 1 } },
  YEM: { personnel: 40000, units: { infantry: 3, artillery: 1, support: 1 } },
  ETH: { personnel: 140000, units: { infantry: 4, mechanised: 1, artillery: 1, support: 1, fighter: 1, recon: 1 } },
  ERI: { personnel: 200000, units: { infantry: 4, artillery: 1, support: 1 } },
  NGA: { personnel: 143000, units: { infantry: 4, mechanised: 1, armoured: 1, artillery: 1, support: 1, fighter: 1, frigate: 1 } },
  ZAF: { personnel: 75000, units: { infantry: 2, mechanised: 1, armoured: 1, artillery: 1, support: 1, fighter: 1, transport: 1, frigate: 1, submarine: 1 } },
  DZA: { personnel: 140000, units: { infantry: 4, mechanised: 1, armoured: 1, artillery: 1, support: 1, fighter: 1, frigate: 1, submarine: 1 } },
  MAR: { personnel: 200000, units: { infantry: 3, mechanised: 1, armoured: 1, artillery: 1, support: 1, fighter: 1, frigate: 1 } },
  ARG: { personnel: 83000, units: { infantry: 2, mechanised: 1, armoured: 1, artillery: 1, support: 1, fighter: 1, frigate: 1, submarine: 1 } },
  COL: { personnel: 293000, units: { infantry: 4, mechanised: 1, artillery: 1, support: 1, fighter: 1, recon: 1, frigate: 1, submarine: 1 } },
  VEN: { personnel: 123000, units: { infantry: 3, mechanised: 1, armoured: 1, artillery: 1, support: 1, fighter: 1, frigate: 1 } },
  CHL: { personnel: 77000, units: { infantry: 2, mechanised: 1, armoured: 1, artillery: 1, support: 1, fighter: 1, frigate: 1, submarine: 1 } },
  PER: { personnel: 81000, units: { infantry: 2, mechanised: 1, artillery: 1, support: 1, fighter: 1, frigate: 1, submarine: 1 } },
  CUB: { personnel: 49000, units: { infantry: 3, mechanised: 1, armoured: 1, artillery: 1, support: 1, fighter: 1 } },
  BLR: { personnel: 48000, units: { infantry: 2, mechanised: 1, armoured: 1, artillery: 1, support: 1, fighter: 1 } },
  KAZ: { personnel: 39000, units: { infantry: 2, mechanised: 1, armoured: 1, artillery: 1, support: 1, fighter: 1, recon: 1 } },
  UZB: { personnel: 48000, units: { infantry: 2, mechanised: 1, armoured: 1, artillery: 1, support: 1, fighter: 1 } },
  AZE: { personnel: 67000, units: { infantry: 3, mechanised: 1, armoured: 1, artillery: 1, support: 1, fighter: 1, frigate: 1 } },
  ARM: { personnel: 45000, units: { infantry: 2, mechanised: 1, artillery: 1, support: 1, fighter: 1 } },
  GEO: { personnel: 21000, units: { infantry: 2, mechanised: 1, artillery: 1, support: 1, fighter: 1 } },
  MMR: { personnel: 350000, units: { infantry: 5, artillery: 1, support: 1, fighter: 1, frigate: 1 } },
  PHL: { personnel: 143000, units: { infantry: 3, mechanised: 1, artillery: 1, support: 1, fighter: 1, recon: 1, frigate: 1 } },
  MYS: { personnel: 113000, units: { infantry: 2, mechanised: 1, armoured: 1, artillery: 1, support: 1, fighter: 1, frigate: 2, submarine: 1 } },
  NZL: { personnel: 9000, units: { infantry: 1, support: 1, recon: 1, frigate: 1 } },
  BEL: { personnel: 26000, units: { infantry: 1, mechanised: 1, support: 1, fighter: 1, frigate: 1 } },
  PRT: { personnel: 27000, units: { infantry: 1, mechanised: 1, artillery: 1, support: 1, fighter: 1, frigate: 2, submarine: 1 } },
  DNK: { personnel: 20000, units: { infantry: 1, mechanised: 1, support: 1, fighter: 1, frigate: 1 } },
  CZE: { personnel: 28000, units: { infantry: 2, mechanised: 1, armoured: 1, support: 1, fighter: 1 } },
  ROU: { personnel: 72000, units: { infantry: 2, mechanised: 1, armoured: 1, artillery: 1, support: 1, fighter: 1, frigate: 1 } },
  HUN: { personnel: 32000, units: { infantry: 1, mechanised: 1, armoured: 1, support: 1, fighter: 1 } },
  BGR: { personnel: 30000, units: { infantry: 2, mechanised: 1, artillery: 1, support: 1, fighter: 1, frigate: 1 } },
  SRB: { personnel: 28000, units: { infantry: 2, mechanised: 1, armoured: 1, artillery: 1, support: 1, fighter: 1 } },
  AUT: { personnel: 21000, units: { infantry: 1, artillery: 1, support: 1, fighter: 1 } },
  IRL: { personnel: 8000, units: { infantry: 1, support: 1, recon: 1 } },
};

// Deterministic starting-flgcolour palette for political map (muted, geopolitically neutral)
export const POLITICAL_PALETTE = [
  '#4f7c8f', '#7b8a5a', '#a8754f', '#7a6a94', '#b08b4f', '#5a8a76', '#9a5c5c', '#5f7499',
  '#8c8a56', '#6d8f9c', '#a07a6b', '#6a7f5e', '#8f6f8f', '#5d7f8a', '#9c8660', '#77806a',
  '#5c6f8f', '#8a6a58', '#6f8f8a', '#927a5a', '#7d6f99', '#6a8a5c', '#9a6f6f', '#5f7c99',
  '#806f5c', '#6c8f9a', '#8f8260', '#68775c',
];

export const MAP_MODE_LABELS: Record<string, { name: string; description: string }> = {
  political: { name: 'Political', description: 'Country ownership and national borders' },
  economic: { name: 'Economic', description: 'GDP per capita and economic development' },
  population: { name: 'Population', description: 'Population density by province' },
  military: { name: 'Military', description: 'Troop presence, bases and active battles' },
  resources: { name: 'Resources', description: 'Dominant resource endowment by province' },
  diplomatic: { name: 'Diplomatic', description: 'Relations with your country: allies, partners, rivals' },
  stability: { name: 'Stability', description: 'Unrest, approval and political stability' },
  infrastructure: { name: 'Infrastructure', description: 'Roads, railways, ports and development' },
  terrain: { name: 'Terrain', description: 'Terrain classification (model-derived)' },
};

export const EVENT_CATEGORY_LABELS: Record<EventCategory, string> = {
  economy: 'Economy',
  military: 'Military',
  diplomacy: 'Diplomacy',
  domestic: 'Domestic',
  research: 'Research',
  intel: 'Intelligence',
  world: 'World',
};
