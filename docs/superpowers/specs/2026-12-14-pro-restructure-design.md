# Pro Restructure ("Godot-style") — Design

## Intent
Make Machchhar feel like a professionally built game: store-quality art, juicy game feel,
hand-designed levels, and an engine-style codebase where new levels and features are quick to add.
Keep the existing TypeScript + three.js + Capacitor stack and the live Play Store app
(`com.mct.machchhar`). No engine rewrite.

## Goals / non-goals / anti-goals
- **Goals:** art quality, game feel, level design, code structure (all four, user-rated equal).
- **Non-goals:** switching to Godot/Unity; multiplayer; paid loot boxes.
- **Anti-goals:** a big-bang rewrite that leaves the game broken for weeks; frame drops on cheap
  Android phones; art that copies another game (PUBG look-alikes must go).

## Approaches considered
| Approach | Trade-off | Decision |
|---|---|---|
| Rewrite in Godot 4 | Best tools, but a months-long rewrite plus a new AdMob plugin | Rejected by user |
| Godot for 3D only | Two engines, two builds | Rejected by user |
| **Restructure in place, Godot-style** | Keeps the shipping app; quality grows milestone by milestone | **Chosen by user** |

## Architecture: what "Godot-style" means here

New folder `src/core/`: small, engine-agnostic, unit-tested modules. Each one mirrors a Godot concept.

| Module | Godot equivalent | Purpose |
|---|---|---|
| `Signal.ts` | signals | Typed `connect / disconnect / emit`, replacing ad-hoc callbacks between engine and UI |
| `StateMachine.ts` | AnimationTree / FSM pattern | Enter / exit / update states: Grandpa (asleep → stirring → awake), mosquito AI (patrol → dive → stunned), game phases |
| `GameLoop.ts` | `_physics_process` + `_process` | Fixed 60 Hz simulation step with an accumulator, render once per frame, time scale for hit-stop and slow-mo |
| `Tween.ts` | Tween | Property tweens with easing (pop-ups, UI, camera zoom, squash and stretch) |
| `Pool.ts` | object pooling | Reuse particles, floating text and tracers: no garbage-collection stutter on low-end phones |
| `Camera2D.ts` | Camera2D | Trauma-based screen shake, zoom (scope), offset; renderer reads it |
| `Assets.ts` | ResourceLoader | Load SVG/PNG art once, rasterize to `ImageBitmap` at device scale, cache by key |
| `InputMap.ts` | InputMap | Named actions (`fire`, `aim`, `reload`, `pause`) bound to keys, mouse and touch |
| `AudioBus.ts` | AudioServer buses | Master / SFX / Music / Voice gain buses with ducking |

**Levels become data** (Godot "resources"): each level is a typed object describing theme, twist, star
rules and a **wave script** (timed spawn groups) instead of random spawn weights. Designers tune
data, not engine code.

**3D worlds become presets:** each Hunt/Runner stage names a `WorldPreset` (sky, fog, lighting rig,
weather, prop set, palette). Post-processing (bloom) goes behind a Low/Med/High quality tier.

Existing engines migrate onto `src/core/` gradually; nothing is rewritten wholesale.

## Milestones (each ships a playable, tested build)
1. **Core kit + game feel (2D):** Signal, StateMachine, GameLoop, Tween, Pool, Camera2D. 2D engine
   moves to a fixed-step loop and gains hit-stop, trauma shake, tweened score pops and pooled particles.
2. **2D art pass:** illustrated SVG sprites (Grandpa states, Chhotu, mosquito kinds with wing frames,
   coins) loaded via `Assets`; layered room with lamp and moon lighting overlays.
3. **2D level design:** 10 nights rewritten as wave scripts with distinct twists; 3-star rules.
4. **3D foundations:** WorldPreset system, bloom + quality tiers, PUBG look-alikes replaced,
   readable glowing mosquitoes.
5. **3D level design:** 10 Hunt stages each with their own preset and twist; boss phases.
6. **Runner:** 3 biomes, obstacles, juice.

## Left to the builder
Exact easing curves, shake magnitudes and pool sizes; file splits inside each engine.
