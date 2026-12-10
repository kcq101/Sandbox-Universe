# Development log

## Session 1 — 9 December 2026

**Starting state.** The designated repository `kcq101/Sandbox-Universe` did not appear in the session's repository list at first, and the session had no valid GitHub token, so work proceeded in a local git repository (`main`). Once the sponsor pointed it out, the repo was attached: it was empty (no commits, no branches), so there was no prior work to preserve. The local history was pushed as `main`, and a `develop` branch was created for ongoing work.

**Assessment and refinements to the commission.** Canvas 2D over PixiJS; single-file build; DOM-free simulation in TypeScript; 1-minute steps, 7-day seasons; treasury-run exchange with caravans; beliefs as pointers to true events; instant player powers vs real villager construction. Highest risks identified up front: procedural art quality, economic stability, emergence being too quiet or chaotic, mobile performance, storage inside a sandboxed viewer. See DECISIONS.md.

**Milestone 1 — simulation core.** World generation, 50 villagers in 17 households with pre-history, Tier 1/2/3 behaviour, economy, society, politics, environment, events, historian, interventions. Headless runner added.

**Economic debugging (three rounds).**
1. Treasury drained buying 2.5× more grain than consumed; 7 closures in 2 weeks → per-call budgets, stockpile caps, lower farm yields, caravans buying surplus.
2. Bakery became a money sink; one household hoarded ~1,900 coins while others went hungry → cost-plus retail pricing, seasonal reserves, wage drift, mutual aid.
3. Collapse on a different random path (19 closures in 4 years) → export price floors for timber/stone/ore, winter wages for farms and fisheries, longer closure thresholds, loans recorded as debt, investment by wealthy households. Result: stable on three seeds over four years (13–17 businesses, population 50 → 62–79, contentment ~61).

**Milestone 2 — renderer, UI, persistence, lab.** First screenshots looked like a charming village but showed a checkerboard grass grid and a staircase lakeshore; fixed with smooth noise and overlapping blobs. Full React UI; IndexedDB saves; branching; experiments; replay check.

**Performance pass.** Profiled sections: CPU drawing ~1.5 ms; the cost was rasterisation. Sky and vignette moved to CSS, far-zoom terrain mip, cheap far trees, adaptive DPR. Desktop 30 → 60 fps (software rendering).

**Milestone 3 — tests.** 19 unit tests, 24 Playwright journeys on desktop and phone, all passing.

**Milestone 4 — publication.** Single-file build (509 kB, 165 kB gzipped) published as a Claude artifact. Replaced `confirm`/`prompt`/downloads (blocked in the viewer) with in-app dialogs, an inline hamlet name field, and the viewer's downloads capability. Checked inside the viewer: starts, runs, panels open, no errors.

**What is next.** See ROADMAP.md.

## 10 December 2026 — publishing

Added a GitHub Actions workflow that runs the simulation tests, builds the single-file game and deploys it to GitHub Pages on every push to `main`. Rehearsed in a clean checkout (`npm ci`, 19/19 tests, build) before pushing. The build has no absolute or external asset paths, so it works from the `/Sandbox-Universe/` subpath without a Vite `base` setting.

## 10 December 2026 — graphics polish

The sponsor's note: "the graphics could use some polish." Phone screenshots showed five weak spots; each was fixed on `develop` and re-checked at 390 px wide.

- **Villagers.** Redrawn a little larger with a dark outline, a lit and a shaded side, boots, belt, collar, hair highlights and mood-dependent mouths, so they read at phone size. Drawing them twice (outline, then colour) doubled their cost, so each pose is now cut into a few frames and cached per villager, facing and zoom level (bounded to ~24 MB; at most 16 new sprites per frame).
- **Buildings.** Ground shadows that follow the sun (longer in the morning and evening, fainter when overcast, gone at night); roof sheen and fascia boards; eave shadows and a sunlit corner on walls; framed windows with sky reflections, and shutters and flower boxes on some houses. Street lamps moved to the road edge so they no longer stand inside people.
- **Rocky ground and quarries.** The flat grey blobs became gravel ground with dry grass, and boulders are now low-poly rocks with lit facets, a sunlit rim and an outline; ore shows rust veins.
- **Speech bubbles.** Laid out front to back: overlapping bubbles stack instead of covering each other, they stay on screen, and in a crowd only the two nearest speakers show words while the rest show a "…" puff.
- **Winter.** The ground is now snow-covered rather than leopard-spotted, and roads take one even snowy tone instead of alternating stripes.

Frame rate after the pass matches before it (desktop 60 fps, phone ~30 fps at DPR 2–3 in software rendering). 19/19 unit and 24/24 end-to-end tests pass.

## 10 December 2026 — while you were away

Westhaven now keeps living when you leave, and tells you what happened when you return.

- **When it runs.** On reopening (from the autosave's timestamp) or when a hidden tab becomes visible again. Absences under 10 minutes are ignored. A world left paused waits.
- **How much time passes.** A Lab setting with three paces: *Waits for you*; *Lives on gently* (default: one game day per real hour, up to a season); *Lives on at 1×* (the same pace as 1× speed, up to a year). Capped so a long trip never returns you to an unrecognisable village.
- **The catch-up.** Runs the ordinary simulation in slices with a progress card, so it is exactly what would have happened had you watched (a unit test checks chunked and straight runs give the same world). The map is frozen behind the card rather than flickering through days and nights. Toasts are held back during it.
- **The digest.** Built only from public recorded events and the daily statistics: people, mood, bread price and treasury with changes; up to five headlines; births, deaths and arrivals; up to three villagers most involved, to follow; a link to any historian's account written meanwhile. Tapping anything opens it. The world waits while the digest is open.
- Fixed a wording slip found while reading digests ("fed 1 struggling households").

Tests: 22 unit, 32 end-to-end, all passing.

## 10 December 2026 — real conversations

The sponsor noticed that villagers only traded one-liners ("Did you hear?" … "Mm-hm."). Conversations are now short exchanges of 2–6 lines, played out a line every few game minutes above their heads and kept as transcripts under **Overheard** in each villager's panel.

- **What they talk about** comes only from what the two speakers know and feel: news the simulation passes between them (with where the teller heard it, and doubt when confidence is low); disagreements when they believe different versions of the same event; their work, worries, prices, dreams, children, the coming election (each names their own preferred candidate) and recent things that happened to them, if the listener already knows. Listeners ask after spouses, work and children and get true answers. Replies depend on how the listener feels about the people involved, how much they trust the teller and their temperament. Friends, sweethearts, rivals, parents and children all greet and talk differently; children play.
- **Nothing leaks.** Secrets and private memories (a crime, a crush, a refusal) are never said aloud; personal news is only mentioned to someone who already knows of it.
- **Wording never changes the world.** Lines are chosen with hashes, not the simulation's dice, and the old random draws are kept, so a village plays out exactly as it did before (checked: events, relationships, beliefs, money and the dice state are identical after ten days on two seeds).
- Bubbles now wrap onto two lines; lines by the same speaker are merged; nobody raises the same topic twice in a day.
- Fixed while reading transcripts: rumours that lower-cased names ("Apparently hester Fennick…"), and an "election rigged" twist applied to non-election news.

Also recorded the balance findings and the LLM plan in ROADMAP.md.

Tests: 26 unit, 32 end-to-end, all passing.

## 10 December 2026 — balance pass

Two simulated years on three villages showed one family ending up with 71–84% of all household savings, bread jumping to 2.7× in winter, and village mood stuck between 59 and 66.

**Causes found.** The single tavern raised its meal price a little every day until the cap of 16 coins, about ten times the food in it, and sold drinks that cost nothing to make: the tavern family drew ~70 coins a day while most others were near zero. Separately, the village exchange could not afford to stockpile enough grain at harvest, so the store ran out partway through each winter and grain hit 3.5× its normal price. Mood averaged every memory a villager ever had equally, so no single wedding or death moved it.

**Changes.**
- Tavern meals are priced like other shops: the cost of the food and cook's time, times a markup that rises when tables are full and falls when empty (about 5–8 coins). Ale is brewed from grain the tavern buys.
- Hearth tax is steeper on large savings (a quarter of the market tax rate from 60 to 300 coins, three quarters above 300), and the same day the treasury pays alms to families with almost nothing, out of whatever it holds above a reserve.
- Owners decide on raises by the week's profit (profits are drawn out daily, so cash on hand never looked high enough before).
- When the store runs low, the treasury buys grain and produce from lowland carts at a premium and sells at the usual stall price; it may also dig deeper into the treasury to stockpile grain at harvest.
- Mood now has fresh feelings (recent memories, fading over a few days) and shared village spirits (festivals, weddings and good harvests lift them; deaths, fires, floods and shortages sink them; they fade by a fifth each day).

**Results** (averages over three villages, two years): Gini at two years 0.59 (was 0.86); richest family's share 26% (was 77%); end-of-winter bread 4.3c (was 5.8c, base 3.5c); grain no longer runs out. Over four years the economy holds steady (Gini 0.53–0.62, treasury 800–1,700c, population 54–65). Newlyweds' mood rises to the high 80s and settles over a week; the bereaved drop to the 40s and recover over days. Births across 12 further villages were unchanged by the mood change (49 vs 48).

Tests: 27 unit (two-year balance guards and a spirits test added), 32 end-to-end, all passing.

## 10 December 2026 — the spirit of the valley

The sponsor asked how to make the sandbox a game. Of four directions offered, he chose the first: the player is the unseen spirit of the valley. Villagers pray to it, faith is the resource, miracles travel as rumours, and a spirit nobody believes in is forgotten. The sandbox is still there, one switch away (**Lab → Game rules → Free play**, or `?free=1`).

- **Faith.** Every villager has faith from 0 to 100, set at birth from their openness, worry and age (children take after their parents). Believers are 50 and up, doubters under 20. A new village starts with roughly 4–11 believers out of 50.
- **Prayers come from real trouble.** Nine kinds, each read from the simulation: a hungry household (food), a shop with no customers, no job, a crush or a wish to marry (love), grief, an election or a contest (victory), a fresh wrong by a rival (vengeance, rare and costly to someone else), no home, a farmer's fields after three dry days (rain). Each shows why the villager is asking, what answering would cost, and who else it would touch. At most five are open at once; each waits a day and a half.
- **Answering works a miracle.** The world changes for real (food appears, a shop is blessed with customers for three days, a job opens, the beloved warms, a candidate gains votes, a rival's purse empties, a home is found or built), and a miracle is recorded with the prayer as its cause. It spreads by the existing gossip and belief model: everyone who hears of it believes a little more, the open-minded most.
- **Ignoring costs faith.** An ignored or expired prayer costs the one who prayed 9 faith and their household 3 each, and they remember it. Faith also fades slowly on its own.
- **Favor is the power.** It accrues hourly from total faith (more with a shrine), up to a cap that also grows with faith. Every power from the old Influence tab now has a price in favor; when favor is short the spirit is refused, with a message. The tab is now called **Spirit**: favor, the faith split, open prayers, the spirit's legend, then the powers with their prices.
- **The shrine.** Once 15 believers have seen 5 prayers answered, they raise a shrine (a real build with wood, stone and labour): favor grows faster and the cap rises.
- **Forgotten.** If nobody believes and fewer than a quarter are unsure for three days (never in the first two weeks), the spirit is forgotten: a closing screen offers a new village or free play.
- **On the map and in talk.** A pulsing star over anyone praying, a golden beam when a miracle lands, a prayer count on the dock and the HUD, a faith line in every villager's panel. Villagers now talk about their prayers, their faith and their doubts, and replies depend on the listener's own faith.
- **Exact replay.** Answering, ignoring, the rules switch and away-time sleep are recorded like other interventions, so a branch replays the same.

**Tuning** used three scripted players over 56 days on two villages. Never answering: believers fall from about 10 to 0 and the spirit is forgotten in weeks two to three. Answering about one prayer a day: believers rise to 34–38 and the shrine goes up. Answering everything affordable: 47–55 believers.

**Found and fixed while testing.** Faith read 0 for everyone at the start (the spirit state was set up after genesis); neglectful players were forgotten within days and attentive ones won too fast (income, cap, decay, rumour gain and prayer rate retuned); a love prayer named the villager's own relative (relatives, housemates, anyone spoken for and age gaps over 12 years are now excluded, and checked again on answering).

Tests: 32 unit (five spirit tests: grounded prayers and starting faith; answering costs favor and the miracle spreads; ignoring costs faith, powers cost favor, free play is free; a silent spirit is forgotten after day 14; answers replay exactly), 36 end-to-end (favor shown and powers refused when short; answering a prayer from the Spirit tab works a miracle; free play), all passing.

## 10 December 2026 — a visual identity

The sponsor's brief: the interface worked but looked like a generic mobile app or an early AI prototype; it should feel like a released indie game, starting with the Spirit screen. Full system in DESIGN.md.

**What made it generic.** A frosted-glass HUD and dark pill dock, emoji for every icon, one rounded card and one soft shadow everywhere, all-caps labels, system fonts, and favor and faith as thin progress bars.

**Direction.** The interface is the spirit's own book: vellum pages with real grain and a deckled edge, iron-gall ink, a forest bookcloth dock, brass for power. Two typefaces, both open-licensed and embedded (about 120 kB): a 17th-century printer's face for names, titles and prayers, and a humanist sans for labels and every figure.

**The Spirit screen**
- The title is earned: the village names you from what you have done, from the Silent One to the Rainbringer, the Matchmaker or the Stern One.
- Favor is the shrine's own spiral, carved in slate and gilded from the centre as far as favor reaches.
- Faith is a vigil, one candle per villager.
- Each prayer is a paper slip: the villager's medallion portrait, their trade, age and faith, their words in italic, why they are asking, and a candle that burns down as time runs out. The slip says when it will gutter, with no countdown label.
- Grant is a bookcloth button carrying its price, and "Let it pass" is a plain underline. Granting lights the slip and lifts it away; passing snuffs the flame.

**Everywhere else**
- About 80 hand-drawn engraved icons replace every emoji. They are hatched like woodcuts on the larger plates.
- The HUD is an almanac label with a day dial: the sky at this hour, the sun or moon on its arc, the season's ground. It also shows the mini spiral and the praying count.
- The dock is bookcloth, and the active tab rises as a paper index tab.
- Toasts are paper notes coloured by category.
- The Chronicle is a broadsheet, People is a register and Village is a ledger.
- Speech bubbles on the map are inked paper scraps, name tags are bookcloth, and a votive flame floats over anyone praying.
- Portraits were redrawn: ink outline, painted household backdrop, light from the upper left, brows from temperament, a mouth from mood and warmth, and work headgear.
- Category and chart colours moved to natural dyes.

**Reviewed on a 390 px phone and iterated.**
- Fell's old-style figures made 70 read "7O" and 10 "IO", so all figures moved to the sans.
- Wavering candles looked too lit and were dimmed.
- Curly hair outlined every curl and read as a lace crown; it is now outlined only along the top.
- The grant animation faded before it glowed; it was retimed to light first.
- "Out of work, 32" and "Merchant who at…" phrasing was fixed.

Also checked: desktop layout, the title page, the away digest, the forgotten page and the free-play header.

Tests: 32 unit and 36 end-to-end, all passing. Two selectors changed: the clock now shows the season and the year on separate lines, and manual saves are found by row rather than by an emoji.

## 10 December 2026 — buildings and the village, redesigned

Following the visual identity pass, the two screens that had only been repainted were rebuilt in the same language (DESIGN.md, "Buildings and the village ledger").

**Building page**
- It opens on a painted plate of the building itself, made from the map's own sprite: cropped to the building, set on the season's ground with trees and a shadow, with a windmill's sails painted in.
- A plain line says what it is and when it was built ("A bakery in Westhaven, built 15 years ago").
- Condition is shown as roof shingles, and a trade's state as a stamp in the margin.
- Owners, staff, families and whoever is inside appear as medallion portrait rows.
- Money and stores are ledger lines with dotted leaders, and reputation is brass lozenges.
- Cash is an ink line on ruled paper, and daily profit is gain and loss bars about a zero line.

**Village tab**
- A brass weather-glass shows the village's temper, with a set-hand for last week. Beside it is one sentence on the mood and up to three plain-language notes on what changed this week.
- The six figures are now one ledger with ink lines and inked trend arrows, replacing the tiles and sparklines that showed the same numbers twice. Inequality is explained as the richest family's share.
- The hall shows the elder and the candidates as portraits, the market is a price board, trades are a register with stamps, and purses are coin bars.

**Fixed along the way:** opening a page from a list kept the previous page's scroll position, so the building page opened halfway down. Every page now opens at the top.

**Reviewed on a 390 px phone.** The building sat small and high on its plate because the sprite carries empty margins; it is now cropped to its drawn pixels. The trees first grew out of the building's corners and were moved out and back. The mill lacked sails.

Tests: 32 unit and 36 end-to-end, all passing. The Village journey now also checks the weather-glass, the six figures, and that a trade's page shows a painted plate, its staff and its stamp.
