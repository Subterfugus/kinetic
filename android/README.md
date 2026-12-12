# Kinetic for Android

`android/` is a [Capacitor](https://capacitorjs.com) shell around the web app in `dist/`. The APK carries every file in `dist/`, so it runs without a connection from the first launch. Journal records stay in the app's own storage on the phone.

## Install on a phone

1. On the phone, open the repository's **Releases** page on GitHub and download `Kinetic-<version>.apk` from the newest release.
2. Open the downloaded file. Android asks to allow installs from your browser or Files app the first time; allow it for that app.
3. Tap **Install**, then **Open**.

Updating works the same way: install the newer APK over the old one. Your journal is kept as long as both APKs were signed with the same key (see **Signing** below).

Uninstalling the app deletes the journal on that phone. Export a full backup from **Settings** first. Backups and CSV exports open Android's save dialog, so you choose where the file goes (Downloads, Drive, and so on).

## Home-screen widget

The widget shows today's calories against your target with a progress bar, protein against its target, and water against its target when water tracking is on (Settings → What to track). It follows the phone's light or dark mode.

**Add it:** touch and hold an empty part of the home screen, tap **Widgets**, find **Kinetic** (or search for it), then touch and hold the preview and drag it where you want it. It starts at 4×2; touch and hold it, then drag the handles to resize it, down to 2×2. At the smallest size it shows calories and the two buttons only.

- Tapping the widget opens Kinetic on Today.
- **+ Water** opens Kinetic on Today and logs one glass at once (your glass size from Water target and sizes). The message at the top has **Undo** for 8 seconds. The button is only there while water tracking is on.
- **+ Food** opens Kinetic on Today with Add calories open, so you can search foods, scan a barcode or type an amount.
- With the passphrase lock on, the widget shows "Journal locked" and no numbers. A tap on + Water or + Food waits until you unlock, then runs. To see totals while the lock is on, turn on **Show today's totals on the home-screen widget** under Settings → Passphrase lock. The totals are then kept unencrypted on the phone for the widget, and anyone who sees your home screen can read them, also while the journal is locked. Removing the lock turns this off again.
- The widget only shows what the app last sent it: the app sends today's totals after every change, when it opens or comes back to the front, and when the date changes while it is open. Just after midnight the widget redraws itself; until you open Kinetic it shows the last day it has, labelled "Yesterday" (or its date), with "Open Kinetic to update".
- **Delete this device's journal** in Settings clears the widget too. Nothing in the widget leaves the phone; it is excluded from Android backup like the rest of the app's data.

## What differs from the browser version

- **Camera**: the photo studio and the barcode scanner ask for camera permission the first time they need it. Camera and internet are the only permissions the app requests, and it makes HTTPS connections only.
- **Saving files**: backups and CSV exports use Android's save dialog instead of a browser download.
- **Back button**: closes an open dialog, focus mode or the menu first, then goes back through pages, then leaves the app.
- **Screen stays on** in focus mode during a workout, as in the browser.
- **No Android cloud backup**: Android's automatic backup is turned off so records never leave the phone. Use Kinetic's own backup to move to a new phone.
- **Home-screen widget**: see above. The browser version has none.
- **Offline**: no service worker is needed. Settings → App and updates says the app files are on the device.
- Evidence source links open in the phone's browser.

## Build it yourself

Requires Node.js 22, JDK 21 and the Android SDK (Android Studio installs it).

```sh
npm ci
npm run android:apk        # APK at android/app/build/outputs/apk/release/app-release.apk
```

`npm run android:apk` works from PowerShell or cmd on Windows as well as from a Mac or Linux shell. `npm run android:sync` copies `dist/` into the Android project; run it after changing the web app if you build from Android Studio (`npx cap open android`).

The widget's Java code has JVM unit tests (`android/app/src/test`): run `gradlew testDebugUnitTest` in `android/` (`gradlew.bat` on Windows). CI runs them before each APK build.

### How the widget gets its data

The journal lives in the WebView's IndexedDB, which native code cannot read, so the web app sends the widget a small summary. `dist/widget.js` builds it (`widgetSummary`: date, kcal, kcal target, protein, protein target, water on or off, water and its target in ml, units, locked) and sends it through `KineticNativePlugin.updateWidget` whenever it changes: `app.js` calls `syncWidget` after each successful save (`announceSave`), each render and the locked screen, and `widget.js` adds the plugin's `resume` event and a once-a-minute date check. The plugin stores it with `WidgetStore` (SharedPreferences `kinetic_widget`; a locked summary keeps only the date) and redraws every widget. `KineticWidget` draws one of three layouts by size (`kinetic_widget_small`, `_wide`, `_large`; a size map on Android 12 and later) from `WidgetModel`, which is plain Java and holds the text and percentages, and sets an alarm to redraw just after midnight.

Widget taps open `MainActivity` through the activity alias `WidgetLaunch`, which is not exported, with the action (`today`, `food` or `water`) as an extra. `KineticNativePlugin.handleOnNewIntent` accepts the action only from that alias (another app can start the exported `MainActivity`, but cannot make it log water), ignores an intent replayed from Recents, keeps it until `widget.js` calls `takeWidgetAction`, and tells the page with a `widgetAction` event. The web app does the logging, so native code never writes to the journal. **Delete this device's journal** calls `clearWidget` before the fresh journal's summary.

The Android version number comes from `package.json` (1.5.0 becomes versionCode 10500). Minor and patch numbers must stay below 100; the build stops otherwise, because 1.100.0 and 2.0.0 would share a versionCode.

## Releases from GitHub

`.github/workflows/android.yml` builds the APK on every pull request (download it from the run's **Artifacts**). The run's summary shows the certificate that signed it, so a build signed with the wrong key is easy to spot.

Releases publish themselves: when a push to `main` carries a `package.json` version that has no GitHub Release yet, the workflow creates the release `v<version>` on that commit and attaches the APK twice, as `Kinetic-<version>.apk` and as `Kinetic.apk` (the fixed name the README's download button uses). To ship a new version, bump `version` in `package.json` and merge. Pushes that keep the same version build the APK but publish nothing. Pushing a matching tag by hand, such as `v1.5.0`, still works too.

The build job runs with a read-only token; a separate publish job, which runs only when there is a release to make, is the only part with write access. A release is never published without the signing secrets below: the run fails instead, because an APK signed with a throwaway key cannot update anyone's install.

## Signing

Android only installs an update over an existing app when both were signed with the same key. Without a key the workflow signs each build with a throwaway key, which installs fine on a fresh phone but cannot update an earlier install; the phone says the app is not installed, and the only way forward is to uninstall, which deletes the journal.

To give every release the same key, create one once and add four repository secrets (**Settings → Secrets and variables → Actions**):

```sh
keytool -genkeypair -v -keystore kinetic.jks -alias kinetic -keyalg RSA -keysize 4096 -validity 10000
base64 -w0 kinetic.jks    # value for KINETIC_KEYSTORE_BASE64
```

| Secret | Value |
| --- | --- |
| `KINETIC_KEYSTORE_BASE64` | the base64 text of `kinetic.jks` |
| `KINETIC_KEYSTORE_PASSWORD` | the keystore password |
| `KINETIC_KEY_ALIAS` | `kinetic` |
| `KINETIC_KEY_PASSWORD` | the key password |

Keep `kinetic.jks` and its passwords somewhere safe outside the repository. If the key is lost, the next release cannot update existing installs.
