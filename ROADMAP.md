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
| 14 | Playwright covers major journeys | ✅ 36 tests |
| 15 | No known critical runtime failures | ✅ none observed |
| — | Persistent world while away (added 10 Dec) | ✅ catch-up on return, digest of recorded events, player-chosen pace |
| — | Visual identity (added 10 Dec) | ✅ the spirit's book: vellum, ink, bookcloth, brass; embedded type; engraved icons; redesigned Spirit page; see DESIGN.md |
| — | A game to play (added 10 Dec) | ✅ Spirit of the valley: prayers, faith, favor, miracles as rumours, shrine, forgotten; free play kept |

## Partially implemented

- 🟡 **Multiple settlements:** player can found hamlets; villagers move to homes there and newcomers settle; no separate hamlet economies or governance yet.
- 🟡 **Multiverse:** snapshots, branching, deterministic replay and two-timeline comparison work; no side-by-side live view or tree of timelines.
- 🟡 **Organisations:** clubs and political movements; trade guilds designed but not yet active.
- 🟡 **LLM narrative:** provider interface and stub exist; no UI to configure a key (intentionally optional).
- 🟡 **Scale:** comfortable at 50–80 people; 250–500 needs the Web Worker and agent LOD below.

## Next (highest value first)

Refine Westhaven before expanding outward. Findings behind this order (two simulated years, seeds 1847 and 7): wealth inequality climbs from Gini 0.21 to 0.83–0.88; bread spikes to 2–2.7× in winter; village mood stays within 59–66 whatever happens; the first week is the quietest (5–6 notable stories, one big one).

1. ✅ Real conversations: 2–6 line exchanges grounded in what both speakers know and feel (10 Dec).
2. ✅ Balance pass (10 Dec): tavern meals priced from cost, ale brewed from grain, steeper hearth tax on large savings, wage rises judged on weekly profit, weekly alms, grain imports when the store runs low, fresh feelings and shared village spirits in mood. Gini at two years 0.49–0.64 (was 0.83–0.88); richest family's share ~26% (was 71–84%); bread at the end of winter ~1.5× spring (was up to 2.7×).
2b. ✅ Spirit of the valley (10 Dec): the game layer. Next for it: omens the player can send unasked, prayers that chain into storylines, a second spirit or a sceptic preacher who competes for belief, and difficulty settings.
3. ⬜ Storylines: feuds, courtships, business rivalries and secrets that build over weeks; the Chronicle follows them as serials; two seeded in week one.
4. ⬜ Attachment: favourite villagers, family tree and relationship map, favourites first in the away digest.
5. ⬜ Visible feelings on the map: mourning, celebrations, empty stalls in a shortage.
6. ⬜ Optional LLM voice, spent only where the player is looking (followed villager, big moments, summaries): one call per conversation, small model for dialogue, larger for the historian, cached instructions, hourly cap with a visible counter, off above 2×, results saved with the world. Claude build: via the artifact's `sample` capability (no key). GitHub site: bring-your-own key kept in the browser.
7. ⬜ Web Worker simulation + off-screen agent LOD → 250+ villagers.
8. ⬜ A second village with trade and travel; procedural world generator.
9. ⬜ Timeline tree view in the Lab, and "run until" (e.g. until next election).
10. ⬜ Ambient sound with a mute toggle.
