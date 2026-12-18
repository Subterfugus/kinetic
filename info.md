# Working on Kinetic

The rules every change follows. What changed and when is in [CHANGELOG.md](CHANGELOG.md), how the code is laid out in [architecture.md](architecture.md), and how to check a release in [verification.md](verification.md).

## What it is

A training, food and body tracker that works offline and keeps every record on the device.

## Words on screen

- Plain, short words and the real name of the thing: "Weight lifted", not "Volume load".
- No filler, slogans or notes that explain the obvious. If a line doesn't change what someone does, leave it out.
- A page has a title and no line under it. An empty page says what is missing and what to do.
- Spell out jargon or drop it: "reps left", not "RIR" alone.
- Toasts are for errors, Undo, and saves whose result you can't see.

## How it behaves

- One way to do each thing. A second button for the same job needs a reason.
- Nothing is applied without a press: step-ups are offered, and the coach changes the journal only when the person approves it, with the old and new value in view and an Undo after.
- Values from the coach and from imports pass the same limits as typed ones.
- Never remove protection against data loss, keyboard and screen-reader access, or the restore of old backups. A new stored field is optional and gets a default in `dist/validation.js`.
- Keep the backup, lock, exercise-safety and unsafe-goal warnings.
- Health records stay on the device. The repository holds no sample journal and no key.

## Science

- Advice based on a study gets a source in `dist/assets/evidence.json` and an item in [scientific-methodology.md](scientific-methodology.md).
- A rule with no trial behind it (load increments, the stall rule, monthly strength ceilings, photo advice) is described there as a practical default.

## Keep in step

- The welcome tour (`dist/tour.js`) when a page or a main feature changes.
- The list of pages in the coach's instructions (`dist/coach-context.js`) when a page or a setting moves.
- The coach's change rules (`KINDS` in `dist/coach-changes.js`) when the manual edit of a record gains a field or a limit.
- `CHANGELOG.md`, under Unreleased, for anything a person would notice.
- A release bumps the version in `package.json` and `APP_VERSION` in `dist/updates.js`.
- `CACHE` in `dist/sw.js` goes up once per release. README, "Development", has the steps.

## Tests

- A test file is named for what it tests, not for the round of fixes it came from.
- Test what the app does, never the text of its source.
- Use Playwright's clock for anything timed.
