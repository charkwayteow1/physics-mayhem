# Physics Mayhem

A physics destruction game for the browser, built with [Three.js](https://threejs.org) and the [Rapier](https://rapier.rs) physics engine.

Smash floating fortresses off their sky islands. Wood splinters, stone cracks into chunks, glass shatters, TNT sets off chain reactions and gold pays out big. Earn coins, buy upgrades and new weapons, and keep pushing through endless procedurally generated levels.

## Features

- **Real-time destruction**: every block is a rigid body. Hard hits fracture blocks into convex Voronoi shards that keep simulating, and knocks that don't break a block weaken it for next time.
- **Twenty structure types**: water towers with a heavy tank on braced legs, obelisks with a gold capstone, clock towers, barrel stacks, houses of cards built from leaning A-frames, tiered pagodas with overhanging eaves, Roman aqueducts with true stone arches, towers, castles with round turrets, round keeps built from curved masonry, temples with columns and tiled roofs, skyscrapers, lighthouses, Stonehenge, bridges, pyramids, walls, Jenga stacks, domino runs and crate piles.
- **Eight skies**: Sky Islands, Golden Hour, Frost Ridge (snow), Ash Wastes (embers), Blue Hour, Storm Front (rain, lightning, wet surfaces; rain slows fires), Moonlight (stars, a full moon, lit windows, bats, crickets, and explosions that light up the night) and Aurora (polar night under drifting northern lights).
- **Ten weapons**: Cannonball, Wrecking Ball, Bomb, Cluster Shot, Railgun Slug, Firebomb (sets wood ablaze; fire spreads and cooks off TNT), Anti-Grav (flips gravity in a bubble so everything floats up and crashes down), Singularity, Airstrike (a bomber drops a stick of five bombs through the aim point) and Meteor Strike.
- **Endless campaign**: procedural levels that grow in size and complexity, boss fortresses every 10 levels with a glowing reactor core to knock off for a big bonus, twist levels every 7th level (Moon Gravity, Powder Keg, Crystal Palace, Gale Force with wind that bends every shot, Gold Rush, Tremors where the islands shake every few seconds, Big Guns with huge, heavy shots but fewer of them, Rubber Rounds that ricochet, and Bullet Time where the whole level runs in slow motion), 1 to 3 stars per level.
- **Rampage mode**: beat the clock through endless waves (unlocks at level 5).
- **One Shot mode**: one cannonball per round against a single structure; clear the target and the next round gets harder. How long can your streak go? (unlocks at level 4)
- **Weekly Gauntlet**: five levels in a row on one shared pool of 20 shots, with 4 more for each clear. The levels are the same for everyone and change every Monday, each week with its own twist (Moon Gravity, Gale Force, Rubber Rounds and so on); the first full clear each week pays a star chest. (unlocks at level 8)
- **MAYHEM mode**: hit a x25 combo for a few seconds of double points where the combo can't run out.
- **Sandbox mode**: pick any structure (or a whole mega city), infinite ammo, rebuild and slow motion (unlocks at level 3).
- **Daily challenge**: one shared seeded level per day with a streak bonus; about half of all days roll a twist (wind, moon gravity, powder keg or crystal palace).
- **Daily missions**: three fresh goals every day with coin rewards.
- **Supply drops**: free coins every four hours from the main menu.
- **Star chests**: every 10 stars fills a chest with coins and sometimes a free weapon unlock.
- **Bonus balloons**: hot-air balloons drift past some levels. Pop them for coins. Over the holidays (15 Dec to 6 Jan) they carry presents worth double.
- **So close!**: narrowly miss the target and you can buy two more shots with coins.
- **Progression**: 9 upgrade tracks including the 50-tier Mayhem Rank, weapon unlocks, a career level (XP from every block knocked off, new titles every five levels and coin rewards), 44 trophies, a win streak that pays up to +50% coins, a free daily prize wheel, six cannon finishes (Bronze, Chrome, Jungle Camo, Gilded, Magma) earned through play plus a limited Candy Cane finish during the holiday event, and shot trails (Contrail, Embers, Neon, Rainbow, Gold Dust) to buy. Progress saves in the browser (localStorage), and Settings can copy a save code to move progress to another device. Settings also has Reduce flashing (softer blast lights and lightning) and a screen shake and vibration switch.
- **Realistic rendering**: physical sky and image-based lighting, seven lighting moods, procedural PBR materials, glass and ice with refraction, ambient occlusion, HDR bloom, lens flare and a filmic lens finish, soft smoke, dust and fire, bird flocks that scatter when things explode.
- **Adaptive soundtrack**: generative music with pads, arpeggios and bass. Drums swell in when explosions and combos stack up. Synthesised live, so there are no audio files to download.
- **Trick shots**: style bonuses for Multi-Island hits, Avalanches (half the structure in one shot), Chain Reactions (4+ TNT), Long Shots from far away and Clean Sweeps that empty an island.
- **Ghost trail**: a faint dashed line shows where your last shot flew, so you can correct your aim.
- **Best moment**: the game grabs a frame at the peak of your biggest blast. It shows on the results card, and Share sends it as a captioned picture on phones.
- **Mobile ready**: tap to aim (the flight path shows where the shot lands), press FIRE to shoot, drag to orbit, pinch to zoom. Graphics quality adapts automatically. Add it to the home screen to play full screen, and it works offline after the first visit.

## Controls

| Action | Mouse / keyboard | Touch |
| --- | --- | --- |
| Fire at a point | Click | Tap |
| Orbit camera | Drag | Drag |
| Zoom | Scroll | Pinch |
| Pick weapon | 1 to 9 or click the weapon bar | Tap the weapon bar |
| Split a cluster shot early | Click again | Tap again |
| Shot cam (camera rides the shot) | C, or Settings | Settings |
| Photo mode (freeze, frame, focus blur, save a JPG) | P, or Pause menu | Pause menu |
| Pause | Esc | Pause button |
| Sandbox: rebuild / slow motion | R / T | Bar buttons |

## Development

```bash
npm install
npm run dev      # local dev server
npm run build    # production build into dist/
npm run preview  # serve the production build
npm test         # unit + physics-stability tests (Node, ~10 s)
npm run test:e2e # browser smoke test of the built game (needs `playwright`, run `npm run build` first)
```

CI runs `npm test` and the build on every push, then the browser smoke test.

## Hosting on your website

`npm run build` produces a fully static `dist/` folder (HTML, JS, CSS, no server code). The build uses relative paths, so it works from any URL path.

1. Run `npm install` then `npm run build`.
2. Upload the **contents** of `dist/` to any folder on your web host, for example `yoursite.com/game/`.
3. Open that URL. That's it.

### GitHub Pages

`.github/workflows/pages.yml` publishes every push to `main` to
`https://charkwayteow1.github.io/physics-mayhem/`. One-time setup: Settings, Pages, Source:
**GitHub Actions** (the repo must be public on a free plan).

### Offline play and installing

`public/sw.js` is a small service worker: pages are fetched network-first so a new deploy shows
up straight away, and the hashed assets, textures and fonts are served from cache, so repeat
visits load instantly and the game works offline. If you ever replace a texture file without
renaming it, bump `CACHE` in `sw.js`. `public/manifest.webmanifest` lets players add the game to
their home screen, where it opens full screen with its own icon.

### With nginx

`deploy/nginx.conf` is a ready server block: gzip for the JS bundles, long-lived caching for
the fingerprinted `assets/`, no-cache on `index.html` so players always get the latest version.

**Docker** (builds the game and serves it with nginx):

```bash
docker build -t physics-mayhem .
docker run -d --restart unless-stopped -p 80:80 --name physics-mayhem physics-mayhem
```

**Existing nginx server:**

```bash
npm ci && npm run build
sudo mkdir -p /var/www/physics-mayhem && sudo cp -r dist/* /var/www/physics-mayhem/
sudo cp deploy/nginx.conf /etc/nginx/conf.d/physics-mayhem.conf
# edit server_name and set root to /var/www/physics-mayhem in that file, then:
sudo nginx -t && sudo systemctl reload nginx
```

For HTTPS, run `sudo certbot --nginx -d your.domain` afterwards. To serve it under a sub-path
of an existing site instead (e.g. `/game/`), copy `dist/` there and add only the `location`
rules; the build uses relative paths, so no rebuild is needed.

Every push to `main` also builds the game in GitHub Actions and attaches the ready-to-upload `dist` folder as a downloadable artifact on the run (Actions tab, latest run, "physics-mayhem-dist").

To embed it inside an existing page, use an iframe:

```html
<iframe src="/game/index.html" style="width:100%;height:80vh;border:0" allow="fullscreen; autoplay"></iframe>
```

No special server headers are needed; the physics engine's WebAssembly is bundled inline.

Link previews: `index.html` points `og:image` at `./og-image.jpg`. Some sites (Facebook, X) only read absolute URLs, so once you know the final address, change it to the full URL, for example `https://yoursite.com/game/og-image.jpg`.

## iPhone and iPad app

`ios/` is a native project (Capacitor) with the whole game bundled inside, plus AdMob ads. The website has no ads.

```bash
npm run ios:sync     # build the game and copy it into the iOS project
npm run ios:open     # the same, then open Xcode (on a Mac)
npm run test:e2e:ios # check the ad flow in a browser with a fake iPhone
```

- `app.config.json` holds the app version and AdMob ids. With empty ids the app shows Google's test ads.
- `src/ads.js` holds the rules for when an ad may appear.
- The `iOS app` workflow plays every pull request on a simulated iPhone; `Upload to App Store Connect` sends a signed build to Apple.
- [Launch guide](docs/app-store/launch-guide.md) and [store listing](docs/app-store/listing.md).

## Project layout

| File | Purpose |
| --- | --- |
| `src/game.js` | Game loop: physics, shooting, fracture, scoring, level flow |
| `src/blocks.js` | Block geometry, UV mapping and colliders |
| `src/cannon.js` | The cannon model and its finishes |
| `src/airstrike.js` | The Airstrike weapon: bomber flyover and the stick of bombs |
| `src/level.js` | Seeded procedural level generator |
| `src/fracture.js` | Voronoi box fracture and shard geometry |
| `src/environment.js` | Sky, lighting moods, cloud sea, island terrain |
| `src/terrain.js` | Cliff, rock and ground materials |
| `src/lens.js` | Final screen pass: colour grade, vignette, grain, shockwaves |
| `src/glsl.js` | Shared shader snippets (noise, triplanar) |
| `src/pbr.js`, `src/realtex.js`, `src/proctex.js` | Procedural and photo-scanned textures |
| `src/particles.js`, `src/fx.js` | Smoke, dust, fire, sparks and debris |
| `src/audio.js`, `src/music.js` | Synthesised sound effects and generative soundtrack |
| `src/ui.js`, `src/icons.js`, `src/style.css`, `src/theme.css` | Menus, HUD, shop, trophies |
| `src/data.js` | Materials, weapons, upgrades, achievements |
| `src/platform.js`, `src/native.js`, `src/ads.js` | iOS app only: haptics, sharing, save backup, ads |
| `src/save.js`, `src/missions.js` | Local save data and daily missions |
| `tests/` | Unit, stability and browser smoke tests |
