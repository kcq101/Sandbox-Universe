# Decisions

Each entry: the choice, the alternatives, and why.

1. **Canvas 2D instead of PixiJS.** Full control over procedural drawing, no WebGL dependency (the artifact viewer and some test browsers have WebGL off), smaller bundle. Performance comes from caching (terrain chunks + mip, building sprites, tree sprites) and culling. Revisit if populations pass ~500 on screen.
2. **Single-file build (vite-plugin-singlefile).** The whole app ships as one HTML file that can be opened directly or hosted anywhere, including as a Claude artifact.
3. **Simulation on the main thread, DOM-free.** Simpler, deterministic, testable in Node. A Web Worker is the planned next step for large populations.
4. **Time model: 1 step = 1 game minute; 7-day seasons, 28-day years.** Fast enough for generations and elections to happen within a session; slow enough for visible daily routines.
5. **Village exchange run by the treasury.** Producers sell raw goods to the exchange; households and workshops buy from it; trade caravans twice a week export surplus and import shortfalls. Gives a coherent money loop, seasonal storage (grain stockpiled for winter) and outside-world price floors.
6. **Retail shops compete directly.** Bakeries, smithies, joiners and stores set cost-plus prices with a markup that rises on sell-outs and falls on gluts; customers choose by price, distance, their feelings about the owner and rumours about the shop.
7. **Households pool money.** Simpler than individual wallets and matches how families behave; wealth inequality is measured per household.
8. **Economy tuned against multiple seeds, not one run.** Early versions collapsed (treasury drained buying grain; extractive trades paid less than a wage; farms bled cash in winter). Fixes: storage vs pricing targets, export floors, seasonal wages, larger closure thresholds, loans with debt, investment by the wealthy, mutual aid. Verified over 4 simulated years on three seeds.
9. **Beliefs are pointers to true events with a (possibly distorted) claim.** Lets the UI show truth beside every account and lets the Lab plant a fabricated rumour without corrupting the record (it is flagged `fabricated`).
10. **Player interventions are instant ("divine").** Buildings appear built; villagers decide whether to use them. Villager-initiated construction is real work with materials and wages.
11. **Browser dialogs replaced with in-app ones.** `confirm`/`prompt`/downloads are blocked in the artifact sandbox; Export uses the viewer's downloads capability when present, plain download otherwise, plus Copy.
12. **Adaptive rendering.** Sky and vignette are CSS; device-pixel ratio steps down if frames drop below ~26 fps and back up with headroom; far zoom uses a pre-scaled terrain image and unswaying trees.
13. **No backend, no paid services, no external assets** — per the commission.
14. **The game is a layer, not a fork.** The spirit (prayers, faith, favor) reads the same simulation and changes it through recorded interventions, so the sandbox, the Lab and replay keep working, and free play is one switch. Prayers are built from real state rather than a random table, so answering one has knock-on effects the player can trace in the Chronicle. Alternatives considered: a mayor or merchant role inside the village (narrower, fights the simulation's autonomy), objectives and scenarios (good later, on top of this), a rival village (needs the second settlement first).
