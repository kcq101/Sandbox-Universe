# Testing

## Automated

| Suite | Command | Count | Covers |
|---|---|---|---|
| Unit (Vitest, Node) | `npm test` | 32 | world-gen invariants and geography, stable ids, doors/footprints, family structure and pre-history; same-seed determinism; snapshot round-trip; replay with interventions; two-year health on two seeds (population, businesses, hunger, no NaN, elections, caravans, social events, historian, and balance: Gini under 0.75, no family over 45% of savings, bread under 1.9× base, grain left at the end of each winter, tavern meals under 12c); village spirits lift after a festival and fade; belief spread, multi-hop gossip, fabricated rumours; building placement/demolition; drought, tech, discord, paint, settlements; pathfinding contiguity; lab comparison (variant differs, no-op identical); speed budget; away time by mode (caps, paused world waits); digest drawn only from public recorded events; chunked catch-up identical to a straight run; conversations are real two-way exchanges, never voice secrets or private memories, are pure (wording never changes the world), and nobody raises the same topic twice in a day; the spirit: starting faith and prayers grounded in real trouble, answering costs favor and the miracle spreads as belief, ignoring costs faith, powers cost favor and free play is free, a spirit that never answers is forgotten (not before day 14), answers replay exactly |
| End-to-end (Playwright, Chrome) | `npm run test:e2e` | 36 (18 journeys × desktop 1280×800 and Pixel 7 touch) | welcome; clock advance/pause/speed; people directory → dossier (Overview, Bonds, Mind, Life); tapping a villager on the map; Chronicle → lead story → event inquiry → Historian; Village weather-glass and figures → a trade's page with its painted plate, staff and stamp; Architect placement on the canvas; Spirit: favor shown, rain charged, a technology refused when favor is short, a prayer answered from the Spirit tab works a miracle; free play makes every power free; Lab save/load, snapshot, replay verification, 7-day experiment, branching; persistence across reload; bad import handled; top speed with no page errors; while-you-were-away after a night away, after a hidden tab returns, and after closing and reopening (autosave); the world waits when paused or set to wait in the Lab |

Last run: 27/27 unit, 32/32 end-to-end.

## Visual QA performed

Screenshots inspected at 390×844 (phone, DPR 2), 900–1280 wide desktop, and inside the artifact viewer: whole-map diorama, village close-up, lake shoreline, night lighting, all four seasons, rain/snow, fire with neighbours responding, construction scaffolding, every tab and panel. Issues found and fixed: checkerboard grass grid, staircase shoreline, scalloped water/overlapping deep-water circles, clipped clock on narrow phones, round "ball" flames, stale "Vacant House" names, empty first Chronicle. Graphics polish pass (10 Dec): villagers hard to read at phone size, flat buildings with no ground contact, grey blob "rocks", overlapping speech bubbles, blotchy winter ground and striped winter roads, all re-checked on phone screenshots after fixing.

## Performance

Measured in headless Chrome with software rasterisation (a pessimistic proxy for a phone GPU):

- Desktop 1280×800: 60 fps median at normal and far zoom (after moving sky/vignette to CSS and adding the far-zoom terrain mip). The outlined villagers doubled their drawing cost (3.5 → 7 ms for 50); a per-villager sprite cache brought desktop back from 30 to 60 fps.
- Phone 390×844 at DPR 2: ~30 fps median; adaptive resolution lowers DPR if it falls under ~26.
- Simulation: ~45 ms per in-game day for 50 villagers (Node).

Profiling aids: `renderer.prof = {}` in the console collects per-section timings; `?off=terrain,objects,weather,slab,clouds,water` disables sections.

## Manual checks still worth doing on real hardware

Touch pinch-zoom feel on iOS Safari; frame rate on a mid-range Android phone; IndexedDB persistence inside the Claude mobile app.
