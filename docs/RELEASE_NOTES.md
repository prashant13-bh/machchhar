# Release notes

## 1.2.0 (draft, branch `feat/ar-camera-mode`): camera mode

Not built for the store yet. Before building: set `versionCode 22` and `versionName "1.2.0"` in `android/app/build.gradle`.

### Play Store "What's new" (English, under 500 characters)

```
NEW: Camera mode! Mosquitoes fly around your real room. Turn your phone to find them and tap to shoot. Last 60 seconds and beat the King mosquito.
• Your camera picture stays on your phone. Nothing is recorded or sent.
• No camera, or rather not? Play it in a dark room instead.
• Arrows at the edge show where the mosquitoes are hiding.
```

### Before you publish

- Install the test APK (`android/app/release/machchhar-camera-mode-TEST.apk`, test ads, installs beside the Play app as a separate app) on 2–3 phones. Check: the view turns the right way when you turn left and right while holding the phone sideways (both ways round), mosquitoes are easy to see in a bright room and a dark room, and the frame rate stays smooth.
- Play Console, App content, Data safety: the camera picture is not collected or shared (it is only shown on screen), so no new data type. Host the updated `privacy.html` (new camera section) first.
- Paste the camera-mode paragraph from `PLAY_STORE_LISTING.md` into the full description, and record a real 15–30 second phone clip of camera mode for the store video and for Reels/Shorts.

## 1.1.0 (build 21), 16 December 2026

Build 21 replaces build 20 (never upload build 20 after this). It adds the rewarded ad unit "Munna".

File: `machchhar-v1.1.0-build21.aab` (signed with the upload key "Sleep Swatter").

### Play Store "What's new" (English, under 500 characters)

```
The game now plays in landscape, with new 3D worlds.
• Sleep Watch: you are Chhotu with a silent rifle. Shoot quietly or Grandpa wakes up. Shoot coins for more bullets.
• Night Run: 10 runs through gully markets, monsoon rain and neon bazaars. Dodge cows and autos, jump barricades and manholes.
• Mosquito Hunt: 10 night scenes, from a wedding lane to a power cut.
• New 3D mosquitoes and props.
• Cleaner menus, results and controls.
• Optional ads: double your coins or get a second chance.
```

### Full list of changes since 1.0.16

**Whole app**
- Landscape on every screen. The phone can be turned either way.
- New menus: one colour per game, clear buttons, plain text, a new font.
- New win and lose screens: score, mosquitoes, bullets and coins at a glance, one main button, and a tip on how to do better after a loss.
- In-game messages rewritten as short, calm sentences. Hearts, bullets and buttons are easier to read.

**Sleep Watch (2D)**
- You play Chhotu, the grandson, with a silenced rifle beside Grandpa's bed.
- New sleep meter: misses, bites and noise wake Grandpa up. If he wakes, the night is lost.
- Bullets are limited. Shoot silver and gold coins to earn more.
- Better hit feel: short freeze on hits, camera kick, bouncing score pop-ups.

**Night Run (3D)**
- 10 named runs in four settings: gully market, monsoon, neon bazaar and blood moon.
- New road obstacles: cows and parked autos (switch lanes), barricades and open manholes (jump).
- Street props along the road: autos, coolers, plant pots and chai stalls.
- Each run has its own sky, moon, lights and weather (rain or floating embers).

**Mosquito Hunt (3D)**
- 10 stages with their own look: dusk at the haveli, chai stall street, moonrise on the terrace, monsoon lane, blood moon, wedding lane with string lights, a power cut you play by torchlight, Diwali bazaar, a rooftop storm with lightning, and the final emperor's night.
- New props: auto-rickshaw, charpai, desert cooler, water tank, tulsi planter, chai stall.

**Optional reward ads**
- Watch a short ad, only if you choose to, for: double coins after a win, +2 hearts or +10 bullets after a loss, a full energy refill, or a free booster.
- If no ad is available, the button says so and nothing is lost.
- The out-of-energy screen is restyled to match the new menus.

**Mosquitoes**
- New 3D mosquito models in both 3D games, with different colours for singers, tanks and bosses.

### Before you publish

- Install the test build on a phone and play one level of each game. Check that it runs smoothly. On-phone speed has not been tested yet.
- Upload new landscape screenshots to the store listing. The old portrait ones no longer match the game. Use the seven 1920 × 1080 captures `store-assets/screenshot-landscape-*.png` (order in `PLAY_STORE_LISTING.md`, section 5). The captures in `docs/screenshots/` can't be uploaded: they are about 2.17 : 1, and Play allows at most 2 : 1.
- Paste the new store listing text from `PLAY_STORE_LISTING.md`, and host the updated `privacy.html` (it now covers the OpenStreetMap street maps).
- Consider a staged rollout (for example 20% of users first), since this update changes a lot.
