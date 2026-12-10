import type { BuildingKind, BusinessKind, Good, Occupation, Skill } from './types';

export const MIN_PER_DAY = 1440;
export const DAYS_PER_SEASON = 7;
export const SEASONS_PER_YEAR = 4;
export const DAYS_PER_YEAR = DAYS_PER_SEASON * SEASONS_PER_YEAR;
export const SEASON_NAMES = ['Spring', 'Summer', 'Autumn', 'Winter'];
export const TICK = 10;               // minutes between needs updates / decisions
export const WALK_SPEED = 0.4;        // tiles per game minute on grass
export const ADULT_AGE = 16;
export const RETIRE_AGE = 66;
export const START_MINUTE = 6 * 60;   // day 0, 06:00

export const dayOf = (minute: number) => Math.floor(minute / MIN_PER_DAY);
export const hourOf = (minute: number) => (minute % MIN_PER_DAY) / 60;
export const seasonOf = (day: number) => Math.floor((((day % DAYS_PER_YEAR) + DAYS_PER_YEAR) % DAYS_PER_YEAR) / DAYS_PER_SEASON);
export const yearOf = (day: number) => Math.floor(day / DAYS_PER_YEAR) + 1;
export const dayOfSeason = (day: number) => ((((day % DAYS_PER_YEAR) + DAYS_PER_YEAR) % DAYS_PER_YEAR) % DAYS_PER_SEASON) + 1;
export const ageOf = (birthDay: number, day: number) => (day - birthDay) / DAYS_PER_YEAR;

export function dateLabel(minute: number): string {
  const d = dayOf(minute);
  return `${SEASON_NAMES[seasonOf(d)]} ${dayOfSeason(d)}, Year ${yearOf(d)}`;
}
export function clockLabel(minute: number): string {
  const m = ((minute % MIN_PER_DAY) + MIN_PER_DAY) % MIN_PER_DAY;
  const h = Math.floor(m / 60), mm = Math.floor(m % 60);
  const ap = h < 12 ? 'am' : 'pm';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${mm.toString().padStart(2, '0')} ${ap}`;
}

export const BASE_PRICE: Record<Good, number> = {
  grain: 1.5, produce: 2.4, fish: 3, bread: 3.5, wood: 3.5, stone: 4.5, ore: 7, tools: 24, furniture: 30, wares: 16,
};
export const NUTRITION: Partial<Record<Good, number>> = { bread: 1.0, fish: 1.0, produce: 0.8, grain: 0.4 };
export const SPOIL: Record<Good, number> = {
  grain: 0.003, produce: 0.035, fish: 0.1, bread: 0.06, wood: 0, stone: 0, ore: 0, tools: 0, furniture: 0, wares: 0,
};
export const GOOD_LABEL: Record<Good, string> = {
  grain: 'Grain', produce: 'Produce', fish: 'Fish', bread: 'Bread', wood: 'Timber', stone: 'Stone', ore: 'Iron ore',
  tools: 'Tools', furniture: 'Furniture', wares: 'Wares',
};
export const GOOD_ICON: Record<Good, string> = {
  grain: '🌾', produce: '🥕', fish: '🐟', bread: '🍞', wood: '🪵', stone: '🪨', ore: '⛏️', tools: '🔨', furniture: '🪑', wares: '🧵',
};

export interface BusinessDef {
  kind: BusinessKind;
  label: string;
  building: BuildingKind;
  occupation: Occupation;
  skill: Skill;
  maxWorkers: number;
  hours: [number, number];   // work hours start, end
  outdoor: boolean;
  startup: number;           // coins needed to start one
  outputs: Good[];
  sellsRetail: Good[];       // goods sold directly to customers at this shop
  wage: number;
}

export const BUSINESS_DEFS: Record<BusinessKind, BusinessDef> = {
  farm:      { kind: 'farm', label: 'Farm', building: 'farmhouse', occupation: 'farmer', skill: 'farming', maxWorkers: 4, hours: [6, 16], outdoor: true, startup: 90, outputs: ['grain', 'produce'], sellsRetail: [], wage: 11 },
  fishery:   { kind: 'fishery', label: 'Fishery', building: 'dock', occupation: 'fisher', skill: 'fishing', maxWorkers: 3, hours: [5, 13], outdoor: true, startup: 70, outputs: ['fish'], sellsRetail: [], wage: 11 },
  lumber:    { kind: 'lumber', label: 'Lumber camp', building: 'lumber', occupation: 'woodcutter', skill: 'woodcraft', maxWorkers: 4, hours: [7, 16], outdoor: true, startup: 70, outputs: ['wood'], sellsRetail: [], wage: 11 },
  quarry:    { kind: 'quarry', label: 'Quarry', building: 'quarry', occupation: 'quarrier', skill: 'masonry', maxWorkers: 3, hours: [7, 16], outdoor: true, startup: 80, outputs: ['stone'], sellsRetail: [], wage: 12 },
  mine:      { kind: 'mine', label: 'Iron mine', building: 'mine', occupation: 'miner', skill: 'masonry', maxWorkers: 3, hours: [7, 16], outdoor: true, startup: 100, outputs: ['ore'], sellsRetail: [], wage: 13 },
  bakery:    { kind: 'bakery', label: 'Bakery', building: 'bakery', occupation: 'baker', skill: 'cooking', maxWorkers: 2, hours: [5, 13], outdoor: false, startup: 110, outputs: ['bread'], sellsRetail: ['bread'], wage: 12 },
  tavern:    { kind: 'tavern', label: 'Tavern', building: 'tavern', occupation: 'innkeeper', skill: 'cooking', maxWorkers: 2, hours: [11, 23], outdoor: false, startup: 140, outputs: [], sellsRetail: [], wage: 11 },
  smithy:    { kind: 'smithy', label: 'Smithy', building: 'smithy', occupation: 'smith', skill: 'smithing', maxWorkers: 2, hours: [7, 16], outdoor: false, startup: 130, outputs: ['tools'], sellsRetail: ['tools'], wage: 13 },
  carpentry: { kind: 'carpentry', label: 'Carpentry', building: 'carpentry', occupation: 'carpenter', skill: 'carpentry', maxWorkers: 3, hours: [7, 16], outdoor: false, startup: 110, outputs: ['furniture'], sellsRetail: ['furniture'], wage: 12 },
  store:     { kind: 'store', label: 'General store', building: 'store', occupation: 'merchant', skill: 'trade', maxWorkers: 2, hours: [8, 18], outdoor: false, startup: 150, outputs: [], sellsRetail: ['wares'], wage: 12 },
};

export const BUILDING_FOOTPRINT: Record<BuildingKind, [number, number]> = {
  house: [2, 2], cottage: [2, 2], farmhouse: [3, 2], hall: [3, 3], market: [1, 1], tavern: [3, 2], bakery: [2, 2],
  smithy: [2, 2], carpentry: [3, 2], store: [2, 2], mill: [2, 2], lumber: [2, 2], quarry: [2, 2], mine: [2, 2],
  dock: [1, 2], well: [1, 1], shop: [2, 2], shrine: [1, 1],
};

export const BUILDING_LABEL: Record<BuildingKind, string> = {
  house: 'House', cottage: 'Cottage', farmhouse: 'Farmhouse', hall: 'Town hall', market: 'Market stall', tavern: 'Tavern',
  bakery: 'Bakery', smithy: 'Smithy', carpentry: 'Carpentry', store: 'General store', mill: 'Windmill',
  lumber: 'Lumber camp', quarry: 'Quarry', mine: 'Iron mine', dock: 'Fishing dock', well: 'Well', shop: 'Empty shopfront', shrine: 'Shrine',
};

/** Construction cost (worker-minutes, wood, stone, coins) */
export const BUILD_COST: Partial<Record<BuildingKind, { work: number; wood: number; stone: number }>> = {
  house: { work: 2400, wood: 24, stone: 12 },
  cottage: { work: 1800, wood: 18, stone: 6 },
  farmhouse: { work: 2600, wood: 26, stone: 10 },
  shop: { work: 2600, wood: 22, stone: 18 },
  well: { work: 700, wood: 2, stone: 14 },
  shrine: { work: 900, wood: 4, stone: 16 },
  tavern: { work: 3400, wood: 32, stone: 18 },
  bakery: { work: 2600, wood: 18, stone: 20 },
  smithy: { work: 2600, wood: 16, stone: 24 },
  carpentry: { work: 2600, wood: 26, stone: 10 },
  store: { work: 2600, wood: 22, stone: 16 },
  lumber: { work: 1600, wood: 16, stone: 4 },
  quarry: { work: 1600, wood: 10, stone: 4 },
  mine: { work: 2000, wood: 18, stone: 6 },
  dock: { work: 1400, wood: 16, stone: 0 },
  mill: { work: 2800, wood: 26, stone: 14 },
  hall: { work: 4000, wood: 30, stone: 34 },
  market: { work: 400, wood: 6, stone: 0 },
};

export const OCC_LABEL: Record<Occupation, string> = {
  farmer: 'Farmer', fisher: 'Fisher', woodcutter: 'Woodcutter', quarrier: 'Quarrier', miner: 'Miner', baker: 'Baker',
  smith: 'Blacksmith', carpenter: 'Carpenter', innkeeper: 'Innkeeper', merchant: 'Merchant', laborer: 'Laborer',
  unemployed: 'Out of work', child: 'Child', student: 'Apprentice', retired: 'Retired',
};

export const TECHNOLOGIES: Record<string, { label: string; desc: string; icon: string }> = {
  iron_plough: { label: 'Iron Plough', desc: 'Farm output +35%', icon: '🌾' },
  crop_rotation: { label: 'Crop Rotation', desc: 'Fields keep their fertility; winter farm output doubles', icon: '🔄' },
  fishing_nets: { label: 'Weighted Nets', desc: 'Fishery output +40%', icon: '🎣' },
  water_mill: { label: 'Water Mill', desc: 'Bakers turn grain into bread 50% faster', icon: '💧' },
  bellows: { label: 'Bellows Forge', desc: 'Smithy output +50%', icon: '🔥' },
  bookkeeping: { label: 'Bookkeeping', desc: 'Businesses manage costs better; fewer failures', icon: '📒' },
  notice_board: { label: 'Notice Board', desc: 'News spreads twice as fast and more accurately', icon: '📜' },
  herbal_medicine: { label: 'Herbal Medicine', desc: 'Fewer deaths from illness and old age', icon: '🌿' },
};

export const AMBITION_LABEL: Record<string, string> = {
  own_business: 'Run a business of their own', wealth: 'Become wealthy', family: 'Raise a large family',
  leadership: 'Lead Westhaven', mastery: 'Master their craft', community: 'Be loved by the community',
  romance: 'Find true love', wanderlust: 'See the world beyond the valley', comfort: 'Live a quiet, comfortable life',
};
