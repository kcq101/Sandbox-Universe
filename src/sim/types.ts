// Data contracts for the simulation. Pure data: no methods, JSON-serializable.
// The simulation, renderer and UI all read these shapes; only the simulation writes them.

export type Good =
  | 'grain' | 'produce' | 'fish' | 'bread'
  | 'wood' | 'stone' | 'ore'
  | 'tools' | 'furniture' | 'wares';

export const GOODS: Good[] = ['grain', 'produce', 'fish', 'bread', 'wood', 'stone', 'ore', 'tools', 'furniture', 'wares'];
export const FOODS: Good[] = ['bread', 'fish', 'produce'];

export type TileType =
  | 'grass' | 'meadow' | 'forest' | 'water' | 'deep' | 'sand'
  | 'farmland' | 'road' | 'path' | 'plaza' | 'rock' | 'ore' | 'bridge';

export interface Tile {
  t: TileType;
  v: number;        // visual variant 0..255 (stable)
  b: number;        // building id occupying, -1 if none
  tree: number;     // 0 none, 1 oak, 2 pine, 3 birch, 4 fruit
  deco: number;     // 0 none, 1 flowers, 2 rocks, 3 bush, 4 reeds, 5 mushrooms, 6 crops
  res: number;      // remaining resource (wood in forest, stone/ore in deposits), 0..100
  fert: number;     // fertility 0..1 for farmland
  owner: number;    // business id that works this tile (farm fields), -1 none
}

export type BuildingKind =
  | 'house' | 'cottage' | 'farmhouse' | 'hall' | 'market' | 'tavern' | 'bakery'
  | 'smithy' | 'carpentry' | 'store' | 'mill' | 'lumber' | 'quarry' | 'mine'
  | 'dock' | 'well' | 'shop' | 'shrine';

export interface BuildingStyle {
  wall: number;      // palette index
  roof: number;      // palette index
  roofType: 'gable' | 'hip' | 'flat' | 'thatch';
  floors: number;
  seed: number;
}

export interface Construction {
  workLeft: number;      // worker-minutes remaining
  wood: number;          // wood still to be delivered
  stone: number;
  funds: number;         // coins escrowed for wages/material
  sponsor: string;       // 'village' | 'household:ID' | 'business:ID' | 'player'
  purpose: string;       // what will happen when done
}

export interface Building {
  id: number;
  kind: BuildingKind;
  name: string;
  x: number; y: number; w: number; h: number;
  door: { x: number; y: number };  // walkable tile in front of the building
  settlementId: number;
  style: BuildingStyle;
  householdId: number;   // for homes
  businessId: number;    // for workplaces
  condition: number;     // 0..1
  built: boolean;
  construction: Construction | null;
  foundedDay: number;
  capacity: number;      // residents for homes
  burning: number;       // minutes of fire remaining (0 = not burning)
  removed: boolean;      // demolished / destroyed
  vacantSince: number;   // day it became vacant (-1 if occupied)
}

export type Occupation =
  | 'farmer' | 'fisher' | 'woodcutter' | 'quarrier' | 'miner' | 'baker'
  | 'smith' | 'carpenter' | 'innkeeper' | 'merchant' | 'laborer'
  | 'unemployed' | 'child' | 'student' | 'retired';

export type Skill = 'farming' | 'fishing' | 'woodcraft' | 'masonry' | 'smithing' | 'cooking' | 'trade' | 'leadership' | 'carpentry';
export const SKILLS: Skill[] = ['farming', 'fishing', 'woodcraft', 'masonry', 'smithing', 'cooking', 'trade', 'leadership', 'carpentry'];

export type BusinessKind = 'farm' | 'fishery' | 'lumber' | 'quarry' | 'mine' | 'bakery' | 'tavern' | 'smithy' | 'carpentry' | 'store';

export interface Business {
  id: number;
  kind: BusinessKind;
  name: string;
  ownerId: number;
  buildingId: number;
  employees: number[];     // includes owner if they work there
  cash: number;
  inventory: Partial<Record<Good, number>>;
  prices: Partial<Record<Good, number>>;  // retail prices for goods sold directly
  wage: number;            // per worker per day
  open: boolean;
  foundedDay: number;
  closedDay: number;
  daysLosing: number;
  todayIncome: number;
  todayExpense: number;
  todaySales: number;
  ledger: { day: number; income: number; expense: number; cash: number }[];
  /** the spirit blessed this shop: customers favour it until this day (absent in older saves) */
  blessedUntil?: number;
  reputation: number;      // 0..100 quality/reputation among customers
  hiring: boolean;
  unpaidDays: number;
  fields: number[];        // tile indices worked (farms)
  mealPrice: number;       // taverns
  markup: number;          // retail price = unit cost × markup
  debt: number;            // owed to the village treasury
  produced: number;        // units produced today
}

export interface Rel {
  trust: number;      // -100..100
  affection: number;  // -100..100
  respect: number;    // -100..100
  rivalry: number;    // 0..100
  fam: number;        // familiarity 0..100
  tag: '' | 'friend' | 'close' | 'rival' | 'enemy' | 'partner' | 'spouse' | 'family' | 'ex';
  since: number;      // day the current tag began
}

export interface Memory {
  day: number;
  text: string;
  valence: number;     // -1..1
  weight: number;      // salience 0..1, decays
  about: number[];
  eventId: number;     // -1 if personal
}

export type BeliefSource = 'witnessed' | 'heard' | 'involved';

export interface Belief {
  eventId: number;     // what this belief is about (the true event)
  claim: string;       // what they believe happened (may be distorted)
  distorted: boolean;  // differs from truth
  confidence: number;  // 0..1 (<0.5 = suspicion)
  source: BeliefSource;
  fromId: number;      // who told them (-1 if witnessed)
  day: number;
  hops: number;        // how many retellings away from the source
}

export interface DecisionOption { key: string; label: string; score: number; factors: string[] }

export interface Decision {
  day: number;
  minute: number;
  situation: string;
  options: DecisionOption[];
  chosen: string;
  summary: string;
  eventId: number;
}

export type AmbitionKind = 'own_business' | 'wealth' | 'family' | 'leadership' | 'mastery' | 'community' | 'romance' | 'wanderlust' | 'comfort';

export interface Look {
  skin: number; hair: number; hairStyle: number; shirt: number; pants: number;
  height: number; beard: number; hat: number; apron: number;
}

export interface Traits {
  openness: number; conscientiousness: number; extraversion: number;
  agreeableness: number; neuroticism: number; ambition: number; honesty: number;
}

export type ActionKind = 'sleep' | 'eat' | 'work' | 'shop' | 'socialize' | 'leisure' | 'visit' | 'play' | 'forage' | 'build' | 'eat_out' | 'idle' | 'campaign' | 'study';

export interface Action {
  kind: ActionKind;
  targetBuilding: number;   // -1 if a tile target
  tx: number; ty: number;   // destination tile
  until: number;            // absolute minute the activity ends (after arrival)
  duration: number;         // activity length in minutes, set on arrival
  arrived: boolean;
  data: number;             // extra (business id, friend id...), -1 if none
}

export interface Agent {
  id: number;
  first: string;
  last: string;
  sex: 'f' | 'm';
  birthDay: number;
  alive: boolean;
  deathDay: number;
  deathCause: string;
  look: Look;
  traits: Traits;
  skills: Record<Skill, number>;
  occupation: Occupation;
  businessId: number;       // employer
  householdId: number;
  needs: { hunger: number; energy: number; social: number; fun: number };
  mood: number;             // 0..100
  happiness: number;        // long-run EMA 0..100
  ambition: AmbitionKind;
  ambitionDetail: string;   // e.g. business kind they dream of
  shortGoal: string;
  rel: Record<number, Rel>;
  memories: Memory[];
  beliefs: Belief[];
  decisions: Decision[];
  life: number[];           // event ids of life events
  reputation: number;       // 0..100
  spouseId: number;
  partnerId: number;
  parents: number[];
  children: number[];
  hungryDays: number;
  workedToday: number;      // minutes worked today
  lastConversation: number; // minute
  orgs: number[];
  origin: string;           // 'born' | 'founder' | 'newcomer'
  settlementId: number;
  // spatial runtime state
  x: number; y: number;
  path: number[];           // flat [x0,y0,x1,y1,...]
  pathIdx: number;
  action: Action | null;
  facing: number;           // 0..3
  inside: number;           // building id if indoors, -1 outside
  talkingTo: number;
  bubble: string;
  bubbleUntil: number;
  nextThink: number;        // minute of next decision
  talk: { minute: number; withId: number; line: string; lines?: { by: number; text: string }[] }[];
  /** belief in the valley's spirit, 0–100 (absent in older saves until first loaded) */
  faith?: number;
  /** lines still to say in the current conversation (absent in older saves) */
  script?: { at: number; until: number; text: string }[];
  helpedFire: number;
}

export interface Household {
  id: number;
  name: string;
  members: number[];
  homeId: number;
  purse: number;
  pantry: Partial<Record<Good, number>>;
  furniture: number;
  foundedDay: number;
  wealthHistory: number[];
}

export interface Settlement {
  id: number; name: string; cx: number; cy: number; foundedDay: number; founder: string;
}

export type OrgKind = 'guild' | 'club' | 'movement' | 'council';

export interface Organization {
  id: number;
  kind: OrgKind;
  name: string;
  founderId: number;
  leaderId: number;
  members: number[];
  foundedDay: number;
  dissolvedDay: number;
  purpose: string;
  data: Record<string, number>;
}

export type EventCat = 'economy' | 'social' | 'family' | 'politics' | 'environment' | 'discovery' | 'conflict' | 'emergency' | 'migration' | 'construction' | 'intervention' | 'history' | 'spirit';

export interface SimEvent {
  id: number;
  minute: number;
  day: number;
  cat: EventCat;
  type: string;
  importance: number;   // 1 (minor) .. 5 (historic)
  actors: number[];     // agent ids
  x: number; y: number; // location (-1 if none)
  buildingId: number;
  businessId: number;
  text: string;         // grounded headline built from data at creation time
  detail: string;       // one-sentence elaboration
  causes: number[];
  consequences: number[];
  witnesses: number[];
  secret: boolean;      // only actors/witnesses know at first
  data: Record<string, number | string>;
}

export interface HistorySummary {
  id: number;
  year: number;
  season: number;
  fromDay: number;
  toDay: number;
  title: string;
  paragraphs: string[];
  eventIds: number[];
  stats: Record<string, number>;
}

export type Weather = 'clear' | 'cloudy' | 'rain' | 'storm' | 'snow' | 'fog';

export interface WorldState {
  w: number; h: number;
  tiles: Tile[];
  weather: Weather;
  weatherDays: number;   // consecutive days of current weather class
  temperature: number;
  drySpell: number;
  wind: number;          // 0..1
  fishStock: number;     // lake fish population 0..1200
  rev: number;           // increments when terrain/buildings change (render cache key)
}

export interface Market {
  stock: Record<Good, number>;
  price: Record<Good, number>;
  history: { day: number; price: Partial<Record<Good, number>>; stock: Partial<Record<Good, number>> }[];
  soldToday: Partial<Record<Good, number>>;
  boughtToday: Partial<Record<Good, number>>;
  demand: Record<Good, number>;   // EMA of daily units bought by consumers
}

export interface Village {
  name: string;
  elderId: number;
  taxRate: number;
  treasury: number;
  nextElection: number;
  lastElection: number;
  technologies: string[];
  reliefDays: number;
  candidates: number[];
  shortage: boolean;
  priceSpike: boolean;
  caravanEvery: number;
  festivalDay: number;
  /** the village's shared spirits, -20..20: lifted by festivals and good news, dragged down by deaths and disasters; fades daily (absent in older saves) */
  spirit?: number;
  stats: { day: number; pop: number; happiness: number; wealth: number; foodPrice: number; employed: number; businesses: number; treasury: number; gini: number }[];
}

export interface Intervention {
  minute: number;
  kind: string;
  params: Record<string, number | string>;
  eventId: number;
}

export interface SimState {
  version: number;
  seed: number;
  rng: [number, number, number, number];
  minute: number;
  world: WorldState;
  buildings: Building[];
  agents: Agent[];
  households: Household[];
  businesses: Business[];
  settlements: Settlement[];
  orgs: Organization[];
  events: SimEvent[];
  histories: HistorySummary[];
  market: Market;
  village: Village;
  interventions: Intervention[];
  nextId: { agent: number; building: number; household: number; business: number; event: number; org: number; settlement: number; history: number };
  timelineName: string;
  parentTimeline: string;
  branchMinute: number;
  /** the player's role as the valley's spirit (absent in older saves until first loaded) */
  spirit?: SpiritState;
}

export type PrayerKind = 'rain' | 'food' | 'customers' | 'work' | 'love' | 'comfort' | 'victory' | 'vengeance' | 'home';

export interface Prayer {
  id: number;
  kind: PrayerKind;
  agentId: number;
  /** another villager or business the prayer is about (-1 if none) */
  target: number;
  minute: number;
  expires: number;
  cost: number;
  text: string;
  /** the facts behind the prayer, as the player sees them */
  why: string[];
  /** who else answering would affect, if anyone */
  ripple: string;
  eventId: number;
}

export interface SpiritState {
  /** the game's rules: powers cost favor. Off = free sandbox. */
  rules: boolean;
  favor: number;
  prayers: Prayer[];
  nextId: number;
  answered: number;
  unanswered: number;
  /** while the player is away the spirit sleeps: no prayers, no penalties */
  asleep: boolean;
  forgotten: boolean;
  /** consecutive days with no believers */
  emptyDays: number;
  /** agent id → day of their last prayer */
  lastPrayer: Record<number, number>;
  /** an election candidate the spirit has smiled on, until a day */
  favored: { agentId: number; until: number } | null;
  shrineId: number;
  history: { day: number; believers: number; favor: number }[];
}

