// Runs the Gradle wrapper in android/ with the given tasks, on Windows (gradlew.bat) as well as macOS and Linux (./gradlew).
// Used by `npm run android:apk`; npm runs scripts through cmd.exe on Windows, where `./gradlew` does not work.
import {spawnSync} from 'node:child_process';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const cwd = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'android');
const windows = process.platform === 'win32';
// Node runs a .bat file only through a shell, which does not look in cwd, so the wrapper goes by its full, quoted path.
const command = windows ? `"${path.join(cwd, 'gradlew.bat')}"` : './gradlew';
const result = spawnSync(command, process.argv.slice(2), {cwd, stdio:'inherit', shell:windows});
if (result.error) console.error(result.error.message);
process.exit(result.status ?? 1);
