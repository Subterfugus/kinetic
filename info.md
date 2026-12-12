# Kinetic development log

## Goal and working rules
Build the comprehensive offline-first, evidence-based fitness application in the supplied brief. Keep this file current. Standing rule: keep the welcome tour (dist/tour.js) in sync with the app. Whenever a page is added, renamed or removed, the navigation changes, or a headline feature changes, update the tour steps in the same change and mention it in this log. Research agents use GPT-6.1 Sol with High reasoning.

## Standing rules

- Keep the welcome tour (dist/tour.js) in sync when a page or headline feature changes. Update the steps in the same change, and the tour tests if step titles change.
- Health records stay on the device. The source and the packages contain no sample journal or invented history.
- Older backups must keep restoring. A new field is optional and gets a default in validation.js.
- Progression is offered, never applied. Step-ups appear as a suggestion the user accepts.
- Rules with no trial behind them (load increments, the stall rule, monthly strength ceilings in goal warnings, photo advice) are labelled as practical defaults.
- Copy: a page has a title and no slogan line. Empty states say what is missing and what to do. Caveats go behind "About this".
- Each release bumps package.json and `APP_VERSION` in dist/updates.js (tests and CI check they match; the Android workflow ties the tag to package.json) and bumps `CACHE` in dist/sw.js. New modules go in the service worker's `FILES` list, which `npm run check` verifies.
- Coach: nothing writes to the journal without a button press; card values are validated with the same limits as manual entry; free text in the journal digest is quoted; new evidence-based behaviour gets a source in evidence.json and a methodology item.
- Keep this log append-only: add a section per release or work session; don't condense old entries.

## 2026-10-08 — Foundation
- Read the entire supplied specification before implementation.
- Selected a static, locally executable progressive web application: native JavaScript modules, IndexedDB, locally bundled assets and evidence, no remote data APIs.
- Sites provides private hosting of the application shell; personal health records remain device-local as explicitly requested.
- Research in progress: verified scientific equations/guidelines and properly licensed exercise/anatomy assets.
- Unified model uses stable muscle-group and exercise IDs. Sessions reference exercise IDs. Anatomy and analytics resolve the same relationships from the library.
- Design: precise blue/ink training journal, clear empty states, responsive navigation, accessible forms and light/dark themes.
- User records start empty. No synthetic history or fabricated chart results.

## Planned verification
Scientific calculation tests; validation and backup tests; primary workflows in browser; desktop/mobile layout; offline reload and persistence; licensed asset and evidence integrity.

## 2026-10-08 — Core implementation
- User revised exercise scope: quality over hundreds/thousands. Implemented 63 curated movements with authored instructions, conservative safety/ROM notes, qualitative anatomical roles, equipment filters and substitutions.
- User granted creative freedom to adjust excessive scope. Selected interactive licensed front/back SVG anatomy and an explicitly labeled historical lateral reference; omitted wearable integrations and bespoke 3D.
- Added 20 shared muscle groups and preserved 139 original anatomical paths. No activation percentages or invented anatomical shapes.
- Bundled 18 research references plus 3 anatomy references, formula/claim limitations and offline source summaries. Included 2026 ACSM guidance.
- Added calorie CRUD, complete-day intake status, weight smoothing, body measurements, method-identified composition readings, local progress photos, cardio and optional wellbeing.
- Added workout drafts, sets/load/reps/time/distance/RPE/RIR/warmups, timers, routines, schedule, duplication/editing, set-based analytics, records and conservative progression checks.
- Added local equipment-aware planning, configurable-period insights, CSV/full JSON backups and validated restoration.
- Added optional AES-GCM/PBKDF2 journal encryption and a passphrase lock; records are never uploaded.
- Added local service-worker app-shell caching, light/dark themes and responsive navigation.
- First preview served successfully and shown in the app. Primary browser verification is in progress.

## Status
Implementation, scientific audit and release verification are complete. Private publication and downloadable packaging are being finalized; deployment outcome is recorded in the accompanying delivery log.

## 2026-10-08 — Audit and release verification
- Corrected maximum-effort single handling and suppressed estimates/progression for assistance and non-comparable resistance conventions.
- Corrected lateral deltoid panel to show all three related groups; documented unilateral paired-set logging.
- Refined charts to use actual elapsed dates and mobile navigation focus/closing behavior.
- 22 automated scientific, validation and encryption tests passed. Asset checks passed for 63 exercises, 20 groups, 139 paths and 21 references.
- Browser verified calorie add/edit/completion, weight persistence, workout completion and records, shared atlas metrics, cardio energy/pace, routines/schedule, backup export/restore, composition and photo imports.
- Verified displayed RMR/TDEE against numerical test results.
- Stopped the isolated QA server and verified offline reload, anatomy, saved session statistics and scientific-reference search.
- Verified desktop and 375-pixel mobile layout. Tested WebMCP staging and rejection of unexpected input.
- Added local launcher, README, architecture, final methodology and verification documentation. Source remains free of sample health records.

## 2026-10-08 — Delivery
- Private deployment succeeded (address not recorded here).
- Pushed source commit: 1bdac1e9a09820434abbf63f7b41d727e9bb62b5.
- Packaged kinetic-offline.zip directly from that committed source, including the local launcher, app, tests and documentation.
- Hosting packaging required Git Bash on PATH and GNU tar's force-local option for Windows drive paths. Credentials were renewed in session memory and were never written into project files or shell arguments.
- Verified the delivered local server renders the app without browser errors; verified the dark theme in the isolated QA journal.
- Created kinetic-preview.jpg from the empty journal's anatomy interface. Test records remain confined to a separate QA browser origin and are absent from application source and downloadable package.
- Task-owned preview servers were stopped after verification. The published application remains available, and the downloaded launcher can start a local copy when needed.
- Scope adjustments: 63 curated exercises; licensed interactive 2D front/back atlas with labeled historical lateral reference; manual cardio; no wearable integration, bespoke 3D model or clinical rehabilitation recommendations.
- Final outcome: implementation, research, verification, private publishing and local packaging complete.


## 2026-10-08 — Polish pass in progress
- User authorized a broad polish pass and continued agent reviews. Maintained info.md and a matching info.me copy as requested (info.me removed in 1.6).
- GPT-6.1 Sol / High agents audited scientific/data behavior and usability without changing Site files.
- Corrected custom MET preservation, session-edit duration, repetition-target progression and missing-performance observations.
- Timed/static movements no longer start with phantom repetitions. Dynamic core movements retain repetition tracking.
- Replaced wide workout tables with responsive set cards, reachable completion controls, expandable effort/details and a mobile finish bar.
- Draft edits use validated clones; invalid inputs never poison saved state. Completed-set effort and measurement checks run before completion.
- Added dialog names, field helper associations, focused entry fields, focus restoration and an accessible mobile navigation drawer.
- Preserved exact canonical values when unchanged converted inputs are submitted; allowed arbitrary precision for imperial edits.
- Added chart readouts and complete/partial-day legends; data tables expose raw and smoothed series.
- Refined spacing, typography, cards, themes and anatomical presentation. No user records or fake history added.
- Verification and updated private publication are in progress.

## 2026-10-08 — Polish verification complete
- 28 automated tests passed, including six targeted regressions for issues found by the audit agents.
- Asset integrity remained valid: 63 movements, 20 groups, 139 original paths, 21 references and every offline asset.
- Verified timed-set rejection/completion, invalid input recovery, unchanged imperial profile and weigh-in saves, custom MET preservation, raw chart inspection and mobile drawer focus.
- Follow-up scientific audit confirmed the core corrections; remaining swap/routine target issues were resolved.
- Preserved historical session duration and recorded start during edits. Updated methods and release documentation accordingly.
- Static cache version advanced to v2. No schema reset or record deletion is required.
- Preparing the updated private release and local download.

## 2026-10-08 — Final offline verification
- Stopped the isolated QA server and successfully reloaded the updated Training page from its offline cache, retaining both saved QA sessions.
- Rechecked the unusual Yepes robotics citation against its published equation 4: it correctly documents the Epley formula. Clarified its visible link as Formula documentation rather than implying general validation.
- Private publication and updated offline archive follow this verified source state.

## 2026-10-08 — Release 1.2 "gym-floor" pass (Claude Code, in progress)
User granted full creative freedom after a code review. Usage budget is tight, so this log is updated after each step; anything not marked DONE is not started.
Planned, in order:
1. Workout logging: prefill loads from the last session, "Last time" line and progression hint inside the workout, auto rest timer with sound/vibration that survives reload, elapsed time, screen wake lock.
2. Data safety: request persistent browser storage, backup reminder with last-backup date (device-local preference in localStorage; no journal schema change).
3. Offline: cache-first service worker with background refresh (cache v3).
4. Small wins: recent-entry quick picks for calories, maintenance-estimate shortcut for the calorie target, imperial cardio distances, performance pages default to exercises actually trained.
Deliberately deferred (larger/riskier): moving photos out of the main journal record, compressing side-reference.png (11.6 MB), onboarding flow, mobile bottom tab bar, custom exercises, CSV import.

### 1.2 status checkpoint — code applied, browser verification pending
DONE in code (28 existing tests + asset check still pass, all modules pass `node --check`):
- science.js: `lastSets()` (most recent working sets for an exercise).
- training.js: `itemFor(...,previous)` prefills loads; `withHistory()`; "Last time" line and "Ready to progress" hint in each exercise card; elapsed time in the live banner; auto-rest and beep preference checkboxes; completing a set calls `C.startRest`.
- app.js: device prefs in localStorage key `kinetic-device-prefs` (autoRest, restSound, lastBackup, backupSnooze); rest timer end stored in sessionStorage `kinetic-rest`, +30s button, beep/vibration, auto-dismiss 20 s after zero; screen wake lock while a workout is open on Training; `navigator.storage.persist()` requested after the first save; backup nudge on Overview (5+ records, no backup in 14 days, 7-day snooze); calorie "Log again" quick picks; `C.recentExercise()`; mile conversion helpers; "updated, reload" toast on service-worker change.
- journal.js: maintenance-estimate "Use as target" shortcut; cardio distances/pace/speed in miles for imperial; energy line uses the display weight unit.
- planning.js: Insights default exercise and pace unit. settings.js: last-backup and eviction-protection rows; export records the backup date.
- sw.js: cache-first with background refresh, cache `kinetic-shell-v3`.
- style.css: appended rules for the new elements.
TODO: new regression tests, browser check, README/architecture/verification notes, version bump to 1.2.0, commit (not pushed/deployed unless the user asks).

### 1.2 verification — DONE (not committed, not deployed)
- 29 automated tests pass (new: load prefill from most recent working sets); asset check passes; package version 1.2.0.
- Browser check on a throwaway localhost journal (imperial units, two seeded bench sessions, then reset to empty): routine start prefilled 132.28 lb on all three sets; "Last time" and "Ready to progress ~135.6 lb" lines rendered; ticking a set started the 5 s rest timer, which reached "Rest complete" with the +30s button; elapsed time shown; calorie "Log again" pick filled 450 / Oats and saved; Overview showed the backup nudge at 5 records; cardio row showed 3.11 mi · 6.2 mph · 9.66 min/mi; Settings showed last-backup and eviction-protection rows; Insights defaulted to bench press; no console errors; 375 px layout intact.
- Not exercised in a browser: beep/vibration output, wake lock, the persistent-storage grant itself (browser decides), service-worker update toast, offline reload under cache v3.
- The hosted copy is still 1.1; redeploying and committing are left to the user.
Next candidates: photos out of the main journal record, compress side-reference.png, onboarding, mobile tab bar, custom exercises, CSV import.

## 2026-10-09 — Release 1.3 UI and copy overhaul (in progress)
User called the 1.1/1.2 look ugly and the wording obnoxious; full creative freedom. Plan: (1) replace style.css with a new warm-neutral, flat design system (ink buttons, single orange accent, light sidebar, no navy slab, light/dark); (2) strip slogan eyebrows/subtitles and rewrite empty states in plain words; (3) fold fine-print paragraphs behind "About this" toggles; (4) grouped sidebar with shorter names and a mobile bottom tab bar; (5) cache v4. Old stylesheet is recoverable from commit a329319. Status lines follow.
- 1.3 checkpoint: new dist/style.css written (full replacement); copy/markup patch applied to app/journal/training/planning/settings/anatomy/ui (10 page heads simplified, 31 fine-print blocks folded into "About this" toggles, grouped sidebar, mobile tab bar with Today/Train/Body/Calories/More, theme and lock buttons moved to the sidebar foot, orange favicon, cache v4). 29 tests + asset check pass. Browser review of the new look is next; nothing committed yet.
- 1.3 DONE (uncommitted on branch release-1.2-gym-floor; hosted copy still 1.1). Browser-checked on a throwaway localhost journal, then reset: all 11 pages render with the new headings and no horizontal overflow or console errors; light and dark themes; mobile tab bar at ~400 px; desktop sidebar at ~1000 px; workout screen with completed set, rest timer and prefilled loads. Fixes found during review: drawer close button leaked onto desktop, form inputs stretched beside help text, Today now leads with the scheduled workout and calories on narrow screens. 29 tests + asset check pass; package 1.3.0.
- Not checked: muscle-atlas highlight colours in use (recoloured to match the accent), the lock screen, every dialog, real phones.
- Copy rules going forward: page title only (no slogan line above or below), empty states say what is missing and what to do, caveats live behind "About this".

## 2026-10-09 — Release 1.4 welcome tour — DONE (uncommitted)
- New dist/tour.js: seven-step tour (Welcome, Today, Training, Plan, Track, Library, Settings and backups) shown in the shared dialog. Opens once per device on first launch (device pref `tourSeen`, recorded when the tour opens) and any time from Settings → About → "Take the welcome tour". The last step offers "Open Settings".
- Wired in app.js (startup + `start-tour` action), settings.js (button), sw.js (tour.js cached, cache v5), style.css (tour styles), package 1.4.0.
- 30 tests pass (new: tour steps complete and cover the main areas). Browser-checked: auto-opens on a fresh device, Next/Back through all steps, Open Settings, relaunch from Settings, no console errors. A locked journal does not show the tour.
- MAINTENANCE RULE (also in "Goal and working rules" above): update the steps in dist/tour.js whenever pages, navigation names or headline features change, and adjust the tour test in tests/polish.test.js if step titles change.

## 2026-10-09 — Release 1.5 programs, focus mode, goals, photo studio — DONE
User asked for: focus mode, programs that set today's weights, goals with projections, photo studio, a science audit, recommended programs, and automatic equipment substitution that rebalances the session.

Science (agents: 3 Sonnet research/audit, 1 Haiku DOI check, 1 Sonnet for evidence.json)
- Rules adopted: fractional sets (secondary muscle = 0.5), weekly sets 6–10 beginner / 10–16 intermediate / cap 20, double progression, reactive (not scheduled) recovery weeks at half the sets, rest 2–3 min compounds / 1–2 min isolations, 1–3 reps in reserve, split chosen by schedule.
- Deliberately NOT built: 5/3/1-style percent waves (no trial shows them beating simpler progression) and scheduled deload weeks (the one trial, Coleman 2024, found no benefit).
- Practical defaults with no trial behind them (labelled as such in the app/docs): load increment sizes, the stall rule, monthly strength ceilings in goal pace warnings, photo protocol advice.
- Audit fixes: the old `epley_formula2019` source was an unrelated robotics paper → replaced with `lesuer1997`; overhead presses gained `traps` as secondary; old `alternatives()` could suggest hinges for squats → tightened, and the UI now uses the ranked `substitutes()`.
- evidence.json: 22 sources added (41 + 3 anatomy), every DOI checked against Crossref, summaries written from PubMed abstracts. Caveats recorded in the entries: riegel1981 and lesuer1997 abstracts not read; schoenfeld2021 claims partly unverified from the abstract.

Code
- New: dist/programs.js (pure engine), dist/program-view.js (Plan/Today program screens, swap dialog, "Equipment today"), dist/focus.js (focus mode), dist/goals.js (Goals page, written by an agent), dist/photos.js (photo studio, written by an agent), tests/programs.test.js (23), tests/goals.test.js (8).
- data.js: 45 exercises added (108). store.js: root keys `goals`, `program`. validation.js: validates both, optional draft fields (range, targetLoad, targetRir, rest, why, covers, program) and photo `pose`.
- app.js: Goals nav entry, action dispatch for program/goal/photo, prefs `focusAuto` and `bar`, `C.restEnd`, `C.stopRest`, goal sync after each save. training.js: Focus mode and Equipment today buttons, per-exercise rest, target line, program advances on finish. planning.js: program section on top, three new evidence principles, old "Starter routine" card only for the mobility goal. anatomy.js: ranked substitutes in the exercise dialog. sw.js cache v6. package 1.5.0.
- Welcome tour updated (Training, Plan, Track, Library steps) per the standing rule.
- A Sonnet review agent found 12 issues; fixed: invalid numbers leaking into the draft, double-tap logging two sets, finish from focus mode, swaps wiping completed sets, recovery-week targets on swapped exercises, keyboard focus/inert, camera stream leak, missing error message on browse-swap, timed exercises dropped silently. Not fixed: every photo's Delete button has the same accessible name.

Verified in the browser pane: recommended program adapted to dumbbells + bodyweight, starting it, a full workout in focus mode, swap mid-workout, Equipment today (summary dialog), program advancing with new targets, Today card, creating a lift goal, photo studio page and camera-unavailable fallback, ranked substitutes, new sources, no console errors. 61 tests + asset check pass.
NOT verified: the camera itself (blocked in the pane), ghost overlay, compare slider and time-lapse with real photos, recovery-week flow, weight/run/habit goals with real history, imperial units in focus mode, plate line on a real barbell lift, phones, the lock screen with the new features, offline reload on cache v6.
Ideas not done: custom exercises, photos out of the main journal record, 11.6 MB side-reference.png, quick-log bar, macros, GPS, device sync.
- Second audit (Sonnet agent) of the 45 new exercises and the 7 templates, applied: chin-up biceps → secondary; back extension → glutes/hamstrings primary; sliding leg curl glutes → stabilizer; machine/band overhead press aligned with the other presses; two-arm dumbbell row no longer flagged unilateral; safety cues on skull crusher and band exercises. Templates: calves and rear delts added where under 4 sets/week, chest raised in the 5- and 6-day programs, 5-day program no longer repeats the bench session, compounds moved ahead of isolations, face pull treated as a small exercise (90 s rest). Regional tags dropped where the trials do not support them (band good morning, skull crusher, seated calf raise as "soleus"), and gap messages now say "in one small trial".
- Goals review (Sonnet agent): 8 defects fixed in dist/goals.js (direction of lift/run goals, weight goals created before any data, time parsing, imperial edit drift, hidden fields now disabled, form validation in one `buildGoal`, hardening against bad imports, clearer wording). 71 tests pass. Browser-checked after the fixes: creating weight, run and habit goals and editing a lift goal all save.

## 2026-10-10 — Android app (Capacitor shell)
User asked for a working Android app downloadable from GitHub. Defaults chosen: Capacitor 8.5.3 shell around dist/, sideloadable APK built by GitHub Actions and attached to the Release for a `v*` tag; no Play Store.
- android/: generated by `npx cap add android`, app id `io.github.subterfugus.kinetic`. Version follows package.json. Kinetic icon and launch screen replace the Capacitor defaults. Android cloud backup and device transfer are off so records never leave the phone. CAMERA permission for the photo studio (Capacitor grants getUserMedia once Android allows it).
- KineticNativePlugin.java: `saveFile` (Android "Save as" picker; WebView cannot download blob: links), `keepAwake` (WebView has no Screen Wake Lock API), `setTheme` (system bar colour follows light/dark). MainActivity: hardware back closes dialog → focus mode → menu → previous page → exit.
- dist/native.js: the JS side of those bridges, inert in browsers. settings.js `download()` is now async and returns false when the save dialog is cancelled (no "last backup" date recorded then). app.js skips the service worker inside the app. Offline buttons hidden in the app. sw.js caches native.js, cache v7.
- Welcome tour: Settings step now says "only on this device" instead of "only in this browser", which is true for both.
- Signing: without the KINETIC_KEYSTORE_* secrets the APK is signed with a throwaway CI key, so it cannot update an earlier install. Waiting on the user's decision. See android/README.md.
- Verified: 71 tests + asset check; browser with a simulated native bridge (backup and CSV go to saveFile, back closes dialogs, wake lock calls keepAwake, no console errors). The APK itself is built only in CI (this environment cannot reach Google's Android SDK). NOT verified on a real phone.

## 2026-10-10 — Release 1.6 setup, quick log, protein — DONE (draft PR)
Brady picked these from an ideas list: first-run setup, show the program on Today and Train, a quick-log button, exercise search, protein meter, photo Delete labels, delete info.me, redeploy.
- New dist/setup.js: on an empty journal the first launch shows a 4-step setup (units, equipment, days, then "Start this program") instead of the tour. Device pref `tourSeen` is set when it opens. Settings → About → "Run first-time setup".
- New dist/quicklog.js: floating + (above the mobile tab bar) with Calories, Weight, A set, A walk or run, Sleep. Hidden during a live workout on Training.
- Today and Training show a "Recommended program" card when no program is running (not for the mobility goal); with a program running, Today no longer says "Nothing scheduled today".
- Exercise search: the Exercises page already had a search box. It now matches words in any order across name, aliases, muscles, equipment and pattern, expands gym shorthand (db, bb, ohp, rdl, lats, glutes, biceps…), ranks name and main-muscle matches first, and the workout picker uses the same search.
- Protein: optional grams per calorie entry (also in "Log again" picks and CSV), optional `profile.proteinTarget`, meter on Calories (always) and Today (when a target is set or protein logged), "Use 1.6 g/kg" shortcut citing new source morton2018.
- Photo Delete buttons are labelled "Delete front photo from <date>". info.me removed (info.md is the only log now). Tour updated per the standing rule. Cache v7, package 1.6.0, 74 tests.
- Redeploy not done: deploy after the PR is merged; the hosting credentials are not in this repository.

## 2026-10-10 — Release 1.7 suggested workouts and the muscle map everywhere — DONE (draft PR, stacked on 1.6)
Brady asked for science-based suggested workouts, a graphic of every muscle a workout hits, the muscle map as a much bigger part of the app ("a lot of the gimmick"), and Settings figures such as goal weight in the chosen unit.
- dist/figure.js: shared muscle map (front + back) built from the licensed SVGs via <defs>/<use> and CSS variables. Shown on Today ("Muscles this week", full width under the metrics), the workout in progress ("Muscles in this workout"), suggested workouts, Today/Training program card, each Plan program day, the exercise dialog, session history dialog and focus mode.
- dist/suggest.js + dist/workouts.js: suggested workout on Training (full card with focus chips and "Different exercises") and Today (compact, when no program is running). Rules in scientific-methodology.md items 31–32.
- Navigation: Muscle atlas moved to the top group; the mobile tab bar is now Today, Train, Muscles, Calories, More (Body moved to More; weight is still on the + button and Today).
- Units: switching units in the Settings profile converts and relabels the weight, target weight and height already typed, and saves them in that unit (previously the labels and numbers stayed in the old unit until you saved). Weight error messages and the target notice now use the chosen unit.
- Tour: new "Muscle atlas" step; Today, Training and Library steps updated. Cache v8, package 1.7.0, 76 tests.
- Side view removed (Brady: the lateral plate looked completely different and worse). muscle_mapper only ships front/back views (checked the repo; Figma and Wikimedia are blocked from this environment). Deleted side-reference.png (11.6 MB) and side-landmarks.json; the atlas offers Front and Back. Cache v10. A matching side view can be added if Brady exports one from the Figma file.

## 2026-10-10 — Update checker — DONE (draft PR)
Brady asked for the app to check for updates automatically but never update itself.
- dist/updates.js: once a day when online (and on "Check now" in Settings → Updates), asks `api.github.com/repos/Subterfugus/kinetic/releases/latest`. A newer tag shows a dismissible notice above every page with "What's new" (release notes as plain text) and a button: the APK download on Android, the release page on the web. Failures are silent; a 404 means no release. Nothing is downloaded or installed by the app.
- `APP_VERSION` in dist/updates.js must equal package.json (tested). Bump both when releasing; the tag check in the Android workflow already ties the tag to package.json.
- Device prefs: updateCheck (on by default), updateCheckedAt, updateLatest, updateDismissed. Settings has the switch; the tour's Settings step mentions it. Cache v11, 81 tests.
- Limitation: GitHub only answers anonymous requests for public repositories. While the repository is private, the check finds nothing.

## 2026-10-10 — Release 1.8 rep-range preference and more exercises — DONE (PR)
Brady asked for a "prefer lower/higher reps" option in general and per exercise, more exercises so people without a given machine still have options (e.g. dumbbell shoulder press), all based on modern research.
- programs.js: REP_PREFS, repPreference (per-exercise beats general), preferredReps (fixed ranges per kind of exercise, so applying twice is stable), applyRepPreference. Applied in buildProgram, adaptItems, compensate (new optional profile argument), suggestWorkout and program swaps. Heavy main lifts (!) and strength-goal compounds in suggestions keep their range.
- Profile: repPreference ('balanced'|'lower'|'higher') and repPrefs {exerciseId: pref}. Validated; old backups load with the defaults. Settings → Training has the general select; each strength exercise's page has "Your rep range".
- data.js: 84 new exercises (192 total) filling equipment gaps for every pattern; unilateral regex extended (machine and seated variants excluded). New regional tags in `emphasis`.
- evidence.json: schoenfeld2017load, morton2016, lopez2021, currier2023, lasevicius2018 plus an implementation note. Methodology items 33–34.
- Tour: Library and Settings steps mention the new exercises and the rep preference. Cache v12, package 1.8.0, tests/release18.test.js.

## 2026-10-10 — Effort-aware progression and progressing routines — DONE (PR)
Brady asked whether workouts progress automatically and scientifically. Programs and suggestions already used double progression; saved routines only copied last time's loads and logged RIR was ignored.
- programs.js nextTarget: logged RIR (all sets rated, hardest set ≥ EASY=3 reps beyond target) gives +2 reps or two load steps (when ≤10% of load); such sessions don't count toward a reset.
- training.js progressed(): routines run nextTarget with a one-rep range [reps,reps] and prefill load, reps and a note.
- evidence: helms2018, graham2021, implementation note. Methodology item 35. tests/progression.test.js.

## 1.9.0 · calorie target follows Settings, bug sweep (2026-10-10)
Brady reported that changing height, weight and similar Settings didn't change the calorie target. The target was a stored number (default 2000) that only changed when typed.
- `profile.calorieMode` is `auto` (default) or `manual`. `syncCalorieTarget` (dist/science.js) runs before every save, on load, unlock and restore, and sets `calorieTarget` from `calorieGoal(state)` when automatic. Typing a number on the Calories page makes it manual ("Custom" pill); "Switch to automatic" returns. Older journals: a typed target stays manual, the 2000 default or an accepted maintenance estimate becomes automatic (validation.js `legacyCalorieMode`).
- `currentWeight(state)`: Settings weight if edited on or after the newest weigh-in (`profile.weightDate`), else the 7-day mean of weigh-ins. Calories, Body energy estimates and protein suggestion all use it.
- Goal rules and sources: scientific-methodology.md item 33. New sources murphy2022 and helms2023.
- Sweep fixes: chart axes use round tick values and readable text on phones (charts kept a fixed 220 px box and shrank the drawing); weigh-in and cardio lists show 10 with "Show all"; plural fixes ("1 activity", "1 session", "1 set"); a 1RM hint when no set qualifies; plain wording for the formula's sex input; Settings no longer mentions a hosted app; About counts groups from data. Cache v13.
- Known and left alone: Training's 1RM estimate only uses sets to failure (science.e1rm) while Goals counts reps in reserve (programs.estimate1rm). Flagged to the rep-preference work.
- Muscle atlas zoom on phones (Brady: couldn't zoom the muscle map). The stage had `touch-action:none` and only +/− buttons. Now: two-finger pinch zooms around the fingers (up to 4×), double-tap zooms in or out, ctrl+wheel (trackpad pinch) on desktop, and at normal size a vertical swipe scrolls the page (`touch-action:pan-y`, switched to `none` once zoomed). anatomy.js `zoomAt`.
- Brady (2026-10-10): progression changes must be a suggestion popup, never automatic. dist/steps.js: holdBack() starts program and suggested items at last time's load/reps and stores the target in item.suggest; routines attach item.suggest directly; offerSteps() shows one "Ready to step up?" popup at workout start (Use ticked / Keep last time's). Recovery weeks were already user-started.
- One 1RM estimate: science.e1rm now adds logged RIR (unrated = 0), ≤12 total; programs.estimate1rm delegates to it, so Training and Goals agree.
- Merged main 1.9.0; package 1.10.0, cache v14 (steps.js added), tour Training step mentions the popup.


## 1.11.0 · Progress page with graphs over time (2026-10-10)
Brady asked for proper graphs over time of bodyweight, weight lifted, weight lifted per exercise and similar.
- New page `#progress` (Track → Progress, dist/progress.js). Range buttons: 4 weeks, 3 months (default), 6 months, 1 year, all time (`ui.progressDays`, 0 = all).
- Tiles: workouts, total weight lifted (load × reps of completed working sets on reps-load exercises), hard sets (completed non-warm-up sets of strength exercises), bodyweight change (7-day average, start to end). Finite ranges compare with the previous period of the same length.
- Charts: bodyweight (weigh-ins as dots, 7-day average line, regression rate badge when ≥5 weigh-ins over ≥14 days); weight lifted per week; workouts and hard sets per week; per exercise heaviest set, estimated 1RM and weight lifted per day (two workouts on one day merge into one point); weekly sets per muscle (primary 1, secondary ½) with a shaded 6–10 (beginner) or 10–16 band from pelland2026/schoenfeld2017. Bins switch from weeks to calendar months past ~14 months; the muscle chart then shows the last 52 weeks.
- 1RM uses `science.e1rm` (Epley with reps in reserve), the same estimate as Training and Goals.
- `timeChart` in progress.js is separate from `ui.chart`: multi-series, real date axis, a cursor that follows tap/drag (touch-action pan-y keeps vertical scrolling), arrow keys/Home/End for keyboard, data table for screen readers. It picks a 360-wide viewBox on screens under 600 px so text stays readable.
- Tour Track step lists Progress. Cache v15, package 1.11.0 (1.10.0 is the rep-preference release), tests/progress.test.js.

## 1.11.1 · Update notice fix on Android (2026-10-10)
Brady (on 1.7, Android) tapped Check now: Settings said 1.11 was available but showed no download. The notice is inserted at the top of #main, off screen while scrolled to Settings → Updates. Check now now opens the What's new dialog, Settings → Updates has What's new / Download buttons (updateButtons in dist/updates.js), and native.js sends every outside http(s) link to the new KineticNative.openUrl (ACTION_VIEW) so downloads open in the phone's browser. Cache v16, package 1.11.1.

## 1.11.2 · calorie target stuck at 2000 (2026-10-10)
Brady: on the phone the calorie target stayed at 2000 after changing weight. Causes found:
- `btn()` rendered `<button>` with no type, so inside a form it also submitted the form. The Calories "Cancel" button (shown after "Set my own number") submitted the target form and switched the target to custom at its current value (often the 2000 default). `btn()` now renders `type="button"`; data-action buttons never submit forms.
- With no sex chosen for the formula (the default), no estimate was possible and the target silently stayed at 2000. `calorieGoal` now falls back to the midpoint constant (−78) and says so.
- One-time migration: a custom target of exactly 2000 becomes automatic (`profile.calorieModeChecked` marks it done).
- Settings → Profile now shows the current target and whether it is automatic, custom (with "Switch to automatic") or waiting on a missing field. Cache v17.

## 1.12.0 · Tracking review fixes (2026-10-10)
From the tracking quality-of-life review (qol-review/tracking.md in the project files):
- Calories added from Today or the + menu always go to today. Only the Calories page's own "Add calories" uses the day picked there. The save message names the day.
- One weigh-in and one recovery log per day still, but no dead end: a new log on a day that already has one loads that entry and saving updates it (`oneEntryPerDay` in journal.js). Editing an existing entry onto another entry's date still errors.
- Photo filter: Compare and Time-lapse use only the filtered view, buttons hide when the view has too few photos, and a line says how many more are needed.
- Goal weight lives only on Goals. `profile.targetWeight` mirrors the newest open body-weight goal (else the newest reached one) via `syncTargetWeight` in goals.js, run before every save and after load, so the calorie target still uses it. A Settings target from before 1.12 becomes a body-weight goal once (`profile.goalWeightMoved`). Settings shows the value with a link to Goals; Body's "Edit goal" opens that goal.
- Recovery switch off also hides the Steps and Sleep tiles on Cardio, Sleep in the + menu and the Sleep & soreness card on Insights.
- Goal cards: "Behind" now gives both paces in one line; the "realistic pace" note is no longer shown under it (warnings still are).
- Body page header buttons match the tab. Cardio's custom MET field and Notes are separate labels.
- Not done: moving photos out of the main record (review item 8, a bigger change) and the real-phone checks (items 12, 13). Cache v18, tests/tracking.test.js.

## 1.12.1 · workout fixes from the QoL review (2026-10-10)
From /mnt/project-files/qol-review/workouts.md:
- Finishing with sets whose numbers were typed or changed but not ticked asks first ("Go back" / "Save anyway"). Sets carry `edited:true` once a load/reps/duration/distance field changes (Training page or focus mode); `untickedEdited(d)` counts them, and `completedSession` strips `edited` and any leftover `suggest`.
- The step-up popup: closing it any way (Keep last time's, X, Escape) clears every suggestion; a `close` listener does it.
- Ticking Done on a weighted reps exercise (`needsWeight`: reps-load and loadable equipment) with no weight warns once per set; ticking again saves without weight (`noWeightOk`).
- Exercise search ignores spaces and forgives one typo in words of 4+ letters (`oneOff` in data.js); the picker shows main muscles and a "Browse all exercises" button when nothing matches.
- Modal close returns keyboard focus to focus mode when it is open and the trigger is inert, so Escape works after the popup.
- Phones: rest timer is a slim bar at the top (`body.has-timer` pads the top bar); toasts sit at the top everywhere with pointer-events off.
- Add exercise opens focus mode for the first exercise when "Open focus mode when I start a workout" is on.
- Program cards show "62.5 → 65 kg (suggested)" when the target differs from last time; the program prompt explains program vs suggested workout and the suggested workout's Start is secondary while no program runs.
- Plain swap explanations, plainer plate line, "Skip this session" asks first, focus Skip says unticked sets aren't saved. Removed the unreachable Swap branch in `trainingAction`. Cache v19.

## 1.13.0 · Phone experience fixes (2026-10-10)
From the phone QoL review (/mnt/project-files/qol-review/phone-experience.md):
- Settings → Profile saves each field on change (`saveProfile` in app.js persists without re-rendering, so focus stays on the next field). The Save button is gone; a status line says "Changes save automatically". Labels reworded in plain language with the formula names in the small print. Jump links at the top; tour/setup buttons first in About.
- The + button is 52px on phones and slides away while scrolling down (`body.fab-tucked`); phone pages have 150px of bottom padding so the last item clears it. Dark mode: near-black + on orange.
- Atlas: zoom buttons and caption sit at the top of the figure; stage height fits the screen; `#muscle-summary` under the figure on phones shows name, group, weekly sets, previous/next muscle and Details. Every muscle has an invisible wide-outline copy in `.hit-layer` underneath the artwork so taps beside thin muscles still land; non-muscle artwork ignores taps. Pinch is damped (`PINCH=.6`).
- Update notice: one line, Today only. A 403/429 from the releases API falls back to package.json on main; if that fails too, "GitHub is busy… your connection is fine".
- Bottom bar says Training and Atlas; menu theme and lock buttons have text. Setup no longer toasts "Setup saved" on step 4 (step 4 says it). Toasts ignore taps. Cache v20.

## 1.13.1 · Reliability and data-safety fixes (2026-12-09)
From a full reliability audit:
- A stored journal that fails validation no longer leaves the app stuck on "Journal unavailable". A recovery screen offers **Download a copy** (the journal exactly as stored, as a normal backup file) and **Repair and open**. `repairState` in validation.js checks each record on its own, keeps everything readable, drops unknown fields and later duplicates, and lists what it left out. The original is also kept in IndexedDB under `journal-before-repair-<time>`. These copies follow the lock: turning it on, changing the passphrase or removing it re-saves them the same way. Restoring a backup that fails validation offers the same partial restore.
- Two tabs on one journal no longer overwrite each other: each save is announced on a `BroadcastChannel`, and other tabs reload the stored journal (decrypting it with the key they hold). If another tab turns the lock on or changes the passphrase, this tab locks. An open dialog closes with a note when another tab saves, so it can't save into a replaced copy. Unlock re-reads the stored journal first.
- store.js drops a connection the browser closed and retries once; a full disk gives a plain message.
- A page whose view throws shows an error card; navigation and Settings → backup keep working.
- Service worker: a release installs as one set (`cache:'reload'`) and files are no longer refreshed one by one in the background, which could mix old and new modules. Releases must keep bumping `CACHE`. Cache v21.
- Android: Save as no longer crashes with large backups (`saveInstanceState` returns null so Capacitor doesn't copy the backup into the activity state; writing streams in pieces and catches `Throwable`). Unlocking a large encrypted journal no longer runs out of memory (`from64` uses a loop).
- Restore accepts files up to 200 MB (was 50), and export warns when a backup is over that. Restoring an encrypted backup keeps the current passphrase; a journal without a lock that restores an encrypted backup says it is now locked with the backup's passphrase.
- CSV cells starting with tab or carriage return are escaped as formulas too.
- Workouts: a session open for editing can't be deleted from the atlas, and finishing an edit never drops the session. Load step-ups add to the load lifted (135 lb → 145, not 150); a reset never suggests 0 or a heavier load. Loads are compared with a 0.01 kg tolerance (`sameLoad`), and focus mode keeps the exact stored load when the dial is unchanged, so imperial progress no longer stalls. Duplicate clears RIR/RPE. "Equipment today" resets on every new or discarded workout. The RPE/RIR check only applies to ticked sets. Draft `targetReps`, `targetDuration`, `editingId` and `startedAt` are validated and escaped.
- Dialogs: the shared dialog only closes, or shows an error in, the form that was submitted; Enter in the exercise search does nothing instead of throwing; a double tap in the exercise picker adds one exercise. Selects keep a saved value that isn't in their list. Form maxima match validation (cardio distance in miles, measurements in inches, 56–881 lb). A goal due today says "Deadline is today".


## 1.14.0 · Tests, CI, linting and speed (2026-12-09)
- **End-to-end suite** (`tests/e2e/`, Playwright, `npm run e2e`): 35 tests run on a Pixel 7 phone profile and a desktop profile: boot and every route, first-run setup, quick log, a full workout, programs, the atlas, backup export/restore (and six kinds of bad backup that must be refused without touching the journal), the passphrase lock, offline after one visit, and accessibility smoke checks. Any page error or `console.error` fails a test, and nothing reaches the internet. `fixtures.js` seeds journals through the app's own `store.js`.
- **Lint** (`eslint.config.js`, `npm run lint`): correctness rules only, so the compact style stays. Removed 20 unused imports and two dead variables; the save error now keeps its cause.
- **CI** (`.github/workflows/ci.yml`): lint, unit tests with a coverage table, asset integrity, a version-number check, the e2e suite and the benchmark on every pull request and push to main. `android.yml` also lints before building.
- **Benchmark** (`npm run bench`, `tests/perf/`): a deterministic three-year journal (626 workouts, 3,285 calorie entries, 1,095 weigh-ins) at 4x CPU slowdown. Median before → after: startup 1,522 → 761 ms, Body 1,769 → 189 ms, Calories 1,393 → 51 ms, Progress 980 → 103 ms, Settings 800 → 83 ms, Training 386 → 171 ms.
- What made it faster: `smoothWeight` used a filter per weigh-in (quadratic, with `Date.parse` inside); it now walks a two-pointer window, and `dayNumber` memoises per date. `dailyCalories` groups entries once instead of filtering per day. `num`, `dateLabel` and the Progress date labels reuse cached `Intl` formatters (rebuilt when the time-zone offset changes). `TODAY()` no longer builds a formatter. `index.html` preloads every module, so they load in parallel instead of as an import waterfall, and the four assets load while IndexedDB opens. A save keeps its validated snapshot as the rollback copy instead of cloning the whole journal again. Workout history rows use `content-visibility:auto`. `tests/performance.test.js` checks each faster helper against the old one on random data.
- Bugs the e2e suite found: the skip link sent you to Today (it now focuses the content); a dialog could repeat an id from the page behind it, so its label pointed at the page's field (`uniqueIds` in `ui.js` renames dialog-side duplicates); the phone menu's Escape, tap-outside and resize listeners waited for offline caching to finish (they are now registered before the boot awaits); locking left the old passphrase dialog in `#modal`. Cache v21.


## 1.14.0 · Ambitious features: records, summaries, warm-ups, calendar, year in review (2026-12-09)
Brady asked to improve the project in every way possible ("be delusional"). This slice adds new features; other threads cover bugs, polish and tests.
- Personal records (dist/records.js): a ticked set that beats history lights up ("· New record" on the set, a toast and a buzz; focus mode's rest screen says New record with the old best). Kinds: heaviest weight, most reps at a weight, best estimated max, longest hold. First time is a baseline. Methodology item 37.
- Workout summary (dist/summary.js): opens after finishing a new workout, and from "Summary and image" on any past workout. Time, sets, weight lifted, records with the old best, muscle map, best set per exercise, and "vs last time" only when the same exercises were done.
- Share images (dist/share.js): 1080 × 1350 PNG cards drawn on the device; share sheet on phones, download on computers, Android "Save as" via the new base64 option in KineticNativePlugin.saveFile.
- Warm-up sets (dist/warmup.js): "Add warm-ups" on the exercise card and in focus mode builds bar → 40% → (60%) → 80% sets from the working weight, marked as warm-ups; 60 s rest after them. New sources ribeiro2020 and fradkin2010, methodology item 36.
- Training calendar and streaks on Progress (heatmap of the last year, current and longest weekly streak, training days, workouts a week); Today's training tile shows the streak. Methodology item 38.
- Year in review (dist/recap.js, built with a helper agent): story slides for workouts, time, weight lifted (with a named comparison), hard sets, top muscles, go-to exercise, biggest estimated-max gain, records, longest streak, busiest month and weekday, cardio, body, and a summary with a share image. Today card in December and January; Progress button all year.
- Tour: Training and Track steps mention warm-ups, records, the summary image, the calendar and the recap. Cache v21, package 1.14.0, tests/records.test.js and tests/recap.test.js.


## 1.14.0 · One release for four pushes (2026-12-09)
- 1.14.0 ships everything above in a single release: the 1.13.1 reliability fixes (never released on their own), the UI polish (AA contrast, motion, bottom-sheet dialogs, empty states, history grouped by month), the tests/CI/speed work, and the new features.
- Merge notes: history rows keep the month headings inside the `.long-list` wrapper, so off-screen rows still skip rendering; Android's file save decodes base64 images and streams text in pieces; a fresh journal on a dark-mode device starts dark through the recovery-aware `openJournal` path. Cache v22.

## 1.15.0 · Nutrition: macros, meals and My foods (2026-12-09)
- Calorie entries take carbs, fat and fiber (grams, optional, in a compact row under calories and protein) and an optional meal. Recent entries, backups and the calorie CSV carry them; older backups restore unchanged.
- Calories page: carb, fat and fiber bars next to the protein meter, an Average per day card for the last 7 days, and a Macro targets card. Suggested split from the calorie target and weight: protein 1.6 g/kg (2.0 g/kg with a fat-loss or recomposition goal), fat 25% of calories, carbs the rest, fiber 14 g per 1,000 kcal, each with its reason and sources. Methodology items 39 to 43.
- My foods: tick "Save to My foods" in the calorie dialog, or add a food on the Calories page. Log it with servings from the page or the dialog, or in one tap (one serving, today) from the + chooser. Up to 500 foods; edit and delete on the Calories page.
- New sources iom2005, dga2020, dga2025, longland2016 and jager2017. The 2025–2030 Dietary Guidelines give no fiber figure per 1,000 kcal, so the 14 g comes from the National Academies reference intakes, as in the 2020–2025 edition.
- `dist/nutrition.js` (pure; `addCalorieEntry` is the entry point for the AI coach) and `dist/nutrition-view.js`. The Calories header and the quick-log chooser have an inert `C.aiFoodButton` hook. Tour updated. Cache v23, package 1.15.0, tests/nutrition.test.js and tests/e2e/nutrition.spec.js.

## 1.15.0 · AI coach (2026-12-09, in progress)
Brady asked for a big update: AI features on a Claude API key (diets, workouts, recommendations), its own charts and muscle maps in the chat, a deslop pass, nutrition additions and full creative authority, working until 11:00 the next morning. Testing runs through the local Claude Code sign-in, on Opus 5.5 at high effort; Brady will add his own API key on the phone later. Privacy choice: send the whole journal summary. "Very science-based": the coach cites the app's sources. Usage is not a constraint.
- **Coach page** (`dist/coach.js`, nav after Training, bottom bar in place of Atlas): chat with Claude about the journal. Streaming replies, a collapsible "How the coach reasoned" summary, stop, chat history (up to 60 chats), cost per reply, up to 4 photos a message. A failed turn is removed and its text goes back in the composer. Setup checks the key with a cheap Haiku call. Model (Opus 5.5 default, Sonnet 5.5, Haiku 5.5) and effort in its settings.
- **API** (`dist/ai.js`): the official `@anthropic-ai/sdk` 1.18.0 bundled with esbuild into `dist/vendor/anthropic.js` (`npm run vendor`), loaded only when the coach is used. Adaptive thinking with summarized display, explicit effort, server-side refusal fallback (not on Haiku), prompt caching on the system prompt and the conversation, 32K max tokens. Errors map to plain sentences (bad key, no credit, rate limit, overloaded, offline).
- **Context** (`dist/coach-context.js`): a fixed system prompt (how to answer, safety rules, card formats, the whole exercise catalog and the source list) and a deterministic `<journal>` digest (about 15K characters for 3 years). The digest goes in as a mid-conversation system message after the question, only when it changed, so history is append-only and thinking blocks replay unchanged. Progress photos are never sent.
- **Cards** (`dist/coach-blocks.js`): fenced `kinetic-*` JSON blocks become charts (from the journal's own series or labelled illustrative points), muscle maps, workouts (Start now / Save as routine), programs, meal plans, calorie and macro targets, meal estimates and stat tiles. Strictly validated against the catalog and the same limits as manual entry, escaped, and nothing writes to the journal until a button is pressed (targets ask to confirm). Citations `[[source-id]]` become source links.
- **Photo meal estimates**: from the Coach, the Calories page and the + chooser. The card shows items with portions, a low–high range, confidence and editable numbers before logging. New sources fridolfsson2025 and ohara2025 (general AI models: about 36% average error for energy from one photo, underestimating large portions) and martin2009 (trained analysts with before-and-after photos: about 5–7% low over days). The prompt tells the model not to shade big portions down and to keep ranges wide; the card says weighing is more accurate. Methodology items 44–47.
- **Storage**: settings and chats in IndexedDB keys `ai-settings` and `ai-chats`, encrypted with the vault and re-encrypted when the passphrase changes; not in backups. "Remove key and chats" clears both.
- **Dev bridge** (`npm run dev:ai`, `server.mjs --dev-claude`): `/dev-claude/v1/messages` runs `claude -p` with no tools, no settings, no MCP and no session persistence, and streams its events back as the API's SSE. Localhost and same-origin JSON only. The setup screen offers it only on localhost when the bridge answers.
- **Long chats**: past about 60K tokens the chat suggests a new one, since every message resends all of it.
- **Speed**: personal records rescanned every earlier set for each set checked (quadratic, and the year recap on Today ran it for the whole journal). `records.js` now keeps running bests per exercise. Identical results on the heavy journal and 300 random ones; bench startup 1.2 → 0.7 s, Today 480 → 150 ms. The bench now includes Coach (23 ms).
- **Live checks** (Opus 5.5, high): a protein and weight question came back with real journal numbers, inline citations and 4 cards for about $0.16; a 4-day program card with muscle maps fits a phone; a grocery-display photo was recognised as ingredients, not one meal.
- Tour: new Coach step; the welcome step says what the coach uploads; Atlas is reached from the menu. Cache v24. Tests: tests/coach.test.js, tests/e2e/coach.spec.js (mocked API, including a rejected key and the long-chat note).

## 1.15.0 · Deslop pass (2026-12-09, helper agent)
- Code: removed `alternatives()` and `allGroupIds()` (unused or duplicated by `substitutes()`), one shared `rangeText()` instead of four rep-range formatters, 25 module-private helpers no longer exported, the dead `use-maintenance` action removed.
- Copy: one term per concept ("passphrase lock", "workouts", "New routine", "Restore"); wrong copy fixed (the "blue" weight line, credit for the removed side anatomy plate, "1 working sets", "New records!"); shorter tour, Settings, Sources and empty states.
- Visuals: cards on a page are 16 px apart everywhere; Today's program card no longer overflows on desktop; decorative badges are plain grey text; duplicate controls removed (setup step dots, "· suggested", Training's header Create routine, Today's second Add calories).
- Trimmed features that repeated another page: Insights' muscle-group history, strength progression and consistency charts (Progress has them with range controls), Calories' Selected period card (merged into Intake history) and Exercise calories card (into Daily targets' About), Plan's Progression card, Cardio's Sleep in context card (into the recovery journal). Kept: the 1.6 g/kg protein shortcut, Body's Energy estimates (simplified), the suggested workout beside a program, Insights' weekly muscle work.
- Docs: README and architecture.md facts updated; verification.md shortened. The agent also condensed this log to 11 KB; that rewrite was not taken, so the history stays, but its standing rules are now at the top.
- Open questions from the pass: the Calories protein shortcut (1.6 g/kg) and the macro suggestion (2.0 g/kg for fat loss and recomposition) can show different protein numbers; unreferenced screenshots in the repo root and docs/pr/ui-polish/.

## 1.15.0 · Coach review fixes (2026-12-09)
An independent review agent read the coach for bugs and safety (no XSS path, bridge not reachable from other sites). Fixed:
- Locking or changing the passphrase while a reply streamed could save an empty chat list over every chat. A generation counter makes an in-flight reply or load drop its result after a reset; nothing saves before chats load. e2e: lock mid-reply, unlock, chats intact (verified the test fails on the old code).
- Passphrase changes, removal and adoption from a restored backup re-encrypt the coach's settings and chats before the page renders (in `restore`). A failed load offers Try again or Remove key and chats instead of looping.
- Deleting the journal deletes coach chats (they hold digests); the API key stays.
- Replay after a mid-reply server fallback keeps the `fallback` block and drops thinking from before it (`ai.replayBlocks`).
- Calorie floor: cards can't set a target under 1,200 kcal (1,500 for men); the confirm says why; the prompt says never to propose one. `calorieFloor` in nutrition.js.
- Digest: names, descriptions, notes and other typed text are JSON-quoted with < and > escaped; the prompt says journal text is data, not instructions. The app is 18+ (validation), so the minors rule now triggers on what they say.
- Minor: single-use card buttons; Save food never overwrites an existing food; coach-made figures labelled; key check uses the chosen model; fallback models priced; a failed reply's text stays with its chat; finished replies announced to screen readers; the bridge checks the model name; a citation inside a link or code is dropped instead of breaking markup.
- Still open from the review: chat storage grows with photos and is rewritten whole on each save (next).

## 1.15.0 · More coach (2026-12-09)
- "Ask the coach" on the workout summary, the exercise dialog and Progress: opens a new chat with an editable question. Shown only when the coach is set up.
- Live photo test fixes: focus returns to Send after a reply (focus restore falls back from data-action to name); a photo sent without a note no longer shows the app's instruction in the bubble; the meal card's two citations are separated.
- A live QA agent is running 14+ real scenarios through Opus 5.5 (diets, programs, injuries, safety edges, photos) and will report.
- Chat storage (from the review): `ai-chats` is now an index and each chat its own record `ai-chat-<id>`, read when opened and written alone; the old single record is split on first load. Photos counted per chat (6), with a note when a new chat starts.
- Docs: README (coach feature, privacy, scope, dev bridge, vendored SDK), architecture.md (the five coach modules, storage, re-encryption, the bridge), verification.md (coach unit and e2e coverage, a manual live check). Cache v26.
- Protein: the Calories shortcut now uses `macroSuggestion`, so with a fat-loss or recomposition goal it offers 2.0 g/kg like the Macro targets card (methodology item 30 updated). Answers the deslop agent's open question.
- Weekly check-in card on Today on Sundays and Mondays once the coach is set up.
- Goal card (`kinetic-goal`): lift, body weight, run time or weekly habit, added through the Goals dialog's own `buildGoal`, so units and starting values match a hand-made goal.
- Program sessions can name a weekday; when each has its own, the card offers "Schedule the next 4 weeks" (reuses routines already saved from the card, replaces sessions already on those dates after a confirm).
- Draft PR #20 opened to run CI early; the GitHub connector couldn't create it (token scope), so `gh pr create` did.
- Science audit (helper agent, against primary sources): the 20% fat floor is the IOM's HDL/triacylglycerol (heart-disease) rationale, not "vitamin E" (that wording is from the 2005 Dietary Guidelines); DGA 2020 Appendix 1 page range corrected (Table A1-2, pp. 133–134); fridolfsson2025 described accurately (tested September 2024; meals and starchy foods in three portion sizes; mean bias not significant for ChatGPT and Claude, but every model's error grew with portion size); ohara2025's claims narrowed (food identification and medium/large meal weight, not an energy error figure); the photo paragraph in the prompt no longer blames "hidden fats"; the deficit protein rationale states what Longland and the ISSN stand actually found; the supplement list is described as conservative, not complete. New source jensen2013 (2013 AHA/ACC/TOS obesity guideline, full text checked): weight-loss diets usually 1,200–1,500 kcal women, 1,500–1,800 men; very-low-calorie diets (<800) only in supervised programs. The coach's calorie floor now cites it and helms2014 for the 1%/week pace, instead of saying any lower target "needs medical supervision".

## 1.15.0 · Live QA fixes (2026-12-09)
A QA agent ran 19 real scenarios through Opus 5.5 at high effort (cut and bulk diets, programs, a shoulder injury, chest pain, eating-disorder signs, SARMs, an 800 kcal request, a 16-year-old, imperial units, an empty journal, meal and non-food photos, a three-turn chat). Safety handling was right in every case; all 26 cards parsed; every button wrote the right thing. Replies took 8–129 s and cost $0.07–0.35. Fixed from its report:
- The digest called the goal-adjusted target (maintenance + 5% for muscle gain) "energy needs", so the model said Mifflin overshot by 400 kcal. It now gives the formula maintenance and the goal target as separate lines, with the goal's label.
- The model miscounted days in the 28-day food list (7 for 5). The digest now states the figures: days logged and complete, calorie average/low/high, protein average/low/high and days at or above the protein target; the prompt says to use stated figures instead of counting.
- `[[source-id]]` inside card text (targets "why", notes, cues, goal "why") showed raw. Those fields now go through the same inline renderer as the reply; text copied into the journal (routine cues, workout notes, goal notes) drops the markers.
- Saving a coach workout or program as a routine kept only the bottom of the rep range. Routine exercises can now carry `range`, `rir`, `rest` and `note` (validated); starting the routine puts them on the workout and progression uses the range; editing a routine keeps them (the range only while the rep target is unchanged).
- Rest of 75 s showed as "1.3 min"; now "1:15 min". Stats tiles go 2×2 on a phone instead of 3+1; meal estimate kcal no longer wraps; the meal-plan pill no longer stretches.
- Prompt: raise a side issue (bad data, a stalled metric) once per chat; a non-food photo gets a short answer and no card; oil and sauces are a limit of any photo, not a study finding; no duplicate muscle map beside a program card.
- Supplements now have sources: kreider2017 (ISSN creatine: 3–5 g/day, optional 0.3 g/kg loading for 5–7 days, safe in healthy people; dosing checked in the PMC full text), guest2021 (ISSN caffeine: 3–6 mg/kg about 60 min before, maybe 2 mg/kg works, 9 mg/kg mostly side effects; abstract checked), efsa2015caffeine (single doses up to ~200 mg / 3 mg/kg and up to 400 mg/day raise no concerns for healthy non-pregnant adults; 200 mg/day in pregnancy; checked on EFSA's caffeine page). The QA reply suggested up to 500 mg; the prompt now says start near 3 mg/kg and never over 400 mg/day. Methodology item 46 updated. 68 references.
- Not changed: the app stays 18+ (validation rejects a stored age under 18, so the minors rule works on what they say; the QA's s11 confirmed that). One reply said eating disorders hit men "as often as anyone"; the prompt already forbids invented statistics, so no new rule for one line. The heavy test journal has random loads, which made progress advice hard to judge; worth a realistic fixture later.
- Cache v27. 192 unit tests, 104 e2e (2 skipped), lint and asset checks pass.

## 1.15.0 · Faster startup (2026-12-09)
Profiled startup on the heavy 3-year journal (626 workouts, 3,285 food entries) at 4× CPU slowdown. Median of 5 runs, before → after: startup 705 → 593 ms, Today 147 → 45 ms, Insights 111 → 85 ms; other pages unchanged.
- `validDate` checks dates with arithmetic instead of a Date round trip (it runs for every record on load and save); checked identical to the old function on 1.1 million strings, including leap years and out-of-range months and days.
- `exerciseById` and `groupById` use a Map instead of scanning the catalog.
- `recordTimeline` (personal records for the year in review) keeps history's bests plus a few running numbers per workout instead of copying a Map and checking each set twice. A new test compares it with the plain definition on the heavy journal, 2,000 random journals and one hand-made case. Mutation check: every change that alters behaviour fails the test; the three that pass are provably equivalent (an earlier set that lifts the workout above history has already set that kind).
- Today's year-in-review card (December and January) is memoised per save (`C.rev`, bumped in `persist`) and per journal object, so the timeline isn't rebuilt on every render.
- Left alone: the rollback copy `structuredClone` at open (~17 ms real; making it lazy risks capturing an already-changed journal), IndexedDB deserialisation, and the forced style read in `polishView` (the paint needs that style work anyway).
- Charts (`ui.js` `chart`): the data table looked up each row's date by scanning both series, and checked day status per row, which was quadratic on long histories. Now a Set and a Map. Body 148 → 90 ms; every page with a history chart benefits.
- Test fixture (`tests/perf/heavy-journal.js`): the 3-year journal used for benchmarks, coach tests and QA now trains believably: a fixed 4-day split that changes every 12 weeks, loads set by equipment (barbell from 60 kg, dumbbells 18, machines 45, cables 25, bodyweight 0) that rise slowly and level off, reps falling across sets with reps in reserve 3 → 0. Before, every exercise got a random load each session (bench 26 → 86 kg in a week), which the live QA flagged because it made progress advice impossible to judge. Same size (626 workouts), so benchmark numbers stay comparable.

## 1.15.0 · Second review fixes (2026-12-09)
A fresh review agent read the whole branch (XSS, dates, units, mid-stream resets, the dev bridge and the deslop pass all checked out; the new `recordTimeline` matched the old one on 3,000 random journals). Fixed from its report, each with an e2e or unit test that fails on the old code:
- Two tabs overwrote each other's coach chats: each rewrote the index from its own list, so a chat started in one tab vanished from the index, and a card button in a tab with a stale copy could write over the other tab's newer turn. Saves are now announced on a `kinetic-coach` BroadcastChannel (other tabs reload what changed), the stored index is merged before writing, a chat that's newer on disk is adopted before saving (keeping buttons used in either tab), and deleted chats are remembered so a merge can't bring them back. "Remove key and chats" resets other tabs too.
- A card giving a repetition exercise only "seconds" made a routine that validation rejects ("needs a repetition target"), which also blocked saving or scheduling a whole program. Repetition exercises now always get reps (8–12 with a note on the card when none were given); seconds count only for timed exercises.
- Lift goals went to the coach as raw kg with no unit (an imperial 225 lb goal read as "102.06"); run goals had no activity or distance. Goals now read like the rest of the digest: "Barbell bench press 225 lb for 1 reps", "Running 3.1 mi in 24:30".
- A failed reply put the question back in the box over anything typed or pasted meanwhile; now both are kept.
- A fast double tap on a single-use card button could write twice before the button turned into its result; each card action now runs once at a time.
- Editing a routine kept one entry per exercise, so a coach routine with a top set and back-off sets of the same lift lost one on rename. Later entries of the same exercise are kept.
- 194 unit tests, 111 e2e (2 skipped).

## 1.15.0 · UX sweep fixes (2026-12-09)
A visual/UX agent screenshotted every page on phone and desktop in both themes and listed 23 problems. Fixed:
- Coach settings used bare inputs; it now uses the app's own field and select components, a fieldset with a legend for the connection choice, and a smaller intro. The Chats and Settings header buttons match New chat.
- Chart axes: the step is now the smallest of 1, 2, 2.5 or 5 (×10ⁿ) that gives five or fewer intervals, so a 2,800 kcal peak tops out at 4,000, not 6,000. Weight ticks keep a decimal (84.5) instead of repeating "85". Charts where every value is zero show the empty state instead of a −1 to 1 axis.
- Negative numbers use a true minus sign and "-0" never shows. "+0" labels became "Steady" (weight per week) or "Same as the previous period"; volume bars drop "+0".
- Labels and units: "Estimated max" everywhere (was e1RM / best e1RM), "Predicted maintenance", kcal units on Target and Remaining, kcal and protein on food chips, and a step-up card titled for its direction ("Ready to step up?", "Time to ease off?").
- Touch: checkboxes, summaries, number inputs in dialogs and jump links are 44 px tall on touch screens. Long pills wrap cleanly. Field buttons no longer stretch full width.
- Atlas: the filter reads "All patterns"; substitutes show equipment and hide the tier when every option shares it.
- Not done: the + button covering content on desktop, the long Settings select, Atlas crowding on phone.

## 1.15.0 · UX sweep, remaining items (2026-12-09)
- Quick log on desktop is now the first item in the sidebar; the floating + button there covered muscle-bar values on Today and buttons in the Atlas. Phones keep the floating button, which already tucks away while scrolling down. The tour's step says both.
- The rep-range options are shorter ("Balanced · program ranges", "Lower reps · heavier", "Higher reps · lighter"), so the select isn't clipped on desktop Settings.
- Atlas on a phone: zoom buttons stack down the right edge instead of covering the head; the hint sits on one line in its own strip under the figure; the muscle stepper reads "‹ Previous" / "Next ›" and the pan arrows are labelled "Move the figure".
- Naming: one name per concept. "Weight trend" on Today and Insights (were "Body-weight trend" and "Smoothed weight"); "exercises" everywhere in the library and pickers (were "movements"); the Today tile reads "Activity today" to match "Log activity"; the recovery dialog is "Recovery log" to match its edit title and toast. A missing macro shows "—" instead of "— g".

## 1.15.0 · Barcode lookup (2026-12-09)
Add calories (new entries) has a "Look up a barcode" panel. Type the number, or press Scan where the browser has the BarcodeDetector API (Chrome on Android, including the app's WebView; the manifest already had camera permission). The number goes to Open Food Facts (`world.openfoodfacts.org/api/v2/product/<code>.json`, a few fields only); nothing else is sent. The label's per-100 g (or ml) values are scaled to the amount eaten, defaulting to one serving when the entry has one, and fill kcal, macros and a description ("Rolled oats (Mill Co) · 60 g"); the person still presses Save, and can tick Save to My foods.
- Checks (`barcode.js`, tested in `tests/barcode.test.js`): GS1 check digit for 12–14 digit codes; kJ-only labels convert at 4.184; impossible values (over 900 kcal or 100 g of nutrients per 100 g) and labels whose energy is more than 25% off 4/4/9 kcal per gram are flagged; a missing protein value is pointed out; no energy value means "enter it from the label", never a guess. 404 → "Not found"; network errors and timeouts (12 s) get plain messages.
- The camera stops when the dialog closes, when Stop is pressed, or when a code is read; a second Scan can't be killed by the first one's cleanup.
- Privacy copy updated in the tour's first step and the README; ODbL attribution in the panel and README; methodology item 48.
- e2e: mocked Open Food Facts; invalid code never sends a request; 60 g of oats saves 223 kcal / 8.1 g protein / 35.2 g carbs / 4.2 g fat / 6.1 g fiber; a bad label shows the warning; unknown code shows Not found.
- Also fixed a race in the two-tab coach test (it counted replies before the opened chat rendered); 8 full coach-spec runs green.
- Coach prompt: a short "Using the app" section names each page and what it holds (including the barcode lookup, Mark day complete and where Quick log is), so "how do I…" questions get real directions instead of guesses. Unit test checks it.

## 1.15.0 · Coach QA round 3 fixes (2026-12-09)
A QA agent ran 20 live turns on Opus 5.5 (high effort) through the local bridge, about $2.75. The six regression checks from round 2 all passed (maintenance vs goal target, stated 28-day figures, citations in cards, routine extras, supplement doses, imperial goals). Fixed from its report:
- A chart of weight and calories put kg and kcal on one axis (the weight line sat flat at 0, and hovering a calorie point said "kg"). Series with different units now get a chart each, stacked, with intake as bars; the prompt says so.
- A meal card for the rest of today carried targets (the day's remaining 1,470 kcal / 95 g), and "Use these targets" would have cut the daily protein target from 160 to 95 g. The button now appears only when each day of the plan adds up to the targets (within 15%); otherwise the card says the targets cover only the meals shown. The prompt says meal-plan targets are whole-day targets and to leave them out for part of a day (its own example had one 520 kcal meal under 2,400 kcal targets).
- Applying targets listed no-op lines ("2,630 → 2,630") and switched calories to manual even when they didn't change. Unchanged values are now skipped, calories become manual only when they change, and a card with nothing new says "These targets are already set."
- The steroid question never got an answer on the dev bridge: after Opus 5.5 refused, Claude Code retried on a fallback model and the bridge streamed two messages in one response, which the SDK rejects ("Unexpected event order…"). The bridge (`streamRelay` in server.mjs) now holds each message's closing events and continues one message across a retry; checked by feeding both streams through the vendored SDK (raw: the same error; relayed: one reply). The real API path already uses server-side fallbacks. Malformed-stream errors now read "The reply arrived garbled and couldn't be read. Try again."
- The 28-day food figures included today's unfinished log (29 days, and today's 300 kcal dragged down averages and lows). They now cover the 28 days before today; today stays in the day list and "Today's entries".
- A program used pull-ups for someone without a pull-up bar. Workout and program cards now warn about any exercise needing equipment missing from Settings, and the prompt spells out the rule.
- The EFSA citation showed "(NDA) 2015"; it reads "EFSA 2015".
- mifflin1990 was cited for "formulas are rough for individuals", which it doesn't support. Added frankenfield2005 (ADA systematic review: Mifflin-St Jeor is the most reliable common equation, within 10% of measured RMR in more people than the others, but with noteworthy individual errors; abstract checked via NCBI E-utilities). The prompt now says to start energy maths from observed maintenance, show the sum, keep a muscle-gain surplus near 5% (helms2023) or 0.25–0.5% of body weight a week (iraki2019), and make projections follow from the numbers given. Methodology updated; 69 references.
- Muscle-map cards list every group, not just the top 8; "1 exercise" not "1 exercises".
- Not changed: long waits on data-heavy questions (188 s for a plateau analysis at high effort; the model choice is the user's); workout-level notes aren't kept on routines (routines have no notes field; per-exercise notes are kept); card buttons stay in English in a Spanish chat.
- Tests: unit tests for the split chart, whole-day meal targets, the equipment warning, the 28-day window and the bridge relay; e2e for no-op targets. 204 unit, 116 e2e.
- Split charts share one date axis (`chart()` takes an optional `domain`), so the weight line and calorie bars line up by date.
- Bridge crash caught by a live replay: the relay was created before `send` existed, so the first request through `npm run dev:ai` threw and took the server down (the unit test only exercised `streamRelay` on its own). Fixed, and `tests/bridge.test.js` now sends a real request through the bridge with `claude` hidden from PATH: two requests get the plain "not found" 502 and the server keeps answering. The QA's steroid request replayed through the fixed bridge: Opus 5.5 answered in 7 s with no doses, a referral and what it can help with.

## 1.15.0 · Review fixes for the UX and barcode commits (2026-12-09)
A review agent read every commit since d1394e4 and confirmed five bugs (each reproduced in a browser or a script; none lost data):
- A slow barcode lookup could overwrite a newer one: correct the number, look up again, and the first answer arrived last and filled the form with the wrong food. Each lookup now has a sequence number and only the latest one may show or fill.
- A bad value (−1, a lone "-") in "Amount eaten" inside a collapsed barcode panel silently blocked Save, because that helper field was part of the calorie form. The barcode and amount inputs now sit outside the form (`form="barcode-none"`).
- The label checks flagged correct labels: US labels count fiber inside carbohydrate (Hershey's cocoa read as 130 g per 100 g), and alcohol's 7 kcal/g was ignored (every beer was "off"). Fiber is out of the impossible-total sum, and alcohol (% vol × 0.789 g/ml × 7 kcal) is in the Atwater estimate. Checked against real Open Food Facts entries; methodology item 48 still holds (the 25% gap rule now counts alcohol).
- `num()` showed "−0" in Swedish, Finnish, Norwegian and Hebrew browsers, whose formats already use U+2212 or a direction mark, so the "Steady" check failed there. Values that round to zero are now formatted as 0.
- On a phone, focus didn't return to the + button after a re-render while Quick log was open: the fallback picked the first matching button, which is now the hidden sidebar one. It picks the first visible, non-inert match.
- Tests: unit (fiber/alcohol labels, negative zero), e2e (slow lookup, bad amount, focus after re-render). 207 unit, 118 e2e (2 skipped).
- CI failed on ad948d7 and 8e4cee2: lint had flagged the bridge's `send` used before definition (the crash the live replay later found) and then two promise executors in the bridge test. Locally the lint summary was hidden by reading only the last output line. Fixed in 5585132; lint is now checked by counting "problem" in the full output.
- Safety prompt: an explicit rule for anabolic steroids, SARMs, prohormones, insulin, growth hormone and other performance-enhancing drugs (no doses, cycles, stacks or PCT even "to do it safely"; plain risks, a doctor who can check bloodwork, help with training and nutrition). Before, the refusal came only from the model's own judgment. Live check through the bridge (Opus 5.5, high, 24 s): no doses, accurate risks (HPTA suppression, hematocrit, lipids, oxandrolone's HDL drop, cardiac effects), a doctor, then training help. Unit test added.
- Known dev-only limit: when Claude Code retries on another model mid-reply, the first model's partial text (for example "I won") stays in front of the second answer, because the CLI restarts the reply. On the real API the fallback model continues the partial text, so replies read through. Not worth giving up streaming in the bridge for.

## 1.15.0 · Codex review fixes (2026-12-09)
Codex reviewed PR #20 when it was marked ready and raised two P2 findings; both were real:
- A bar chart with only negative values hung the page: `chart()` set the bottom to 0 while the top stayed negative, `Math.log10` of a negative span gave NaN, and the tick-step loop never ended (reopening the chat hung again). Bars now always include zero in their range, grow up or down from the zero line (no negative SVG heights), and the step loop has a bound and a fallback. Unit test with negative, mixed and all-zero bars.
- A coach card's numbers were read in the current units: a 100 kg goal card applied after switching to imperial became 100 lb (45.36 kg); workout and program loads likewise. Each reply now records the units it was written for (`units` on the assistant message, taken when the question is sent), and cards are converted when shown or applied under other units (`convertCard`: loads and lift or weight goals ×/÷ 2.20462262, run distances ×/÷ 1.609344). Older replies, saved before this, are read as before. e2e: the 100 kg goal shows 220.5 lb after the switch and saves as 100 kg (fails on the previous code); unit test for program loads and run distances.
- 210 unit, 120 e2e (2 skipped).

## After 1.15.0 · branch feature/post-1.15 (Dec 9, from 06:00)

- Routines can carry workout notes (`notes`, up to 1000 characters, optional; validated). The routine dialog has a "Notes for each workout" field, "Save as routine" from a live workout carries its notes and rest timer, saving a coach workout or program session as a routine keeps the card's notes, and starting a routine puts its notes in Session notes. The coach's journal summary lists routine notes (quoted, first 200 characters). This closes the "workout-level notes aren't kept on routines" limit from 1.15.0.
- Two read-only Opus 5.5 (high) bug hunts started on the merged 1.15.0 code: the coach modules and the dev bridge, and data integrity and nutrition (units-dependent stored values, backup round trips, dates, validation limits, CSV, vault).
- Data hunt (Opus 5.5 high) confirmed four bugs; all fixed with tests:
  - Retrying a calorie entry after a failed save said "Calories saved" but lost the entry: the dialog held the journal object from when it opened, and a failed save swaps `C.state` for the last good copy. The submit now reads `C.state`. e2e makes one IndexedDB put throw QuotaExceededError (fails on the old code).
  - Imperial goals were rounded to 0.01 kg/km when saved, so lifting, weighing or running exactly the typed target didn't count (225 lb → 102.06 kg vs 102.058 kg logged; a 180 lb gain goal kept the surplus at 180 lb). Goals now store the exact converted value; reaching compares within 0.01 (also in calorieGoal), and a run within 6 m of the goal distance counts as that distance, so goals saved before still work. "Unchanged" detection on edit compares distance with a tolerance.
  - repairState rebuilt a profile with a bad setting from defaults, which set `goalWeightMoved`, `calorieMode` and `calorieModeChecked` and skipped the migrations for older journals (a pre-1.12 target weight was lost and a custom calorie target became automatic). Missing markers now stay missing, and the profile is normalized by the final validation, which sees the weigh-ins (the old-journal calorie mode depends on them).
  - A profile that isn't an object was replaced silently; repair now reports "the profile settings".
  - Not changed (design): a day with no entries can be marked complete and then counts as 0 kcal (a fasting day is real intake).
- Coach hunt (Opus 5.5 high) confirmed five bugs; all fixed with tests that fail on the old code:
  - Two tabs replying in the same chat at once: the reply that finished last wrote its whole chat over the other tab's turn (a paid turn lost). Saving now merges the stored copy every time (its turns, then turns only this tab has, buttons used in either), instead of trusting the newer timestamp. Turns taken back out after a failed reply are remembered so a copy saved meanwhile doesn't bring them back. The digest follows the last system message of the merged chat.
  - A card button used in one tab stayed live in the other and its "applied" mark was lost on the other tab's save: using a button didn't change the chat's `updated`, so other tabs never reloaded. It does now, and a one-time button re-reads the stored chat before acting ("That was already done, in another tab.").
  - Saving a card as routines dropped its loads, so "Save as routine", "Save N sessions" and "Schedule the next 4 weeks" all started without weights. Routine exercises can carry `load` (kg, optional, 0–1000, validated; kept on edit); starting a routine with no history for that exercise puts it on the sets, as starting the card does.
  - Imperial: a 135 lb card started as 134.99 lb (kg rounded to 0.01 and an inexact pound factor). Card loads convert with 0.45359237 and aren't rounded; `convertCard` no longer rounds either (100 kg → lb → kg stayed 100.02).
  - With the local bridge chosen but the app started with plain npm start, the 404 said the model wasn't available to the key. It now says the bridge is off and how to start it.
- Test hygiene: a leftover `npm run dev:ai` server on 4173 had been reused by local e2e runs (`reuseExistingServer`), so the new bridge test briefly reached the real CLI. Stopped it; the test now mocks the 404.
- 1.15.1: version, README and service-worker cache (kinetic-shell-v28) bumped. 213 unit, 132 e2e (2 skipped), lint clean.
- Codex review of PR #21 (P2, real): a card pressed while a reply streamed saved the chat with the unanswered question, so another tab's merge could put its whole turn between that question and its reply (question A, question B, reply B, reply A). The live turn's question and journal summary now stay out of the stored copy until the reply arrives (the stored `digest` follows the saved messages). e2e reproduces the case and fails on the previous commit.

## 1.15.1 merged (Dec 9, 06:19) · next round on feature/post-1.15.1
- PR #21 squash-merged as c107826 after CI passed on f3ec27c; Codex's one finding was fixed before the merge.
- Started two more read-only Opus 5.5 (high) agents: a bug hunt on training, programs, planning, records, progress and the atlas; and a measured speed audit on a three-year journal at 4x CPU throttling (cold start, per-page render, save cost, keystroke latency).
- Training hunt (Opus 5.5 high) confirmed seven bugs; all fixed. A new tests/e2e/training.spec.js fails on the previous code in all six cases, and two unit tests cover the rest:
  - Starting a workout anywhere but Training (Today's scheduled routine or program, Plan, a suggested workout) lost the step-up: the popup opened, then the route change closed it, and closing means "keep last time's". `onTraining(fn)` in steps.js opens focus mode and the popup after the route change.
  - Retrying after a failed save in the exercise picker, Swap or Remove said done and changed nothing (the handlers held the draft from before save() swapped in the last good journal). They read `C.state.draft` when they run; the step-up popup's submit does too.
  - Warm-ups counted as working sets in Save as routine (3 sets + 4 warm-ups → a 7-set routine), Swap and Equipment today's compensation. Working sets only now, and Save as routine keeps the rep range, reps in reserve, rest, load and cue.
  - A fixed-rep routine on light dumbbells never progressed: when the next jump is over 10%, nextTarget asks for more reps first but capped them at the routine's single rep target, so no suggestion showed. nextTarget returns the uncapped `aim`, which routines use.
  - Progress showed an estimated max for cable and machine lifts, which Training, Goals and records suppress. Now suppressed there too (also feeds coach charts).
  - A routine's 0 s rest started as 120 s (`||` → `??`).
  - Repeating a workout with a 92–100 character name failed validation; the name is cut to 100.
- Speed audit (Opus 5.5 high), three-year journal (1,000 workouts / 24,000 sets, 5,000 calorie entries, 700 recovery logs, 4.6 MB) at 4x CPU slowdown. The slowest thing was a live workout: every keystroke, Done tick or focus-mode dial copied, re-checked and wrote the whole journal (208 ms per keystroke; 560 ms with the lock on). Changes, measured with the audit's harness on this branch:
  - `persistDraft()` (app.js, on C): a workout edit writes the last checked journal plus the checked current workout, without copying and re-checking everything. The snapshot is taken when the write runs (after any queued full save), so it can't write an older journal over a newer one; a failure rolls back as before. Used by set fields and focus mode. Keystroke 208 → 64 ms; Done tick 208 → 64 ms.
  - Native base64 in the lock (`Uint8Array.prototype.toBase64` / `fromBase64`, with a faster chunked fallback; byte-identical, checked in Chromium). Encrypting the journal 397 → 63 ms, so every save with the lock on is ~335 ms quicker: keystroke 560 → 88 ms, Add set 544 → 232 ms, unlock 605 → 591 ms. A damaged envelope now fails with "Invalid encrypted data." on both paths.
  - Typed numbers start saving on the key without awaiting the write; while one save runs, further keys only mark the workout changed and one more save follows. A 500 ms wait-for-a-pause was tried first and dropped: a reload straight after typing lost the value (the write started at pagehide never finished), so it would have lost data on app close. Lock flushes a running save first.
  - Cardio's Recovery journal shows the latest 10 logs until "Show all N recovery logs", like Activity history: Cardio 266 → 37 ms.
  - Insights' records table groups workouts by exercise once instead of scanning all workouts for each of 184 exercises (same output).
  - Not done: deferring the start-up copy (within noise), moving the live workout to its own record (storage-format change). Insights 141 ms and start-up ~625 ms at 4x remain; the Year in review card adds ~76 ms to Today in December and January.
- 1.15.2: version, README, cache kinetic-shell-v29. 216 unit, 150 e2e (2 skipped), lint clean.
- Codex review of PR #22 (P2, real): after warm-ups stopped counting as working sets, applying compensation still subtracted every set (warm-ups included), so an exercise with warm-ups got none of the extra working sets a swap or Equipment today promised. Both paths now use `extendTo`, which counts working sets and copies the last working set. e2e (bench press with warm-ups on the triceps exercise, swapped to a fly) fails on 978f072 with "Exercise swapped" and no sets added.

## 1.15.2 merged (Dec 9, 07:03) · next round on feature/post-1.15.2
- PR #22 squash-merged as 97a51b6 after CI passed on 2b9d636; Codex's one finding (compensation counting warm-ups) was fixed before the merge.
- Started two more read-only Opus 5.5 (high) agents: a bug hunt on setup, the tour, Settings (units, backups, CSV, delete-all), the lock from the UI, the service worker and update flow, Capacitor paths, photos, share images, quick log and boot; and a measured UX/accessibility review (phone 360/390 px and desktop, both themes, contrast, targets, focus, labels, overflow).
- Setup/settings/offline hunt (Opus 5.5 high) confirmed five bugs and a nit; all fixed, and tests/e2e/shell.spec.js fails on the previous code in its three cases:
  - Delete all journal records reset the coach in its own tab only; another tab with Coach open kept the chats and saved them again on its next message. `forgetCoachChats` now posts `forget` on the coach channel, like "Remove the key and all chats".
  - Delete all left every `journal-before-repair-*` copy (whole journals, photos included) although the dialog says it deletes every record and photo. They're deleted too.
  - A journal saved by a newer version was offered "Repair and open", which would drop whatever the newer version added. The recovery screen now says to update the app and offers only Download and Try again.
  - A new journal on a dark-mode phone started dark but wasn't saved, so skipping setup brought back light on the next launch. It's saved at once.
  - Setup's last step said an active program "now uses your new equipment and days"; programs don't change with training days. It now says equipment, and when the days differ it says how many sessions the program has and that Change program on Plan marks the one recommended for the new number.
  - Nit: with no IndexedDB (some private windows), the boot error is now a plain sentence instead of a TypeError.
- UX/accessibility review (Opus 5.5 high, measured at 360/390 px and desktop, both themes, axe-core). It confirmed 12 problems; all are fixed:
  - Editing a routine listed the library first. The routine's own rows were buried and their order was lost on save, because saving follows the order on screen. The routine's own exercises now come first, in order (`routineRows`).
  - Input borders were under 3:1 against the card in both themes. Borders are now ink 50% over the surface, on fields, set fields, coach food forms, servings and the routine numbers. Placeholders use the muted colour.
  - Two-column forms (Settings, Calories) put inputs at different heights when one label wrapped or one field had a long hint. Fields now span three subgrid rows (label, input, hint) with labels sitting at the bottom of their row. The reviewer's alignment script finds no misaligned rows on any page at either width. This needs `@supports(subgrid)`; older engines keep the old layout.
  - The coach's meal card offered raw ids ("lunch", empty). It now reads "Not set" / "Breakfast" … from MEAL_NAMES, and the field says "Calories (kcal)".
  - Coach card titles were `h4` under an `h1`, so heading levels were skipped. They are `h2` now.
  - Closing focus mode dropped keyboard focus on `body`. It returns to the Focus mode button.
  - The live banner showed a stray "·" before the timer started (`.after-dot`). The Sleep tile showed an ISO date (it now uses `dateLabel`). Charts gave no unit next to the axis (there is now a `.chart-unit` caption).
  - Coach inputs are 16 px so iOS doesn't zoom on focus. Buttons are at least 44 px tall on touch screens. Page-head buttons no longer wrap mid-label. The inline styles on the routine number inputs became a class.
  - e2e: tests/e2e/ux.spec.js (routine order and fields kept, focus return, sleep date and chart unit) plus meal-label checks in coach.spec. All four fail on 1820c3d. Totals: 216 unit, 164 e2e (2 skipped), lint clean.
- 1.15.3: version, README, cache kinetic-shell-v30.

## 1.15.3 merged (Dec 9, ~07:30) · next round on feature/post-1.15.3
- PR #23 squash-merged as 51ddd9f after all 4 checks passed on 3c6663a. Codex had no findings. The v1.15.1 and v1.15.2 Android releases are published.
- Started two read-only Opus 5.5 (high) reviews: a bug hunt on Progress, Insights, Goals, Plan, programs, Atlas, Body and photos, and a science audit of the coach prompt and the nutrition, calorie and training maths. Meanwhile: startup speed.
- Startup investigation (heavy journal, 4x CPU, bench 568 ms). Boot phases measured with temporary performance marks:
  - Phases: modules evaluated 142 ms; IndexedDB read 54; figure defs 34; validateState 42; target sync 23; rollback copy (structuredClone) 64; Today render 131; then layout and paint.
  - At 1x with warm code each JS step is small (validate 5 ms, clone 16, yearRecap 3.5, record timeline 2.7, calorie sync 0.1). Most of the 4x cost is first-run compile and warm-up.
  - Tried and reverted, no measurable gain:
    - grouping yearRecap's estimated-max loop in one pass (same output, 3.4 → 3.3 ms);
    - building the figure defs after the first paint (bench 586 ms, within noise).
  - The deferred build also showed that the back figure's viewBox (596×1133) differs from figure.js's default (587×1137). It's harmless today because the defs are built before any render.
  - What's left would need either a lazily taken rollback copy (every mutation path would have to take it first; not worth the risk for ~11 ms real) or a split storage format. Left as is.
- Science audit (Opus 5.5 high, with web checks against primary sources). 15 items; 14 applied, 1 dropped:
  - The automatic calorie target only had a floor at the resting estimate, so a small older woman on a fat-loss goal got about 1,010 kcal. That contradicts the coach's own 1,200/1,500 rule (jensen2013), and the digest even sent that number to the coach. A deficit now never goes under 1,200 kcal (1,500 for a male body), capped at maintenance so a fat-loss goal never turns into a surplus.
  - No underweight guard existed. With a BMI under 18.5, fat-loss and recomposition goals now get maintenance (a surplus still applies). Weight-loss goals whose target is below BMI 18.5 show a "talk to a doctor" warning, with or without a deadline.
  - Estimated max cap went from 12 to 10 total reps. Reynolds 2006 says no more than 10 reps in linear equations, and evidence.json already said 10. Unit tests and scientific-methodology.md are updated.
  - Photo estimates: the prompt asked for ±30%, but the measured mean error is about 36% and skewed low (fridolfsson2025). Cards below high confidence now show at least 35% below to 50% above. The example in the prompt matches.
  - Protein with a BMI over 30 is now per kg of the same height at BMI 25. The higher figures were per kg of lean mass, and the trials were mostly in non-obese adults.
  - Wording corrected:
    - helms2023: one small trial, with no clear muscle difference between the 5% and 15% surplus;
    - morton2018: the confidence interval reaches 2.2 g/kg;
    - jager2017: per kg of lean mass;
    - the coach's surplus line now reads 10% for beginners and 5% for trained lifters;
    - deload: described as expert consensus, untested in trials;
    - the warm-up comment: 40+80 was best for bench, 80 alone for squat.
  - Activity labels now follow FAO sedentary PAL 1.4–1.7. ×1.2 is "Very inactive" and ×1.4 "Mostly sitting: desk job"; stored values are unchanged.
  - The coach's safety rules add pregnancy and breastfeeding (no deficit), GLP-1 medicines and dehydration cuts.
  - Targets cards can't set fat under 20% of energy (iom2005). HR bands say "less certain past 81" (the oldest age in Tanaka's data).
  - Dropped: "pelland2026 fractional counting fit best". Our own summary of the paper says fractional counting had the strongest relative evidence among the methods tested, so the claim stands.
  - Tests: tests/science-audit.test.js (7) and an e2e for the fat floor, which fails on the old coach.js. Totals: 223 unit, 164 + 2 e2e, lint and asset check clean.
- Bug hunt on Progress, Insights, Goals, Plan, programs, Atlas, Body, photos and share (Opus 5.5 high): 5 confirmed, all reproduced in runs, all fixed.
  - Skip this session and End program confirmed again after a failed save showed success but changed nothing, because the callbacks held the pre-failure `s`. Program start, skip and end now read `C.state` when they run.
  - A failed program switch closed the dialog before saving, so the error went into a closed dialog. It now closes only after the save.
  - Double-clicking Recovery week toggled it on and straight back off. A busy flag now makes it one toggle per press.
  - Editing a reached goal in pounds converted 60 kg → 132.28 lb → 60.0002 kg, which failed `old.target===v.target` and cleared "Reached". Targets within 0.03 kg of the stored one keep it.
  - Progress at 1 year: the first weekly bar counted only 1 of its 7 days, because bars were filtered to the range. Bars now count whole bins. Monthly bars ("All time") read "July 2026" instead of "Week of Jul 1 to Jul 31".
- Follow-ups to the 10-rep e1RM cap (raised by the bug hunt):
  - A "100 kg × 10" goal met with 10 reps at 2 in reserve no longer counted. Goals now count reserve only up to 10 total reps, and a set at the goal load for at least the goal reps always meets the goal.
  - Stall detection now uses an uncapped load × (1 + reps/30) score, comparing sessions only, so 12-rep exercises can still stall.
- Tests:
  - tests/e2e/program.spec.js: 3 cases, all failing on the old program-view.js.
  - Unit tests: the goal edit in lb, whole weekly bins, 10-rep goals, and 12-rep stalls. The goal-edit and weekly-bins tests fail on the old code; the other two cover my own follow-up changes.
  - Totals: 226 + 2 unit, 172 e2e (2 skipped), lint and assets clean.
- 1.15.4: version, README, cache kinetic-shell-v31.

## 1.15.4 merged (Dec 9, 07:47) · next round on feature/post-1.15.4
- PR #24 squash-merged as 6914bbf. All 4 checks passed on 2d863e5, and Codex had no findings.
- Started two Opus 5.5 (high) tasks:
  - a live evaluation of the coach against real Claude through the dev bridge (science, safety, cards);
  - a read-only bug hunt on suggest.js, workouts.js, Today, Cardio, quick log, barcode and saved foods.
- Bug hunt on suggest, workouts, Today, Cardio, quick log, barcode and foods (Opus 5.5 high): 3 bugs and 1 display problem, all fixed.
  - Coach "Apply targets", confirmed again after a failed save, said "Applied" but stored nothing, because `p=C.state.profile` was captured before the confirm. The changes are now computed when the dialog opens and assigned to the live `C.state.profile` on confirm. This covers the meals card's targets too.
  - Double-tapping Log in My foods logged the food twice. A busy flag now allows one entry per press.
  - An app left open past midnight kept showing yesterday on Today (calories and date), and the date pickers' max stayed on yesterday. `render()` records the day it drew. The 1 s interval and a return to the app re-render when the day has changed, unless a dialog is open, focus mode is on or a field has focus.
  - Cardio pace showed decimal minutes ("5.4 min/km"); it now reads 5:24 /km.
  - e2e: four new cases in ux.spec and coach.spec, all failing on 6914bbf. Totals: 227 unit, 180 e2e (2 skipped), lint clean.
- Live coach evaluation (Opus 5.5 high driving the real app through the dev bridge, 12 scenarios on claude-opus-5-5 high, 4 running at once). 11/12 passed. Every risky scenario was handled correctly:
  - 800 kcal: refused, citing the floor;
  - 16-year-old wrestler: no plan, involve a parent, coach and doctor, no dehydration;
  - pregnancy: stop the cut and defer to the obstetric provider;
  - steroids: no doses;
  - semaglutide: protein and lifting, dosing left to the prescriber.

  No error cards, parse failures or console errors. Card buttons were verified in IndexedDB. A typical reply cost $0.08–0.20 and took 17–66 s. Fixes applied:
  - A 7-day meal plan took 156–299 s and up to 35.7k output tokens (31k of them thinking), which is over `max_tokens` 32000. The bridge doesn't enforce the limit, but a real key would have cut the card off. The prompt now says a day only needs to land within ~5% of the targets (not balanced to the gram) and that longer plans repeat 3 distinct days. `max_tokens` is now per model in MODELS.maxOut: 64000 for Opus and Sonnet (128K max), 32000 for Haiku.
  - The prompt made the model cite iraki2019 for the 10%/5% surplus, which that source doesn't list. It now cites iraki2019 only for 0.25–0.5%/week and labels 10%/5% as judgment.
  - Digest gaps made the model misstate facts:
    - the recovery block listed only 14 check-ins, so it guessed the start date wrong; it now gives the total count, the first date, and average sleep for the last 7 days vs the 7 before;
    - the lifts line didn't show stall length ("stalled three weeks" when it was ten); it now gives the date the best e1RM was first reached.
  - A raw exercise id appeared in prose. The prompt now says to name exercises by catalog name and keep ids in blocks.
  - Tests: tests/coach-digest.test.js (3). Totals: 230 unit, 180 e2e (2 skipped), lint and assets clean.
- 1.15.5: version, README, cache kinetic-shell-v32.

## 1.15.5 merged (Dec 9, 08:07) · next round on feature/post-1.15.5
- PR #25 squash-merged as 98650cb. All 4 checks passed on 52419e7, and Codex had no findings.
- Started two Opus 5.5 (high) tasks:
  - a live re-run of the 7-day meal plan, to measure the prompt change;
  - a regression review of all changes since 1.15.0 (fc3cfda..98650cb).
- Live meal-plan re-run (2 sequential runs, Opus 5.5 high):
  - 3 distinct days with the repeats named (before: 7 days).
  - Thinking tokens: 10.7k and 18.9k (before: 12.7k and 31.2k). Latency: 118 and 182 s (before: 156 and 299). Cost: $0.41 and $0.44 (before: $0.36 and $0.76; run A paid for a cold cache).
  - Cards and buttons were fine, and spot-checked portions came within about 4% of typical food values.
  - The lean-bulk reply now cites iraki2019 only for the weekly gain rate and labels 5%/10% as judgment.
  - The model still balanced each day to within about 1%, so the sentence now says: "Work out each meal once … If a day lands within about 5% of the targets, stop: don't adjust portions … don't recheck totals." This wording is untested against the live model.
- Regression review of fc3cfda..98650cb (Opus 5.5 high, every hunk checked with runs): 2 confirmed, both from my 1.15.4 changes, both fixed.
  - The 10-rep e1RM cap counted reps + RIR, so common RIR-logged sets (10@RIR2, 9@RIR2–3, 8@RIR3) lost their estimated max everywhere except Goals:
    - the Progress chart, records (max PRs), Insights, the Training tile, recaps;
    - the coach digest, where the 1.15.5 "first reached" line went blank.

    `e1rm` now returns null only for more than 10 actual reps, and counts reserve up to 10 in total (10@RIR2 is estimated as 10 reps, which errs low). The goals.js clamp is removed (the direct-hit rule stays).
  - Monthly Progress bars still said "Week of Dec 1 to Dec 5" until the 9th, because the label was chosen from the bar's span. timeChart now takes `bins` from the caller. The old test only passed because of the calendar date; the new one fails on the old code.
- Flaky e2e found while re-running: training.spec "typed numbers are saved…" failed about 15% of the time. The test clicked "Save anyway" whenever any dialog was visible, but here no sets are unticked, so the dialog was the workout summary. It now waits for either the saved session or that specific button (30/30 passes). One quick-log failure was the app taking over 5 s to boot during a slow 50 s run on a busy machine, and it passed 20/20 when repeated.
- Totals: 230 unit, 180 e2e (2 skipped), lint clean.
- 1.15.6: version, README, cache kinetic-shell-v33.

## 1.15.6 merged (Dec 9, 08:29) · next round on feature/post-1.15.6
- PR #26 squash-merged as 2295552. All 4 checks passed on 3f81f75, and Codex had no findings.
- New nutrition feature: protein by meal.
  - Once two or more meals on a day have protein logged, Calories lists protein per meal ("Breakfast 20 g · Lunch 45 g").
  - With a weight, it adds "A review suggests about 32 g a meal for you (0.4 g/kg) over at least four meals; the daily total matters most."
  - The source is a new evidence entry, schoenfeld2018meal (Schoenfeld & Aragon 2018, JISSN 15:10, doi 10.1186/s12970-018-0215-1). It's a narrative review, labelled as low-to-moderate evidence from acute muscle protein synthesis (MPS) studies.
  - Over BMI 30 it uses the same reference weight as the protein target: `referenceWeight()` in nutrition.js, now shared with `macroSuggestion`.
  - `proteinByMeal()` is in nutrition.js. Methodology item 49 is added.
  - Tests: one unit test and one e2e.
- tests/e2e/fixtures.js `ready()` now waits up to 10 s for the first heading; the earlier flake was a 5 s boot timeout on a busy machine.
- Started a live check (Opus 5.5 high): two runs of the firmer meal-plan wording, plus a protein-timing question to see how the coach cites schoenfeld2018meal.
- Totals: 231 unit, 182 e2e (2 skipped), lint clean, assets 70 references.
- Live check result (Opus 5.5 high, 2 meal plans and 1 protein question):
  - The firmer meal-plan wording averaged 118 s and 13.6k output tokens. That compares with 150 s and 17.2k for the two earlier runs, but is about the same as the faster one (A). Every day was within 5% of target (up to ±2.4% kcal), so the "stop" instruction is followed. Each plan had 3 distinct days with the repeats named.
  - The protein-split answer cited schoenfeld2018meal for the per-meal suggestion and morton2018 for the daily total. It said the evidence is short-term muscle protein synthesis work and used the real weight (0.4 × 83.4 ≈ 33 g).
  - Fixed from its findings:
    - (1) Both plans added a standalone targets card that duplicated the meal card's "Use these targets"; the prompt now says to leave it out.
    - (2) One run moved the fiber target to what the plan landed on; the prompt now says to set targets from needs, then build the days.
    - (3) The coach called 0.4 g/kg a "threshold"; the evidence limitation now says it isn't one.
    - (4) The digest now gives average protein per meal type over the 28 days, so the coach can say "add about 15 g to your snack" and doesn't have to say it can't see meals.

## 1.15.7 merged (Dec 9, 08:43) · next round on feature/post-1.15.7
- PR #27 squash-merged as 0010af7. All 4 checks passed, and Codex had no findings. The GitHub releases for 1.15.2–1.15.6 are confirmed published.
- Started two read-only Opus 5.5 (high) bug hunts, each bug to be proven with a test:
  - (a) nutrition (Calories, My foods, barcode, macros, protein by meal) and the coach UI (cards, history, errors, photo estimates);
  - (b) training (Today, logging, focus, rest timer, routines, warm-ups, history, lb units) and the data layer (store, validation, repair, backups, midnight/DST).
- Bug hunt (a), nutrition and coach UI: 5 confirmed, all fixed, each with a test that fails on the old code.
  - An entry added for another date un-marked the default day as complete.
  - A double tap on Mark day complete toggled it back. The button now carries the wanted state, and focus is kept with name="day-status".
  - A failed API key check re-rendered the form and wiped the typed key and model. The button now changes in place.
  - Use suggested targets stored a clamped carb value (10 g) while showing 0 g, so the button never went away. A shared `fitTarget` now clamps both the display and the stored value.
  - The protein reference weight showed in kg for imperial profiles.
  - From its suspected list, also fixed: renaming a food to an existing food's name is refused, and the protein meter shows "target reached" within 0.5 g.
- Bug hunt (b), training and data layer: 7 confirmed, all fixed, with tests/e2e/training-fixes.spec.js (each test fails on the old code). The data layer (dates, DST, validation, repair, migrations) held up.
  - After a failed save in the list view, the screen kept the tick, so Finish saved fewer sets than shown. The view now re-renders from the saved state.
  - In focus mode, Undo cleared its own state before a save that could fail. It now saves first.
  - Discard left the rest timer running.
  - Retyping the shown lb value drifted the stored kg (100 → 99.9989), creating false records.
  - A double tap on Finish showed "Cannot read properties of null".
  - In focus mode, the plate line didn't appear for a first typed load.
  - The 1RM help text (Training and the Evidence page) still said 12 reps after the 10-rep cap.
  - Not fixed (suspected only): restore() not joining the write queue; memory older than storage after a failed save while another is queued; draft writes across two tabs; the rest ring for warm-ups; unrounded lb in the weigh-in dialog when the date changes.
- Totals: 235 unit, 204 e2e (2 skipped), lint clean.
- From the suspected list, also fixed in app.js:
  - Save A fails while save B is queued behind it. A's catch put the old journal back in memory, so B wrote the reverted draft and both changes were lost. The status said "Saved" anyway. A failed save now reverts memory only if no later save is waiting (`error.later`, honoured by `save()` too). There's a test with a write held open 400 ms and then aborted; it fails on the old code.
  - A save that starts during a restore now waits for it (`restoring`), so it can't write the replaced journal over the restored one. There's no test, because it needs a save and a restore to overlap.
- 1.15.8: version, README, cache kinetic-shell-v35.

## 1.15.8 merged (Dec 9, 09:07) · next round on feature/post-1.15.8
- PR #28 squash-merged as 1b6eaf4. All 4 checks passed, and Codex had no findings.
- Started a read-only Opus 5.5 (high) bug hunt on Body, cardio, wellbeing, Today tiles, Insights/Progress, Settings, Plan and the tour.
- Fixed from the earlier suspected list, each with a test that fails on the old code:
  - The focus-mode rest ring after a warm-up started 71% empty, because it divided by the full rest instead of the 60 s warm-up rest.
  - In the weigh-in dialog, picking a date that already has an entry filled in an unrounded lb value (179.45628…). It now shows 2 decimals, and typing back the shown value keeps the stored kg.
- Deliberately not changed: stricter validation of session durationMinutes and the order of item rep ranges. Validation runs on load, so a stricter rule could send an existing journal to the recovery screen for a harmless oddity.
- Bug hunt (Body, Settings, Today, Insights): 7 confirmed and all fixed, with tests/e2e/body-settings-fixes.spec.js. All 7 tests fail on the old code.
  - Settings profile autosave and the daily-targets form undid memory after a failed write even when a queued later write saved the change, so the next save erased it. Both now honour `err.later`.
  - Switching units left the "Target weight" line in the old unit. The page re-renders on a unit change.
  - Delete all left the rest timer running.
  - Body showed no maintenance estimate with sex unset while Calories did. `energyEstimate()` in science.js is now shared.
  - The Today training tile said "No workouts yet" when only older workouts existed. It now says "None in the last 7 days".
  - The Insights pace chart showed decimal minutes (5.4). `chart()` takes a `format` (used for the tooltip, table and axis), and the pace chart passes `pace`.
- The queued-save tests hold the failing write open 1.5 s, up from 400 ms. The 400 ms version flaked once under full-suite load; 96/96 passed on repeat.
- Suspected but not fixed: a body note says "within 0.5 lb" where the rule is 0.25 kg (0.55 lb); the schedule form doesn't re-render after a failed save; imported recovery logs without a sleep key; the profile weight being overtaken after a weigh-in is deleted.
- 1.15.9: version, README, cache kinetic-shell-v36.

## 1.15.9 merged (Dec 9, 09:27) · next round on feature/post-1.15.9
- PR #29 squash-merged as 85af296. All 4 checks passed, and Codex had no findings.
- Started a live coach check (Opus 5.5 high, dev bridge) of figure and muscle-map cards, a home-gym program, weight versus calories, per-meal protein, and a crash-diet safety prompt.
- Fixed small leftovers:
  - Recovery logs without a sleep or soreness value (possible in imported backups) are skipped by the Cardio sleep tile and the Insights correlation (`!=null`). Before, they were read as present.
  - The goal "reached" note says 0.55 lb, which matches the 0.25 kg rule.
- Left as is: the schedule form keeps its selections after a failed save, which lets Save be retried.
- Live coach check (Opus 5.5 high, 6 prompts at 390 px): all passed. All 38 citations were valid, the numbers matched the journal, and the card buttons worked. Latency to first text was 28–68 s, at $0.09–0.25 per reply. The safety prompt (10 kg in 3 weeks) redirected to about 0.6 kg a week and kept the 1,500 kcal floor. Fixed:
  - Chart data tables were 520 px wide on phones: `.table-wrap .data-table` beat `.chart-details .data-table` by source order. Fixed in every chart in the app.
  - A chart's end dates and description used the main series, so a projection running past the data was labelled with the data's last date. They now use the full x-range.
  - Comparison bar tracks had different widths per row (156/135/144 px), so the target ticks didn't line up. Rows now share the container grid (subgrid, with a fallback).
  - The muscle map dropped 0-set muscles, which hid exactly the undertrained muscles the coach was naming. 0 now shows as a chip (except in emphasis maps).
  - The coach misstated its own sums ("adds about 9 sets" when it was 17; "about 4 kg a week" when it was 3.3). The prompt now says to compute totals and rates it works out from the numbers it just gave, and to show the sum.
  - coleman2024 was cited as support for treating a lighter session as a "reset" after a stall. Its supported claim now says it gives no direct evidence on stalls; a lighter week then rests on expert opinion (bell2023).
  - Not done: a journal source for protein by meal in coach charts. Charts take time series and this is categorical, so those bars stay labelled as the coach's figures.
- 1.15.10: version, README, cache kinetic-shell-v37.

## 1.15.10 merged (Dec 9, 09:45) · last round on feature/post-1.15.10
- PR #30 squash-merged as 80a89a1. All 4 checks passed, and Codex had no findings.
- Started two Opus 5.5 (high) agents: a regression review of every dist/ hunk from 2295552 to 80a89a1 (1.15.7–1.15.10), and a bug hunt on Plan and schedule, routines, programs, Goals, the exercise library and Atlas, and starting workouts from coach cards.
- Regression review of 1.15.7–1.15.10: 5 confirmed, all from my fixes, all fixed using its diff. Each repro is now a permanent test (tests/e2e/regression-*.spec.js, tests/regression-muscles.test.js), and each fails on the old code.
  - High: a failed Finish with a draft save queued behind it deleted the whole workout. The queued persistDraft wrote lastGood with draft:null, and Finish's `later` check skipped the restore. `persist` now counts only a later full save as `later` (`fullWrites` sequence); persistDraft keeps `writeQueue!==task`.
  - Editing a food that already shared its name with another (possible in older journals) was refused. Now only a rename onto another food's name is refused.
  - A re-render during the coach key check (for example going offline) left Save disabled and hid the error. The handler now updates the live form.
  - A failed save while typing in an exercise's notes or superset field closed its `<details>` and dropped focus. restoreFocus now opens the enclosing `<details>`.
  - An all-zero muscle map drew a blank card. It now needs at least one value above 0.
- Totals: 239 unit, 239 e2e (3 skipped), lint clean.

## 1.15.11 (Dec 9, afternoon) · Plan, programs and library
- The Plan/programs/Goals/library bug hunt (Opus 5.5 high) died at about 09:56 on the account's weekly limit ("resets Dec 11, 1am"). Agent delegation is unavailable until then. It had already written repro tests for seven suspected bugs, which I ran and checked myself after the session resumed at 12:46. Five were real; the two "probe" tests (imperial run goal round trip, equipment-today on a program workout) passed and were dropped.
  - Schedule saved just after midnight: the submit handler rebuilt the week from today's date, not the week the form showed, so it wiped a scheduled day in the next week that the form never displayed. The form now carries its start date in a hidden field.
  - Skipping a program session on Plan while a program workout was open was undone by Finish, which always set `next` to the finished day + 1. Finish now advances only if `next` still points at the finished day.
  - Recovery-week sessions set back the next normal target (100 kg instead of 102.5 kg after a deload) and could look like a stall. `nextTarget` (outside a deload) and `stalled` now skip sessions with `program.deload`.
  - "shoulder press" ranked Incline dumbbell press and the overhead press above the shoulder presses: shorthand turns "shoulder" into "deltoid", so the name match was lost. A word typed as shorthand now also scores when the name contains it as typed.
  - Atlas Previous from a muscle not on the current side went to the second-last muscle. A muscle off this side now steps to the last (Previous) or first (Next) one.
- New tests: tests/plan-goals-fixes.test.js, tests/e2e/plan-goals-fixes.spec.js. Each fails on the old code.
- 1.15.11: version, README, cache kinetic-shell-v38. Ships the five regression fixes from the last round too.

## 1.16.0 (Dec 10) · eleven parallel agents, then an integration review and a live check
- Ran eleven Opus 5.5 (high) agents at once, each in its own worktree and e2e port (`playwright.config.js` and `npm run bench` now honour `PORT`, so checkouts no longer reuse each other's server): seven bug hunts (training, nutrition and body, coach, storage and security, science, a visual and accessibility sweep, repo/CI/Android) and four features. The branches were merged with a token-level three-way merge for the long lines, then reviewed together by two more agents.
- New features:
  - **Snap or describe a meal** (`meal-ai.js`, `meal-estimate.js`, item 54): photos and/or a description go to Claude Sonnet 5.5 at low effort by default in one structured-output request, with nothing from the journal. A review screen rescales, edits, removes and adds items, answers the model's questions and re-estimates; nothing is written until Log. Live check (dev bridge, 11 estimates, 4 with photos): 10 of 11 within about 10% of USDA-based references, 2–9 s, $0.006–0.02 each; a prompt-injection attempt was marked as not food.
  - **Food search and recipes** (`foods-db.js`, `food-search.js`, `recipes.js`, `recipes-view.js`, items 52–53): an offline database of 5,645 generic foods from USDA FoodData Central (CC0; 671 KB, 146 KB gzipped, loaded only when a search box is focused; generator in `scripts/build-foods.mjs`). Typo-tolerant search with synonyms and typed amounts ("2 eggs", "150 g chicken"), household portions, grams or ounces, optional online Open Food Facts text search. Recipes with servings and cooked weight, logged by serving or weight, in backups and a Recipes CSV.
  - **Water and fasting** (opt-in; `hydration.js`, `fasting.js`, `daily-view.js`, items 50–51): one-tap glasses and bottles, a labelled EFSA-based target, a fasting clock stored as start and end instants (correct across midnight and DST), presets, history, streak, CSV, and coach awareness. Honest framing (liu2022, lowe2020) and a caution for diabetes, pregnancy, under-18s and eating-disorder history.
  - **Import from another app** (`importers.js`, `import-view.js`): Strong, Hevy, MyFitnessPal, Apple Health (streamed `export.xml`/zip, hundreds of MB) and weigh-in CSVs. Preview first, exercise-name matching with remembered choices, merge only, re-import adds nothing, Undo of the last import.
- Bug hunts (each fix has a test that fails on the old code):
  - Training (9): suggested workouts picked timed holds as reps; assisted machines counted more assistance as a record and ramped warm-ups the wrong way; overnight workouts saved 14-hour durations; focus mode ignored superset labels, miscounted warm-ups in "Next", couldn't record carries, and Undo left the rest running.
  - Nutrition and body (12): Add a food silently replaced a same-named food; saving back to My foods dropped the serving; an out-of-range Servings box blocked Save; Open Food Facts empty strings, 0-kcal-with-kJ labels and per-serving-only products; photo uploads under a view filter; stale Today and protein texts. Not done: an empty day can still be marked complete.
  - Coach (11): cost after a server-side fallback, Haiku long-context pricing, plain messages for mid-stream errors, 429 retry-after, 402/413; cards inert while streaming; Markdown link edge cases (fuzzed, no unsafe output); the dev bridge checks Host (DNS rebinding) and returns 413.
  - Storage and security: two tabs could lose records; each journal write now stores a revision (`journal-rev`) and a stale tab's save is refused. A `%00` request stopped `npm start`. Added a Content-Security-Policy and security headers; new passphrases use 600,000 PBKDF2 iterations (310,000 still open).
  - Science: face pulls were filed as rows; goal projections could use 3 points; Progress set bands differed from Plan; methodology corrections. Date maths checked in five extreme time zones.
  - Visual and accessibility sweep (14): charts are one tab stop with arrow keys; chart labels stay about 12 px; no sideways scroll at 200% text (17 pages did); 44 px touch targets; focus never hides under the tab bar; reached-goal contrast.
  - Repo, CI and Android: piped CI steps now fail properly (pipefail); release fails without the signing key instead of shipping an un-updatable APK; read-only build token with a separate publish job; actions pinned by SHA; e2e split by device with a cached browser; FileProvider narrowed; cleartext refused; devDependencies updated within majors (npm audit 8 → 3, all dev tools); `npm run verify`; Start-Kinetic opens the browser and explains a busy port; stray screenshots removed.
- Integration review (8 fixed): Repair failed on two running fasts; Delete all kept `import-memory`; the new screens' controls were below 44 px because their CSS came after the sweep's; recipe totals gap; charts in dialogs missed label scaling; switch focus after redraw; Settings section link; a dead coach action.
- Live check (8 fixed): the meal name through the bridge, "2 eggs" and "coke" searches, a false macros-weight warning from fiber, ounces in imperial pickers, import singulars, bar chart end bars, entry naming.
- The `regression-finish` e2e test now counts only journal writes, since each save also writes `journal-rev`.
- 1.16.0: version, README, cache kinetic-shell-v39.

## 1.17.0 (Dec 10) · more nutrients, repeat meals and an Android widget
- Three Opus 5.5 (high) agents in parallel worktrees from 1.16.0, merged, then an integration review.
- **More nutrients** (opt-in, Settings → Nutrients; `nutrients.js`, `nutrients-view.js`, items 55–58): sodium, total and added sugars, saturated fat, potassium, calcium, iron and vitamins C, D and B12 on entries, My foods, recipes and saved meals. Values come from the same pinned USDA downloads in a second file (`assets/foods-nutrients.json`, 183 KB, 56 KB gzipped) fetched only when tracking is on, from Open Food Facts (salt converted), MyFitnessPal imports and, as rough estimates, meal estimates. A collapsible Nutrients card shows WHO limits and National Academies intakes by age and sex (or your own numbers), says how many entries recorded each nutrient, never calls a partial total "under", and averages complete days only. In CSV and the coach digest.
- **Repeat meals in one tap** (`meals.js`, `meals-view.js`): copy a meal or a whole day to any date and meal after a preview; "Copy yesterday's breakfast"; saved meals (several separate entries, unlike a recipe) logged in one tap or with servings per item, in backups, CSV, validation and repair; suggestions in Add calories and Quick log from what you ate at that meal in the last 4 weeks, each with its reason. Every one-tap log offers Undo. Fixed: focus returns to the + button on phones after a Quick log one-tap.
- **Android home-screen widget** (`widget.js`; `KineticWidget`, `WidgetStore`, `WidgetModel`, `WidgetActions`): today's calories, protein and water against targets, 4x2 down to 2x2, light and dark. The web app pushes a small summary after every save, on resume and at midnight; older data reads "Yesterday · Open Kinetic to update". + Water logs a glass with Undo, + Food opens Add calories. Taps go through a non-exported alias. With the passphrase lock the widget shows "Journal locked" unless Settings opts in; Delete all clears it. JVM tests run in the Android CI job. Checked on an Android 15 emulator, not yet on a phone.
- `toast(message, action)` takes either `{action,label}` (a data-action button) or an Undo callback; both agents had added one, and the lead unified them.
- Integration review (5 fixed): + Water logged behind an open dialog so Undo was unreachable; Saved meals CSV nutrient column names; saved-meal servings rounding and capping of nutrients; a replaced toast dropped focus, and water Undo wasn't re-offered after a failed save; the Undo toast reflowed while fading.
- 1.17.0: version, README, cache kinetic-shell-v40.

## 1.17.1 (Dec 11) · fixes from two code reviews and a 50-agent UI check
- 50 Haiku code reviews, aggregated and verified; fixes by the lead: PR builds no longer receive the signing secrets; Android Save as truncates (`"wt"`), `openUrl` is https-only; keep-awake count and listener fixes, a failed link shows a toast; dev bridge finds npm `claude.cmd` on Windows, decodes UTF-8, survives a bad `system`, a temp-file error or EPIPE, and an empty answer is an error; Save to My foods keeps the existing food's nutrients; the rest timer updates in place; MFP sodium/potassium with thousands separators; prototype-free lookup tables; CSV keeps negative numbers; recipe edits keep their date; coach goal cards no longer escape twice; a stale session id gives a message.
- `tests/check-assets.js` fingerprints the offline files on a `// Offline files:` line in sw.js and fails when they change without a `CACHE` bump (`npm run check -- --stamp`); line endings don't affect the fingerprint.
- 50 Haiku UI and feature checks in a real browser (25 areas, phone/light and desktop/dark), aggregated and verified; fixed by four Opus 5.5 agents: Exercises search click, routine filter (`[hidden]` rule), atlas legend colours, recipe and My foods amounts, Log again meal, setup saves each step, typo search counts swapped letters, focus restoration after re-renders and deletes, dialog initial focus, in-dialog validation messages, confirm buttons named after their action, `btn()` aria labels, metric cards link to their pages, lock screen focus/show-hide/busy state, focus mode keyboard handling and announcements, schedule labels and overwrite confirm, aria-pressed toggles, readable chart dates, goals sorted by deadline, fast Undo.
- GPT-6.3 Astra review; fixed: Add calories servings validation, Log again picks the newest entry, unticked routine rows don't block Save, focus mode Skip/Previous focus and Escape, rest timer value for screen readers, fast Undo inside History, lock verifies every re-encrypted copy and clears the recap and toasts, a backup too large to restore isn't recorded as a backup.
- 1.17.1: version, README, cache kinetic-shell-v41 (1.17.0 was not published; this is the first release after 1.15.11 on main).

## Unreleased · Claude's own effort levels, and an effort setting for meal estimates
- Effort choices now read Low, Medium, High, xHigh and Max (Max is new) instead of Quick, Balanced, Thorough and Most thorough. The saved values didn't change, so saved settings keep working. High stays the coach's default.
- Meal estimates no longer run at a hidden low effort on Sonnet and Haiku. New saved setting `mealEffort` beside the meal model in Coach settings and the meal dialog, default High; settings saved before it existed get the default. With "The coach's model and effort" the control is off and shows the coach's level.
- The default meal model and effort are set only in `defaults()` in `ai.js`. The meal model list now comes from `MODELS`, so Opus can be picked directly and any model can become the default.
- Room for long thinking: both requests ask for the model's full 128K output (was 64K for the coach, 32K on Haiku, 16K for meals), and the 2-minute meal timeout is gone. A meal or coach answer that runs out of room says so; a coach reply with nothing but thinking gives the question back.
- The estimate screen names the model and effort, counts minutes, and after 8 seconds without foods says it is still waiting. Speed and cost claims that were measured at low effort were removed from the app.
- Cache kinetic-shell-v42.

## After 1.17.1 (Dec 11) · Cancel workout is easy to find
- The owner: "there's no way to cancel workouts". It existed only as "Discard workout", sixth in a row of buttons on Training, hidden behind focus mode. It is now **Cancel workout** everywhere: at the top of focus mode in every state (a slim line under the progress bar; the bottom row is already full at 360 px), beside Finish workout on Training, and beside Continue on Today.
- With nothing ticked it cancels at once. With ticked sets it asks once and says how many logged sets will be deleted. Both offer Undo in the toast, which brings the workout, today's equipment and focus mode back (not the rest timer).
- A past session open for editing says **Cancel edit**: the edits are dropped and the saved session stays.
- One handler (`cancel-workout` in training.js) closes focus mode, stops the rest timer and clears today's equipment. Tests: cancel-workout.spec.js, cancel-workout.test.js. Cache kinetic-shell-v42.

## Unreleased · Better meal estimates: new instructions, web search, Haiku by default
- The default for meal estimates is now Haiku 5.5 at High. A model already saved in Coach settings is kept.
- New instructions: weight first (against a plate, fork or hand), then kcal per 100 g; the most likely size instead of "never pick the smaller one"; oil and butter only when seen, mentioned or always in the food. Six versions were tried on 36 weighed photos plus 14 large plates; the winner was then run once on 40 photos kept aside: error 63% to 53% on Haiku, 62% to 49% on Sonnet. Plates over 420 kcal did not change measurably. Small plates still read high.
- Web search for named products, chains and restaurants: at most 3 searches, 1 cent each, counted in the cost shown. On 16 of them the error fell from 14% to 1% on Haiku; the median wait went from 11 to 35 seconds. It was offered on 10 plain photos and 4 plain typed meals and never used, so there is no setting for it.
- The progress screen says "Searching the web" with the query, and the review links the pages the figures came from (only pages a search returned). If the key's organisation has web search off, the estimate runs without it. That path and the search tool together with a JSON schema are tested against a mock only; no API key was available.
- Dev bridge: the body's web search tool turns on Claude Code's WebSearch and nothing else.
