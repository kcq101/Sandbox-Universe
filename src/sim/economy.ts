// Economic system: production, the village exchange, retail competition, wages, prices, trade caravans.
// Every coin and unit is conserved except at the edges of the world (caravan trade).
import type { Sim } from './sim';
import type { Agent, Business, Good, Household } from './types';
import { FOODS, GOODS } from './types';
import { BASE_PRICE, BUSINESS_DEFS, GOOD_LABEL, NUTRITION, SPOIL, dayOfSeason, seasonOf } from './constants';
import { clamp } from './rng';
import { fullName, getRel } from './people';
import { ageNow, resetDailyCounters } from './agents';

const tech = (sim: Sim, t: string) => sim.s.village.technologies.includes(t);
const add = (inv: Partial<Record<Good, number>>, g: Good, q: number) => { inv[g] = Math.max(0, (inv[g] ?? 0) + q); };

function taxed(sim: Sim, biz: Business, amount: number) {
  const tax = amount * sim.s.village.taxRate;
  sim.s.village.treasury += tax;
  biz.cash += amount - tax;
  biz.todayIncome += amount - tax;
}

// ------------------------------------------------------------------ production

export function produce(sim: Sim, a: Agent, biz: Business, minutes: number) {
  const def = BUSINESS_DEFS[biz.kind];
  const w = sim.s.world;
  const skill = a.skills[def.skill];
  const age = ageNow(sim, a);
  const apprentice = age < 16 ? 0.5 : 1;
  const skillF = (0.55 + (skill / 100) * 0.9) * apprentice;
  const usesTools = biz.kind !== 'tavern' && biz.kind !== 'store';
  const toolF = usesTools ? ((biz.inventory.tools ?? 0) > 0.02 ? 1.2 : 0.82) : 1;
  const k = (minutes / 480) * skillF * toolF;
  const season = seasonOf(sim.day);
  const weather = w.weather;
  const outdoorW = weather === 'storm' ? 0.45 : weather === 'snow' ? 0.7 : weather === 'rain' ? 0.9 : 1;
  let made = 0;
  switch (biz.kind) {
    case 'farm': {
      let fert = 0.5;
      if (biz.fields.length) { fert = 0; for (const ti of biz.fields) fert += w.tiles[ti].fert; fert /= biz.fields.length; }
      const fieldF = Math.min(1.2, biz.fields.length / 18) * (0.4 + fert);
      const seasonF = [0.8, 1.1, 1.5, tech(sim, 'crop_rotation') ? 0.25 : 0.12][season];
      const drought = (sim.s.world.drySpell >= 6 && season === 1) ? 0.5 : 1;
      const m = k * fieldF * seasonF * outdoorW * drought * (tech(sim, 'iron_plough') ? 1.35 : 1);
      add(biz.inventory, 'grain', 3.4 * m); add(biz.inventory, 'produce', 2.3 * m);
      made = 5.7 * m;
      break;
    }
    case 'fishery': {
      const stockF = clamp(w.fishStock / 700, 0.12, 1.3);
      const m = k * stockF * [1, 1.1, 1, 0.45][season] * (weather === 'storm' ? 0.25 : 1) * (tech(sim, 'fishing_nets') ? 1.4 : 1);
      const fish = 5 * m;
      w.fishStock = Math.max(0, w.fishStock - fish);
      add(biz.inventory, 'fish', fish); made = fish;
      break;
    }
    case 'lumber': case 'quarry': case 'mine': {
      const act = a.action!;
      const t = w.tiles[act.ty * w.w + act.tx];
      const good: Good = biz.kind === 'lumber' ? 'wood' : biz.kind === 'quarry' ? 'stone' : 'ore';
      const rate = biz.kind === 'lumber' ? 5 : biz.kind === 'quarry' ? 3.6 : 2.6;
      const ok = biz.kind === 'lumber' ? t && t.tree > 0 && t.res > 0 : t && t.res > 0 && (t.t === 'rock' || t.t === 'ore');
      if (!ok) break;
      const out = rate * k * outdoorW;
      add(biz.inventory, good, out); made = out;
      t.res = Math.max(0, t.res - out * (biz.kind === 'lumber' ? 3.2 : 0.9));
      if (t.res <= 0) {
        if (biz.kind === 'lumber') { t.tree = 0; t.t = 'grass'; t.deco = 7; }
        else { t.t = 'path'; t.deco = 2; }
        w.rev++;
        a.nextThink = sim.s.minute; // find a new spot
        if (a.action) a.action.until = sim.s.minute;
      }
      break;
    }
    case 'bakery': {
      const can = 16 * k * (tech(sim, 'water_mill') ? 1.5 : 1);
      const grain = biz.inventory.grain ?? 0;
      const out = Math.min(can, grain);
      add(biz.inventory, 'grain', -out); add(biz.inventory, 'bread', out); made = out;
      break;
    }
    case 'smithy': {
      const can = 0.75 * k * (tech(sim, 'bellows') ? 1.5 : 1);
      const out = Math.min(can, (biz.inventory.ore ?? 0) / 1.2, (biz.inventory.wood ?? 0) / 0.5);
      add(biz.inventory, 'ore', -out * 1.2); add(biz.inventory, 'wood', -out * 0.5); add(biz.inventory, 'tools', out); made = out;
      break;
    }
    case 'carpentry': {
      const out = Math.min(0.6 * k, (biz.inventory.wood ?? 0) / 3);
      add(biz.inventory, 'wood', -out * 3); add(biz.inventory, 'furniture', out); made = out;
      break;
    }
  }
  biz.produced += made;
  if (usesTools) add(biz.inventory, 'tools', -(minutes / 480) * 0.045);
  const sk = def.skill;
  a.skills[sk] = clamp(a.skills[sk] + 0.035 * (1 - a.skills[sk] / 115), 0, 100);
}

/** Construction labour. Carpenters' work is billed to the project; laborers are paid from project funds. */
export function constructionWork(sim: Sim, a: Agent, minutes: number) {
  const site = a.action && a.action.kind === 'build' ? sim.building(a.action.data) :
    sim.s.buildings.find((b) => !b.built && !b.removed && b.construction && b.construction.workLeft > 0);
  if (!site || !site.construction) return;
  const c = site.construction;
  const materialsReady = c.wood <= 0.01 && c.stone <= 0.01;
  const eff = (0.6 + a.skills.carpentry / 120) * (materialsReady ? 1 : 0.35);
  c.workLeft = Math.max(0, c.workLeft - minutes * eff);
  a.skills.carpentry = clamp(a.skills.carpentry + 0.03, 0, 100);
  const pay = Math.min(c.funds, minutes * 0.024);
  if (pay > 0) {
    c.funds -= pay;
    const biz = sim.business(a.businessId);
    if (biz && biz.kind === 'carpentry') { biz.cash += pay; biz.todayIncome += pay; }
    else { const hh = sim.household(a.householdId); if (hh) hh.purse += pay; }
  }
}

// ------------------------------------------------------------------ exchange & retail

function marketPrice(sim: Sim, g: Good) { return sim.s.market.price[g]; }

/** Household buys raw food at the market stalls (the village exchange). */
export function buyFood(sim: Sim, a: Agent, hh: Household, frac: number) {
  const m = sim.s.market;
  const members = hh.members.length;
  const have = FOODS.reduce((t, g) => t + (hh.pantry[g] ?? 0), 0);
  let want = Math.max(0, members * 3 - have) * frac;
  if (want <= 0.2) return;
  const desperate = have < 0.5;
  let budget = desperate ? hh.purse : Math.max(0, hh.purse - members * 4) * 0.8 + Math.min(hh.purse, members * 3);
  // value for money: nutrition per coin
  const opts: Good[] = ['fish', 'produce', 'grain'];
  opts.sort((x, y) => (NUTRITION[y]! / marketPrice(sim, y)) - (NUTRITION[x]! / marketPrice(sim, x)));
  for (const g of opts) {
    if (want <= 0 || budget <= 0.5) break;
    const price = marketPrice(sim, g);
    const units = Math.min(m.stock[g], want / NUTRITION[g]!, budget / price);
    if (units < 0.05) continue;
    const cost = units * price;
    m.stock[g] -= units; hh.purse -= cost; budget -= cost; sim.s.village.treasury += cost;
    add(hh.pantry, g, units);
    want -= units * NUTRITION[g]!;
    m.boughtToday[g] = (m.boughtToday[g] ?? 0) + units;
  }
}

export function buyRetail(sim: Sim, a: Agent, hh: Household, biz: Business, good: Good, qty: number) {
  const price = biz.prices[good] ?? BASE_PRICE[good];
  const reserve = good === 'bread' ? 0 : 60;
  const affordable = Math.floor(Math.max(0, hh.purse - reserve) / price * 10) / 10;
  const units = Math.min(qty, biz.inventory[good] ?? 0, affordable);
  if (units < 0.5) return;
  let cost = units * price;
  // dishonest shopkeepers sometimes shortchange customers — the customer notices and remembers
  const owner = sim.agent(biz.ownerId);
  if (owner && owner.traits.honesty < 0.3 && sim.rng.chance(0.05)) {
    cost *= 1.4;
    const ev = sim.addEvent({ cat: 'economy', type: 'shortchanged', importance: 2, text: `${fullName(a)} says ${fullName(owner)} overcharged them at ${biz.name}`, actors: [a.id, owner.id], buildingId: biz.buildingId, businessId: biz.id, witnesses: [] });
    const r = getRel(a, owner.id); r.trust = clamp(r.trust - 15, -100, 100); r.rivalry = clamp(r.rivalry + 6, 0, 100);
    sim.remember(a, `Was overcharged by ${owner.first}`, -0.5, 0.6, [owner.id], ev.id);
    biz.reputation = clamp(biz.reputation - 4, 0, 100);
  }
  biz.inventory[good] = (biz.inventory[good] ?? 0) - units;
  hh.purse -= cost;
  taxed(sim, biz, cost);
  biz.todaySales += units;
  if (good === 'bread') add(hh.pantry, 'bread', units);
  else if (good === 'furniture') { hh.furniture += units; sim.remember(a, `Bought new furniture from ${biz.name}`, 0.3, 0.3); }
  else if (good === 'wares') { a.needs.fun = clamp(a.needs.fun + 25, 0, 100); }
  else if (good === 'tools') { /* households don't use tools */ }
  biz.reputation = clamp(biz.reputation + 0.3, 0, 100);
}

export function tavernMeal(sim: Sim, a: Agent, biz: Business) {
  const hh = sim.household(a.householdId);
  if (!hh || hh.purse < biz.mealPrice) return;
  for (const g of FOODS) {
    if ((biz.inventory[g] ?? 0) >= 0.5) {
      add(biz.inventory, g, -0.5);
      hh.purse -= biz.mealPrice;
      taxed(sim, biz, biz.mealPrice);
      biz.todaySales += 1;
      a.needs.hunger = clamp(a.needs.hunger + 55, 0, 100);
      a.needs.fun = clamp(a.needs.fun + 8, 0, 100);
      return;
    }
  }
}

// ------------------------------------------------------------------ hourly

export function hourlyEconomy(sim: Sim) {
  const h = Math.round(sim.hour);
  if (h === 6) buyInputs(sim);
  if (h === 13 || h === 18) sellToExchange(sim);
  completeConstruction(sim);
}

function buyInputs(sim: Sim) {
  const m = sim.s.market;
  for (const biz of sim.s.businesses) {
    if (!biz.open) continue;
    const staff = Math.max(1, biz.employees.length);
    const needs: [Good, number][] = [];
    const pop = sim.s.agents.reduce((t, a) => t + (a.alive ? 1 : 0), 0);
    const bakeries = Math.max(1, sim.s.businesses.filter((b) => b.open && b.kind === 'bakery').length);
    if (biz.kind === 'bakery' && (biz.inventory.bread ?? 0) < (pop * 0.7) / bakeries) needs.push(['grain', Math.min(16 * staff, (pop * 0.8) / bakeries)]);
    if (biz.kind === 'smithy' && (biz.inventory.tools ?? 0) < 5) needs.push(['ore', 1.4 * staff], ['wood', 0.6 * staff]);
    if (biz.kind === 'carpentry' && (biz.inventory.furniture ?? 0) < 4) needs.push(['wood', 2.5 * staff]);
    if (biz.kind === 'tavern') needs.push(['produce', 6], ['fish', 4], ['grain', 5]); // grain for brewing ale
    for (const [g, target] of needs) {
      const want = Math.max(0, target - (biz.inventory[g] ?? 0));
      const price = m.price[g];
      const units = Math.min(want, m.stock[g], Math.max(0, biz.cash - 5) / price);
      if (units < 0.2) continue;
      m.stock[g] -= units; biz.cash -= units * price; biz.todayExpense += units * price; sim.s.village.treasury += units * price;
      add(biz.inventory, g, units);
      m.boughtToday[g] = (m.boughtToday[g] ?? 0) + units;
    }
  }
}

/** Raw producers sell output to the village exchange; the treasury acts as market-maker. */
function sellToExchange(sim: Sim) {
  const m = sim.s.market;
  const v = sim.s.village;
  for (const biz of sim.s.businesses) {
    if (!biz.open) continue;
    const def = BUSINESS_DEFS[biz.kind];
    if (def.sellsRetail.length || biz.kind === 'tavern' || biz.kind === 'store') continue;
    for (const g of def.outputs) {
      const units = biz.inventory[g] ?? 0;
      if (units < 0.5) continue;
      const room = Math.max(0, storeTarget(sim, g) - m.stock[g]);
      const bid = m.price[g] * 0.9;
      const stockpiling = g === 'grain' && m.stock[g] < storeTarget(sim, g);
      const affordable = (Math.max(0, v.treasury - (stockpiling ? 40 : 100)) * (stockpiling ? 0.75 : 0.35)) / bid;
      const sold = Math.min(units, room, affordable);
      if (sold < 0.2) continue;
      biz.inventory[g] = units - sold;
      m.stock[g] += sold;
      v.treasury -= sold * bid;
      taxed(sim, biz, sold * bid);
      m.soldToday[g] = (m.soldToday[g] ?? 0) + sold;
    }
  }
}

/** Stock level that feels "normal" for pricing purposes (a few days of consumption). */
function marketTarget(sim: Sim, g: Good) {
  const pop = sim.s.agents.reduce((t, a) => t + (a.alive ? 1 : 0), 0);
  const min: Partial<Record<Good, number>> = { grain: pop * 1.5, produce: pop * 0.5, fish: pop * 0.25, wood: 25, stone: 18, ore: 10 };
  return Math.max(min[g] ?? 5, sim.s.market.demand[g] * 4);
}
/** How much the exchange is willing to hold. Grain is the winter store, stockpiled through summer and autumn. */
function storeTarget(sim: Sim, g: Good) {
  const pop = sim.s.agents.reduce((t, a) => t + (a.alive ? 1 : 0), 0);
  const season = seasonOf(sim.day);
  if (g === 'grain') return Math.max(marketTarget(sim, g), [pop * 2.5, pop * 5, pop * 10, pop * 2][season]);
  return marketTarget(sim, g) * 2.5;
}

function completeConstruction(sim: Sim) {
  for (const b of sim.s.buildings) {
    if (b.built || b.removed || !b.construction) continue;
    const c = b.construction;
    if (c.workLeft <= 0 && c.wood <= 0.01 && c.stone <= 0.01) {
      b.built = true;
      b.condition = 1;
      const ev = sim.addEvent({ cat: 'construction', type: 'built', importance: 2, text: `Builders finished the new ${b.name.toLowerCase().startsWith('the ') ? b.name.slice(4) : b.name}`, buildingId: b.id, data: { purpose: c.purpose } });
      // leftover funds return to the sponsor
      const purpose = c.purpose;
      b.construction = null;
      sim.s.world.rev++;
      onBuilt(sim, b.id, purpose, ev.id, c.funds, c.sponsor);
    }
  }
}

// late import to avoid a cycle at module-eval time
import { onBuilt } from './society';

// ------------------------------------------------------------------ end of day

export function endOfDayEconomy(sim: Sim) {
  const s = sim.s;
  const m = s.market;
  const day = sim.day;
  sellToExchange(sim);

  // materials for construction sites
  for (const b of s.buildings) {
    if (b.built || b.removed || !b.construction) continue;
    const c = b.construction;
    for (const g of ['wood', 'stone'] as const) {
      const need = c[g];
      if (need <= 0) continue;
      const price = m.price[g];
      const units = Math.min(need, m.stock[g], c.funds / price);
      if (units <= 0) continue;
      m.stock[g] -= units; c[g] -= units; c.funds -= units * price; s.village.treasury += units * price;
      m.boughtToday[g] = (m.boughtToday[g] ?? 0) + units;
    }
  }

  for (const biz of s.businesses) {
    if (!biz.open) continue;
    const owner = sim.agent(biz.ownerId);
    // wages
    for (const id of biz.employees) {
      if (id === biz.ownerId) continue;
      const a = sim.agent(id);
      if (!a || !a.alive) continue;
      const showed = a.workedToday >= 120 || ageNow(sim, a) < 16 && a.workedToday > 0;
      if (!showed) continue;
      // farm and fishing hands are kept on reduced winter pay
      const winterCut = seasonOf(day) === 3 && (biz.kind === 'farm' || biz.kind === 'fishery') ? 0.35 : 1;
      const wage = (ageNow(sim, a) < 16 ? biz.wage * 0.4 : biz.wage) * winterCut;
      const hh = sim.household(a.householdId);
      if (biz.cash >= wage) {
        biz.cash -= wage; biz.todayExpense += wage;
        if (hh) hh.purse += wage;
        if (a.businessId === biz.id) biz.unpaidDays = Math.max(0, biz.unpaidDays - 1);
      } else {
        biz.unpaidDays++;
        if (owner) { const r = getRel(a, owner.id); r.trust = clamp(r.trust - 5, -100, 100); }
        sim.remember(a, `Went unpaid at ${biz.name}`, -0.4, 0.45, [biz.ownerId]);
      }
    }
    // tools
    const usesTools = biz.kind !== 'tavern' && biz.kind !== 'store';
    if (usesTools && (biz.inventory.tools ?? 0) < 0.3) {
      const smith = s.businesses.find((x) => x.open && x.kind === 'smithy' && x.id !== biz.id && (x.inventory.tools ?? 0) >= 1);
      if (smith) {
        const price = smith.prices.tools ?? BASE_PRICE.tools;
        if (biz.cash > price + 10) {
          biz.cash -= price; biz.todayExpense += price;
          smith.inventory.tools = (smith.inventory.tools ?? 0) - 1; taxed(sim, smith, price); smith.todaySales += 1;
          add(biz.inventory, 'tools', 1);
        }
      }
    }
    // loan repayments to the treasury
    if (biz.debt > 0 && biz.cash > 30) { const pay = Math.min(biz.debt, 3 + biz.todayIncome * 0.05); biz.debt -= pay; biz.cash -= pay; biz.todayExpense += pay; s.village.treasury += pay; }
    // owner draw / owner support (seasonal trades keep a bigger cushion for winter)
    const staff = biz.employees.filter((id) => id !== biz.ownerId).length;
    const seasonal = biz.kind === 'farm' || biz.kind === 'fishery';
    const reserve = biz.wage * (staff + 1) * (seasonal ? 6 : 3) + 40;
    const oh = owner ? sim.household(owner.householdId) : undefined;
    if (oh) {
      if (biz.cash > reserve) { const draw = (biz.cash - reserve) * 0.5; biz.cash -= draw; oh.purse += draw; }
      else if (biz.cash < 0 && oh.purse > 40) { const put = Math.min(oh.purse - 30, -biz.cash + 20); oh.purse -= put; biz.cash += put; }
    }
    // retail price setting: respond to stock & sales
    const def = BUSINESS_DEFS[biz.kind];
    // retail pricing: unit cost × a markup that rises when goods sell out and falls when they pile up
    if (def.sellsRetail.length) {
      const g = def.sellsRetail[0];
      const inv = biz.inventory[g] ?? 0;
      const sold = biz.todaySales;
      const greed = owner ? (owner.traits.ambition - owner.traits.agreeableness) * 0.25 : 0;
      if (inv < 1 && sold > 0) biz.markup += 0.04;
      else if (inv > Math.max(6, sold * 3)) biz.markup -= 0.05;
      biz.markup = clamp(biz.markup, 1.05 + Math.max(0, greed * 0.5), 1.75 + greed);
      for (const gg of def.sellsRetail) biz.prices[gg] = Math.round(costFloor(sim, biz, gg) * biz.markup * 100) / 100;
    }
    if (biz.kind === 'tavern') {
      // a meal is half a portion of produce or fish plus the cook's time, marked up like any shop:
      // the markup creeps up while the tables are full and falls when they are empty
      const cost = ((m.price.produce + m.price.fish) / 2) * 0.5 + biz.wage / 10;
      const greed = owner ? (owner.traits.ambition - owner.traits.agreeableness) * 0.25 : 0;
      if (biz.todaySales > 6) biz.markup += 0.03; else if (biz.todaySales < 2) biz.markup -= 0.04;
      biz.markup = clamp(biz.markup, 1.2, 1.9 + greed);
      biz.mealPrice = Math.round(cost * biz.markup * 100) / 100;
    }
    // ledger
    const profit = biz.todayIncome - biz.todayExpense - (staff === 0 ? 0 : 0);
    biz.ledger.push({ day, income: Math.round(biz.todayIncome * 10) / 10, expense: Math.round(biz.todayExpense * 10) / 10, cash: Math.round(biz.cash) });
    if (biz.ledger.length > 28) biz.ledger.shift();
    const last3 = biz.ledger.slice(-3).reduce((t, l) => t + l.income - l.expense, 0);
    const losing = last3 < -3 || (biz.produced < 0.3 && biz.todaySales < 0.3 && def.outputs.length > 0 && sim.s.world.weather !== 'storm');
    void profit;
    const offSeason = (biz.kind === 'farm' || biz.kind === 'fishery') && seasonOf(day) === 3;
    biz.daysLosing = losing && !offSeason ? biz.daysLosing + 1 : Math.max(0, biz.daysLosing - (tech(sim, 'bookkeeping') ? 2 : 1));
    biz.todayIncome = 0; biz.todayExpense = 0; biz.todaySales = 0; biz.produced = 0;
  }

  importStaples(sim);

  // market prices follow stock vs demand
  for (const g of GOODS) {
    const bought = m.boughtToday[g] ?? 0;
    m.demand[g] = m.demand[g] * 0.8 + bought * 0.2;
    const target = marketTarget(sim, g);
    const ratio = Math.pow((target + 4) / (m.stock[g] + 4), 0.55);
    // raw materials can always be sold to outside traders, which puts a floor under their price
    const floor = g === 'wood' || g === 'stone' || g === 'ore' ? 0.85 : 0.45;
    const p = BASE_PRICE[g] * clamp(ratio, floor, 3.5);
    m.price[g] = Math.round((m.price[g] * 0.65 + p * 0.35) * 100) / 100;
  }
  m.history.push({ day, price: { ...m.price }, stock: Object.fromEntries(GOODS.map((g) => [g, Math.round(m.stock[g])])) });
  if (m.history.length > 112) m.history.shift();
  m.soldToday = {}; m.boughtToday = {};

  // spoilage
  for (const g of GOODS) {
    const sp = SPOIL[g];
    if (!sp) continue;
    m.stock[g] *= 1 - sp;
    for (const biz of s.businesses) if (biz.inventory[g]) biz.inventory[g]! *= 1 - sp;
    for (const hh of s.households) if (hh.pantry[g]) hh.pantry[g]! *= 1 - sp;
  }

  // weekly trade caravan
  if (dayOfSeason(day) === 3 || dayOfSeason(day) === 6) caravan(sim, -1);

  // weekly hearth tax on household savings above a comfortable floor, steeper on large fortunes
  // (a quarter of the market tax rate on savings from 60 to 300 coins, three quarters of it above 300)
  if (dayOfSeason(day) === 7) for (const hh of s.households) {
    if (!hh.members.length) continue;
    const t = (Math.max(0, Math.min(hh.purse, 300) - 60) * 0.25 + Math.max(0, hh.purse - 300) * 0.75) * s.village.taxRate;
    hh.purse -= t; s.village.treasury += t;
  }
  // and, the same day, alms for families with nothing, paid from whatever the treasury holds above a reserve
  if (dayOfSeason(day) === 7 && s.village.treasury > 400) {
    const poor = s.households.filter((h) => h.members.length && h.purse < 15).sort((a, b) => a.purse - b.purse);
    let paid = 0, n = 0;
    for (const h of poor) {
      const amt = Math.round(Math.min(10 * h.members.length, (s.village.treasury - 400) * 0.1));
      if (amt < 3) break;
      h.purse += amt; s.village.treasury -= amt; paid += amt; n++;
    }
    if (n) {
      const well = s.buildings.find((b) => b.kind === 'well');
      sim.addEvent({ cat: 'politics', type: 'alms', importance: 1, noBeliefs: true, text: `The village paid ${paid} coins in alms to ${n === 1 ? 'one poor household' : `${n} poor households`}`, x: well?.door.x ?? -1, y: well?.door.y ?? -1, data: { paid, households: n } });
    }
  }
  // furniture slowly wears out
  for (const hh of s.households) hh.furniture = Math.max(0, hh.furniture * 0.993);

  // household wealth tracking
  for (const hh of s.households) {
    if (!hh.members.length) continue;
    hh.wealthHistory.push(Math.round(hh.purse));
    if (hh.wealthHistory.length > 28) hh.wealthHistory.shift();
  }
  checkShortages(sim);
  resetDailyCounters(sim);
}

export function costFloor(sim: Sim, biz: Business, g: Good): number {
  const m = sim.s.market;
  const wage = biz.wage;
  switch (g) {
    case 'bread': return m.price.grain + wage / 16;
    case 'tools': return m.price.ore * 1.2 + m.price.wood * 0.5 + wage / 1.6;
    case 'furniture': return m.price.wood * 3 + wage / 0.9;
    case 'wares': return BASE_PRICE.wares * 0.7;
    default: return BASE_PRICE[g] * 0.5;
  }
}

export function caravan(sim: Sim, causeId: number) {
  const s = sim.s;
  const m = s.market;
  const v = s.village;
  const pop = s.agents.filter((a) => a.alive).length;
  const sold: string[] = [], bought: string[] = [];
  let income = 0, spend = 0;
  for (const g of ['grain', 'produce', 'fish', 'wood', 'stone', 'ore'] as Good[]) {
    const target = storeTarget(sim, g);
    if (m.stock[g] > target * 1.15) {
      const units = (m.stock[g] - target) * 0.8;
      m.stock[g] -= units; income += units * BASE_PRICE[g] * (g === 'wood' || g === 'stone' || g === 'ore' ? 0.9 : 0.75); sold.push(`${Math.round(units)} ${GOOD_LABEL[g].toLowerCase()}`);
    }
  }
  const foodStock = m.stock.produce + m.stock.fish + m.stock.grain * 0.4;
  if (foodStock < pop * 2.2) {
    const units = Math.min(pop * 3 - foodStock, (v.treasury * 0.5) / (BASE_PRICE.produce * 1.5));
    if (units > 1) {
      const half = units / 2;
      m.stock.produce += half; m.stock.grain += half;
      spend += half * BASE_PRICE.produce * 1.5 + half * BASE_PRICE.grain * 1.5;
      bought.push(`${Math.round(units)} sacks of food`);
    }
  }
  for (const g of ['wood', 'stone'] as Good[]) {
    if (m.stock[g] < 8 && v.treasury > 200) { m.stock[g] += 12; spend += 12 * BASE_PRICE[g] * 1.4; bought.push(`12 ${GOOD_LABEL[g].toLowerCase()}`); }
  }
  v.treasury += income - spend;
  // shops restock directly from the caravan, and traders buy up business surpluses at outside prices
  let fromBiz = 0;
  for (const biz of s.businesses) {
    if (!biz.open) continue;
    const keep: Partial<Record<Good, number>> = { tools: 4, furniture: 4, fish: 6, wood: 8, stone: 6, ore: 6, produce: 12 };
    for (const g of Object.keys(keep) as Good[]) {
      if (biz.kind === 'smithy' && g !== 'tools') continue;
      if (biz.kind === 'carpentry' && g !== 'furniture') continue;
      if (biz.kind === 'bakery' || biz.kind === 'tavern' || biz.kind === 'store') continue;
      const extra = (biz.inventory[g] ?? 0) - keep[g]!;
      if (extra < 1) continue;
      const pay = extra * BASE_PRICE[g] * (g === 'wood' || g === 'stone' || g === 'ore' ? 0.85 : g === 'tools' || g === 'furniture' ? 0.7 : 0.5);
      biz.inventory[g] = keep[g]!; taxed(sim, biz, pay); fromBiz += pay;
    }
    if (biz.kind === 'store') {
      const units = Math.max(0, 10 - (biz.inventory.wares ?? 0));
      const cost = units * BASE_PRICE.wares * 0.62;
      const affordable = Math.min(units, Math.max(0, biz.cash - 10) / (BASE_PRICE.wares * 0.62));
      if (affordable > 0.5) { add(biz.inventory, 'wares', affordable); biz.cash -= affordable * BASE_PRICE.wares * 0.62; biz.todayExpense += affordable * BASE_PRICE.wares * 0.62; }
      void cost;
    }
    const usesTools = biz.kind !== 'tavern' && biz.kind !== 'store';
    const smithExists = s.businesses.some((x) => x.open && x.kind === 'smithy' && (x.inventory.tools ?? 0) >= 1);
    if (usesTools && !smithExists && (biz.inventory.tools ?? 0) < 0.3 && biz.cash > BASE_PRICE.tools * 1.6 + 10) {
      biz.cash -= BASE_PRICE.tools * 1.6; biz.todayExpense += BASE_PRICE.tools * 1.6; add(biz.inventory, 'tools', 1);
    }
  }
  const well = s.buildings.find((b) => b.kind === 'well');
  const parts: string[] = [];
  if (fromBiz > 1) sold.push(`${Math.round(fromBiz)} coins' worth of local goods`);
  if (sold.length) parts.push(`bought ${sold.join(', ')}`);
  if (bought.length) parts.push(`sold the village ${bought.join(', ')}`);
  const big = bought.length > 0 && foodStock < pop;
  sim.addEvent({
    cat: 'economy', type: 'caravan', importance: big ? 2 : 1,
    text: parts.length ? `A trade caravan ${parts.join(' and ')}` : 'A trade caravan passed through with little business',
    detail: `The treasury ${income - spend >= 0 ? 'gained' : 'spent'} ${Math.abs(Math.round(income - spend))} coins.`,
    x: well?.door.x ?? -1, y: well?.door.y ?? -1, causes: causeId >= 0 ? [causeId] : [], noBeliefs: !big,
    data: { income: Math.round(income), spend: Math.round(spend) },
  });
}

/**
 * When the village store runs low (above all in winter), the treasury buys grain and produce from
 * lowland traders at a premium and sells them on at the usual stall price. The treasury eats the
 * difference: that is what a store is for. It keeps a reserve, so a poor village can still go short.
 */
function importStaples(sim: Sim) {
  const s = sim.s, m = s.market, v = s.village;
  const bought: string[] = [];
  let spent = 0;
  for (const g of ['grain', 'produce'] as Good[]) {
    const target = marketTarget(sim, g);
    if (m.stock[g] >= target * 0.6) continue;
    const cost = BASE_PRICE[g] * 1.5;
    const units = Math.min(target - m.stock[g], Math.max(0, (v.treasury - 150) * 0.4) / cost);
    if (units < 2) continue;
    m.stock[g] += units; v.treasury -= units * cost; spent += units * cost;
    bought.push(`${Math.round(units)} ${GOOD_LABEL[g].toLowerCase()}`);
  }
  if (!bought.length) return;
  // the first delivery of a season is news; the rest are routine
  const seasonStart = sim.day - dayOfSeason(sim.day) + 1;
  const first = !s.events.slice(-300).some((e) => e.type === 'grain_import' && e.day >= seasonStart);
  const well = s.buildings.find((b) => b.kind === 'well');
  sim.addEvent({
    cat: 'economy', type: 'grain_import', importance: first ? 2 : 1, noBeliefs: !first,
    text: `Carts from the lowlands refilled the village store with ${bought.join(' and ')}`,
    detail: `The treasury paid ${Math.round(spent)} coins, above the stall price, to keep food affordable.`,
    x: well?.door.x ?? -1, y: well?.door.y ?? -1, data: { spent: Math.round(spent) },
  });
}

function checkShortages(sim: Sim) {
  const s = sim.s;
  const v = s.village;
  const m = s.market;
  const pop = s.agents.filter((a) => a.alive).length;
  const bread = s.businesses.reduce((t, b) => t + (b.open ? b.inventory.bread ?? 0 : 0), 0);
  const food = m.stock.produce + m.stock.fish + m.stock.grain * 0.4 + bread;
  const breadPrices = s.businesses.filter((b) => b.open && b.kind === 'bakery').map((b) => b.prices.bread ?? BASE_PRICE.bread);
  const breadPrice = breadPrices.length ? breadPrices.reduce((a, b) => a + b, 0) / breadPrices.length : m.price.produce * 1.6;
  const well = s.buildings.find((b) => b.kind === 'well');
  if (!v.shortage && food < pop * 0.7) {
    v.shortage = true;
    const cause = [...s.events].reverse().find((e) => (e.type === 'drought' || e.type === 'business_closed' || e.type === 'flood' || e.type === 'harsh_winter') && sim.day - e.day < 10);
    sim.addEvent({ cat: 'economy', type: 'food_shortage', importance: 3, text: `Food is running short in ${v.name}: the stalls hold barely ${Math.round(food)} days' rations for ${pop} people`, x: well?.door.x, y: well?.door.y, causes: cause ? [cause.id] : [] });
  } else if (v.shortage && food > pop * 1.6) {
    v.shortage = false;
    sim.addEvent({ cat: 'economy', type: 'shortage_over', importance: 2, text: `The market stalls are full again; the food shortage has passed`, x: well?.door.x, y: well?.door.y });
  }
  if (!v.priceSpike && breadPrice > BASE_PRICE.bread * 1.8) {
    v.priceSpike = true;
    sim.addEvent({ cat: 'economy', type: 'price_spike', importance: 2, text: `The price of bread has soared to ${breadPrice.toFixed(1)} coins a loaf`, x: well?.door.x, y: well?.door.y });
  } else if (v.priceSpike && breadPrice < BASE_PRICE.bread * 1.3) v.priceSpike = false;
}

export function foodPriceIndex(sim: Sim): number {
  const s = sim.s;
  const bp = s.businesses.filter((b) => b.open && b.kind === 'bakery').map((b) => b.prices.bread ?? BASE_PRICE.bread);
  return bp.length ? bp.reduce((a, b) => a + b, 0) / bp.length : s.market.price.produce * 1.6;
}

export function newBusiness(sim: Sim, kind: Business['kind'], ownerId: number, buildingId: number, name: string, cash: number): Business {
  const def = BUSINESS_DEFS[kind];
  const biz: Business = {
    id: sim.s.nextId.business++, kind, name, ownerId, buildingId, employees: ownerId >= 0 ? [ownerId] : [], cash,
    inventory: {}, prices: {}, wage: def.wage, open: true, foundedDay: sim.day, closedDay: -1, daysLosing: 0,
    todayIncome: 0, todayExpense: 0, todaySales: 0, ledger: [], reputation: 50, hiring: true, unpaidDays: 0, fields: [],
    mealPrice: 6, produced: 0, markup: 1.3, debt: 0,
  };
  for (const g of def.sellsRetail) biz.prices[g] = BASE_PRICE[g] * 1.15;
  if (kind !== 'tavern' && kind !== 'store') biz.inventory.tools = 1;
  sim.s.businesses.push(biz);
  const b = sim.building(buildingId);
  if (b) b.businessId = biz.id;
  return biz;
}
