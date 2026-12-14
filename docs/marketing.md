# Positioning record — Machchhar (Play Store: com.mct.machchhar)

Status: provisional (no player interviews or review mining yet; answers are Claude's calls, approved by the owner as "you decide")
Last updated: 2026-12-14

## The six questions
1. **Who:** Indian Android players aged roughly 13–30, on budget phones, playing in 2–5 minute
   breaks, living in WhatsApp; they speak Hindi, Kannada or other regional languages mixed with
   English. Right before landing they tapped a friend's WhatsApp challenge link, or searched the
   Play Store for something like "mosquito game" or "machhar game". *(hypothesis)*
2. **Single behavior:** install, then **finish Night 1 within the first two minutes**. The second
   behavior, after a first win, is **sending a challenge to a friend**.
3. **What they already believe:** small Indian casual games are cheap, buggy and stuffed with ads;
   mosquito games are "kids' tap games". *(hypothesis)*
4. **Journey stage:** mostly **unaware**: nobody searches for this game by name yet.
5. **What stops them today:** **they never see it** (traffic). With zero ad spend, the game itself
   has to create its own traffic: every session should produce something worth sharing. The
   second obstacle is **looks slow to start**: today a new player lands on a 3-game hub before
   playing anything.
6. **True evidence:** none collected yet. No review quotes, install counts or "players" claims may
   appear in the listing or in the game until we have a source.

## Who it is not for
- Players looking for a realistic shooter or a battle royale. We are a comedy game about
  protecting a sleeping grandpa, and saying so attracts the right players.

## Voice
| Attribute | Means | Doesn't mean |
|---|---|---|
| Desi family comedy | Dadaji, Chhotu, mohalla jokes, Hinglish lines | Mocking any region, caste or religion |
| Quick and punchy | Short lines, verbs first ("Shoot the coin!") | Shouting in ALL CAPS everywhere |
| Kid-safe | Cartoon violence on mosquitoes only | Blood, guns pointed at people |

## Evidence
| Claim | Source | Confidence | Date |
|---|---|---|---|
| Hindi, Kannada and English supported | `src/config/i18n.ts` | high | 2026-12-14 |
| 3 games in one app | the app | high | 2026-12-14 |
| Works offline | single-player, no server | high | 2026-12-14 |

## Learnings
| Date | Change | Evidence | Status |
|---|---|---|---|
| 2026-12-14 | "Mohalla Wars" city leaderboard used fixed made-up rival scores | `MOHALLA_CITIES.basePoints` in `src/config/profile.ts` | Fixed 2026-12-14: relabelled "City Ladder" of target scores; real online leaderboard still to build |

## Changelog
- 2026-12-14 — first version, all six answers provisional.
- 2026-12-14 — Learnings: city board made honest.
