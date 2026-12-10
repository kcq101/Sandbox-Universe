# Design system: the spirit's book

Westhaven's interface is not an app laid over a game. It is the book the valley's spirit keeps: vellum pages printed in iron-gall ink, bound in forest-green bookcloth, with brass for anything that is power. Every screen, control and notice belongs to that one object.

## Why the first interface looked generic

- A frosted-glass HUD and a dark translucent pill dock: standard mobile-app parts.
- Emoji for every icon, which look different on every phone and belong to no world.
- One rounded card, one soft shadow and one border radius for everything, whatever its importance.
- All-caps tracked section labels and meta lines joined with middle dots.
- System fonts throughout.
- Favor, faith and every other quantity shown as the same thin progress bar.

## Materials

| Name | Value | Used for |
|---|---|---|
| Vellum | `#ece1c4` + paper grain | pages, labels, toasts |
| Slip | `#f4ecd6` | prayer slips, plates, buttons (a lighter, newer paper) |
| Iron-gall ink | `#2f2418`, soft `#5a4a37`, faded `#857459` | all text and line work (never black) |
| Bookcloth | `#1f3427` → `#294332`, woven texture | the dock, primary actions, active plates |
| Brass | `#a98238`, light `#e3c67b`, shadow `#6c5120` | power: favor, costs, the active tab's underline, rims |
| Faith light | `#f6d887` | gilding on the spiral, candle flames, glow |
| Natural dyes | woad `#4a6688`, weld `#687f42`, ochre `#b07a2a`, madder `#8c3a2b`, verdigris `#4d8277` | event categories, charts, warnings |

Textures are painted once at start-up into small tileable images (`src/ui/texture.ts`): paper with speckle, fibres and mottling; a linen weave for the bookcloth; a torn deckle edge for the top of a page. No image files ship.

## Type

- **Valley Fell** (a renamed subset of IM FELL English, a 17th-century printer's face) for anything read as words in the world: titles, names, section headings, prayers, the Chronicle. Italic for what villagers say and for in-world voice ("Westhaven calls you").
- **Alegreya Sans** for everything read at a glance: labels, explanations, buttons and every number. The Fell's old-style figures make 0 look like o and 1 like I, so figures are always set in the sans.
- Scale: 12 / 13.5 / 14.5 / 15 / 17 / 19–21 / 26–31 / 34–46 px. No all-caps labels; sentence case everywhere.
- Both fonts are SIL Open Font License; see `src/assets/fonts/OFL.txt`.

## Structure

- **Pages, not cards.** Sheets are vellum with a deckled top edge and a red silk ribbon to close them. Lists are registers (hairline rules between rows), tables are ledgers, the Chronicle is a broadsheet.
- **Radius follows the material:** paper is cut square (1–3 px); only portraits and the sigil are round.
- **Section headings** are Fell set on a double rule that ends in a small lozenge.
- **Plates** (powers, buildings, tools) carry an inner printed frame; their icons are shaded with engraving hatch.
- **Primary actions** are bookcloth with a brass inner rule. Secondary actions are underlined ink.

## Icons

`src/ui/icons.tsx` holds about 80 icons drawn for this game on a 24-unit grid: 1.5 strokes in ink, with an optional wash that becomes cross-hatching on large plates. Every prayer kind, power, building, technology, good, weather and season has its own. No emoji remain in the interface. `?icons=1` shows a contact sheet.

## The spirit's own marks

- **The spiral sigil** is carved on the shrine, so it is the spirit's sign everywhere: the dock tab, the title page, every price in favor, and the favor meter itself. A slate disc whose spiral is gilded from the centre outwards as far as favor reaches; it dims when favor is spent.
- **Candles are faith and time.** The vigil row has one candle per villager, lit for believers, guttering for the unsure and cold for doubters. Each prayer slip has its own candle, which burns down as the prayer waits; the slip's wording says when it will go out ("His candle burns until tomorrow evening."), with no countdown label. A votive flame floats over anyone praying on the map.
- **An earned name.** The page's title is what the village calls you, from what you have done: the Unknown Spirit, the Silent One, the Listening One, the Rainbringer, the Matchmaker, the Stern One, the Forgotten.

## Buildings and the village ledger

- **A building page opens on a plate.** The game's own sprite of the building is painted on a washed sky and a patch of the season's ground, with a tree or two and a soft shadow. Windmills keep their sails. The plate sits in a printed frame, like a figure in a parish survey (`src/ui/plate.ts`).
- **The building's state:**
  - Condition is five roof shingles that crack and fall away, with a word: Sound, Weathered, In poor repair, Crumbling or Near ruin.
  - A trade's state is a clerk's stamp in the margin: Open, Hiring, Struggling or Closed.
  - Reputation is five brass lozenges.
- **People as portraits.** The people of a household, a trade or a room appear as a row of medallion portraits with names and roles, never as text chips.
- **Ledger lines.** Money and stores are set as ledger lines with dotted leaders. Charts are ink on ruled paper with a red margin rule, minimum and maximum written in the margin. Running totals are lines; daily gains and losses are bars about a dashed zero line, green or madder.
- **The village's temper is a brass weather-glass.** Its needle is contentment and its brass set-hand marks last week, as on a real barometer. Beside it, the week's changes are said in plain words ("Bread is dearer: 3.3c a loaf, up from 2.8c").
- **One ledger of figures.** Each figure has an ink line for the last weeks and an inked arrow for the week's change, green when the change is good for the village and madder when it is not. This replaces the old repeated tiles and sparklines.
- **Lists as records.** Prices are a price board. Trades are a register with each trade's own engraved sign. Purses are hatched coin bars, with the richest family's share said in words.

## Motion

Motion answers what the player does, plus one moment on the title page.

- Granting a prayer lights the slip in gold, lifts it away and lets the list close up.
- Letting one pass greys the slip and snuffs its flame.
- Spending favor dims the spiral and floats the amount away.
- On the title page the sigil gilds itself once.
- Candle flames flicker slowly, and faster when nearly out.

Everything respects `prefers-reduced-motion`.

## Portraits

Each villager gets a medallion with a painted backdrop tinted by their household. They are drawn in ink outline, lit from the upper left, with brows set by temperament (stern, worried) and a mouth set by mood and warmth. Farmers, bakers, fishers, smiths and miners wear what their work needs.
