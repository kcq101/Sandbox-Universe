import { createWesthaven } from '../src/sim/genesis';
import { clockLabel, dayOfSeason } from '../src/sim/constants';
const sim = createWesthaven(1847);
sim.runDays(13);
const snap = () => sim.s.households.filter((h) => h.members.length).map((h) => Math.round(h.purse));
console.log('dos', dayOfSeason(sim.day), snap().join(' '));
for (let h = 0; h < 24; h++) { sim.step(60); console.log(clockLabel(sim.s.minute), 'dos', dayOfSeason(sim.day), snap().join(' '), 'treas', Math.round(sim.s.village.treasury)); }
