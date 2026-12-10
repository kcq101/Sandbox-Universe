import { createWesthaven } from '../src/sim/genesis';
const sim = createWesthaven(1847);
for (let d = 0; d < 40; d++) {
  sim.runDays(1);
  const live = sim.s.agents.filter((a) => a.alive);
  const hungry = live.filter((a) => a.needs.hunger < 20);
  const hh = sim.s.households.filter((h) => h.members.length);
  const noFood = hh.filter((h) => ['bread', 'fish', 'produce', 'grain'].reduce((t, g) => t + ((h.pantry as any)[g] ?? 0), 0) < 0.5);
  const broke = hh.filter((h) => h.purse < 5);
  const m = sim.s.market;
  console.log(`d${sim.day} hungry ${hungry.length}/${live.length} noFood ${noFood.length} broke ${broke.length}/${hh.length} mkt grain ${m.stock.grain.toFixed(0)}@${m.price.grain} produce ${m.stock.produce.toFixed(0)}@${m.price.produce} fish ${m.stock.fish.toFixed(0)}@${m.price.fish} bread@bakeries ${sim.s.businesses.filter(b=>b.kind==='bakery'&&b.open).map(b=>(b.inventory.bread??0).toFixed(0)+'@'+(b.prices.bread??0).toFixed(1)).join(',')} treas ${sim.s.village.treasury.toFixed(0)}`);
}
