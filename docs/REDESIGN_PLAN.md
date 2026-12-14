# Machchhar — Redesign Plan v2 (Dec 2026)

Goal: every game should be **easy to pick up, satisfying every second, and hard to master**,
with fresh art and worlds that change from level to level.

## Design principles (the "gamer psychology" rules every task follows)

| Principle | What it means in this game |
|---|---|
| **Learn in 10 seconds** | First level teaches one verb at a time. No text walls; one-line hints on screen. |
| **Every hit feels great** | Freeze-frame, splat, shake, sound, number pop on every kill. Misses are clear but not punishing. |
| **Tension you can see** | One big readable danger meter per game (Grandpa's sleep meter, bites, zone). |
| **"One more try"** | Short levels (60–120 s), instant retry, results show how close you were. |
| **Earned, not bought** | Ammo and coins come from skill (shooting coins, combos). No paid loot boxes; kids play this. |
| **Every level looks and plays different** | Each level changes at least one of: place, time/weather, enemy mix, twist. |
| **Hard mode for the hooked** | Stars per level; a Nightmare tier after level 10 for players who master it. |

## Game 1 — Sleep Watch (2D): "Silent Sniper"

**Story:** Grandpa (Dadaji) sleeps. Mosquitoes dive to bite him. His grandson (Chhotu) stands beside
the bed with a **silenced sniper rifle**: aim carefully, one mosquito at a time, without waking Grandpa.

| # | Task | Detail |
|---|---|---|
| 1.1 | **Grandson + silenced rifle** | Chhotu stands at the bedside; the long rifle with suppressor aims from his shoulder. Remove the gun from Grandpa's chest. Soft "pfft" shot sound. |
| 1.2 | **Sleep meter (noise)** | Hit +3, miss +8 (bullet thuds into wall), bite +20, singing mosquito +noise/sec. Calms down when quiet. 100 = Grandpa wakes = level lost. Grandpa visibly stirs at 50+. |
| 1.3 | **Shoot coins for bullets** | Silver coins (+2 bullets) and gold coins (+3 bullets, +coins) drift across the room for a few seconds. More appear when bullets run low. |
| 1.4 | **Steady aim** | Hold to look through the scope (magnified circle); release to fire. Slight sway that settles when you hold still: skill without frustration. |
| 1.5 | **3-star results** | ★ clear, ★★ Grandpa never stirred past 50, ★★★ accuracy ≥ 70%. Results show the missing star. |
| 1.6 | **10 new nights** | Each night a different twist: power cut (torch), monsoon (wind sway), wedding band outside (noise floor), sleepwalking Grandpa (moving target to protect), Diwali crackers (cover noise windows), boss nights 5 and 10. |
| 1.7 | **Room art refresh** | Night-blue palette with warm lamp light, parallax window sky per theme, softer shadows, Chhotu idle animation. |

## Game 2 — 3D Run & Shoot: new look

| # | Task | Detail |
|---|---|---|
| 2.1 | **3 biomes** | Gully Market (warm lanterns), Monsoon Flyover (rain, wet reflections), Neon Bazaar (purple and cyan signs). Biome changes every few runs; each has its own palette, fog and props. |
| 2.2 | **Glow + bloom** | Bloom post-processing on shots, zappers, signs and mosquito eyes. Quality setting (Low/Med/High). |
| 2.3 | **Real obstacles** | Cows, open manholes, barricades, auto-rickshaws: jump, dodge or slide. |
| 2.4 | **Juice** | Hit-stop, camera shake, combo meter with fever mode, slow-mo final kill. |

## Game 3 — 3D Home & City: new world "Machchhar Mohalla"

| # | Task | Detail |
|---|---|---|
| 3.1 | **Remove PUBG look-alikes** | Replace farmhouse, jeep, "Chicken Dinner" and "Blue Zone" with originals: Dadaji's Haveli, auto-rickshaw, "Raat Bachaa Li!", Fog Ring. |
| 3.2 | **Mosquito redesign** | Replace the orange blobs with readable glowing mosquitoes (wings, red eyes, emissive glow). |
| 3.3 | **Per-level worlds** | Each stage sets time of day, weather, palette and layout variant: dusk rooftop, power-cut house, monsoon street, wedding lane, festival square. |
| 3.4 | **Level twists** | Torch-only, rain, wedding crowd, splitter sewer, boss phases (see GAME_PLAN.md stage table). |
| 3.5 | **Juice** | Same feedback set as 2.4. |

## Shared

| # | Task | Detail |
|---|---|---|
| S.1 | Stars + "how close" results in all games | |
| S.2 | Daily missions (3/day) + chest every 3 levels | |
| S.3 | Nightmare tier (levels 11–20) after level 10 | |
| S.4 | Lazy-load 3D games, split `Screens.ts` | Faster start on cheap phones |

## Tools and libraries

- **Skills (already installed):** threejs-fundamentals, threejs-lighting, threejs-materials,
  threejs-postprocessing, threejs-shaders, threejs-animation, threejs-performance, frontend-design.
- **Libraries:** nothing new needed yet. Bloom, effect composer, SMAA and output passes ship inside the
  existing `three` package (`three/addons/postprocessing/*`). The 2D game is hand-drawn Canvas,
  with no library needed.
- **Free assets for later (CC0, safe for commercial Play Store use):** Kenney.nl, Quaternius, Poly Haven.
  These are optional upgrades from the current procedural 3D models and are a separate decision,
  because they add download size.

## Order of work

1. Sleep Watch 1.1 → 1.2 → 1.3 (the core of the new 2D game)
2. Sleep Watch 1.4 → 1.5 → 1.6 → 1.7
3. Hunt 3.1 → 3.2 → 3.3 → 3.4
4. Runner 2.2 → 2.1 → 2.3 → 2.4 (bloom first, since it lifts every biome)
5. Shared S.1 → S.4

Each task ends with: typecheck, unit tests, e2e, and a screenshot check.

## Progress

| Task | Status | Notes |
|---|---|---|
| 1.1 Grandson + silenced rifle | ✅ Done | Chhotu drawn at the bedside (`drawGrandsonSniper`); rifle pivot moved to (404, 688); muffled shot sound, smoke puff instead of flash. |
| 1.2 Sleep meter | ✅ Done | Noise: hit +3, armored hit +4, miss +8, gecko +8, prop +4, bite +18, singer wave +6, ringing alarm +4.5/s; decays 7/s after 0.9 s quiet; Coil halves it. Grandpa stirs at 55%, warns at 85%, wakes at 100% (`loseReason: 'woke'`). HUD meter at top-left. |
| 1.3 Coins for bullets | ✅ Done | Silver +2, gold +3 (+2 coins). Spawn every 6.5–10 s, every 2.2 s when ≤ 4 bullets. Bullets are now truly finite; with an empty rifle you can tap a coin to grab it; 9 s empty without grabbing = out of ammo. |
| Pro M1: core kit | ✅ Done | `src/core/` Signal, StateMachine, GameLoop (fixed 60 Hz, hit-stop, time scale), Tween + easings, Pool, Camera2D (trauma shake), unit-tested in `tests/core.test.ts`. See `docs/superpowers/specs/2026-12-14-pro-restructure-design.md`. |
| Pro M1: 2D game feel | ✅ Done | 2D runs on GameLoop; kills freeze-frame 38/65/140 ms (normal/heavy/boss) + camera kick; bites and alarms shake via trauma; particles pooled; score pop-ups bounce in. |
| Landscape-first app | ✅ Done | 2D room is now a 960×540 world laid out from `LAYOUT` anchors in `Entities.ts` (walls bleed past the edges on wide phones). Android locked to `sensorLandscape` (manifest + all 3 activities + `setActiveMode`). Player-facing PUBG names replaced (haveli, net zone, Mosquito Hunt). |
| Clean menu UI | ✅ Done | `src/ui/theme.css` "night room" theme: Baloo 2 font, one accent per game, solid pressed buttons, plain-text facts, sentence case. Hub, game menus and pause rebuilt; menu docks left in landscape. |
| Hunt 3.1 + 3.2 Blender kit | ✅ Done | `blender/generate_mohalla_kit.py` → `public/models/mohalla-kit.glb` (mosquito, auto-rickshaw, charpai, cooler, water tank, tulsi planter, chai tapri). Loaded by `src/engine/AssetKit.ts`; built-in shapes remain as fallback. Jeep and sandbags replaced. |
| Hunt 3.3 per-stage worlds | ✅ Done | `src/config/huntWorlds.ts`: 10 presets (sky dome + moon, fog, light colours, sky glow, rain, storm lightning, festival lights, power-cut torch). Stage names rewritten to match. |
| Runner 2.1–2.3 worlds + kit | ✅ Done | `src/config/runnerWorlds.ts`: 10 runs in 4 settings (gully market, monsoon, neon bazaar, blood moon). Blender cow, barricade and open manhole as road obstacles (dodge cows and autos, jump barricades and manholes); kit props on the roadside; shared sky dome (`src/engine/SkyDome.ts`); Blender mosquitoes. Screenshots 25–29. |
| Results + in-game HUD | ✅ Done | Win and lose screens rebuilt as night-room sheets: plain facts, one main button, quiet links. In-game labels and hints rewritten in plain sentence case for all three games (no shouting, no emoji). HUD chips and touch buttons restyled: solid, no glow or pulsing. Screenshots 30–35. |
| 1.4 → 1.7, Pro M2 (art) | Next | Grandpa/mosquito behaviour onto StateMachine during M2. |
