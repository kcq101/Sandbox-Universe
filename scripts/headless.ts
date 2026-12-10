// Runs Westhaven with no renderer and prints the chronicle. Usage: npx tsx scripts/headless.ts [days] [seed]
import { createWesthaven } from '../src/sim/genesis';
import { dateLabel } from '../src/sim/constants';

const days = Number(process.argv[2] ?? 28);
const seed = Number(process.argv[3] ?? 1847);
const t0 = Date.now();
const sim = createWesthaven(seed);
console.log(`Westhaven seed ${seed}: ${sim.s.agents.length} people, ${sim.s.buildings.length} buildings, ${sim.s.businesses.length} businesses`);
const startEv = sim.s.events.length;
for (let d = 0; d < days; d++) {
  sim.runDays(1);
  const st = sim.s.village.stats[sim.s.village.stats.length - 1];
  const hungry = sim.s.agents.filter((a) => a.alive && a.needs.hunger < 20).length;
  if (d % 7 === 6 || d === days - 1) console.log(`day ${sim.day} hungry ${hungry} pop ${st.pop} happy ${st.happiness} bread ${st.foodPrice} treasury ${st.treasury} employed ${st.employed} biz ${st.businesses} gini ${st.gini} wealth ${st.wealth}`);
}
const evs = sim.s.events.slice(startEv).filter((e) => e.importance >= 2);
for (const e of evs) console.log(`  [${dateLabel(e.minute)}] (${e.cat}/${e.importance}) ${e.text}`);
const counts: Record<string, number> = {};
for (const e of sim.s.events.slice(startEv)) counts[e.type] = (counts[e.type] ?? 0) + 1;
console.log(counts);
console.log('market', Object.fromEntries(Object.entries(sim.s.market.stock).map(([k, v]) => [k, Math.round(v)])));
console.log('prices', sim.s.market.price);
for (const b of sim.s.businesses) console.log(`  ${b.open ? '●' : '○'} ${b.name} cash ${Math.round(b.cash)} staff ${b.employees.length} losing ${b.daysLosing} inv ${JSON.stringify(Object.fromEntries(Object.entries(b.inventory).map(([k, v]) => [k, Math.round((v ?? 0) * 10) / 10])))} price ${JSON.stringify(b.prices)}`);
const hh = sim.s.households.filter((h) => h.members.length);
console.log('households', hh.map((h) => `${h.name}:${Math.round(h.purse)}`).join(' '));
const live = sim.s.agents.filter((a) => a.alive);
console.log('needs avg', ['hunger', 'energy', 'social', 'fun'].map((k) => k + ' ' + Math.round(live.reduce((t, a) => t + (a.needs as any)[k], 0) / live.length)).join(', '));
const hhSum = sim.s.households.reduce((t, h) => t + h.purse, 0), bizSum = sim.s.businesses.reduce((t, b) => t + b.cash, 0);
console.log('money: households', Math.round(hhSum), 'businesses', Math.round(bizSum), 'treasury', Math.round(sim.s.village.treasury));
console.log('occupations', live.reduce((m, a) => { m[a.occupation] = (m[a.occupation] ?? 0) + 1; return m; }, {} as Record<string, number>));
console.log('time', Date.now() - t0, 'ms');
