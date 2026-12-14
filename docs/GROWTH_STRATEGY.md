# Growth strategy — getting players with zero ad spend

**The big idea:** we can't buy players, so **the game has to bring its own players**. Every part
of the game should either (a) hook a new player in the first minute, (b) give them a reason to
come back tomorrow, or (c) give them something funny they *want* to send to friends.

The hook we lead with: **"Dadaji ko mat jagao!" (Don't wake Grandpa!)**. A kid sniping mosquitoes with a
silenced rifle while Grandpa snores is instantly understood, funny, very Indian, and shareable.
No other game on the store looks like it.

---

## The 8 moves (in build order)

### 1. Hook in 60 seconds (first session)
*Why:* most players decide in the first minute whether to keep a game. Every menu screen before
the fun loses people.
- A brand-new player opens straight into **Night 1**, not the 3-game hub.
- 4 tiny hints shown **inside the game**, one at a time, as each is needed: *drag to aim → release
  to shoot → shoot the coin for bullets → keep Dadaji's sleep meter low*.
- Night 1 is easy to win. The first win feels great (big celebration, coins).
- After that first win, the hub appears.

### 2. One hero game, two unlocks
*Why:* 3 choices on the first screen make people hesitate. Unlocking things later gives a goal and
curiosity.
- Silent Sniper is the front door.
- **3D Run unlocks after Night 3**, **3D Home & City after Night 5**, each with a teaser card
  ("🔒 Clear Night 3 to unlock"). Existing players who already played them keep access.

### 3. Shareable moments, WhatsApp first
*Why:* in India, WhatsApp is the biggest free marketing channel. Each share is a free ad that
comes with a friend's trust.
- **Funny fail card:** "Dadaji jaag gaye! 😳 Chhotu made too much noise on Night 4" plus
  "Can you do better?" link.
- **Win card** with stars and score plus a challenge link to beat it on the same night.
- One big **WhatsApp** button (the normal share sheet as backup).

### 4. Daily Dadaji Challenge
*Why:* a reason to open the game every day, and something to talk about with friends ("did you
beat today's night?").
- Same night for every player each day, with a fixed pattern. Best score counts.
- Streak counter. Builds on the existing daily bonus.

### 5. Ratings at the happy moment
*Why:* Play Store ranks apps with good ratings higher in search. Free visibility.
- Ask for a rating **only right after a 3-star win** (Night 3 or later), at most once a month,
  using Google's official in-app review popup. Never after a loss, never blocking play.

### 6. Store listing in many languages (ASO)
*Why:* each language is a separate free listing that shows up in that language's searches.
- New title, short description and screenshots built around the Dadaji hook.
- Listings in Hindi, Kannada, Tamil, Telugu, Marathi, Bengali and English.

### 7. Ads that don't scare players away
*Why:* an ad after every level gets 1-star reviews ("too many ads"), which kills free growth.
- **No full-screen ads until Night 4 is cleared.** After that, at most one every 2 levels and
  90 seconds apart.
- Bonus rewards (revive, double coins) come only from ads the player *chooses* to watch.

### 8. Content kit for Reels / Shorts
*Why:* funny 10-second clips travel far on Instagram Reels and YouTube Shorts.
- A "record last 10 seconds" button for funny moments (later).
- 5 ready-made clips for the owner to post (Dadaji waking up, MIC DROP, boss fight).

---

## Honesty rules we keep
- No fake numbers: no "1 million players", no fake reviews, no fake leaderboards.
  The current "Mohalla Wars" city board uses made-up rival scores, so it gets relabelled as city
  targets now and replaced by a real leaderboard later (that needs a free online database account).
- No fake timers or "only today" offers that aren't real.
- Kids play this: no paid loot boxes.

## How we'll know it's working (from in-game events)
| Number | Goal |
|---|---|
| New players who finish Night 1 | > 70% |
| Players who come back the next day | > 35% |
| Shares per 100 players | > 10 |
| Play Store rating | ≥ 4.3 |

## Progress
| Move | Status |
|---|---|
| 1. Hook in 60 seconds | ✅ Done: first-run title screen ("Dadaji ko mat jagao!") → Night 1 with 4 in-game coach hints (aim → fire → coin → sleep meter); noise halved while coaching; existing players never see it. Events: `first_open`, `tutorial_step`, `first_win`. |
| 2. Hero game + unlocks | Next |
| 3. Shareable moments | Planned |
| 4. Daily challenge | Planned |
| 5. Ratings at happy moment | Planned |
| 6. Store listing | Planned |
| 7. Gentle ads | ✅ Done: no full-screen ads until 4 nights/stages cleared, then at most every 2nd moment and 90 s apart (`shouldShowInterstitial` in `src/config/ads.ts`). |
| 8. Content kit | Planned |
| Honesty: city board | ✅ Done: "Mohalla Wars" → "City Ladder"; other cities are labelled target scores, your row shows only your real points. |
