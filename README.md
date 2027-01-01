# Chaze

A calm workout journal. Type what you did in plain words; the app turns each day into a structured entry and a collectible card you can scroll through and share. Built from the product plan: phase 1 (MVP) as an installable, offline-first web app (PWA). No build step. A name and password saves each journal, encrypted on the device, to the owner's Google Sheet so it can be restored; optional anonymous usage stats go to the same sheet (see `stats/README.md`).

## Run it

Any static file server works (a service worker needs `https://` or `localhost`).

```bash
npm start            # http://localhost:8080  (zero dependencies)
npm test             # unit tests
```

The app shows an **Install app** banner whenever it is opened in a browser and is not installed. Where the browser offers its own install prompt the button opens it; otherwise (Samsung Internet, Firefox, Safari, iPhone browsers, in-app browsers) it shows short steps for that browser. Closing the banner or cancelling the install hides it for two and a half minutes, then it comes back. It is hidden in the installed app. Logic is in `js/install.js`.

To use it on a phone, host the folder anywhere static (GitHub Pages, Netlify, Cloudflare Pages) and choose **Add to Home Screen** (iPhone: Share, then Add to Home Screen; Android/Chrome: Install app).

## What is in it

| Space | What it does |
| --- | --- |
| **Today** | Greeting, week ring, the writing box, quick chips, hold-to-save, mood picker, today's card, daily streak, **Missed a day?** to log a workout for an earlier date |
| **Journal** | Stack of day cards, month dividers with summaries, quiet gap strips, filter and search drawer, Calendar view (tap the grid button or pinch). Tap an empty day or a quiet gap to log it |
| **Log** | Every day's text exactly as typed into the writing box (editing a card doesn't change it), newest first, with search and jump-to-date |
| **Day card** | Full-screen card, 4 layouts (Classic, Poster, Receipt, Minimal), background tray with 48 backgrounds, favourites (press and hold), photo, edit, duplicate as template, share as image (9:16, 1:1, 4:5), delete |
| **Overview** | Daily streak (days in a row with a workout; a rest day ends it), weekly target and streak in weeks, year heatmap, weekly rhythm, milestones, swipeable monthly recap |
| **Settings** | Weekly target, units, week start, theme (Auto, Light, Dusk, Night), haptics, sound, hold-to-save, default background, daily reminder, sign out, erase all data |

Navigation is a single floating pebble: swipe left and right between spaces, or tap the pebble for the radial menu. On someone's first visit a "Click me" bubble sits over the pebble until it is tapped.

### Your words on the card

The card shows what you typed, unchanged: each line or comma becomes a bullet (number lists such as `5,5,5` stay together). A long entry gets smaller type and, if needed, a taller card, so nothing is cut off. The Log page keeps the text from the writing box with your own line breaks; editing a card afterwards changes the card only.

`js/parser.js`, a small offline keyword parser, still runs behind the scenes for the Overview totals, Journal filters and background suggestions. It does not change what the card shows.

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
js/parser.js            keyword parser for totals and filters
js/format.js            number, unit and date helpers
js/stats.js             streaks, personal bests, totals, milestones (derived, never stored)
js/backgrounds.js       the 48 generated backgrounds
js/card.js              DOM card + canvas image export
js/store.js             localStorage data layer
js/account.js           name + password accounts: encrypts the journal and keeps the online copy level
js/feedback.js          sends feedback to the sheet, holding it until the sheet has it
js/reminders.js         the daily reminder
push/                   the small server that sends it to browsers and iPhones
cards/                  photo card pictures, by category
js/views/*.js           the screens
icons/                  logo (SVG + PNGs + favicon.ico) and the original source image
tests/                  parser, streak, storage and reminder tests
scripts/                dev server, icon generator and release stamp
android/                the Android app around the site, and the script that builds the APK
```

### Photo cards

"More cool cards" on the day card asks for feedback once (drawbacks, a feature idea or improvement, and a feeling are required), then opens the pictures in `cards/` by category. To add one, put the file in its folder and add a line to `PHOTO_SETS` in `js/backgrounds.js`. Everything in `cards/` is public. Sources and licenses for photos from the web are in [`cards/SOURCES.md`](cards/SOURCES.md).

"Choose from your phone" on the same page makes the person's own photo the card. It is shrunk to 1080 px and kept with that day's entry (`ownPhoto`), never in `cards/`, and is dropped when they pick another background.

## Browsers that override the theme

The app tells browsers it handles light and dark itself, which Chrome's automatic dark theme respects. Some browsers (Samsung Internet in particular) still apply their own dark mode. In those, Settings shows the steps to turn it off, under Theme.

## Usage stats

`js/usage.js` sends a random id, visit, install status, browser and device type to a Google Sheet owned by the app's owner, once `STATS_URL` is set in `js/config.js`. Users can turn it off in Settings. Setup: [`stats/README.md`](stats/README.md).

## Daily reminder

One notification a day at a time the person picks, skipped once something is written for that day. It is off until they turn it on in Settings, or accept the offer shown once after saving a workout. The choice stays on the device.

- **Android app**: the phone does it alone (`Reminder.java`), also without internet. APKs before 1.1 cannot; Settings says so there.
- **Browsers, and iPhones with the app on the Home Screen**: sent by [`push/`](push/README.md). While `PUSH_URL` in `js/config.js` is empty, the setting is hidden there.

## Releasing changes

After changing anything in the app, run `npm run release`. It stamps `sw.js` with a fingerprint of the files (`npm test` fails if you forget). Installed copies download the new version in the background and show an **Update** button; tapping it switches over and keeps anything half-typed. If the app is closed and reopened first, the new version switches on by itself and a short message says so. **Check for updates** at the bottom of Settings looks straight away.

## Android app file

`android/` turns the app into an installable APK without Android Studio or Gradle. `android/build.sh <output.apk>` lists what it needs at the top of the file.

- It opens the live site, so web changes reach it through the same **Update** button. A new APK is needed only when something in `android/` changes (raise both version numbers in `build.sh`).
- A full copy of the site is packed inside and is used when the site cannot be reached, or takes over 10 seconds, and the phone has not saved it yet.
- `android/bridge.js` runs inside the page and adds what Android's page view lacks: sharing card pictures, matching the bar colours and the Back button.
- Everything the app saves, and half-typed text, is also written straight to the phone's storage (`Keep.java`), because phones with little memory close apps without warning. That copy is put back at the next start.
- Its storage is separate from the browser's. Signing in with the same name and password brings the journal over.
- Every APK must be signed with the same key or phones refuse the update. The key is **not** in this repository, which is public; never commit it.
- After changing the logo, run `node android/make-icon.js`.

## Name and logo

The logo is the eagle supplied with the project, traced into a clean vector so it stays sharp at every size. `icons/source/logo-original.png` is the original image; `scripts/build-logo.py` traces it (matching the original to within 0.2 / 255 average pixel difference) and writes `icons/icon.svg`, `icons/icon-maskable.svg`, `icons/logo-mark.svg` and `js/logo.js`. `npm run icons` then renders the PNGs (192, 512, maskable 512, Apple touch 180, favicons 16/32/48 and `favicon.ico`) straight from the SVGs.

To change the logo, replace `icons/source/logo-original.png` (or edit the SVGs directly), run `python3 scripts/build-logo.py` (needs `pip install potracer numpy pillow`) and `npm run icons`, then run `npm run release` so installed copies update. Also raise the `?v=` number on the icon links in `manifest.webmanifest` and `index.html`: Chrome only fetches a new home screen icon when its address changes. The eagle's colour and thickness are `FG_HEX` and `BOLD` in `scripts/build-logo.py`, next to the light and shadow colours of the icons' soft 3D look.

To rename the app: `js/config.js` (`APP_NAME`, `APP_SHORT_NAME`, `APP_SLUG` for file names), `name` / `short_name` in `manifest.webmanifest`, and the `<title>` and `apple-mobile-web-app-title` in `index.html`.

## Data

Stored in `localStorage` under `chaze.v1` as one JSON document. Every record carries `id`, `created` and `updated` so cloud sync and friend features can be added later without changing the shape. The plan's six tables map to: `entries` (with `items`, each carrying its `sets` or cardio fields inline), `customExercises` on top of the built-in library, and `unlocked` for backgrounds. Derived values (weekly count, streak, personal bests, totals, heatmap intensity) are computed, not stored.

### When storage is full

Browsers give the app a few MB, and card photos use most of it. A save that does not fit stays in memory and opens a sheet (`js/views/storage.js`) that says so and lets the person remove photos; the save is tried again after each one. A photo that does not fit is not added. Until a save succeeds, Today shows "Not saved on this phone" and the Update button will not reload the app.

### Accounts

`js/account.js` derives two keys from the name and password (PBKDF2-SHA-256). The password is never sent or stored. One key identifies the person to the script; the other encrypts the journal (AES-GCM) before it leaves the device, so the sheet's owner cannot read it and **a forgotten password cannot be reset**. Each save carries a revision number, so two devices merge instead of overwriting: the newer version of each day wins and deleted days stay deleted. Signing out saves first and then clears the device; Erase all data also deletes the online copy. Set `SYNC_URL` to `''` in `js/config.js` to switch accounts off.

## Not in this version (per the plan)

AI parsing fallback, health-app import, crews, the four extra earned backgrounds / milestone rewards, and 3-second video export for stories. Fonts use system fallbacks (Fraunces / Manrope / Caveat are used if installed); bundle the font files in `css/` for the exact look.
