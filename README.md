<p align="center">
  <img src="docs/readme/banner.jpg" alt="Kinetic: see every muscle you train" width="100%">
</p>

<p align="center">
  <a href="https://github.com/Subterfugus/kinetic/releases/latest/download/Kinetic.apk"><img src="docs/readme/download-android.png" alt="Download for Android" height="64"></a>
  &nbsp;
  <a href="#run-it-on-your-computer"><img src="docs/readme/run-on-computer.png" alt="Run it on your computer" height="64"></a>
</p>

<p align="center">
  <a href="https://github.com/Subterfugus/kinetic/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/Subterfugus/kinetic?label=latest&color=1a5fd0"></a>
  <img alt="Works offline" src="https://img.shields.io/badge/works-offline-1c1a17">
  <img alt="No account needed" src="https://img.shields.io/badge/account-not%20needed-1c1a17">
</p>

**Kinetic** is a fitness journal that shows, on an anatomical map, which muscles you have trained. It plans workouts around the equipment you have, guides you one set at a time, and tracks calories, macros, body weight and progress photos. An optional AI coach, using your own Anthropic API key or ChatGPT plan, answers questions about your log and drafts programs and meal plans. Everything else stays on your device: no account, no ads, no internet needed.

## A look inside

<table>
  <tr>
    <td align="center" width="33%"><img src="docs/readme/today.jpg" alt="Today page with the weekly muscle map"><br><b>Today</b><br><sub>Your week at a glance, with the muscles you trained shaded.</sub></td>
    <td align="center" width="33%"><img src="docs/readme/muscles.jpg" alt="Muscle atlas"><br><b>Muscle atlas</b><br><sub>Tap any muscle. See working sets, recent activity and what trains it.</sub></td>
    <td align="center" width="33%"><img src="docs/readme/focus.jpg" alt="Focus mode during a workout"><br><b>Focus mode</b><br><sub>One set at a time, with targets and the plates to load on each side.</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/readme/program.jpg" alt="Plan page with a recommended program"><br><b>Programs</b><br><sub>Seven evidence-based programs, adjusted to your equipment.</sub></td>
    <td align="center"><img src="docs/readme/calories.jpg" alt="Calories and protein"><br><b>Calories and protein</b><br><sub>Daily totals, macros, saved foods and an intake history.</sub></td>
    <td align="center"><img src="docs/readme/body.jpg" alt="Body weight trend"><br><b>Body</b><br><sub>Weight trend, measurements, body fat and progress photos.</sub></td>
  </tr>
</table>

<p align="center"><img src="docs/readme/desktop.jpg" alt="Kinetic on a computer screen" width="90%"><br><sub>The same app on a computer.</sub></p>

## What it does

- **Muscle map.** Today, every workout, program session and exercise shows the muscles it works, drawn on licensed anatomical artwork.
- **Exercise library.** Nearly 200 exercises with technique notes and ranked substitutes for missing equipment.
- **Programs and suggested workouts** built from your training days, goal, experience and the last 7 days of your log.
- **Focus mode**: one set at a time, loads prefilled from last time, a rest timer and plates per side for barbell lifts.
- **Calories and macros**: daily totals with optional protein, carbs, fat and fiber, meals (with protein per meal), food search over an offline USDA database of about 5,600 foods with household portions, recipes with per-serving totals, barcode lookup and optional online search on Open Food Facts, My foods for one-tap logging, and a calorie target that follows your weight and goal.
- **Repeat meals in one tap**: copy a meal or a whole past day to today (or any date and meal) after a preview, copy yesterday’s breakfast from today with one tap, save a breakfast or lunch you repeat as a saved meal and log all of it at once (with servings per item if you like), and get suggestions for what you usually eat at this meal, each with the reason (“4 days in the last 4 weeks · last yesterday”). Every one-tap log has Undo.
- **Water and fasting (optional)**: one-tap glasses and bottles in ml or fl oz with a daily target, and an eating-window timer with 12:12, 14:10 and 16:8 presets, history and a streak. Both are off until you switch them on in Settings.
- **More nutrients (optional)**: sodium, sugars, added sugars, saturated fat, potassium, calcium, iron and vitamins C, D and B12 on entries, saved foods and recipes. Values are filled from the USDA database, barcodes and MyFitnessPal imports, and meal estimates give rough values for sodium, sugars and saturated fat. A Calories card compares each day with WHO limits or the National Academies' intakes for your age and body, says how many entries recorded each nutrient, and averages over complete days only.
- **Progress**: body weight, weight lifted, each exercise's best set and estimated max, and weekly sets per muscle, from 4 weeks to all time. Also measurements, body fat, goals with projections and a before-and-after photo slider.
- **Personal records** marked as they happen, and a summary after each workout that can be saved as an image.
- **Warm-ups, streaks and a training calendar.**
- **Year in review** each December: a short slide recap of the year.
- **Snap or describe a meal (optional, with the coach set up)**: take a photo, describe what you ate ("2 eggs, toast with butter, flat white"), or both, and get an itemised estimate: portions, calories, protein, carbs, fat and fiber, with a range and the model's assumptions and questions. Adjust each portion with a slider, remove or add items, answer a question to re-estimate, then log it as one meal or item by item, or save it to My foods. Name a product or restaurant and Claude can look up its published figures on the web, with links to the pages it used. Nothing is logged until you press Log, and each estimate shows its cost.
- **AI coach (optional)**: chat with Claude or ChatGPT about your training, food and progress. It reads a summary of your journal, quotes your own numbers and cites the studies behind its advice. Ask it to review your training and calories and it says what to change: which lifts should go up, hold or come down, your calorie targets, your routines and program, your calendar, or a wrong entry. Each change shows the old and new value with the reason, and you approve or decline it; Undo puts it back. It can also build a workout or program, plan meals, draw charts and muscle maps in the chat, and estimate a meal from a photo with an honest range. Nothing changes in your journal until you approve it. Needs your own Anthropic API key, or a ChatGPT Plus or Pro plan (Sign in with ChatGPT, in the Android app or when Kinetic runs on your computer).
- **Switching from another app**: Settings → Backup and import reads Strong and Hevy workout exports, MyFitnessPal’s nutrition export, Apple Health’s export (weigh-ins and body fat, even from a file of hundreds of megabytes) and any weigh-in CSV. A preview shows what will be added and lets you match exercise names to the library; nothing is replaced, importing the same file twice adds nothing, and the last import can be undone.
- **Home-screen widget (Android)**: today's calories against your target, protein and, with water tracking on, water, from 2x2 up. **+ Water** logs a glass as the app opens (with Undo) and **+ Food** opens Add calories. With the passphrase lock on it only says the journal is locked, unless you choose otherwise in Settings.
- **Private**: no account, no tracking, an optional passphrase lock, and full backups you control.

## Install on your phone (Android)

1. On your phone, tap **Download for Android** above. The file `Kinetic.apk` downloads.
2. Open the downloaded file. The first time, Android asks whether your browser (or Files app) may install apps. Tap **Settings**, turn on **Allow from this source**, then go back.
3. Tap **Install**, then **Open**.

To update later, download and install the newer file the same way. Your journal is kept. More detail, including what differs from the computer version, is in [`android/README.md`](android/README.md).

## Run it on your computer

1. Install **Node.js** (the "LTS" version) from [nodejs.org](https://nodejs.org) if you don't have it.
2. [**Download Kinetic as a ZIP**](https://github.com/Subterfugus/kinetic/archive/refs/heads/main.zip) and unzip it.
3. Start it:
   - **Windows:** double-click **Start-Kinetic.cmd** in the unzipped folder. It opens Kinetic in your browser; if Kinetic is already running, it just opens the browser again.
   - **Mac or Linux:** open a terminal in the folder and type `npm start`.
4. Kinetic is at **http://127.0.0.1:4173**. Keep the small server window open while you use it.

If another program already uses port 4173, the server window says so. Kinetic can run on another port (`set PORT=4180` before `node server.mjs` on Windows, `PORT=4180 npm start` elsewhere), but the browser keeps a separate journal for each port, so use one port and export a backup before switching.

Opening `index.html` directly does not work, because the app needs to be served to store your journal and work offline.

## Get started

A new, empty journal opens a short setup (units, equipment, training days) and then offers a recommended program; answers are kept as you give them, so closing it part-way loses nothing. Settings → App and updates runs the setup or the welcome tour again. Quick log (the **+** button on a phone, the top of the sidebar on a wide screen) logs calories, weight, a set, an activity or, if enabled, sleep and recovery.

1. **Settings**: units, equipment, goal and the optional profile used for energy estimates. Equipment decides which exercises programs and swaps can use.
2. **Training**: start a workout and tick the sets you complete. Focus mode opens when a workout starts (switch this off on the Training page). Loads are prefilled from your last session, and ticking a set starts the rest timer. Cancel workout (beside Finish workout, at the top of focus mode and on Today) throws an unfinished workout away. A one-sided set row records a left/right pair. Open **History** in Focus to check the last five sessions for the current exercise. Under **Workout details**, use **Equipment today** to review proposed changes before applying them.
3. **Plan**: start one of seven programs, adjusted to your equipment. Exercises you can't do are swapped for the closest substitute, and sets are added where a muscle would lose work. Open **Recovery options** to set the number of completed program sessions before a recovery week, its length, the percentages of your usual sets and load, and minimum reps in reserve. You can also schedule your own routines.
4. **Muscle atlas**: tap a muscle to see its sets, recent activity and the exercises that train it.
5. **Calories**: log totals with optional macros, save regular meals to My foods, and mark a day complete once everything is logged. Only complete days count towards averages and the maintenance estimate.
6. **Body, Cardio and Goals**: weigh-ins, measurements, body-fat readings with their method, progress photos (with a ghost of the last photo, a timer, a comparison slider and a time-lapse), activities, and lift, weight, run and habit goals.
7. **Coach** (optional): paste an Anthropic API key or sign in with ChatGPT in Coach, then ask, or tap **Review my training and calories**. Approve the changes you want, one by one or all at once. "Ask the coach" on a workout summary, an exercise or Progress opens a chat with a question ready. Check plans against how you feel, and treat photo calorie estimates as rough: in a study, the better AI models’ estimates from one photo were off by about a third on average.
8. **Backups**: export one regularly. Today reminds you when this device has none from the last 14 days. Use **Verify backup** in Settings to check an exported file and its record counts without replacing your journal.

## Tracking your week

- Open **Weekly report** from Progress or Plan. Completion counts scheduled workouts for Monday through Sunday, including upcoming days in the total. Start a scheduled routine from its scheduled entry so it counts even if you rename it. Older workouts without that link receive no automatic credit.
- Choose **Compare workouts** on Progress or in Training history to compare two sessions, exercise by exercise.
- With water tracking enabled, open **Water → History** on Today to add or edit a drink on a previous date. An entry for a past day can have a blank time.
- Under **Settings → Backup and import**, individual CSV downloads include measurements, body fat, recovery logs, goals and routines. Use a full backup to transfer the whole journal.

## Privacy and backups

**Recovery points** keeps up to three copies on this device before an import, restore, recovery, weekly schedule change, program replacement or removal, or approval of coach edits. Review a copy before recovering it. Recovery saves the current journal as the newest copy. These copies use the journal’s passphrase lock and take up device storage, including space for photos. Deleting the journal or clearing app storage removes them. Keep a separate exported backup outside the app.

Records and photos stay in IndexedDB on the current browser and origin, or inside the Android app's own storage. No analytics are used, and nothing is sent anywhere unless you set up the AI coach, look up a barcode or search Open Food Facts online. A barcode lookup sends only the number, and an online search only the typed words, to Open Food Facts (an open database; data © Open Food Facts contributors, ODbL) and needs a connection; the camera is used for scanning only while the scanner is running, where the browser supports barcode detection.

The coach is off until you add an Anthropic API key or sign in with ChatGPT. With a key, each message sends Anthropic, under its API terms, your question, any photo you attach and a summary of the whole journal (profile, weigh-ins, food, workouts, cardio, recovery and goals; never progress photos). When the coach looks something up, it can also send older individual records, such as one day's meals or a past workout. The key and chats are stored on this device only, encrypted with the passphrase lock when it's on, and are not in backups. Settings in Coach can remove the key and every chat; deleting the journal deletes the chats too. API use is billed by Anthropic to the key's account.

With Sign in with ChatGPT instead, the same question, photos, journal summary and looked-up records go to OpenAI and count against your ChatGPT Plus or Pro plan; Kinetic asks OpenAI not to store the conversation. Signing in opens OpenAI's page in your browser, and Kinetic never sees your password. The sign-in is kept encrypted outside the browser's storage (in the Android app's private files, or in `.kinetic/chatgpt` in your home folder on a computer), is not in backups, and Sign out, "Remove key and chats" or deleting the journal deletes it and asks OpenAI to cancel it. The photo studio uses the camera only while its dialog is open. To move between browsers, devices or origins, export and restore a full backup.

Estimate a meal (Snap or describe a meal) uses the same key but sends less: only the photos and description you give it and your unit system, never the journal summary. When you name a product or restaurant, Claude may search the web for it through Anthropic, at 1 cent a search. Its photos are resized and stripped of location data on the device, kept in memory only until you log or start over, and are not saved to the journal, backups or chats.

The optional passphrase lock encrypts the journal and photos at rest. With the lock on, the Android home-screen widget shows no totals unless you turn on "Show today's totals on the home-screen widget" in Settings, which keeps today's calories, protein and water unencrypted on the phone for it. A forgotten passphrase cannot be recovered. An unlocked browser session can read its records. Full backups are encrypted when the lock is on; CSV exports stay readable. Browser clearing, device loss and storage eviction can remove records, so downloaded backups are essential. The app asks the browser to protect its storage from automatic eviction; Settings shows whether that was granted. Timer, sound, backup-reminder, focus-mode and bar-weight preferences are stored per device and are not part of the journal or its backups. Programs and goals are part of the journal and its backups.

## Scientific interpretation and scope

The app labels population equations, observational trends and product heuristics. Muscle counts represent recorded set exposure, not measured activation or biological recovery; program volume is a planned count that uses the same primary and secondary convention. Body-fat and energy values retain uncertainty. Goal projections are ranges based on recent trends, not confidence intervals or promised dates. Progression suggestions require qualifying records and are never applied automatically; program load targets are filled into a workout when it starts and can be changed before logging. Programs are general templates for generally healthy adults and do not account for injuries or medical conditions. Their rules, values and certainty are listed in `scientific-methodology.md`.

The anatomy uses the licensed front and back geometry unchanged; the source has no side view. Wearable integrations, a 3D model and injury rehabilitation are out of scope, and the app does not interpret injuries or medical limitations. The built-in food database is USDA FoodData Central (public domain) and holds generic foods, not brands; branded products come from Open Food Facts by barcode or online search, whose entries come from volunteers and are flagged when their numbers don’t add up. The coach is a language model: it follows the app's evidence and safety rules (no diagnosis, referral for warning signs, no calorie targets under 1,200 kcal for women or 1,500 for men, no deficit plans on signs of disordered eating), and every card it produces is validated before it can touch the journal, but its advice can still be wrong. Its rules and the evidence for photo estimates are in `scientific-methodology.md` (items 44–47).

More: [methods](scientific-methodology.md), [asset sources and licences](asset-provenance.md), [release checks](verification.md), [architecture](architecture.md), [working rules](info.md) and the [changelog](CHANGELOG.md). Kinetic's own code is under the [MIT licence](LICENSE); the bundled artwork and data keep their own terms.

## Development

Current release: 1.20.0.

Native JavaScript modules; no build step. `dist/` is the complete static application. The one runtime dependency, the official Anthropic SDK for the coach, is bundled once into `dist/vendor/anthropic.js` (`npm run vendor` rebuilds it with esbuild) and loaded only when the coach is used. Node.js is used only for the local server and checks.

`npm run dev:ai` starts the server with a development bridge: Coach settings then offer "Claude Code signed in on this computer", which answers through the local `claude` command-line tool instead of an API key. It only runs on localhost and never in the Android app.

The Android app in `android/` is a Capacitor shell around `dist/`; `dist/native.js` holds the few Android-only bridges (file saving, screen wake, system bars, back button) and `dist/widget.js` feeds the home-screen widget; both are inert in a browser. Capacitor is a development dependency only. `.github/workflows/android.yml` builds the APK. See `android/README.md`.

Checks, all run by CI on every pull request (`.github/workflows/ci.yml`):

- `npm test`: unit tests for scientific, program, goal, validation, encryption and performance behaviour (`npm run test:coverage` adds a coverage table).
- `npm run e2e`: the end-to-end suite in `tests/e2e/`, which drives the real app in Chromium on a phone and a desktop profile. Install the browser once with `npx playwright install chromium`.
- `npm run lint`: ESLint, correctness rules only.
- Layout: `npx prettier@3 --print-width 140 --single-quote --arrow-parens avoid --no-bracket-spacing --trailing-comma none --embedded-language-formatting off --end-of-line auto --write dist/<file>.js`. Leave out `data.js` (hand-laid tables) and `sw.js` (the asset check reads it as text).
- `npm run check`: exercise, anatomy, source and offline-asset integrity.
- `npm run bench`: startup and page-render times with a three-year journal at 4x CPU slowdown.
- `npm run verify`: lint, unit tests, asset checks and the end-to-end suite in one go.

`PORT` moves the local server and the end-to-end suite off 4173, so several checkouts can run their checks side by side (`PORT=4180 npm run e2e`).

The service worker serves cached files first. Each release installs as a whole set under a new cache name, so `CACHE` in `dist/sw.js` goes up once per release: raise it with the first change after a release and run `npm run check -- --stamp`. For later changes before that release, delete the `// Offline files:` line and stamp again. Besides its import, a new module goes in two places: the `FILES` list in `dist/sw.js` and a `modulepreload` link in `dist/index.html` (so modules load in parallel rather than as an import waterfall); `tests/performance.test.js` fails if either is missing.

## Contributing

1. `npm ci`, then `npx playwright install chromium` once.
2. Work on a branch and keep `dist/` plain ES modules: no build step and no new runtime dependencies.
3. Add or update a unit test in `tests/` for logic and an end-to-end spec in `tests/e2e/` for anything a person clicks.
4. Run `npm run verify` before opening a pull request. CI runs the same checks, plus the benchmark and the Android build.
5. Add what a person would notice to `CHANGELOG.md`, under Unreleased. The version in `package.json` and `dist/updates.js` changes only with a release. [`info.md`](info.md) has the working rules and [`verification.md`](verification.md) the manual release checks.

Never commit a journal export, a keystore or an API key.
