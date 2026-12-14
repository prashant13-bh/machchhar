# Machchhar / Sleep Swatter — Game Plan (Dec 2026)

## 1. What the game is today

One app, three games, behind a hub (`renderAppHub`):

| Game | Engine | Content | Core loop |
|---|---|---|---|
| **Sleep Watch** (2D) | `GameEngine.ts` + `Renderer.ts` (Canvas 2D) | 10 handcrafted Nights + endless | Tap-aim shooter guarding a sleeping Uncle; finite bullets, reloads, 8 enemy kinds, 10 distinct mechanics (flashlight, fan wind, gecko, splitter, alarm clock…) |
| **3D Runner** | `Runner3DEngine.ts` (three.js) | 10 runs + endless | Lane runner; shoot, jump, electric-bat melee |
| **3D Hunt** (Home & City) | `Hunt3DEngine.ts` + `World3DBuilder.ts` | 10 stages (home/city alternating) | Third-person free-roam; joystick, scope aim, crates, shrinking zone, real OSM city streets |

Meta: stamina (5 bolts, 10 min regen), coins, boosters, 8 heroes, skins, badges, daily raid, Mohalla city leaderboard, share/challenge cards, Hindi/Kannada/English.
Platform: Vite + TS → Capacitor 6 Android (`com.mct.machchhar`), AdMob (banner/interstitial live; rewarded **not configured**), AdSense on web.

Health: `tsc` clean, 13/13 unit tests pass, Chrome e2e passes. One 934 KB JS chunk.

## 2. What Antigravity left unfinished (uncommitted, v1.0.18 / code 19)

| Change | State |
|---|---|
| Portrait-by-default + switch to landscape only for 3D (`setOrientationMode` bridge, manifest) | Done in code, **untested on a device** |
| Adaptive banners, fallback banner unit, UMP consent, mute sync, ad telemetry | Done |
| Drag-and-place HUD (`HudLayoutMap`, 3 presets, saved in Storage) | Storage + HUD markup done; **the editor screen `renderHudLayoutModal` was never written → build was broken**; no CSS for the new buttons |

**Finished in this session:** wrote the editor (drag, size and opacity sliders, Classic / 4-Finger Claw / Left-Handed presets, save/cancel, returns to pause/menu/profile), added all the CSS for the round combat buttons, and moved the 3D location pill to top-centre so it no longer collides with buttons. Verified in headless Chrome at 892×412 in Hunt and Runner.

## 3. Problems found (priority order)

1. **IP risk — Hunt is styled as PUBG.** 76 references: "Pochinki", "Erangel-style farmhouse", "UAZ Jeep", "Chicken Dinner", "Blue Zone", PUBG in comments/CSS. Play Store rejects or removes apps that use another game's names, places and catchphrases. The *mechanics* (shrinking zone, airdrops, scope) are genre-standard and fine; the *names and look-alikes* are not.
2. **3D levels have no level design.** All 10 Hunt stages and all 10 Runner stages use `mechanic: 'classic'` with near-identical enemy weights; only numbers scale. 2D has 10 real mechanics; 3D has none. This is the biggest retention gap.
3. **3D uses only 3 of 8 enemy types** (normal/tank/singer). Ninja, splitter, mini, guard, boss exist in 2D only.
4. **Ad pacing is aggressive:** interstitial on every level end with a 28 s cooldown, and no rewarded ads (the unit ID is empty), so the most player-friendly revenue path is off.
5. **Performance/size:** three.js plus both 3D engines load at boot for players who may only play 2D. Code-split them.
6. **Maintainability:** `Screens.ts` (2.7k lines), `GameEngine.ts`, `Runner3DEngine.ts`, `Hunt3DEngine.ts` (~2k each) are monoliths; every new screen adds to `Screens.ts`.
7. **New HUD editor text is English-only** (rest of UI is i18n).

## 4. Roadmap

### Phase 0 — Ship-safe (1 week)
- Rename every PUBG-derived name to an original identity. Suggested: game mode **"Machchhar Royale"**, zone = **"Fog Ring"** (spreading mosquito-repellent fog), airdrops = **"Kirana Drops"**, farmhouse = **"Dadaji's Haveli"**, jeep = **auto-rickshaw / tempo**, victory line = **"Raat Bachaa Li!"** ("Night Saved!"). Rename `pubg-*` CSS classes to `hud-ctrl-*`.
- Device-test orientation switching (portrait hub → landscape 3D → back), banner reflow on rotate.
- i18n strings for the HUD editor. Commit as v1.0.18.

### Phase 1 — Make 3D levels real levels (2–3 weeks)
Add a `huntMechanic` / `runnerMechanic` per stage, reusing 2D ideas in 3D:

**Hunt (Home/City) 10 → 15 stages**
| # | Name | New twist |
|---|---|---|
| 1 | Haveli Ground Floor | Tutorial: move, aim, bat; no timer pressure |
| 2 | Gully Night Market | Singers in stalls; shoot mid-song bonus |
| 3 | Power Cut | Torch cone only (3D flashlight) |
| 4 | Monsoon Rooftop | Rain slows player; puddles breed minis |
| 5 | **Boss: Rani Machchhar** | Boss with guard escort (bring `guard` + `boss` to 3D) |
| 6 | Wedding Baraat | Moving crowd cover, DJ truck = singer spawner |
| 7 | Splitter Sewer | Splitters + minis in tight tunnels |
| 8 | Cooler & Fans | Wind zones push mosquitoes/bullets |
| 9 | Fog Ring Lockdown | Fastest-shrinking ring, Kirana drops only |
| 10 | **Boss: Dracula Emperor** | 3-phase boss, arena changes per phase |
| 11–15 | Endless-lite "Mohalla Nights" | Rotating mutators (low ammo, ninjas only, 1-bite) |

**Runner 10 → 15 runs:** obstacles that matter (open manholes, cows, barricades), lane-switching ninjas, chaser boss that must be shot from behind, coin-magnet/shield pickups, 3 biomes with distinct palettes.

### Phase 2 — Feel & graphics (2 weeks, can overlap)
- Hit feedback: hit-stop (40 ms), screen shake scaled to damage, mosquito "splat" decal, kill-confirm sound layer.
- Per-weapon identity: pistol / shotgun / carbine get distinct muzzle flash, recoil, sound.
- Lighting pass: one warm key light + rim light on hero, fog tuned per theme, bloom on zappers/bat (`threejs-postprocessing`, low-end toggle).
- Hero idle/victory animations, and unique bat-swing trails per hero.
- Quality setting (Low/Med/High) with auto-detect from first 3 s FPS.

### Phase 3 — Meta & monetization (2 weeks)
- **Rewarded ads:** create the unit; offer "+1 bite revive", "refill stamina", "2× coins" (opt-in only).
- Interstitials: never on Night 1–3, then at most once per 3 level-ends and ≥ 90 s apart.
- Weekly event stage (rotating mutator) + Mohalla leaderboard for it.
- Hero upgrade track (3 tiers per hero: fire rate / bat charge / bite armor) as a coin sink.

### Phase 4 — Tech health (ongoing)
- Lazy-load 3D engines (`import()` on hub card tap) → boot bundle under ~350 KB.
- Split `Screens.ts` into `ui/screens/*.ts` (hub, menu, levels, hud, pause, results, profile, hudEditor).
- Unit tests for HUD layout sanitise/presets; e2e step that opens the editor and saves.
- Telemetry funnel: level_start → clear/fail per stage, to tune difficulty with data.

## 5. Next actions
1. Phase 0 rename pass (largest risk, mostly text and config).
2. Phase 1 stages 1–5 for Hunt with the new mechanic hook, then playtest.
