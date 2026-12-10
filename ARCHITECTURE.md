# Architecture

```
src/
  sim/            pure TypeScript, no DOM — runs in Node and the browser
    types.ts        data contracts (all state is plain JSON)
    rng.ts          seeded sfc32 PRNG (serialised in state), hashing
    constants.ts    time, goods, prices, business definitions, labels
    world.ts        grid helpers, A* pathfinding with cache
    placement.ts    lot finding and building placement (shared by genesis, villagers, player)
    genesis.ts      Westhaven: terrain, river, lake, hills, forests, roads, buildings, 50 villagers, pre-history
    people.ts       character generation (traits, looks, skills, ambitions), relationship helpers
    agents.ts       Tier 1: needs, utility-scored routines, movement, conversations, gossip, romance
    economy.ts      production, village exchange, retail competition, wages, prices, caravans, construction
    society.ts      Tier 2 deliberation: jobs, business decisions, marriage, births, deaths, housing,
                    migration, elections, elder policy, political movements, clubs, mutual aid
    environment.ts  weather, seasons, drought, floods, storms, fire, ecology, discoveries
    narrative.ts    Tier 3: rumour distortion, World Historian, LLM seam
    dialogue.ts     conversations: 2–6 line exchanges worded from what both speakers know; pure (hash-picked, never the sim's dice)
    interventions.ts player powers; each is recorded and becomes an event
    spirit.ts       the game layer: faith, prayers read from sim state, favor, miracles, shrine, being forgotten; power prices
    experiment.ts   branch + compare timelines, replay verification
    digest.ts       while-you-were-away: away time by pace, digest from recorded events and stats
    sim.ts          Sim class: clock, event log, beliefs, memories, snapshot/hash/replay
  render/         Canvas 2D isometric renderer; reads sim state, never writes it
    palette.ts      projection + visual identity
    terrain.ts      ground painted once into 10×10-tile chunk canvases (+ a half-scale mip for far zoom)
    sprites.ts      procedural buildings (per trade), construction sites, trees by species/season
    people.ts       live-drawn villagers (walk cycles, tools, age, clothing) and portraits
    renderer.ts     camera, depth sorting, lighting, glows, particles, weather, bubbles, picking
  ui/             React: HUD, dock, responsive sheet, panels, tabs, while-you-were-away screens
    spirit.tsx      the Spirit page: spiral favor meter, vigil, prayer slips and candles, earned name, day dial
    icons.tsx       the engraved icon set (no emoji anywhere); ?icons=1 shows a contact sheet
    texture.ts      paper grain, bookcloth weave and deckle edge painted once at start-up
    plate.ts        painted plates of buildings from the map's own sprites
    ledger.tsx      portrait rows, ledger lines, ink charts, stamps, shingles, the weather-glass
    theme.css / styles.css  fonts and the book's materials (see DESIGN.md)
  assets/fonts/   subset Valley Fell (IM FELL English) and Alegreya Sans, SIL OFL
  store/db.ts     IndexedDB saves (memory fallback), export/import
tests/unit        Vitest simulation tests
tests/e2e         Playwright journeys (desktop + phone)
scripts/          headless runner, tracing, screenshot and profiling helpers
```

## Separation of state

| State | Lives in | Persisted |
|---|---|---|
| Simulation | `SimState` (sim/types.ts) | yes — saves, snapshots, autosave, export |
| Historical records | `SimState.events`, `histories`, per-agent `life`, `memories`, `beliefs`, `decisions` | yes |
| Rendering | `Renderer` (camera, display positions, caches, particles) | no |
| UI | React state (tab, view, tool, dialogs) | no |
| Persistent worlds | IndexedDB `worlds` store | — |

## Time

One simulation step is one game minute. Needs and conversations update every 10 minutes, the economy settles hourly and nightly, and society, politics and the environment run daily. A season is 7 days and a year is 28. Rendering is decoupled: the loop advances `speed × dt` game minutes per frame (0, 2, 6, 20, 60 or 240 minutes per second), and the renderer smooths agent positions between steps. A simulated day of 50 villagers costs about 45 ms headless.

## Hybrid intelligence

- **Tier 1 (every idle moment, cheap):** utility scores over sleep, eat, work, shop, socialise, visit, leisure, play, study, forage, build and campaign, from needs, time, personality, household food and money.
- **Tier 2 (important moments):** `deliberate()` scores explicit options using personality, memories, relationships, beliefs and goals, records every option with its factors, and links the decision to the event it caused. Used for jobs, starting/closing businesses, wage cuts, layoffs, loans, proposals and answers, retirement, moving out, investing, charity, running for office, elder policy and starting a movement.
- **Tier 3 (narrative):** template narrator grounded in recorded data. `NarrativeProvider` is the seam for an optional language model (`createLLMNarrator`), which may only rephrase grounded facts and is never required.

## Knowledge model

Each event is the truth. Agents hold `beliefs` about events with a source (involved, witnessed, heard), the teller, confidence and hop count. Gossip spreads beliefs; dishonest or anxious tellers may distort them (blaming someone they dislike, exaggerating). Confidence under 0.5 reads as suspicion. Beliefs change opinions, shop choices, job choices and votes. The Event inquiry shows truth beside every competing account.

## Determinism

All randomness comes from the serialised PRNG; no `Math.random` or clock inside `sim/`. Interventions are recorded with their minute, so `Sim.replay(snapshot, interventions, minute)` reproduces the present exactly (verified in tests and from the Lab).

## The spirit (game layer)

`sim/spirit.ts` sits on top of the simulation and changes it only through the same channels as everything else. Faith lives on each `Agent`, the rest in `SimState.spirit` (favor, open prayers, legend, shrine), so it saves, branches and hashes with the world. Every hour it accrues favor, expires old prayers and lets troubled villagers pray (needs are read from hunger, business cash, jobs, memories, rivalries, elections, homes and weather). Each prayer is a secret event; answering is `intervene('answer')`, which works a miracle event caused by the prayer and spreads through the ordinary knowledge model; `giveBelief` calls `heardOf` so hearing of a miracle raises faith. `intervene` prices every other power with `powerCost` and refuses it when favor is short, unless the rules are off (free play). Daily it fades faith, checks for a shrine and for the spirit being forgotten.

## Scaling path

Spatial buckets for conversations, cached A*, daily (not per-frame) society work and render culling keep cost roughly linear in population. Next steps for 250–500 people: move `Sim.step` to a Web Worker, stagger Tier 1 thinking across ticks, LOD for distant agents (no per-minute movement when off-screen), and incremental stats instead of whole-population scans.
