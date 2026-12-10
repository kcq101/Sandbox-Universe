# Roadmap

Status legend: ✅ implemented and verified · 🟡 partial · ⬜ planned

## Commission success criteria

| # | Criterion | Status |
|---|---|---|
| 1 | Open the app and enter Westhaven | ✅ |
| 2 | Polished, coherent environment | ✅ (diorama, seasons, weather, day/night) |
| 3 | Explore via interactive isometric view | ✅ pan, pinch, wheel, tap, follow |
| 4 | Clock advances independently | ✅ 6 speeds, pause |
| 5 | Distinct identities and personalities | ✅ traits, looks, skills, ambitions, portraits |
| 6 | Autonomous movement and activity | ✅ daily routines, work animations |
| 7 | Relationships evolve | ✅ 5 dimensions, tags, romance, feuds |
| 8 | Economy influences outcomes | ✅ hunger, jobs, closures, migration, politics |
| 9 | Meaningful events recorded | ✅ causes/consequences, witnesses, Chronicle, Historian |
| 10 | Inspect individuals and histories | ✅ dossier, mind, decisions, life |
| 11 | Interventions | ✅ 14 world events, techs, tax, buildings, terrain, hamlets, relationships, lightning, gifts |
| 12 | Save and restore | ✅ IndexedDB + memory fallback, export/import |
| 13 | Works on a mobile browser | ✅ tested at Pixel 7 size with touch |
| 14 | Playwright covers major journeys | ✅ 32 tests |
| 15 | No known critical runtime failures | ✅ none observed |
| — | Persistent world while away (added 10 Dec) | ✅ catch-up on return, digest of recorded events, player-chosen pace |

## Partially implemented

- 🟡 **Multiple settlements:** player can found hamlets; villagers move to homes there and newcomers settle; no separate hamlet economies or governance yet.
- 🟡 **Multiverse:** snapshots, branching, deterministic replay and two-timeline comparison work; no side-by-side live view or tree of timelines.
- 🟡 **Organisations:** clubs and political movements; trade guilds designed but not yet active.
- 🟡 **LLM narrative:** provider interface and stub exist; no UI to configure a key (intentionally optional).
- 🟡 **Scale:** comfortable at 50–80 people; 250–500 needs the Web Worker and agent LOD below.

## Next (highest value first)

1. ⬜ Web Worker simulation + off-screen agent LOD → 250+ villagers.
2. ⬜ Timeline tree view in the Lab, and "run until" (e.g. until next election).
3. ⬜ Guilds and strikes; inheritance of houses and debts; schooling that shapes skills.
4. ⬜ Character relationship graph view; family tree.
5. ⬜ Ambient sound (wind, birds, market chatter) with a mute toggle.
6. ⬜ Procedural world generator for entirely new worlds (other biomes, coastlines, multiple villages).
7. ⬜ Optional LLM narrator settings panel (bring-your-own key, rephrasing only).
