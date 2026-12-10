import { createWesthaven } from '../src/sim/genesis';
import { clockLabel } from '../src/sim/constants';
const sim = createWesthaven(1847);
sim.runDays(Number(process.argv[2] ?? 2));
const a = sim.s.agents[Number(process.argv[3] ?? 4)];
const hh = sim.s.households[a.householdId];
console.log(a.first, a.last, a.occupation, 'hh', hh.name, 'purse', hh.purse.toFixed(1), 'pantry', JSON.stringify(hh.pantry));
let last = '';
for (let i = 0; i < 1440; i++) {
  sim.step(1);
  const k = a.action ? `${a.action.kind}${a.action.arrived ? '@' : '→'}` : 'none';
  if (k !== last) { console.log(clockLabel(sim.s.minute), k, 'hunger', a.needs.hunger.toFixed(0), 'energy', a.needs.energy.toFixed(0), 'pantry', Object.values(hh.pantry).reduce((t, v) => t + (v ?? 0), 0).toFixed(1), 'purse', hh.purse.toFixed(1)); last = k; }
}
