# Changelog

What changed for the person using Kinetic, newest first. Anything older or more detailed is in the git history.

## 1.20.0 (2026-12-18)

### Added

- Open **Weekly report** on Progress or Plan to see four weeks of schedule completion, working sets, personal records, muscle coverage and recovery. **Compare workouts** shows two sessions side by side.
- In Focus, **History** shows your last five sessions for that exercise. **Equipment today** previews substitutions and changes to your sets before you apply them.
- On Plan, schedule a recovery week, postpone it, or adjust its duration, sets, load and minimum reps in reserve.
- Open Water history to log a drink for a past day or correct the amount, date or time.
- In Settings, **Verify backup** checks a file and shows record counts. **Recovery points** keeps the three latest local copies before major changes. Deleting the journal also deletes those copies.
- Export measurements, body fat, recovery logs, goals and routines as CSV files.

### Fixed

- Restoring a backup clears Undo for the previous journal’s last import and keeps your exercise name matches.
- In Focus mode, Undo clears the weights that Done copied into blank sets. Weights you entered separately stay in place.
- Finishing a scheduled workout marks it complete even if you rename it. Another workout with the same name leaves it on your schedule.
- Machine-assisted pull-ups now progress toward less assistance, including zero. Equipment swaps keep notes, superset labels and exercise order.
- Restoring a journal in another tab clears old Undo actions. On Android, a backup only counts as saved after the file closes successfully.
- Changing a recipe ingredient’s weight and changing it back preserves its nutrition. Ingredients made from other recipes keep unknown nutrient totals blank.
- Moving an imported weigh-in to a different date no longer blocks a later import. Editing a fasting note keeps the exact start and end times.
- A late update check leaves the form you’re editing open.

## 1.19.0 (2026-12-12)

- **A new look**: a dark navy page with a blue glow at the top, rounded cards, pill buttons and thicker bars. The + sits in the bottom bar. New journals start dark, and a light one switches to dark once; Light mode is still in the menu.
- **Sign in with ChatGPT**: the coach and meal estimates can run on your ChatGPT Plus or Pro plan instead of an Anthropic API key. In the Android app, and when Kinetic runs on your computer.
- **The coach can change things for you**: your calorie targets, a logged meal or weigh-in, your routines, program, calendar and goals, and the load your next workout starts at. Each change shows the old and new value with the reason. You approve or decline it, and Undo puts it back.
- **Review my training and calories** in Coach goes through your records and says what to change, with the studies behind it.

## 1.18.0 (2026-12-12)

- **Cancel workout** is now easy to find: in focus mode, beside Finish workout, and on Today. It asks first if sets are ticked, and Undo brings the workout back.
- **Training** opens with one next workout. The rest you typed last is the one the timer uses, and the routine editor keeps your exercises in order.
- **Meal estimates** overestimate small plates less, can look up a named product or restaurant on the web, and let you pick the model and effort. The default is Haiku 5.5 at High.
- The coach's effort setting uses Claude's own names: Low, Medium, High, xHigh and Max.
- **Settings** is a short list of six sections. Buttons on other pages open the right one.
- **Insights** is now part of Progress.
- Calories, Cardio, Plan, Body, Goals and the exercise pages are shorter, with less small print.
- Charts no longer repeat a hint and a table link. The table is still there for the keyboard and screen readers.
- Fixes to food logging, the coach, step-up suggestions and the rest timer.
- On a phone, **Add calories** opens without a number pad over it, the barcode camera opens in full view, and Back stops the camera before it closes the form.

## 1.17.1 (2026-12-11)

- **Estimate a meal** from a photo, a description or both, and check every number before it is logged.
- **Food search** over about 5,600 foods that works offline, with household portions, and an optional Open Food Facts search.
- **Recipes** with totals per serving.
- **Saved meals**, copying a meal or a day, and suggestions from what you usually eat.
- **Water** and a **fasting timer**, both off until you switch them on.
- **More nutrients**: sodium, sugars, saturated fat, potassium, calcium, iron and vitamins C, D and B12. Off until you switch them on.
- **Import** from Strong, Hevy, MyFitnessPal, Apple Health and weigh-in files.
- **Android home-screen widget** with calories, protein and water.
- Two open tabs can no longer overwrite each other's records.
- Many fixes to logging, focus mode, the lock screen and keyboard use.

## 1.15.1 to 1.15.11 (2026-12-09)

- Protein per meal on Calories.
- The database, sources and advice were checked again, and several numbers corrected.
- Two fixes for lost data: a failed Finish could delete the workout, and saving the schedule just after midnight could wipe a day.
- Starting a workout from any page keeps its step-up suggestion.
- Many smaller fixes to training, food, the coach, Settings and the lb display.

## 1.15.0 (2026-12-09)

- **Coach**: chat with Claude about your log, using your own Anthropic key. It can draft programs, meals and targets, and nothing is saved until you press a button.
- Macros, meals and My foods.
- Barcode lookup.
- Faster start.

## 1.14.0 (2026-12-08)

- Personal records, a summary after each workout, warm-ups, a training calendar and the year in review.
- A damaged journal can be downloaded and repaired instead of blocking the app.
- Much faster with years of records.

## 1.13.0 (2026-10-10)

- Settings save as you change them. Bigger buttons on a phone.

## 1.12.0 and 1.12.1 (2026-10-10)

- One goal weight, kept on Goals.
- You are warned about sets you typed but did not tick.

## 1.11.0 to 1.11.2 (2026-10-10)

- **Progress** page with charts from 4 weeks to all time.
- The calorie target no longer sticks at 2,000.

## 1.10.0 (2026-10-10)

- Step-ups are offered for you to accept, and take how hard your sets were into account.

## 1.9.0 (2026-10-10)

- The calorie target follows your details, weight and goal. Pinch to zoom the muscle map.

## 1.8.0 (2026-10-10)

- A rep range preference and 84 more exercises.

## 1.7.0 (2026-10-10)

- First release for Android, with first-time setup, Quick log, protein, suggested workouts, the muscle map on every workout and update notices.

## 1.1 to 1.5 (2026-10-08 and 2026-10-09)

- The first versions: workouts, the muscle atlas, calories, body weight and backups, then loads filled in from last time, the rest timer, a new look, the welcome tour, programs, focus mode, goals and progress photos.
