# Google Play Console Store Listing Kit — Machchhar: Raat ka Daaku

Ready-to-paste text and a checklist for the Play Console store listing. Updated for **v1.1.0 (build 21)**:
landscape, three games (Sleep Watch, Night Run, Mosquito Hunt), Chhotu and Dadaji.

---

## 1. Store Listing Text

### App Name (max 30 chars)
`Machchhar: Raat ka Daaku`

### Short Description (max 80 chars)
`Shoot mosquitoes quietly and don't wake Dadaji! Plus a 3D run and a 3D hunt.`

### Full Description (max 4,000 chars)
```text
Dadaji ko mat jagao! Don't wake Grandpa!

It's night, Dadaji is fast asleep, and the room is full of mosquitoes. You are Chhotu, with a silent rifle and a few bullets. Shoot every mosquito before they bite him, but stay quiet: misses, bites and noise wake him up.

NEW: CAMERA MODE (from version 1.2.0; leave this paragraph out until then)
• Mosquitoes fly around your real room, seen through your camera. Turn your phone to find them and tap to shoot.
• Last 60 seconds, follow the arrows to the ones behind you, and beat the King mosquito.
• Your camera picture stays on your phone. Nothing is recorded or sent. No camera? Play it in a dark room.

THREE GAMES IN ONE

SLEEP WATCH (2D)
• Aim, shoot and keep Dadaji's sleep meter low.
• Bullets are limited. Shoot silver and gold coins to earn more.
• 10 nights, each with its own twist: a power cut, DJ mosquitoes singing songs, a ceiling fan that blows them off course, a friendly wall gecko that eats them, splitters that burst into mini mosquitoes, an alarm clock that freezes the room, and two boss nights.
• Endless mode when you want to chase a high score.

NIGHT RUN (3D)
• 10 runs through gully markets, monsoon alleys, neon bazaars and a blood moon night.
• Switch lanes around cows and parked autos, jump barricades and open manholes, and shoot the swarm as you run.
• Boss chases on runs 5 and 10.

MOSQUITO HUNT (3D)
• 10 night stages: dusk at the haveli, a chai stall street, a moonlit terrace, a wedding lane full of lights, a power cut you play by torchlight, a Diwali bazaar, a rooftop storm, and more.
• Climb stairs, aim with the scope, grab supply crates and stay inside the closing mosquito-net zone.
• Face the Mosquito King and the Mosquito Emperor.

MORE TO PLAY FOR
• Stars and ranks for every level, and coins to spend on boosters: Zap racket, Coil and Extra heart.
• 8 heroes to unlock.
• Daily bonus coins.
• Share a funny card when Dadaji wakes up, or challenge a friend to beat your score.
• Move and resize the on-screen buttons, with a left-handed layout too.
• Play in English or Kannada, with Hindi comedy voice lines.

FREE TO PLAY
The game is free and shows ads. Some rewards, like double coins or a second chance, come from short ads that play only if you choose to watch them.

Can you keep Dadaji asleep until morning?
```

---

## 2. Category, Tags & Contact Details

- **App or Game**: Game
- **Category**: Arcade (or Action)
- **Tags**: Casual, Shooter, Arcade, Single player, Offline-friendly
- **Developer Contact Email**: `yuvasamrajyaofficial@gmail.com`
- **Privacy Policy URL**: Host `dist/` (e.g., Netlify, Cloudflare Pages, or GitHub Pages) and enter:
  `https://<your-domain>/privacy.html`
- **Website / Support URL**:
  `https://<your-domain>/support.html`

---

## 3. Google Play Data Safety Form Guide

Because the app integrates **Google AdMob (`@capacitor-community/admob`)** and stores progress locally:
- **Does your app collect or share any of the required user data types?** → **Yes** (due to AdMob SDK)
- **Is all of the user data collected by your app encrypted in transit?** → **Yes**
- **Do you provide a way for users to request that their data is deleted?** → **Yes** (link to `https://<your-domain>/support.html`)
- **Data Types Collected / Shared by SDK (AdMob)**:
  - **Device or other IDs** (Advertising ID): Collected & Shared for *Advertising or marketing* & *Analytics / Fraud prevention*.
  - **App activity / App info and performance**: Crash logs / Diagnostics / Ad interactions via Google Mobile Ads SDK.
- **Account creation**: Does not apply / No login required.
- **OpenStreetMap street maps** (Mosquito Hunt city screen): only when the player taps to load a real street map, the app sends the map area around the chosen city's preset centre to OpenStreetMap servers. It sends no location from the phone and no personal data, so it should not add a data type to the form; it is disclosed in the privacy policy (section 3). Check this against Google's current data type definitions when you fill in the form.

---

## 4. Content Rating & Ads Declaration

- **Ads Declaration**: **Yes, my app contains ads** (Google AdMob).
- **Target Audience**: Ages **13+** (or Teen / General Audience; avoids under-13 COPPA ad restrictions while fitting cartoon blaster & mild comedy).
- **app-ads.txt**: Replace the placeholder publisher ID in `public/app-ads.txt` with your AdMob Publisher ID (`pub-XXXXXXXXXXXXXXXX`) and host it at the root of your developer website (`https://<your-domain>/app-ads.txt`).

---

## 5. Graphic Assets

### Still usable (`store-assets/`)
- **App Icon (`512 × 512 px` PNG)**: `store-assets/playstore-icon-512x512.png`
- **Feature Graphic (`1024 × 500 px`)**: `store-assets/playstore-feature-1024x500.jpg` (and `.png`). Check it still matches the game before reusing it.
- **Android Launcher Icons**: `android/app/src/main/res/mipmap-*` and web PWA icons (`public/icon-192.png`, `public/icon-512.png`, `public/favicon.svg`).

### Phone screenshots (`1920 × 1080 px` landscape, real gameplay captures) — upload these, in this order
1. `store-assets/screenshot-landscape-2-king-mosquito.png` (*Sleep Watch: the King and his bodyguards*)
2. `store-assets/screenshot-landscape-1-sleep-watch.png` (*Sleep Watch: DJ night, infinite zap*)
3. `store-assets/screenshot-landscape-4-neon-bazaar-run.png` (*Night Run: neon bazaar*)
4. `store-assets/screenshot-landscape-3-night-run.png` (*Night Run: gully market*)
5. `store-assets/screenshot-landscape-5-wedding-lane-hunt.png` (*Mosquito Hunt: wedding lane*)
6. `store-assets/screenshot-landscape-6-power-cut-hunt.png` (*Mosquito Hunt: power cut by torchlight*)
7. `store-assets/screenshot-landscape-7-night-cleared.png` (*Results: 3 stars, rank S+*)

To recapture after the game changes: `node scripts/store-screenshots.mjs` (needs Chrome; it plays each scene itself and saves new files here).

- **Do not reuse** `store-assets/screenshot-1…4-1080x1920.png`. They are portrait captures of the old game ("Uncle", aim from bed), and the game is now landscape.
- **`docs/screenshots/` can't be uploaded as they are.** Play requires each side to be 320–3,840 px and the long side to be **at most twice** the short side. Those captures are 892 × 412 or 1784 × 824 (about 2.17 : 1), so Play rejects them.

### Google Play Games on PC (`store-assets/`)
- **PC Logo (`600 × 400 px` transparent PNG)**: `store-assets/pc-logo-600x400.png`
- **PC Feature Graphic (`1920 × 1080 px`)**: `store-assets/pc-feature-1920x1080.jpg`
- **PC Screenshots (`1920 × 1080 px`)**: `store-assets/pc-screenshot-1…4-1920x1080.png`. These are older captures; replace them with new 1920 × 1080 captures of the current game when you recapture the phone screenshots.
