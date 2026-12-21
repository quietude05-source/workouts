# Chaze..

A calm workout journal. Type what you did in plain words; the app turns each day into a structured entry and a collectible card you can scroll through and share. Built from the product plan: phase 1 (MVP) as an installable, offline-first web app (PWA). No account, no server, no build step. All data stays on the device.

## Run it

Any static file server works (a service worker needs `https://` or `localhost`).

```bash
npm start            # http://localhost:8080  (zero dependencies)
npm test             # parser unit tests
```

The app shows an **Install app** banner whenever it is opened in a browser and is not installed (Chrome, Edge and Android use the real install prompt; iPhone, iPad and Safari on Mac get a short Share / Add to Home Screen guide). It disappears once installed and is hidden in the installed app. Logic is in `js/install.js`.

To use it on a phone, host the folder anywhere static (GitHub Pages, Netlify, Cloudflare Pages) and choose **Add to Home Screen** (iPhone: Share, then Add to Home Screen; Android/Chrome: Install app).

## What is in it

| Space | What it does |
| --- | --- |
| **Today** | Greeting, week ring, the writing box with a live read-back of what the app understood, quick chips, hold-to-save, mood picker, today's card |
| **Journal** | Stack of day cards, month dividers with summaries, quiet gap strips, filter and search drawer, Calendar view (tap the grid button or pinch) |
| **Day card** | Full-screen card, 4 layouts (Classic, Poster, Receipt, Minimal), background tray with 48 backgrounds, favourites (press and hold), photo, edit, duplicate as template, share as image (9:16, 1:1, 4:5), delete |
| **Exercises** | A page per exercise built from your logs: best set, volume, distance, pace, trend line, personal-best stars, rename and merge |
| **Overview** | Year heatmap, weekly rhythm vs target, streak in weeks, body balance, milestones, swipeable monthly recap |
| **Settings** | Weekly target, units, week start, theme (Auto, Light, Dusk, Night), haptics, sound, hold-to-save, default background, export CSV / JSON, import, backup |

Navigation is a single floating pebble: swipe left and right between spaces, or tap the pebble for the radial menu.

### Smart text entry

`js/parser.js` is a rules-based, offline parser with a ~110-entry exercise dictionary (nicknames and typos included) in `js/exercises.js`. It understands things like `bench 3x10 60kg`, `squats 5,5,5 at 80`, `pullups 3 sets till failure`, `ran 5.2 km in 31 min` (pace is calculated), `45 min cycling, around 15k`, `yoga 30 mins, felt amazing`. Anything it cannot read stays as a note. Tap a chip in the live read-back to correct it; the correction is saved as a personal alias. The original text is always stored next to the parsed data so entries can be re-parsed later.

### Backgrounds

All 48 are generated in code (`js/backgrounds.js`): SVG gradients, noise and patterns, so there are no image files. Eight are earned through milestones (marked locked in the tray). Motion and Grain backgrounds animate slowly in the app and export as a still. Text colour (light or dark ink) is chosen automatically by contrast.

## Project layout

```
index.html              app shell
manifest.webmanifest    PWA manifest (name, icons, shortcuts)
sw.js                   offline service worker (precaches everything)
css/app.css             design tokens + all styles
js/config.js            app name and mark: one place to rename the app
js/exercises.js         exercise dictionary
js/parser.js            plain text -> structured items
js/format.js            number, unit and date helpers
js/stats.js             streaks, personal bests, totals, milestones (derived, never stored)
js/backgrounds.js       the 48 generated backgrounds
js/card.js              DOM card + canvas image export
js/store.js             localStorage data layer, import / export
js/views/*.js           the six screens
icons/                  logo (SVG + PNGs + favicon.ico) and the original source image
tests/                  parser tests
scripts/                dev server and icon generator
```

## Name and logo

The logo is the eagle supplied with the project, traced into a clean vector so it stays sharp at every size. `icons/source/logo-original.png` is the original image; `scripts/build-logo.py` traces it (matching the original to within 0.2 / 255 average pixel difference) and writes `icons/icon.svg`, `icons/icon-maskable.svg`, `icons/logo-mark.svg` and `js/logo.js`. `npm run icons` then renders the PNGs (192, 512, maskable 512, Apple touch 180, favicons 16/32/48 and `favicon.ico`) straight from the SVGs.

To change the logo, replace `icons/source/logo-original.png` (or edit the SVGs directly), run `python3 scripts/build-logo.py` (needs `pip install potracer numpy pillow`) and `npm run icons`, then bump `VERSION` in `sw.js` so installed copies update.

To rename the app: `js/config.js` (`APP_NAME`, `APP_SHORT_NAME`, `APP_SLUG` for file names), `name` / `short_name` in `manifest.webmanifest`, and the `<title>` and `apple-mobile-web-app-title` in `index.html`.

## Data

Stored in `localStorage` under `chaze.v1` as one JSON document. Every record carries `id`, `created` and `updated` so cloud sync and friend features can be added later without changing the shape. The plan's six tables map to: `entries` (with `items`, each carrying its `sets` or cardio fields inline), `customExercises` on top of the built-in library, and `unlocked` for backgrounds. Derived values (weekly count, streak, personal bests, totals, heatmap intensity) are computed, not stored. Export CSV gives one row per set or cardio item; JSON is a full backup that Import can merge or restore.

## Not in this version (per the plan)

AI parsing fallback, health-app import, cloud backup, crews, the four extra earned backgrounds / milestone rewards, and 3-second video export for stories. Fonts use system fallbacks (Fraunces / Manrope / Caveat are used if installed); bundle the font files in `css/` for the exact look.
