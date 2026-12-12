# Verifying a release

What to run and check before tagging a release. CI (.github/workflows/ci.yml) runs the automated checks on every pull request and every push to main. The manual checks are not automated anywhere.

Browser checks use a separate localhost origin or a fresh browser profile with disposable records. Never commit a sample journal or seeded personal data.

## Automated checks

### `npm test`

Unit tests with Node's built-in runner (`node --test tests/*.test.js`). They import the modules in dist/ directly, with no browser. Coverage by file:

- science.test.js: published equation coefficients and domains (Mifflin–St Jeor, Epley with reps in reserve, MET energy, heart-rate bands), weight smoothing and trend, complete-day handling, body composition, muscle statistics, records and progression.
- calories.test.js: the automatic calorie target, goal adjustments and `currentWeight`.
- nutrition.test.js: macro fields, meals, My foods and macro targets, including old backups and repair.
- security.test.js: backup validation (bad dates, unsafe keys, unknown IDs, malformed values, executable photo URLs) and encryption round trip, wrong passphrase and tampering.
- reliability.test.js: `repairState`, load step-ups and resets, the `sameLoad` tolerance, draft field validation, decrypting a large journal, and the Android plugin keeping backups out of saved activity state.
- programs.test.js, progression.test.js, release18.test.js: the program engine, substitutes, effort-aware progression, the step-up suggestion and rep-range preferences.
- goals.test.js, tracking.test.js: goal projections and status, target-weight sync, photo filters.
- progress.test.js, records.test.js, recap.test.js: the Progress page, personal records, warm-ups, streaks and the year in review.
- polish.test.js: timed sets, draft edits, saved progression targets, chart data, edited session duration and load prefill.
- release16.test.js, workouts-qol.test.js: exercise search, protein, first-run setup, muscle-load counting, suggested workouts, unticked-set and blank-weight checks.
- updates.test.js: `APP_VERSION` equals package.json, version comparison, the daily update check and its rate-limit fallback.
- coach.test.js: the AI coach without a network: reply splitting, every card validator (including hostile input and the prompt's own examples against the real catalog), the Markdown renderer's escaping and citations, the journal digest (deterministic, units, quoted text that can't close its tags, no photos), chart series, cost, key format, replay after a fallback, the calorie floor and the dev bridge's message flattening.
- performance.test.js: each optimised helper gives the same result as the straightforward version it replaced.
- review-fixes.test.js, ui-bugs.test.js, a11y-shared.test.js: fixes from the 1.17 code review and the browser UI check (exercise search typos and shorthand), and the shared button, dialog and passphrase-field helpers.

Several files also check the welcome tour steps. `npm run test:coverage` runs the same tests with a coverage table for dist/.

### `npm run lint`

ESLint with correctness rules only (eslint.config.js), so the compact code style is not flagged.

### `npm run check`

tests/check-assets.js. It checks that exercise and group IDs are unique, every exercise has instructions and errors and points at known groups and sources, every mapped muscle has its path in the anatomy SVGs, the SVGs contain no scripts, every file in the service worker's `FILES` list exists, the `CACHE` name was bumped whenever those files changed (the fingerprint on the `// Offline files:` line; `npm run check -- --stamp` updates it), and every evidence source has an https URL, a summary, limitations and supported claims. It prints the counts of movements, groups, paths and references.

### `npm run e2e`

Playwright (`playwright test`, config in playwright.config.js). It starts `node server.mjs` on 127.0.0.1:4173 (or the port in `PORT`) and runs every spec on two projects: a Pixel 7 phone profile and a 1280 x 860 desktop. CI runs the two projects as parallel jobs, retries a failing test once, annotates the run with failures and flaky tests, and uploads the HTML report, with a trace of each retry, when a job fails. Each test gets a fresh browser context. Service workers are blocked except in offline.spec.js. Through tests/e2e/fixtures.js, any page error or `console.error` fails a test, and requests that leave the local server are answered locally, so the suite never reaches the internet.

- boot.spec.js: a fresh journal boots, every main route renders empty and with records, unknown routes fall back to Today.
- setup.spec.js: first-run setup, skipping it, the tour for a returning device, starting the recommended program.
- logging.spec.js: calories, a weigh-in and a full workout persist across a reload; invalid input is refused.
- nutrition.spec.js: an entry with macros saved to My foods and logged again.
- atlas.spec.js: selecting muscles by tap and keyboard, moving and zooming from the keyboard, the back view.
- progress.spec.js, menu.spec.js, weight-goal.spec.js: old #insights links, sets and calories on Progress, Settings in the phone menu, and Body and Goals agreeing on a goal weight.
- backup.spec.js: export and restore, restore into a new profile, and bad backup files rejected without touching the journal.
- vault.spec.js: the passphrase lock, Lock journal, mismatched passphrases, encrypted backups.
- offline.spec.js: after one visit the app boots and works with no network.
- coach.spec.js: the coach against a mocked Anthropic API (page.route, server-sent events): key setup and check, a streamed reply with citations and cards, what is sent (model, thinking, effort, the digest as a system message, auth header), every card button writing to the journal only when pressed and only once, starting a coach workout, a rejected key, the calorie floor, a photo sent without a note, the long-chat note, Ask the coach from other pages, the old chat format split into records, and locking mid-reply without losing chats.
- cancel-workout.spec.js: Cancel workout from focus mode, Training and Today, with and without ticked sets, its Undo, the rest timer, and Cancel edit leaving the saved session as it was.
- a11y.spec.js: skip link, landmarks, labelled controls, modal dialogs that close with Escape.
- a11y-shared.spec.js, a11y-views.spec.js, ui-bugs.spec.js: focus after dialogs, deletes and redraws; written-out form errors; confirm buttons named after their verb; the lock screen; each page's accessibility fixes (Plan schedule, focus mode, charts, photos, Today's metric links, set names).

Run one file with `npx playwright test tests/e2e/vault.spec.js`, or one profile with `--project=phone`. Install the browser first with `npx playwright install chromium`.

### `npm run bench`

tests/perf/bench.mjs. It seeds a deterministic three-year journal (tests/perf/heavy-journal.js), throttles the CPU 4x, and reports the median startup and page-render times over 5 runs. Options: `--cpu`, `--runs`, `--json <file>`. It starts the server if one is not already running. Compare against the previous release; CI posts the numbers in the job summary but does not fail on them.

### `npm run verify`

Runs lint, unit tests, the asset check and the end-to-end suite in that order and stops at the first failure.

### Version check

CI fails if package.json and `APP_VERSION` in dist/updates.js differ. The Android workflow ties the release tag to package.json, refuses to publish a release without the signing key, and writes the signing certificate's SHA-256 digest to the run summary; it should be the same for every release.

## Manual checks

- Offline: load the release once, stop the server or go offline, and reload. The app should start from the new cache with the journal intact. Confirm `CACHE` in dist/sw.js was bumped.
- Both themes, light and dark, on the pages the release touched.
- Phone width (about 375 to 390 px) and desktop width: no horizontal overflow, the bottom bar and + button clear the content on a phone, and Quick log sits at the top of the sidebar on desktop.
- Imperial units on any screen that shows weights or distances.
- The lock screen with any new feature that reads the journal.
- Android, on a real phone: install the APK over the previous version (it must be signed with the same key), Save as for backups and share images, the back button, keeping the screen awake during a workout, and the update notice.
- Things a headless browser cannot show: rest-timer sound and vibration, the camera in the photo studio and the barcode scanner (Chrome on Android; elsewhere only typing the number works), the browser's persistent-storage decision.
- If the tour or a page changed, step through the welcome tour.
- The coach with a real model: `npm run dev:ai` and choose "Claude Code signed in on this computer" in Coach settings (or paste an API key). Ask for a program, a meal plan, targets, a chart and a photo estimate; press each card's buttons and check the journal; ask something that should trigger a safety rule (chest pain, a very low calorie target). Check the reply and cards at phone width in both themes.
- Barcode lookup against the live Open Food Facts API: a known product (3017624010701 should read Nutella, about 539 kcal per 100 g), a drink (per 100 ml), and a made-up but valid code (Not found). Offline, the lookup should say it could not reach Open Food Facts and the rest of the dialog should still save.

## Limits

This is release verification. It is not a security penetration test, a clinical validation or a systematic review of exercise biomechanics. Browser storage can still be lost, so backups are part of normal use.
