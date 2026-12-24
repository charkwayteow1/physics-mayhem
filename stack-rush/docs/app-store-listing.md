# Sway Heights: App Store listing

Copy these into App Store Connect. Numbers in brackets are Apple's character limits.

| Field | Text |
| --- | --- |
| Name (30) | Sway Heights |
| Subtitle (30) | Balance a tower in any storm |
| Category | Games: Action, Casual |
| Price | Free |
| Privacy policy URL | https://charkwayteow1.github.io/physics-mayhem/sway-heights/privacy.html |
| Support URL | https://charkwayteow1.github.io/physics-mayhem/sway-heights/support.html |

**Keywords (100)**

```
balance,crane,physics,building,earthquake,skyscraper,construction,one tap,offline,wobble,weather
```

**Promotional text (170)**

```
Your tower leans, sways and can fall. Drop floors against the lean to pull it back, then ride out storms and earthquakes all the way from the city to orbit.
```

**Description**

```
The tower is leaning. The crane is swinging. One tap decides whether it stands or falls.

In Sway Heights nothing gets trimmed or snapped away. Every floor keeps its weight, so a careless drop tips the whole tower. Watch the spirit level, drop the next floor on the other side, and pull it back from the edge.

STORMS AND EARTHQUAKES
Lightning, rain and gusts that push from both sides. Earthquakes that shake the ground under you. Coins count double until they pass, if you are still standing.

NINE FLOORS THAT BEHAVE DIFFERENTLY
Glass shatters. Ice slides. Steel stiffens the tower. Dampers stop the sway. Timber is light, brick is forgiving, and a garden gives you back a heart.

SAVE IT
Brace the tower when it is about to go. Land Perfects in a row to weld it solid.

FROM THE CITY TO ORBIT
Climb through the clouds, a sunset and the northern lights until the Earth curves below you.

MORE WAYS TO PLAY
- 60 challenges: rocking barges, sliding ground, gales and towers that already lean
- A Daily Tower, the same for everyone
- Zen, where nothing falls

Plays offline. No account needed. Free, with ads: some are optional and pay a reward, and some appear between runs, never while you play. One-time purchases can remove the ads, or unlock all floors, all challenges, or everything.
```

**What's new (first version)**: `First release. Hold on tight.`

**In-app purchases**: four non-consumables, with the ids in `src/store.js`: Everything $3.98, All floors $2.98, All challenges $2.98, Remove ads $1.99.

**Screenshots**: `npm run build && node scripts/app-store-shots.mjs <folder>` draws them in Apple's sizes. Upload in number order, so the leaning tower comes first.

## Notes for App Review

```
Sway Heights is a complete game bundled in the app. It needs no login and works offline.

WHAT IS DIFFERENT FROM OTHER TOWER GAMES
It is a balancing game, not a stacking game. Floors are never trimmed. Each one keeps its weight and position, and the tower bends, sways and topples from its weakest joint.

You can see this in the first half minute. Tap Build on the main menu:
1. The first run opens on a tower that is already leaning. Tap to drop floors on the green side and it straightens up. This counterweight is the main skill of the game.
2. A glass floor arrives next (it shatters if dropped badly), then an ice floor (it slides).
3. A storm follows, with gusts that push the tower from both sides. Earthquakes come later in a run.

The spirit level at the bottom shows where the weight sits. The Brace button holds a falling tower for a few seconds. Challenges add rocking barges, moving ground and gales. The rules, models and code are our own; textures and sky photographs are public domain (Poly Haven).

To see the opening again: Settings, Start over.

TRACKING PROMPT: appears on the main menu shortly after the first launch. Ads load only after that.

ADS: optional rewarded ads (double the coins of a run or the daily gift, or put a fallen tower back up once per run). Full-screen ads appear only between runs, and not before the sixth finished run.

PURCHASES: four non-consumables under Shop, Store on the main menu, with Restore purchases there and in Settings. "Everything" includes the other three. With ads removed, the ad bonuses are given without an ad.
```

## Age rating questions

Answer truthfully for the game as it is today:

- Violence of any kind, weapons: **None** (a building can fall over; there are no people or animals in danger)
- Gambling, simulated gambling, contests: **None**
- Loot boxes: **No** (star chests are earned by playing and can't be bought)
- Contains advertising: **Yes**
- User-generated content, messaging, unrestricted web access: **No**

Do not choose the Kids category. It has much stricter ad rules.
