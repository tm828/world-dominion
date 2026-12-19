// WORLD DOMINION - core domain types. Every persisted structure is JSON-serialisable.

export type ResourceId =
  | 'oil'
  | 'gas'
  | 'coal'
  | 'iron'
  | 'copper'
  | 'uranium'
  | 'food'
  | 'timber'
  | 'rareEarth'
  | 'electricity';

export type GovtType =
  | 'democracy'
  | 'presidential_republic'
  | 'parliamentary_republic'
  | 'constitutional_monarchy'
  | 'absolute_monarchy'
  | 'one_party_state'
  | 'military_government'
  | 'technocracy';

export type Personality =
  | 'expansionist'
  | 'defensive'
  | 'diplomatic'
  | 'economic'
  | 'isolationist'
  | 'militaristic'
  | 'opportunistic';

export type Terrain =
  | 'plains'
  | 'hills'
  | 'mountains'
  | 'forest'
  | 'jungle'
  | 'desert'
  | 'tundra'
  | 'urban';

export type BuildingType =
  | 'civilianFactory'
  | 'militaryFactory'
  | 'powerPlant'
  | 'refinery'
  | 'mine'
  | 'farm'
  | 'port'
  | 'airport'
  | 'railway'
  | 'road'
  | 'researchCentre'
  | 'university'
  | 'hospital';

export type Branch = 'army' | 'air' | 'navy';

export type UnitType =
  | 'infantry'
  | 'mechanised'
  | 'armoured'
  | 'artillery'
  | 'special_forces'
  | 'support'
  | 'fighter'
  | 'bomber'
  | 'transport'
  | 'recon'
  | 'frigate'
  | 'destroyer'
  | 'submarine'
  | 'carrier'
  | 'support_vessel';

export type TreatyType = 'alliance' | 'nonAggression' | 'trade' | 'defense' | 'militaryAccess';
export type Difficulty = 'easy' | 'normal' | 'hard' | 'expert';
export type ScenarioId = 'modern_2026' | 'flashpoint_2026';
export type MapMode =
  | 'political'
  | 'economic'
  | 'population'
  | 'military'
  | 'resources'
  | 'diplomatic'
  | 'stability'
  | 'infrastructure'
  | 'terrain';

export type PolicyKey = 'immigration' | 'trade' | 'welfare' | 'environment' | 'business' | 'conscription' | 'justice';

export type Severity = 'info' | 'good' | 'warning' | 'critical';
export type EventCategory = 'economy' | 'military' | 'diplomacy' | 'domestic' | 'research' | 'intel' | 'world';
export type PanelId =
  | 'overview'
  | 'government'
  | 'economy'
  | 'military'
  | 'diplomacy'
  | 'intelligence'
  | 'research'
  | 'industry'
  | 'infrastructure'
  | 'population'
  | 'trade'
  | 'statistics';

export interface General {
  id: string;
  name: string;
  attack: number; // 0.05 .. 0.30
  defense: number;
  logistics: number;
}

export type WarDoctrine = 'defensive' | 'balanced' | 'offensive';
export type StandingOrders = 'hold' | 'defend' | 'advance' | 'all_out';
export type PeaceDirective = 'seek_peace' | 'press_aims' | 'fight_on';

export interface WarAuthorisation {
  targetId: string;
  goal: 'punitive' | 'conquer' | 'regime';
  /** For 'conquer': the provinces the government wants seized as war goals. */
  provinceIds: string[];
  issuedDay: number;
  status: 'pending' | 'approved' | 'refused';
  response: string;
  decidedDay?: number;
}

/** Per-war guidance issued by the head of government to the Department of War. */
export interface WarDirective {
  stance: PeaceDirective;
  /** Provinces the government wants transferred to it in the peace deal. */
  claimProvinceIds: string[];
  wantReparations: boolean;
  wantDemilitarise: boolean;
  updatedDay: number;
}

/**
 * Military affairs are delegated to the Department of War. The head of
 * government sets doctrine, standing orders, war goals and peace directives;
 * the department plans campaigns, commands units, recruits, and negotiates.
 */
export interface WarDepartmentState {
  ministerName: string;
  doctrine: WarDoctrine;
  standingOrders: StandingOrders;
  authorisations: WarAuthorisation[]; // recent orders, newest first (capped)
  warDirectives: Record<string, WarDirective>; // warId -> directive
  lastReportDay: number;
  lastReport: string;
  lastRecommendationDay: number;
}

export interface ResearchSlot {
  techId: string;
  progress: number;
}

export interface ResearchState {
  active: ResearchSlot[];
  completed: string[];
}

export interface ResourceState {
  stockpile: number;
  production: number; // units / year, recomputed monthly
  consumption: number; // units / year
  netTrade: number; // + exports, - imports (units / year)
  shortage: number; // 0..1 fraction of demand unmet
  targetMonths: number; // stockpile target in months of consumption (player adjustable)
}

export interface Country {
  id: string;
  idx: number;
  name: string;
  iso2: string;
  iso3: string;
  continent: string;
  subregion: string;
  flag: string;
  govt: GovtType;
  leaderTitle: string;
  personality: Personality;
  alive: boolean;
  capitalProvinceId: string;
  capitalName: string;
  capitalLat: number;
  capitalLon: number;

  // Economy (annualised flows, stocks in $M)
  gdp: number; // annual GDP in $M, derived from owned provinces
  gdpGrowth: number;
  potentialGrowth: number;
  treasury: number;
  debt: number;
  inflation: number;
  unemployment: number;
  naturalUnemployment: number;
  interestRate: number; // policy rate %
  taxRates: { income: number; corporate: number; vat: number; tariff: number };
  spending: {
    healthcare: number;
    education: number;
    military: number;
    infrastructure: number;
    welfare: number;
    administration: number;
    research: number;
  };
  revenue: number;
  expenditure: number;
  balance: number;
  revenueBreakdown: { income: number; corporate: number; vat: number; tariffs: number; resources: number; other: number };
  exports: number;
  imports: number;

  // Politics & society
  approval: number;
  stability: number;
  trust: number;
  corruption: number;
  civilLiberties: number;
  unrest: number;
  electionPopularity: number;
  opposition: number;
  nextElectionDay: number; // -1 = no scheduled elections
  policies: {
    immigration: number;
    trade: number;
    welfare: number;
    environment: number;
    business: number;
    conscription: number;
    justice: number;
  };

  // Demography
  birthRate: number; // per 1000 / year
  deathRate: number;
  netMigration: number;
  age0: number;
  age15: number;
  age65: number;
  educationIndex: number;
  healthIndex: number;
  livingStandard: number; // 0..1
  workforce: number;
  population: number; // derived from owned provinces every month

  // Military
  manpower: number;
  activePersonnel: number;
  readiness: number;
  warExhaustion: number;
  generals: General[];
  warDepartment: WarDepartmentState;

  // Research & intelligence
  research: ResearchState;
  agencyLevel: number;

  // Resources
  resources: Record<ResourceId, ResourceState>;

  // Status modifiers
  demilitarizedUntilDay: number;
  mobilised: boolean;
  militaryStrength: number; // cached score, recomputed monthly
  techCount: number;
  lastElectionResult?: string;
}

export interface Province {
  idx: number;
  id: string;
  name: string;
  type: string;
  ownerId: string;
  coreOwnerId: string;
  lat: number;
  lon: number;
  areaSqKm: number;
  synthetic: boolean;
  population: number;
  gdp: number; // $M annual
  infrastructure: number; // 0..100
  stability: number; // 0..100
  terrain: Terrain;
  resources: Record<ResourceId, number>; // annual capacity units at reference infrastructure
  buildings: Partial<Record<BuildingType, number>>;
  resistance: number; // 0..100
  isCapital: boolean;
  victoryPoints: number;
}

export interface Relation {
  score: number; // -100..100
  nap: boolean;
  alliance: boolean;
  trade: boolean;
  defense: boolean;
  lastImproveDay: number;
  lastActionDay: number;
}

export interface WarSide {
  countryId: string;
  joinedDay: number;
}

export interface WarObjective {
  type: 'conquer' | 'humiliate' | 'regime';
  provinceIds: string[];
}

export interface War {
  id: string;
  name: string;
  startedDay: number;
  endedDay: number;
  attackers: WarSide[];
  defenders: WarSide[];
  objectives: WarObjective[];
  warscore: number; // -100..100, positive = attackers winning
  exhaustion: Record<string, number>;
  battlesWon: Record<string, number>;
  occupations: { provinceId: string; fromCountryId: string; byCountryId: string; day: number }[];
  status: 'active' | 'ended';
  result: string;
  lastPeaceOfferDay: number;
  builtBy: 'player' | 'ai';
}

export interface Unit {
  id: string;
  name: string;
  countryId: string;
  type: UnitType;
  branch: Branch;
  maxPersonnel: number;
  personnel: number;
  equipment: number; // 0..1 quality
  strength: number; // 0..100
  morale: number; // 0..100
  readiness: number; // 0..100
  experience: number; // 0..100
  locationId: string;
  path: string[]; // remaining provinces to enter
  moveProgress: number;
  moveDays: number;
  battleId: string | null;
  generalId: string | null;
  status: 'active' | 'moving' | 'engaged';
  createdDay: number;
}

export interface Battle {
  id: string;
  warId: string;
  provinceId: string;
  attackerCountryId: string;
  defenderCountryId: string;
  attackerUnits: string[];
  defenderUnits: string[];
  progress: number; // -100 (defender winning) .. +100 (attacker won)
  days: number;
  startedDay: number;
  attackerPower: number;
  defenderPower: number;
  lastDelta: number;
  attackerLosses: number;
  defenderLosses: number;
  terrain: Terrain;
}

export interface RecruitmentOrder {
  id: string;
  countryId: string;
  unitType: UnitType;
  provinceId: string;
  daysLeft: number;
  totalDays: number;
  cost: number;
  personnel: number;
}

export interface ConstructionOrder {
  id: string;
  countryId: string;
  provinceId: string;
  building: BuildingType;
  workRemaining: number;
  workTotal: number;
  cost: number;
  queuedDay: number;
}

export interface IntelMission {
  id: string;
  countryId: string;
  targetId: string;
  type: 'recon_economy' | 'military_intel' | 'diplomatic_intel' | 'counterintel' | 'espionage';
  startDay: number;
  daysLeft: number;
  totalDays: number;
  cost: number;
  successChance: number;
  status: 'active' | 'done';
  result?: string;
  discovered?: boolean;
}

export interface Proposal {
  id: string;
  fromId: string;
  toId: string;
  type: 'alliance' | 'nonAggression' | 'trade' | 'defense' | 'militaryAccess' | 'peace' | 'aidRequest';
  createdDay: number;
  expiresDay: number;
  text: string;
  payload?: {
    warId?: string;
    terms?: PeaceTerms;
    amount?: number;
  };
  status: 'pending' | 'accepted' | 'declined' | 'expired';
}

export interface PeaceTerms {
  warId: string;
  // countryId -> list of province ids that change hands to `to`
  transfers: { provinceId: string; toCountryId: string }[];
  reparations: { fromCountryId: string; toCountryId: string; amount: number }[];
  demilitarise: string[]; // country ids capped for 24 months
  whitePeace: boolean;
  capitulation: boolean;
  restoreIndependence: string[]; // country ids whose occupied core provinces are returned
}

export interface EventChoice {
  label: string;
  description?: string;
  effects: string;
}

export interface GameEvent {
  id: string;
  day: number;
  date: string;
  title: string;
  description: string;
  severity: Severity;
  category: EventCategory;
  countryId?: string;
  templateId: string;
  choices?: EventChoice[];
  chosen?: number | null;
  effectsSummary?: string;
  provinces?: string[];
  modal?: boolean;
  proposalId?: string;
}

export interface Notification {
  id: string;
  day: number;
  category: EventCategory;
  severity: Severity;
  text: string;
  countryId?: string;
  provinceId?: string;
}

export interface MarketState {
  price: number;
  basePrice: number;
  supply: number;
  demand: number;
  trend: number; // monthly % price change
}

export interface HistoryPoint {
  day: number;
  date: string;
  gdp: number;
  growth: number;
  inflation: number;
  debt: number;
  debtRatio: number;
  balance: number;
  revenue: number;
  expenditure: number;
  unemployment: number;
  approval: number;
  stability: number;
  treasury: number;
  population: number;
  militarySpend: number;
  totalSpend: number;
}

export interface GameMeta {
  version: number;
  scenarioId: ScenarioId;
  scenarioName: string;
  difficulty: Difficulty;
  playerCountryId: string;
  startDay: number;
  day: number; // 0 = 2026-01-01
  paused: boolean;
  speed: number; // 1 | 2 | 5 | 10
  rngState: number;
  seed: number;
  autosaveCounter: number;
  createdAt: string;
  gameOver?: string;
}

export interface GameState {
  meta: GameMeta;
  countries: Record<string, Country>;
  provinces: Record<string, Province>;
  provinceOrder: string[];
  relations: Record<string, Relation>;
  access: Record<string, 1>; // key "grantor>grantee"
  sanctions: Record<string, 1>; // key "imposer>target"
  wars: Record<string, War>;
  units: Record<string, Unit>;
  battles: Record<string, Battle>;
  recruitment: Record<string, RecruitmentOrder>;
  construction: Record<string, ConstructionOrder>;
  intel: Record<string, IntelMission>;
  proposals: Record<string, Proposal>;
  events: GameEvent[];
  notifications: Notification[];
  market: Record<ResourceId, MarketState>;
  history: HistoryPoint[];
}

// ---------- static world data (from public/data) ----------

export interface SeedCountry {
  idx: number;
  id: string;
  name: string;
  nameLong: string;
  iso2: string;
  iso3: string;
  continent: string;
  subregion: string;
  regionUn: string;
  type: string;
  sovereign: string;
  pop: number;
  gdp: number;
  economyClass: string;
  incomeGroup: string;
  labelX: number;
  labelY: number;
  areaSqKm: number;
  capital: string;
  capitalLat: number;
  capitalLon: number;
}

export interface SeedProvince {
  idx: number;
  id: string;
  name: string;
  countryId: string;
  type: string;
  lat: number;
  lon: number;
  areaSqKm: number;
  synthetic: boolean;
}

export interface SeedCity {
  id: number;
  name: string;
  nameascii: string;
  countryId: string;
  lat: number;
  lon: number;
  pop: number;
  cap: number;
  rank: number;
  adm1: string;
}

export interface SeedData {
  source: {
    dataset: string;
    layers: string[];
    crs: string;
    generated: string;
    notes: string;
  };
  countries: SeedCountry[];
  provinces: SeedProvince[];
}

export interface WorldGraph {
  land: number[][];
  sea: number[][];
}

export interface ActionResult {
  ok: boolean;
  message: string;
}

export type Screen = 'menu' | 'newgame' | 'load' | 'settings' | 'credits' | 'tutorial' | 'game';
