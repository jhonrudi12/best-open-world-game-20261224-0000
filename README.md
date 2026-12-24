# best-open-world-game-20261224-0000
[![make.fun · best-open-world-game-20261224-0000](https://make.fun/badge/best-open-world-game-20261224-0000.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)
[![rank](https://make.fun/badge/best-open-world-game-20261224-0000/jhonrudi12/best-open-world-game-20261224-0000/rank.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)
[![reward](https://make.fun/badge/best-open-world-game-20261224-0000/jhonrudi12/best-open-world-game-20261224-0000/reward.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)

# Lantern Vale — The Seven Roads

An original open-world game that plays offline in a desktop browser from its own files. You are the new Lantern Keeper: the Seven Roads are dimming, and someone has to carry the light from Port Lantern across the whole vale to the Shrine of the First Lantern — then choose what the light is for.

![Cover: golden hour in Port Lantern, cart, clock tower, quest card and minimap route](screenshots/1-cover.jpg)

## The world

Seven regions linked by seven named roads, all explorable without loading screens:

- **Port Lantern** — harbor town of painted doors, Ember Market, a clock tower and the Widow's Lantern Lighthouse
- **Amberfields** — farmland, patchwork fields, the Grandmother Windmill and a fox-shaped cider orchard
- **Verdant Wilds** — pine forest, the Great Listening Tree and Silverthread Falls
- **Mistmere** — a still lake and marsh with a stilt village and a sunken bell tower
- **Sunscar Canyon** — red mesas, cactus gardens and the humming Emberdeep Mine
- **Frostspire** — snow peak, chalets, Snowbell Chapel and a brass observatory
- **Ashen Caldera** — warm black earth and the Shrine of the First Lantern
- plus the **Gullwing Coast** of chalk cliffs, a stone arch and a smuggler's cove

22 named landmarks to discover, 8 fast-travel lantern shrines, 60 lantern shards and 24 golden acorns hidden along the roads.

## Cross it every way

- **On foot** — walk, run, jump and swim, with stamina and terrain that matters (snow, sand and marsh slow you; roads speed the cart)
- **Horse cart** — fast on roads, gentle off them, with a lantern on the corner for night driving
- **The Moth, your sailboat** — sail the harbour, the river and Mistmere; mind the shallows
- **Canvas glider** — launch from high ground, ride thermals, flare to land

## What to do

- **14 main quests** carrying the light along the Seven Roads, ending in a choice of **three endings** (Dawn, Dusk, or the Open Road), then free roam or New Game+
- **16 side quests** from 30 named townsfolk who wander, talk, sell and remember
- **Shops, upgrades and crafting** — boots, lantern, pack, cart wheels, sail, glider canvas; cook road-stew and tonics
- **Gathering and fishing** — herbs, ore, apples, honey, wood, Mistmere perch
- **Thorn wisps** haunt the dim stretches; scatter them with a lantern swing
- **Four time-trial races** (foot / cart / sail / glider), a **seeded daily shard challenge**, **photo mode**, achievements and a lore codex
- **Living sky** — full day/night cycle with dawn and golden hour, region weather (rain, snow, mist, petalfall, dust, warm ash), a lantern festival on alternate nights, fireflies and a procedural WebAudio score that follows the region

The HUD always shows the task: a quest card with the dotted gold route on the ground, on the minimap and across the full parchment map (regions, landmarks, shrines, vehicles, fast travel).

## Controls

| Key | Action |
| --- | --- |
| WASD / Arrows | Walk / steer |
| Shift | Run · ride a thermal in the glider |
| Space | Jump · glider flare / launch |
| E | Talk, drive, sail, gather, fish, light shrines |
| F or Left Click | Swing your lantern |
| Mouse Click | Walk-to point |
| Mouse Wheel | Camera zoom |
| M | Full map (click shrine = fast travel, click map = waypoint) |
| Tab / I | Pack, upgrades and crafting |
| J | Journal — quests, codex, achievements |
| R | Race board (near one) |
| P | Photo mode |
| 1 / 2 / 3 | Eat apple / honey / road-stew |
| Esc | Pause |

Progress and settings save automatically in your browser (localStorage). No account, no network, no external assets: every building, tree, person, vehicle, sound and note of music is procedural code. Tip: press C to clear a custom map waypoint and return to the quest route.

## Run it

```sh
node serve.ts
# then open http://localhost:8080
```

Or hand the entry in exactly as the grader does:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## Source layout

- `game/src/data.js` — the authored vale: regions, roads, landmarks, people, quests, items, shops, races, lore, endings
- `game/src/world.js` — seeded world generation and the painted ground/map canvases
- `game/src/render.js` — all drawing: world, landmarks, HUD, minimap, full map, panels, title
- `game/src/main.js` — state, input, simulation, quests, vehicles, save/load
- `game/src/audio.js` — procedural WebAudio music and effects
- `game/src/util.js` — deterministic random, noise, geometry and canvas helpers

Built for the [make.fun](https://make.fun/bounty/best-open-world-game-20261224-0000) "Make the best open world game" bounty.
