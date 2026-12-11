# Kinetic architecture

## Shared model

`dist/data.js` owns stable exercise IDs, qualitative primary/secondary/stabilizer relationships, movement patterns, equipment and 20 muscle groups. Each group references normalized muscle IDs in `assets/muscle-map.json`. The source SVG path IDs map to those muscles. Sessions reference exercises by ID; anatomy and analytics resolve relationships from the same exercise records. Components do not maintain separate exercise-muscle assignments.

The library holds 192 exercises: 184 strength, 5 cardio and 3 mobility. Swaps everywhere use the ranked `substitutes()` in `programs.js`.

## Data and calculations

`store.js` persists a versioned structured journal in IndexedDB. The journal contains profile, calories, saved foods, recipes, complete-day flags, weights, measurements, body-fat readings, photos, sessions, draft, routines, schedule, cardio, wellbeing, goals, the active program, water and fasts. A write queue saves validated snapshots. The most recent successful in-memory snapshot supports rollback after failed writes. Browser persistence is still subject to browser/device limits. A connection the browser closes is dropped and reopened, with one retry. Each save is announced on the `kinetic-journal` BroadcastChannel and other open tabs reload the stored journal, so they never write back an older copy. A message can arrive late (a busy or frozen tab), so each journal write also stores a new revision id under `journal-rev` in the same transaction, and a tab's save goes through only if the stored revision is the one it last loaded or one it wrote since. Otherwise the save is refused (`ConflictError`), the tab loads the stored journal, and the toast asks for the change again. Restoring a backup, a reset and a repair replace the journal whatever is stored. A stored journal or backup that fails validation opens a recovery screen (download exactly what is stored, or `repairState` to keep every readable record); the original is kept under `journal-before-repair-<time>`.

`validation.js` validates imports and saves, including dates, identifiers, ranges, completed-set observations, photo URL formats and photo `pose` (`front`, `side`, `back` or empty), goal records, the active program and draft program references. Backups from earlier versions restore with empty `goals` and no `program`, because `validateState` merges the input over `initialState()`. `science.js` holds pure derived calculations; no derived metric is written back as an observation. Planning recommendations resolve existing records and explicit equipment preferences. All essential computations execute locally.

`programs.js` is the pure program engine. It has no DOM code and imports only `data.js` and `science.js`. It holds the seven templates, `recommend`, `buildProgram`, `adaptItems` and `compensate` (equipment substitution and muscle compensation), `similarity` and `substitutes` (ranked replacements), `nextTarget` (double progression), `stalled` and `stalledLifts` (recovery-week suggestions), `plates` (plates per side) and `regionalGaps`, plus `rangeText` for showing a rep range. Its rules and sources are in `scientific-methodology.md`, section "Programming rules (1.5)".

`goals.js` holds the goal calculations: `goalStatus`, `project` (steady and slowing pace ranges), `paceCheck`, `habitWeeks`, `habitStreak` and `runSeries`. `buildGoal` turns submitted form data into a goal record, and `parseTime` reads mm:ss or minute times. `syncGoals` marks reached goals after a save completes, never during rendering.

`vault.js` uses Web Crypto AES-GCM-256, PBKDF2/SHA-256 with 600,000 iterations for a new passphrase (journals and backups locked by earlier versions used 310,000; they still open and keep that count until the passphrase changes; no other count is accepted), random salt and fresh IVs. The unlocked key exists in memory. A locked journal persists an encrypted envelope. Photos are part of the same journal envelope. Backups carry a versioned full journal/envelope and are validated after decryption. CSV is a separate readable export with formula-like cells escaped.

Journal state added in 1.5:

- `goals`: records with `id`, `date`, `type` (`lift`, `weight`, `run` or `habit`), `target`, `start`, `deadline`, `achieved` and `note`. Lift goals add `exerciseId` and `reps` (1 to 10). Run goals add `activity` and `distance`. For habit goals, `target` is the number of workouts per week.
- `program`: `null`, or `{templateId, startedAt, next, completed, deloadUntil}`. `next` is the index of the next session in the template's week, `completed` counts finished program sessions, and `deloadUntil` is the completed-session count at which a recovery week ends, or null.
- Draft exercises may carry the optional fields `range` (two integers), `targetLoad`, `targetRir`, `rest` (seconds) and `why` (the note shown under the exercise). Validation also accepts `covers`, and the engine uses it only to write `why`; it is not stored on the draft item.
- Draft `program` (optional): `templateId`, `day`, `week` and `deload`, recording which program session the workout came from.
- Photos: `pose` is `front`, `side`, `back`, or an empty string for a photo saved without a view.

## Presentation and offline use

`app.js` coordinates routes, persistence and forms. Feature modules own journal, training, planning, settings/evidence and anatomy workflows; `ui.js` provides common dialogs and inspectable SVG charts. `style.css` defines responsive layouts and themes.

The 1.5 modules are:

- `program-view.js`: the Plan program screens, starting a program workout, the Swap and Equipment today dialogs, and the adjustment notices.
- `focus.js`: the full-screen, one-set-at-a-time view of the unfinished workout. It edits the same draft as the Training page, and `app.js` calls `refreshFocus()` after every render.
- `goals.js`: the Goals page and the goal summary card on Today.
- `photos.js`: the photo tab of the Body page, with the camera and ghost overlay, timer, comparison slider and time-lapse. The camera is requested only while the capture dialog is open, and its stream stops when the dialog closes. Captures are cropped to 3:4, scaled to at most 1200 pixels on the long side and saved as JPEG at quality 0.85. Each photo is held in the journal as a data URL, limited by validation to 6,000,000 characters.

The 1.6 modules are:

- `setup.js`: the first-run setup (units, equipment, training days, then the recommended program). `app.js` opens it instead of the welcome tour when the journal is empty and the tour has never been shown on this device. Settings → About can open it again.
- `quicklog.js`: the floating **+** button and its chooser. It reuses the calorie, weigh-in, activity and recovery dialogs and the workout exercise picker. It is hidden during a live workout on Training.

Calorie entries can carry an optional `protein` amount in grams, and the profile has an optional `proteinTarget`. Both are validated, included in backups, and older backups without them still restore. Exercise search (`matchesQuery` and `searchExercises` in `data.js`) is shared by the Exercises page and the workout picker.

The 1.7 modules are:

- `figure.js`: the reusable muscle map. `buildFigureDefs()` parses the two licensed SVGs once into hidden `<defs>`, tagging each mapped path with `fill:var(--g-<group>)`. Each figure is two `<use>` clones whose colours come from CSS custom properties, so a page can show many maps cheaply. `muscleLoad()` turns exercises and sets into fractional sets per group.
- `suggest.js`: the pure suggested-workout engine. `workouts.js` draws its card on Training and Today and starts the session through `itemFromSlot()` from `program-view.js`, so load targets come from history exactly as in programs.

The 1.14 modules are:

- `records.js`: pure personal-record rules (item 37 in scientific-methodology.md). `setRecords` compares one set with earlier sets (kinds `load`, `reps`, `max`, `duration`, headline first), `liveRecord` checks a ticked draft set against history and the sets before it, `sessionRecords` lists a finished workout's records with the best before it, and `recordTimeline` walks the whole journal incrementally (used by the year in review). Nothing is stored.
- `summary.js`: the summary that opens after finishing a new workout, and from Summary and image on any past workout: time, sets, weight lifted, records, the muscle map, and a comparison with the last time the same program session (or same-named workout) was done, shown only when both did the same exercises. `summaryCardSVG` draws the 1080 × 1350 share card.
- `share.js`: shared image helpers. Cards are SVG with system fonts, drawn to a PNG on a canvas, then shared with `navigator.share` where files can be shared, else downloaded. In the Android app they go through `saveFile` with `{base64:true}`; `KineticNativePlugin.saveFile` decodes base64 when that flag is set and writes text otherwise.
- `warmup.js`: `warmupPlan` (item 36) and `addWarmups`, which puts fresh warm-up sets (`warmup:true`) in front of an exercise's sets and replaces unticked old ones. Training's exercise card and focus mode show the button until a set is ticked.
- `recap.js`: the year in review. `yearRecap(state, year)` is pure and only reads the journal. It opens as a full-screen story overlay like focus mode (#app inert; Escape, arrow keys, swipe and tap). Slides with missing data are skipped; the weight comparison names its reference mass. `recapCard` shows on Today from 1 December to 31 January when the year has at least 3 workouts; `recapButton` sits under the Progress heading all year ("so far" before December). The Android back button closes it.
- Progress adds `weekStreaks` and `calendarDays` (item 38): a training calendar of the last 53 weeks (26 on phones) shaded by hard sets per day, with cardio-only days in green; a workout day opens that workout. Today's training tile shows the current streak from 2 weeks.

The 1.15 modules are:

- `nutrition.js`: pure nutrition rules (items 39 to 43 in scientific-methodology.md). `dayMacros(state, date)` gives a day's kcal and macro totals (null when nothing recorded them), `periodMacros` the average per logged day, `macroSuggestion(profile, weightKg, kcalTarget)` the suggested protein/fat/carbs/fiber grams with a reason and source ids each, `addCalorieEntry(state, entry)` validates and appends one entry (the AI coach logs meals through it), and `foodToEntry`, `saveFood` and `foodsByUse` handle My foods. Entry and food rules are shared with `validation.js` (`validateCalorie`, `validateFood`, `MACRO_MAX`, `MEALS`, `FOOD_LIMIT`).
- `nutrition-view.js`: the calorie dialog (moved from `app.js`; `caloriesDialog` there is a one-line wrapper), the carb/fat/fiber bars, the Macro targets, Average per day and My foods cards on Calories, the food dialog, and the saved foods in the quick-log chooser. Its actions run first in `journalAction`. The macro-target form is handled by one document `submit` listener, because `app.js` binds only its own forms.

Journal state added in 1.15: calorie entries take optional `carbs`, `fat` and `fiber` (grams) and `meal` (`breakfast`, `lunch`, `dinner`, `snack` or empty); the profile takes `carbTarget`, `fatTarget` and `fiberTarget` (null by default); and `foods` holds up to 500 saved foods `{id, date, name, kcal, protein?, carbs?, fat?, fiber?, serving?}`, where `date` is when the food was saved. Older backups restore with none of these. The calorie CSV adds `carbs_g`, `fat_g`, `fiber_g` and `meal`. The Calories page header and the quick-log chooser render `C.aiFoodButton?.()`, the coach's photo-estimate button, which renders nothing until the coach is set up.

Food search and recipes are four modules, plus the generated `assets/foods.json` (USDA FoodData Central, built by `scripts/build-foods.mjs`; see asset-provenance.md):

- `foods-db.js`: pure. `loadFoods()` fetches the database once, lazily, the first time a search box is focused (the service worker precaches it for offline use), and `buildIndex` builds the word index. `searchAll(state, index, query)` returns saved foods and recipes, recent entries and database matches in that order; `searchIndex` does the typo-, prefix-, plural- and synonym-tolerant ranking (item 52). `portionUnits`, `amountText` and `foodEntry` turn a food and an amount (a household portion, grams or ounces) into a calorie entry. `searchOnline` is the Open Food Facts text search, used only from its button.
- `food-search.js`: `foodSearchPanel()` and `bindFoodSearch(root, C, {mode, onPick})`, the search box, grouped results and portion picker. The calorie dialog uses it to fill the form (mode `entry`), the recipe dialog to add ingredients (mode `ingredient`).
- `recipes.js`: pure recipe math (item 53). `recipeTotals`, `perServing`, `recipeToEntry(recipe, {servings | grams})`, `saveRecipe` and `recipeRows` for the Recipes CSV. The recipe rules (`validateRecipe`, `RECIPE_LIMIT`, `INGREDIENT_LIMIT`) live in `validation.js`.
- `recipes-view.js`: the Recipes card on Calories, the recipe dialog and `recipeAction`, which `journalAction` calls after `nutritionAction`.

Journal state: `recipes` holds up to 200 recipes `{id, date, name, servings, cooked?, ingredients:[{name, amount?, grams?, kcal, protein?, carbs?, fat?, fiber?, fdcId?}]}`, at most 60 ingredients each. It is optional: older journals and backups load with none, and `repairState` drops a bad recipe instead of rejecting the journal.

Repeat logging is two modules:

- `meals.js`: pure. `copyEntry` copies an entry with every field it has except `id`, `date` and `meal` (so nutrient fields added later are kept without being listed), checked by `cleanEntry` and `validateCalorie`; `copyEntries`/`addEntries` add several at once and return an undo record (`ids`, `reopened` complete days, `kcal`); `trackAdds` builds the same record around any other logging (My foods, recipes); `undoAdds` removes those entries and marks reopened days complete again. Saved meals: `cleanSavedMeal`, `saveMeal` (names unique ignoring case), `mealEntries` (per-item servings, 0 leaves an item out; `scaleItem` scales every number) and `savedMealRows` for the Saved meals CSV (one column per extra nutrient). `mealSuggestions(state, {date, meal})` ranks foods eaten at that meal on 2+ of the previous 28 days and saved meals (counted on days all their items were eaten at that meal; one saved for that meal shows even unused) by days eaten, each day weighted 1 to 2 by recency, then most recent, then name; a day inside a saved meal counts for the meal only, and anything already logged at that meal that day is left out. `yesterdayMeal` and `slotAt` (the meal for an hour) complete it.
- `meals-view.js`: the suggestion panel (`suggestPanel`/`bindSuggest`) at the top of the Add calories dialog (following its date and meal fields) and in Quick log; `repeatBar` under the day's entries on Calories (yesterday's meals in one tap from today; each meal group's Copy… and Save as meal on any day, Copy the whole day on a past day); the Saved meals card and its log, edit and save dialogs; `offerUndo`, which keeps an undo record and shows the toast's Undo button (`log-undo:<token>`); and `mealsAction`, which `journalAction` calls after `recipeAction`. `toast(message, {action, label})` in `ui.js` draws the button; its label comes from CSS so the toast's text stays the message. A failed Undo save puts the entries back and offers Undo again.

Journal state: `savedMeals` holds up to 200 meals `{id, date, name, meal?, items}`, each with 1 to 30 items that are calorie entries without `id`, `date` or `meal` (validated with `validateCalorie`, `validateSavedMeal` and `SAVED_MEAL_LIMIT` in `validation.js`). Older journals and backups load with none, and `repairState` drops a bad saved meal instead of rejecting the journal. Copies and saved-meal logs never mark a day complete. A saved meal is several separate entries; a recipe is one dish that logs as one entry.

The AI coach (1.15) is five modules:

- `ai.js`: the connection. Settings (`ai-settings`: provider, API key, model, effort) and chats live in IndexedDB's `state` store beside the journal, encrypted with the journal's vault key when the lock is on, and never in backups or CSV. Chats are an index (`ai-chats`, version 2: id, title, dates, reply count) plus one record per chat (`ai-chat-<id>`), read when opened and written alone; a version 1 index that held every chat is split on first load. `streamReply` uses the official SDK (`client.beta.messages.stream`): adaptive thinking with summarized display and `block_binding.prefix_mismatch_behavior: 'drop_block'`, explicit `output_config.effort`, `fallbacks: 'default'` with the server-side fallback beta (not on Haiku), cache control on the system prompt and top-level automatic caching, `max_tokens` 64,000 (32,000 on Haiku). `replayBlocks` builds replayed assistant turns (text, thinking, fallback blocks; thinking before the last fallback dropped). `describeError` maps SDK error classes, and the error types of an error event inside a stream, to plain sentences (a connection lost after the reply began reads as dropped, not unreachable); `cost` prices usage per attempt from `usage.iterations` after a fallback, with Haiku 5.5's second rate card for prompts over 100K tokens, and `modelName` names fallback models.
- `vendor/anthropic.js`: `@anthropic-ai/sdk` bundled by `scripts/vendor-sdk.mjs` (esbuild, ESM, minified), imported dynamically the first time the coach is used, cached by the service worker and not preloaded. ESLint ignores it.
- `coach-context.js`: `systemPrompt(evidence)` (fixed: how to answer, safety rules, card formats with examples, the exercise catalog and the source list) and `journalContext(state, today)`, a deterministic digest of the whole journal with recent records in full and older ones aggregated (about 15K characters for three years). Typed text in it is JSON-quoted with `<` and `>` escaped. `seriesFor` gives chart cards their data from the journal.
- `coach-blocks.js`: `splitReply`, `parseCard` (one validator per card type: chart, bars, muscles, workout, program, meals, targets, food, stats), a small escaping Markdown renderer with `https:` links and `[[source-id]]` citations, and `renderCard`/`renderReply`. Model text never reaches `innerHTML` unescaped. Code spans and links are set aside before emphasis, so neither can be broken by `**` or nested in the other. While a reply streams, its finished cards render `inert`.
- `coach.js`: the Coach page and its state. A turn appends the user message, then, if the digest changed, an app `role:'system'` message with the digest, so history is append-only (thinking replays unchanged; the prompt cache stays warm). Replies stream into `#coach-live`, repainted once per frame. A failed turn with no reply is removed and its text returns to the composer. A generation counter, bumped by `resetCoach()` on lock, passphrase change or journal reset, makes an in-flight reply or load drop its result. Card buttons (`coach-card:<message>:<card>:<action>`) write only through the app's own paths (`addCalorieEntry`, `saveFood`, routines, `withHistory` for workouts, confirmed targets with a calorie floor from `nutrition.js`), and each turns into its result once used. `askCoachButton` (`C.askCoach`) opens a chat with a question filled in from the workout summary, the exercise dialog and Progress.

Import from another app is two modules. `importers.js` is pure: a CSV reader (quotes, BOM, CRLF, `,`/`;`/tab, decimal commas, UTF-16 and Windows-1252), date and duration readers for each app's formats, `parseStrong`, `parseHevy`, `parseMFP`, `parseWeights`, `scanAppleHealth` (streams export.xml or the export.xml inside export.zip through `DecompressionStream`, reading only BodyMass and BodyFatPercentage records), `zipEntries`/`zipCSVs`, the exercise-name matcher (`rankExercises`, `matchNames`), `buildPlan` (records in the journal's own shapes, each checked with `validateDraft` or `cleanEntry`; ids are hashes of the source record, so a second import adds nothing), `applyPlan` and `undoImport`. `import-view.js` is the Settings dialog (file, preview, result, undo). Name choices and the last import's ids and complete-marked days live in IndexedDB's `state` store under `import-memory`, encrypted with the vault key when the lock is on (`relockCopies` re-encrypts it), and are not in backups; Reset journal deletes them.

Snap or describe a meal is two more modules. `meal-estimate.js` is pure: the fixed instructions and JSON schema, `buildMessages` (one user turn: photos, description, meal, units; a refinement adds the estimate as last shown and the correction, so no history is replayed and no journal is sent), `extractJSON`, `parseEstimate`/`cleanItem` (clamping and the item 54 checks), `scaled`/`setScale`/`setGrams`/`setValue`, `totals`, and `toEntries`/`toFood`, which go through `cleanEntry`/`cleanFood`. `meal-ai.js` is the dialog (input, streaming progress with the item names found so far, review, log), opened by `coach:meal` from `aiFoodButton` (Calories header, the Add calories dialog, Quick log). It calls `ai.structuredReply` (structured outputs through `output_config.format`, streamed, a 2-minute timeout, refusal fallbacks except on Haiku). Its draft and photos live in module memory only; `resetCoach` calls `resetMealAi`. The model choice is `mealModel` in `ai-settings` (`claude-sonnet-5-5` by default, `claude-haiku-5-5`, or `coach`); older settings without it get the default.

`app.js` re-encrypts `ai-settings`, `ai-chats` and every `ai-chat-*` record (with the repair copies) inside `restore` whenever the vault changes, before rendering, and resets the coach. Reset journal deletes the chats and keeps the key.

Water and the eating-window timer are three modules, both features off until switched on in Settings → Water and fasting:

- `hydration.js`: pure water rules. Amounts are stored in ml and shown in ml or US fl oz; `waterSizes` (glass and bottle, editable), `waterSuggestion` (item 50), day totals, the 30-day series, `waterStats`, `addWater`, `waterCSV` and `waterContext` for the coach.
- `fasting.js`: pure fasting rules (item 51). A fast stores absolute start and end instants (end `null` while running), so the timer survives reloads and durations cross midnight and daylight-saving changes correctly. `checkFast` refuses future times, overlaps and a second running fast; `endFast` removes a fast ended within a minute; `fastStreak` counts days by the local date a fast ended. Also `fastingCSV` and `fastingContext`.
- `daily-view.js`: the Today cards (`dailyCards`, called from `overviewView`), the Water and Fasting sheets and their edit dialogs, the Settings card (`dailySettings`), the Quick log entries (`dailyQuickItems`), the CSV buttons (`dailyExports`, `dailyCSV`) and the one-second clock. `bindDaily(C)` in `app.js` registers its own click (`water-*`, `fast-*` actions) and change listeners, so `app.js` routes nothing for it.

Journal state added for these: `water` holds `{id, date, ml, at}` (1–5,000 ml; `at` in ms, optional); `fasting` holds `{id, date, start, end, target, note}` (start and end in ms, end after start and at most 168 hours later, target 1–72 hours, at most one running). The profile takes `trackWater` and `trackFasting` (false), `waterTarget`, `waterGlass` and `waterBottle` (ml or null) and `fastTarget` (hours, 16). Older journals and backups restore with none of these. The coach's digest adds `<water>` and `<fasting>` sections when either is on or has records.

More nutrients use two modules. The feature is off until someone switches it on in Settings → Nutrients:

- `nutrients.js` is pure.
  - It holds the list of ten nutrients (`NUTRIENTS`, `NUTRIENT_INFO`: name, unit, maximum, decimals, limit or reach, CSV column).
  - Shape checks: `checkNutrients` and `validateNutrientProfile`. Form cleaning: `nutrientValue` and `copyNutrients(to, from, scale)`.
  - References: `nutrientReference(profile, key)` (item 56).
  - Totals and averages: `dayNutrients`, `nutrientStatus` and `periodNutrients` (item 57).
  - For the coach and CSV: `nutrientContext`, `nutrientHeader` and `nutrientCells`.
- `nutrients-view.js` holds:
  - the folded "More nutrients" fields that the calorie, My food and recipe-ingredient forms include (`nutrientFields`, `nutrientInput`, `fillNutrients`). The fields appear only while tracking is on, and `nutrientInput` keeps a record's stored values when its form had no fields;
  - the Settings card (`nutrientSettings`);
  - the collapsible Nutrients card on Calories (`nutrientsCard`, called from `journal.js` after the week's macros). It shows meters only for the nutrients recorded that day, coverage, complete-day averages, the person's own limits and targets, and sources.
  - It binds its own document listeners once.

Hooks in shared modules:

| Module | Change |
|---|---|
| `validation.js` | `macros()` also runs `checkNutrients`, so entries, My foods and recipe ingredients are covered; `validateState` checks the profile fields |
| `nutrition.js` | `cleanEntry`, `cleanFood`, `foodToEntry` and `entryToFood` copy the amounts |
| `recipes.js` | Sums them like macros and adds their CSV columns |
| `barcode.js` | `extendedPer100` and `scaleProduct` |
| `foods-db.js` | `attachNutrients` and `loadNutrients` read `assets/foods-nutrients.json`, which is fetched only while tracking is on; `scaleFood` and `foodEntry` |
| `food-search.js` | Results carry the amounts |
| `meal-estimate.js` | `schemaFor(true)` adds `sodium_mg`, `sugars_g` and `sat_fat_g`; `meal-ai.js` asks for them only while tracking is on |
| `importers.js` | MyFitnessPal sodium, potassium, sugar and saturated fat |
| `settings.js` | The calories CSV columns |
| `coach-context.js` | The `<nutrients>` digest section |

Journal state added for these:

- Calorie entries, My foods and recipe ingredients may carry `sodium`, `sugars`, `addedSugars`, `satFat`, `potassium`, `calcium`, `iron`, `vitD`, `vitC` and `b12`. Each is optional, and absent or null means unknown. The units are mg, except g for sugars, added sugars and saturated fat, and µg for vitamins D and B12.
- The profile takes `trackNutrients` (false) and `nutrientTargets` (`{key: number}`, the person's own limits and targets; empty by default).
- Older journals and backups restore with none of these.

`server.mjs --dev-claude` (`npm run dev:ai`) adds `/dev-claude/status` and `/dev-claude/v1/messages`: answered only under the Host `127.0.0.1:<port>` or `localhost:<port>` (DNS rebinding), same-origin JSON only, 30 MB at most (413 beyond), it runs `claude -p` with no tools, settings sources, MCP servers, slash commands or session persistence, flattens the API messages into the CLI's stream-json input (earlier turns as a transcript, trailing app system messages as tagged text), and streams `stream_event` lines back as the API's server-sent events. `ai.localBridge()` offers it only on localhost, online, outside the Android app.


- `programs.js` is imported by `validation.js`, `training.js`, `anatomy.js`, `focus.js`, `goals.js`, `program-view.js`, `settings.js`, `setup.js`, `suggest.js`, `warmup.js` and `workouts.js`.
- `program-view.js` is imported by `planning.js` and `journal.js`. `goals.js` and `photos.js` are imported by `journal.js` and `app.js`. `focus.js` is imported by `app.js`, `training.js` and `program-view.js`.
- `training.js` and `focus.js` import each other. Focus mode reuses `newSet` and `trainingAction` from `training.js`, and `training.js` opens focus mode when a workout starts.

Presentation polish lives in the last block of `style.css` ("1.14 polish"). The light accent is `#c4410d` so white text on it and accent text on the page pass WCAG AA; `--accent-ink` is the accent for small text on tinted chips. `render()` in `app.js` rebuilds the page on every edit, so the entrance animation runs only when `polishView()` sees a new page and adds `.route-enter`; it also syncs `<meta name="theme-color">` with the theme and scrolls an overflowing `.tabs` strip to its active tab. Dialogs are bottom sheets under 560px wide with a sticky footer. All motion is off under `prefers-reduced-motion`. A fresh journal on a device set to dark mode starts in the dark theme.

`sw.js` caches a finite same-origin allowlist covering the shell, modules, evidence, anatomical assets and the food database. The current cache is `kinetic-shell-v39`, and its list includes every module. Requests are answered from the cache first; a file missing from the cache is fetched and stored. Files are not refreshed one by one: each release installs as a whole set under a new `CACHE` name (fetched with `cache:'reload'`), so every release must bump it. No external service is needed except the coach's calls to Anthropic (chats and meal estimates), which happen only after a key is added, and the optional Open Food Facts barcode lookup and online search.

`index.html` carries a Content-Security-Policy: scripts only from the app's own files (no inline script or event-handler attributes), connections only to the app, api.anthropic.com, the GitHub update check and Open Food Facts, images from the app, `data:` and `blob:`, no plugins, frames or `<base>`. Inline `style` attributes are allowed. In the Android app Capacitor adds its bridge with a document-start script, which the policy does not block. `server.mjs` adds `frame-ancestors 'none'`, `X-Frame-Options`, `Referrer-Policy: no-referrer` and same-origin opener/resource policies, and refuses paths with a NUL byte or a colon. The source bibliography remains readable offline; opening original publications is optional online work. A new browser/origin needs its first successful app load before offline use.

Device preferences live in localStorage under `kinetic-device-prefs`: rest timer behaviour (`autoRest`, `restSound`), last backup date and snooze, `tourSeen`, `focusAuto` (open focus mode when a workout starts; on by default, set on the Training page) and `bar` (the bar weight chosen in focus mode, kept separately for each unit system; `null` uses 20 kg or 45 lb). The running rest timer lives in sessionStorage. None of these are part of the validated journal or its backups.

Sites hosts static `dist/` privately. Personal records do not leave the browser, except the journal digest the coach sends to Anthropic once it is set up (a meal estimate sends only its photos, description and unit system), and the barcode number or typed words of an Open Food Facts lookup. The optional local server binds only to loopback. Journals are isolated by origin, so moving from localhost to the private hosted URL requires a backup restore.
