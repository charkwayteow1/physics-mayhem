# Sway Heights

A one-thumb 3D balance game. A crane swings building floors over your tower, you tap to drop them, and the
tower sways, leans and can come down. Storms and earthquakes try to bring it down sooner. Runs last about 30 to 90 seconds.

    npm install
    npm run dev          # play at http://localhost:5173
    npm test             # rules, progress, ads, purchases (Node, a second or two)
    npm run build
    npm run test:e2e     # plays the build in phone-sized browsers (needs Playwright)
    npm run test:e2e:ios # the iPhone app's web side, with fake ads and purchases
    npm run ios:open     # build and open in Xcode (Mac)

## Where things are

| File | What it does |
| --- | --- |
| `src/sim.js` | The rules and tower physics. No rendering, fixed steps, same seed gives the same tower. |
| `src/collapse.js` | Hands the floors to Rapier once the tower gives way. |
| `src/materials.js`, `challenges.js`, `data.js` | Floors, the 60 challenges, missions, ranks, trophies: all tuning lives here. |
| `src/progress.js`, `save.js` | What a run, a day or a purchase does to the save. |
| `src/view.js`, `world.js`, `sky.js`, `weather.js`, `floors.js`, `crane.js`, `fx.js` | The picture. |
| `src/ui.js`, `juice.js`, `icons.js`, `style.css` | Menus, HUD, results, rewards. |
| `src/main.js` | Connects them: runs, taps, slow motion, pay-outs. |
| `src/native.js`, `ads.js`, `store.js` | iPhone app only: ads, purchases, haptics, sharing. |

`VITE_PERF=1 npm run ios:sync` makes a build that plays by itself on the phone and prints frame times (`src/perf.js`).
`VITE_PERF=cost` measures what each part of the picture costs the graphics chip.

`npm run art` renders the shop pictures and the app icon from the game's own models.

## iPhone app

`app.config.json` holds the version and the AdMob ids. While the ids are empty the app shows Google's test
ads. The four purchases have to exist in App Store Connect with the ids in `src/store.js`; their prices are
set there. `ios/App/Purchases.storekit` is a local copy for testing.

The listing text, review notes and screenshot instructions are in `docs/app-store-listing.md`.

## Credits

Textures and skies: [Poly Haven](https://polyhaven.com) (CC0). Typeface: Archivo (SIL Open Font License).
Physics: Rapier. Rendering: three.js.
