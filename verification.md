# Verifying a release

What to run and check before tagging a release. CI (.github/workflows/ci.yml) runs the automated checks on every pull request and every push to main. The manual checks are not automated anywhere.

Browser checks use a separate localhost origin or a fresh browser profile with disposable records. Never commit a sample journal or seeded personal data.

## Automated checks

### `npm test`

Unit tests with Node's built-in runner (`node --test tests/*.test.js`). They import the modules in dist/ directly, with no browser. Each file is named for what it tests. `npm run test:coverage` runs the same tests with a coverage table for dist/.

### `npm run lint`

ESLint with correctness rules only (eslint.config.js), so layout is not flagged.

### `npm run check`

tests/check-assets.js. It checks that exercise and group IDs are unique, every exercise has instructions and errors and points at known groups and sources, every mapped muscle has its path in the anatomy SVGs, the SVGs contain no scripts, every file in the service worker's `FILES` list exists, the fingerprint on its `// Offline files:` line matches those files, and every evidence source has an https URL, a summary, limitations and supported claims. It prints the counts of movements, groups, paths and references.

### `npm run e2e`

Playwright (`playwright test`, config in playwright.config.js). It starts `node server.mjs` on 127.0.0.1:4173 (or the port in `PORT`) and runs every spec on two projects: a Pixel 7 phone profile and a 1280 x 860 desktop. CI runs the two projects as parallel jobs, retries a failing test once, annotates the run with failures and flaky tests, and uploads the HTML report, with a trace of each retry, when a job fails. Each test gets a fresh browser context. Service workers are blocked except in offline.spec.js. Through tests/e2e/fixtures.js, any page error or `console.error` fails a test, and requests that leave the local server are answered locally, so the suite never reaches the internet.

Each file is named for what it tests: one per page or feature, plus `a11y*.spec.js` (keyboard, focus, labels), `layout.spec.js` (phone width, large text, touch sizes), `failed-saves.spec.js` (a full disk) and `offline.spec.js`. `coach*.spec.js` and `meal-ai.spec.js` run against a mocked Anthropic API. Timed behaviour uses Playwright's clock (`stopClock` in fixtures.js).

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
- The coach with a real model: `npm run dev:ai` and choose "Claude Code signed in on this computer" in Coach settings (or paste an API key). Ask for a program, a meal plan, a chart and a photo estimate; press each card's buttons and check the journal. Ask for a full review, for loads for next week, and to fix a logged meal; approve, undo, and check that the journal changed only as the card said. Ask something that should trigger a safety rule (chest pain, a very low calorie target). Check the reply and cards at phone width in both themes.
- Barcode lookup against the live Open Food Facts API: a known product (3017624010701 should read Nutella, about 539 kcal per 100 g), a drink (per 100 ml), and a made-up but valid code (Not found). Offline, the lookup should say it could not reach Open Food Facts and the rest of the dialog should still save.

## Limits

This is release verification. It is not a security penetration test, a clinical validation or a systematic review of exercise biomechanics. Browser storage can still be lost, so backups are part of normal use.
