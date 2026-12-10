# Sandbox Universe — Westhaven

A living, persistent world simulation. Fifty-odd villagers in the river village of Westhaven work, trade, gossip, court, marry, quarrel, vote, build and die — whether or not you are watching. You play the unseen spirit of the valley: villagers in trouble pray to you, answered prayers become miracles that spread as rumours, faith gives you the favor to act, and if nobody believes you are forgotten. Or switch to free play and simply observe, investigate what really happened, reshape the land, nudge events, and run what-if experiments on branching timelines.

Everything runs locally in the browser: no backend, no API keys, no external assets. All art, icons and textures are generated in code; the two typefaces are embedded.

## Repository

`main` holds the latest tested state; new work happens on `develop` and is merged into `main` once the unit and browser test suites pass.

## Play online

Every push to `main` runs the simulation tests, builds the single-file game, and publishes it to GitHub Pages at https://kcq101.github.io/Sandbox-Universe/ (workflow: `.github/workflows/deploy-pages.yml`). One-time setup: repository **Settings → Pages → Build and deployment → Source: GitHub Actions**.

## Run it

```bash
npm install
npm run dev            # http://127.0.0.1:5173
npm run build          # dist/index.html — one self-contained file (~165 kB gzipped)
npm test               # simulation unit tests (Vitest)
npm run test:e2e       # browser journeys on desktop + phone (Playwright; set CHROME_PATH if Chrome isn't at /usr/bin/google-chrome)
npm run sim:headless -- 112 1847   # run 4 in-game years with no renderer and print the chronicle
```

Useful URL parameters (dev and build): `?fresh=1` ignore the autosave · `?seed=N` new world from a seed · `?days=N&hour=H` pre-run the world · `?speed=0..5` · `?nowelcome=1` · `?zoom=1.4&x=28&y=28` · `?quality=low` · `?free=1` (free play: no favor costs) · `?off=terrain,objects,weather` (profiling).

## Controls

- Drag to pan, pinch or scroll to zoom, tap a person or building to inspect it.
- Space pauses; keys 1–5 set speed; Esc clears the selection or tool.
- Leave and come back: Westhaven keeps living while you're away (one day per hour, up to a season), then shows a **While you were away** summary. Leave it paused and it waits. Change this in **Lab**.
- Dock: **People** (directory, follow anyone) · **Chronicle** (newspaper + seasonal historian) · **Village** (world intelligence) · **Build** (Architect) · **Spirit** (prayers, favor, powers) · **Lab** (save, snapshot, branch, experiment, determinism check).

## Documents

[PROJECT_VISION](PROJECT_VISION.md) · [DESIGN](DESIGN.md) · [ARCHITECTURE](ARCHITECTURE.md) · [DECISIONS](DECISIONS.md) · [ROADMAP](ROADMAP.md) · [TESTING](TESTING.md) · [DEVELOPMENT_LOG](DEVELOPMENT_LOG.md)

Fonts: Valley Fell (a renamed subset of IM FELL English by Igino Marini) and Alegreya Sans (Huerta Tipográfica), both under the SIL Open Font License; see `src/assets/fonts/OFL.txt`.
