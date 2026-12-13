# Mooncreel Cove

[![Competition](https://make.fun/badge/best-fishing-game-20261213-1200.svg)](https://make.fun/bounty/best-fishing-game-20261213-1200)
![Rank](https://make.fun/badge/best-fishing-game-20261213-1200/alvinzen76-ui/mooncreel-cove-fishing/rank.svg)
![Reward](https://make.fun/badge/best-fishing-game-20261213-1200/alvinzen76-ui/mooncreel-cove-fishing/reward.svg)

## About the Game

**Mooncreel Cove** is an atmospheric, zero-dependency HTML5 Canvas 2D coastal pier fishing game built to run completely offline in any desktop browser. Cast from a lantern-lit timber pier into a quiet tidal cove as the sky transitions smoothly through **Dawn, Noon, Dusk, and Night**, drawing different fish across three distinct depth zones (**Shallow Cove**, **Mid Channel**, and **Deep Shelf**).

### Key Features

- **16 Original Coastal Species** across four rarity tiers (*Common*, *Uncommon*, *Rare*, and *Legendary*), from nimble *Cove Darters* to the mythic *Mooncreel Coelacanth*, each with preferred depth zones, times of day, and favorite baits.
- **Tactile Cast & Tension Loop**: charge your cast distance, read underwater fish shadows approaching your bobber, set the hook on the bite alert, and balance reeling pressure against line tension as hooked fish surge and leap.
- **Tackle Progression**: sell your creel for gold to upgrade through **4 Baits** (*Dock Worm*, *Tide Shrimp*, *Silver Minnow*, *Moonpearl Lure*) and **4 Rods** (*Cove Bamboo*, *Cedar Pier Rod*, *Tidebreaker Carbon*, *Mooncreel Sovereign*).
- **Procedural Web Audio Soundscape**: synthesized cove waves, cast whooshes, water plops, bite chimes, reel clicks, and rarity catch fanfares with instant mute support.
- **Deterministic Simulation & Staged Shots**: seeded Mulberry32 PRNG and reproducible screenshot query parameters (`?shot=...&seed=7`).

## How to Play

1. **Cast**: Hold **Left Click** or **Space** to charge your cast meter, then release to launch the bobber toward the *Shallow Cove*, *Mid Channel*, or *Deep Shelf*.
2. **Wait & Hook**: Watch fish shadows gather and nibble around the bobber. When the bobber plunges and the **!** bite alert triggers, press **Left Click** or **Space** promptly to set the hook.
3. **Reel & Manage Tension**: Hold **Left Click**, **Space**, or **Right Arrow** to reel the fish in (steer with **A / D**). When the fish surges and the tension gauge climbs toward the red zone, release or hold **Left Arrow** to ease line stress without letting the line go completely slack.
4. **Sell & Upgrade**: Open your **Catch Log** (`L`) or **Tackle Shop** (`B`), sell catches in your creel (`S` or `E`), and equip stronger rods and rarer lures to reach deep-shelf legendaries.

### Controls

| Action | Input |
| --- | --- |
| Charge cast / Set hook / Reel in | **Left Click** or **Space** (also **Right Arrow** to reel) |
| Ease line tension | Release reel or hold **Left Arrow** |
| Steer rod while reeling | **A** / **D** |
| Toggle Catch Log & Creel | **L** (scroll with **Up / Down** or mouse wheel) |
| Toggle Tackle Shop | **B** (**1–4** baits, **5–8** rods) |
| Sell all fish in creel | **S** (in Log/Shop) or **E** |
| Reset current cast / New day at Dawn | **R** (press once to reset cast, again while idle for a new day) |
| Mute / Unmute audio | **M** |
| Close panel or dismiss catch card | **Esc** |

## Screenshots

The four staged screenshots defined in [`shots.json`](shots.json) capture key moments of Mooncreel Cove with deterministic seed `7`:

- **`screenshots/1-cover.jpg`** (`?shot=cover&seed=7`) — Dusk view of Mooncreel Cove pier with warm lantern glow, active cast bobber, and approaching mid-channel fish shadows.
- **`screenshots/2-catch.jpg`** (`?shot=catch&seed=7`) — Mid-fight action shot featuring a leaping *Sunburst Dorado*, bent graphite rod, splash rings, and live reel tension HUD.
- **`screenshots/3-log.jpg`** (`?shot=log&seed=7`) — Nighttime Catch Log & Creel modal displaying seven logged species, weights, gold values, and creel sell summary.
- **`screenshots/4-shop.jpg`** (`?shot=shop&seed=7`) — Tackle Shop modal showcasing bait and rod tiers across equipped, owned, affordable, and locked states.

## Run Instructions

### Play Locally

Mooncreel Cove is a pure static web build with no bundler or external network assets:

- Open `game/index.html` directly in a desktop browser, or
- Serve the `game/` directory with any static HTTP server, for example:
  ```bash
  python3 -m http.server 8000 --directory game
  ```
  Then open `http://localhost:8000/` (or append `?shot=cover&seed=7`, `?shot=catch&seed=7`, `?shot=log&seed=7`, or `?shot=shop&seed=7` to view staged scenes).

### Build Output & Dossier (Node 22+)

Stage `game/`, `screenshots/`, and canonical `dossier.json` into `/output` (or a custom directory via `MAKEFUN_OUTPUT_DIR`):

```bash
node main.ts
```

Or to stage into a local directory:

```bash
MAKEFUN_OUTPUT_DIR=./out node main.ts
```
