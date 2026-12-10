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
