# Kinetic development log

Release history and maintainer notes for Kinetic, an offline-first fitness journal. Releases are listed oldest first. How to verify a release is in verification.md.

## Standing rules

- Keep the welcome tour (dist/tour.js) in sync when a page or headline feature changes. Update the steps in the same change, and the tour tests if step titles change.
- Health records stay on the device. The source and the packages contain no sample journal or invented history.
- Older backups must keep restoring. A new field is optional and gets a default in validation.js.
- Progression is offered, never applied. Step-ups appear as a suggestion the user accepts.
- Rules with no trial behind them (load increments, the stall rule, monthly strength ceilings in goal warnings, photo advice) are labelled as practical defaults.
- Copy: a page has a title and no slogan line. Empty states say what is missing and what to do. Caveats go behind "About this".
- Each release bumps package.json and `APP_VERSION` in dist/updates.js (tests and CI check they match; the Android workflow ties the tag to package.json) and bumps `CACHE` in dist/sw.js. New modules go in the service worker's `FILES` list, which `npm run check` verifies.

## First release (2026-10-08)

- Static PWA: JavaScript modules, IndexedDB, bundled assets and evidence, no remote data APIs.
- Stable muscle-group and exercise IDs. Sessions reference exercise IDs; the atlas and analytics resolve the same relationships from the library.
- 63 curated exercises and 20 muscle groups on licensed front and back SVG anatomy. No activation percentages or invented shapes.
- Calories with complete-day status, smoothed weight, measurements, body composition, local photos, cardio and optional wellbeing. Workouts with RPE, RIR and warm-ups, routines, schedule and records.
- CSV and JSON backups with validated restore. Optional AES-GCM/PBKDF2 encryption behind a passphrase.
- Left out: wearables, a 3D model, clinical rehabilitation advice.

## 1.1 Polish (2026-10-08)

- Timed movements no longer start with phantom reps. Editing a session keeps its duration, start time and custom MET values.
- Responsive set cards replace wide tables. Draft edits work on validated clones, so invalid input never reaches saved state.
- Unchanged converted inputs keep their exact stored values.
- Dialog names, focus restoration, an accessible mobile drawer, chart readouts and data tables.

## 1.2 Gym floor (2026-10-08)

- Loads prefill from the last session (`lastSets`), with a "Last time" line and a progression hint.
- Auto rest timer with sound and vibration, kept across reloads in sessionStorage `kinetic-rest`. Elapsed time and screen wake lock during a workout.
- Device preferences live in localStorage `kinetic-device-prefs`, outside the journal.
- Persistent storage is requested after the first save. A backup reminder appears with 5+ records and no backup in 14 days.
- Calorie "Log again" picks and imperial cardio distances.

## 1.3 Interface and wording (2026-10-09)

- Flat warm-neutral stylesheet with a single orange accent (it replaced the earlier blue). Light and dark themes.
- Plain titles and empty states, fine print behind "About this", grouped sidebar, mobile bottom tab bar.

## 1.4 Welcome tour (2026-10-09)

- dist/tour.js opens once per device (pref `tourSeen`) and from Settings. A locked journal does not show it.

## 1.5 Programs, focus mode, goals, photo studio (2026-10-09)

- New modules: programs.js (pure engine), program-view.js, focus.js, goals.js, photos.js. Journal root keys `goals` and `program`.
- Rules: fractional sets (secondary muscle counts 0.5); weekly sets 6 to 10 for beginners, 10 to 16 for intermediates, cap 20; double progression; recovery weeks at half the sets, started by the user; 1 to 3 reps in reserve.
- Not built on purpose: 5/3/1-style percentage waves (no trial shows them beating simpler progression) and scheduled deloads (the one trial, Coleman 2024, found no benefit).
- Substitution uses the ranked `substitutes()`. The old `alternatives()` could suggest a hinge for a squat.
- 45 exercises added (108). The `epley_formula2019` source was an unrelated paper and was replaced with `lesuer1997`. The riegel1981 and lesuer1997 abstracts were not read; the evidence entries say so.

## Android app (2026-10-10)

- Capacitor shell around dist/, app id `io.github.subterfugus.kinetic`. GitHub Actions builds an APK and attaches it to the Release for a `v*` tag. No Play Store.
- Android cloud backup and device transfer are off. The CAMERA permission is for the photo studio.
- KineticNativePlugin.java: `saveFile` (the WebView cannot download blob: links), `keepAwake` (no Wake Lock API in the WebView), `setTheme` (system bar colour). dist/native.js is the JS side and does nothing in browsers. The shell skips the service worker.
- Without the KINETIC_KEYSTORE_* secrets the APK is signed with a throwaway key and cannot update an earlier install. See android/README.md.

## 1.6 Setup, quick log, protein (2026-10-10)

- dist/setup.js: an empty journal gets a 4-step setup instead of the tour.
- dist/quicklog.js: floating + button for calories, weight, a set, cardio and sleep.
- Exercise search matches words in any order across names, aliases, muscles and equipment, and expands gym shorthand (db, ohp, rdl).
- Optional protein per calorie entry and `profile.proteinTarget`, with a meter and a 1.6 g/kg shortcut.

## 1.7 Muscle map everywhere, suggested workouts, update checker (2026-10-10)

- dist/figure.js: a shared front and back muscle map on Today, the live workout, program cards, dialogs and focus mode.
- dist/suggest.js and dist/workouts.js: suggested workouts. Methodology items 31 and 32.
- The atlas offers Front and Back only. The lateral plate from the first release was removed because it did not match the front and back artwork.
- Switching units in Settings converts values already typed.
- dist/updates.js checks the GitHub releases API once a day and on "Check now". A newer tag shows a notice with release notes and a link. The app never downloads or installs anything itself. Anonymous requests only work while the repository is public.

## 1.8 Rep-range preference and more exercises (2026-10-10)

- `profile.repPreference` (balanced, lower, higher) and per-exercise `profile.repPrefs`, which win. Ranges are fixed per kind of exercise, so applying twice is stable. Heavy main lifts keep their range.
- 84 exercises added (192) to fill equipment gaps. Methodology items 33 and 34.

## 1.9 Calorie target follows Settings (2026-10-10)

- `profile.calorieMode` is `auto` (default) or `manual`. `syncCalorieTarget` runs before every save and on load, unlock and restore. Older journals: a typed target stays manual, the 2000 default becomes automatic (`legacyCalorieMode`).
- `currentWeight` uses the Settings weight if edited on or after the newest weigh-in (`profile.weightDate`), else the 7-day mean.
- Atlas pinch zoom on phones. At normal size a vertical swipe scrolls the page.

## 1.10 Effort-aware progression (2026-10-10)

- `nextTarget` uses logged RIR. When every set is rated and the hardest was 3+ reps short of failure (`EASY`), it gives +2 reps or two load steps.
- Saved routines progress through `nextTarget` instead of copying last time's loads.
- dist/steps.js: items start at last time's numbers with the target in `item.suggest`, and a "Ready to step up?" popup lets the user accept.
- One 1RM estimate: `science.e1rm` adds logged RIR to the reps and gives no estimate above 12. Training and Goals share it.

## 1.11 Progress page (2026-10-10)

- `#progress` (dist/progress.js): tiles compared with the previous period, and charts for bodyweight, weight lifted, hard sets, each exercise and weekly sets per muscle.
- `timeChart` is separate from `ui.chart`: multiple series, a date axis, a touch and keyboard cursor, a data table for screen readers.
- 1.11.1: Check now opens "What's new" with a Download button. Outside links open in the phone's browser through `KineticNative.openUrl`.
- 1.11.2: `btn()` renders `type="button"`, so data-action buttons never submit forms (a Cancel button had been setting a custom calorie target). With no sex chosen, `calorieGoal` uses the midpoint constant. A one-time migration (`profile.calorieModeChecked`) made a custom target of exactly 2000 automatic.

## 1.12 Tracking and workout fixes (2026-10-10)

- Quick-logged calories go to today. A second weigh-in or recovery log on one day edits the existing entry (`oneEntryPerDay`).
- Goal weight lives only on Goals. `syncTargetWeight` mirrors the newest open body-weight goal into `profile.targetWeight`. A pre-1.12 Settings target became a goal once (`profile.goalWeightMoved`).
- 1.12.1: finishing with typed but unticked sets asks first (`edited:true`, stripped by `completedSession` with any leftover `suggest`). Closing the step-up popup clears every suggestion. Search forgives one typo (`oneOff`).

## 1.13 Phone experience (2026-10-10)

- Settings, Profile saves each field on change. The + button tucks away while scrolling.
- Atlas muscles have wider invisible hit areas (`.hit-layer`). Pinch is damped (`PINCH=.6`).
- A 403 or 429 from the releases API falls back to package.json on main.

## 1.14 Reliability, tests and new features (2026-12-09)

1.13.1 was never released on its own; its fixes shipped here.

- A journal that fails validation opens a recovery screen with "Download a copy" and "Repair and open" (`repairState`). The original is kept in IndexedDB as `journal-before-repair-<time>` and follows the lock. A bad backup offers the same partial restore.
- Tabs stay in step through a `BroadcastChannel`. Another tab's lock or passphrase change locks this one.
- The service worker installs a release as one set (`cache:'reload'`) so old and new modules never mix.
- Restore accepts files up to 200 MB and keeps the current passphrase. Loads compare with a 0.01 kg tolerance (`sameLoad`) so imperial progress does not stall.
- Android Save as handles large backups, and unlocking a large encrypted journal no longer runs out of memory.
- Playwright e2e suite, ESLint (correctness rules only), CI in .github/workflows/ci.yml, and `npm run bench`.
- Speed: `smoothWeight` walks a window, `dailyCalories` groups once, `Intl` formatters are cached, index.html preloads every module, history rows use `content-visibility:auto`. tests/performance.test.js checks each faster helper against the old one.
- Features: personal records (records.js), workout summary and share images (summary.js, share.js), warm-up sets (warmup.js), training calendar and streaks, year in review (recap.js).
- UI: AA contrast, bottom-sheet dialogs on phones, history grouped by month.

## 1.15 Nutrition (2026-12-09)

- Calorie entries take optional carbs, fat, fiber and meal. Backups and the CSV carry them. Older backups restore unchanged.
- Macro targets: protein 1.6 g/kg (2.0 with fat loss or recomposition), fat 25% of calories, carbs the rest, fiber 14 g per 1,000 kcal. The 2025 to 2030 Dietary Guidelines give no fiber figure per 1,000 kcal, so the 14 g comes from the National Academies reference intakes. Methodology items 39 to 43.
- My foods: up to 500 saved foods, logged with servings or in one tap from the + chooser.
- dist/nutrition.js is pure; `addCalorieEntry` is the single entry point for adding a calorie entry. The view is dist/nutrition-view.js.
