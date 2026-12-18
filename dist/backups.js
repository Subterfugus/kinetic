import {getRecord, recordKeys, isPoint, deleteRecord, POINT_LIMIT} from './store.js';
import {decryptState, decryptWithVault} from './vault.js';
import {validateState} from './validation.js';
import {esc, field, icon, modal, toast} from './ui.js';

export const MAX_BACKUP = 200 * 1024 * 1024;
export const backupFields = restoring =>
  '<div class="field"><label for="backup-file">Kinetic backup file</label>' +
  '<input id="backup-file" name="file" type="file" accept="application/json,.json" required>' +
  `<small>Up to 200 MB. ${restoring ? 'Restoring replaces every record on this device.' : 'Verification leaves your journal unchanged.'}</small></div>` +
  field('passphrase', 'Backup passphrase · only if encrypted', '', 'password', 'autocomplete="off"');

// Both paths read the actual file. Only Restore may offer a partial repair or adopt a passphrase.
export async function readBackup(fd) {
  const file = fd.get('file');
  if (!file || !file.size) throw Error('Choose a backup file.');
  if (file.size > MAX_BACKUP) throw Error('Choose a backup file under 200 MB.');
  const text = await file.text();
  let backup;
  try {
    backup = JSON.parse(text);
  } catch {
    throw Error('This is not valid JSON.');
  }
  if (backup?.format !== 'kinetic-backup' || backup.version !== 1 || !backup.data || typeof backup.data !== 'object')
    throw Error('This is not a supported Kinetic backup.');
  const {data, exportedAt} = backup;
  if (!data.encrypted) return {state: data, exportedAt};
  if (!fd.get('passphrase')) throw Error('This backup is encrypted. Enter the passphrase it was made with.');
  return {...(await decryptState(data, fd.get('passphrase'))), exportedAt};
}

const sections = {
  sessions: 'Workouts', calories: 'Food entries', weights: 'Weigh-ins', photos: 'Photos',
  draft: 'Active workout', program: 'Training plan', schedule: 'Scheduled workouts', routines: 'Routines',
  cardio: 'Cardio sessions', measurements: 'Measurements', bodyfat: 'Body fat readings', wellbeing: 'Recovery logs',
  water: 'Drinks', fasting: 'Fasts', foods: 'Foods', recipes: 'Recipes', savedMeals: 'Saved meals',
  goals: 'Goals', nextLoads: 'Planned loads', calorieDays: 'Calorie days'
};
function summary(state) {
  const rows = Object.entries(sections).map(([key, label]) => {
    const n = Array.isArray(state[key]) ? state[key].length : Number(!!state[key]);
    return n ? `<div><dt>${label}</dt><dd>${n.toLocaleString()}</dd></div>` : '';
  });
  return `<dl class="backup-counts">${rows.join('') || '<div><dt>Journal records</dt><dd>0</dd></div>'}</dl>`;
}
function dateTime(value) {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toLocaleString(undefined, {dateStyle: 'medium', timeStyle: 'short'}) : '';
}
export function verifyBackup() {
  const d = modal('Verify backup', backupFields(false), async (fd, form) => {
    const {state, vault, exportedAt} = await readBackup(fd);
    if (!form.isConnected || !d.open) return;
    const journal = validateState(state),
      when = typeof exportedAt === 'string' && dateTime(exportedAt);
    modal('Backup verified',
      `<div class="backup-verified"><strong>${icon('check')} All records are readable</strong><p>${vault ? 'Encrypted' : 'Unencrypted'} backup${when ? ' · ' + esc(when) : ''}</p></div>` +
      summary(journal) + '<p class="meta">Your journal is unchanged.</p>', () => {}, {submit:'Done'});
    d.querySelector('.modal-footer [data-close]').remove();
  }, {submit:'Verify'});
}

const reasons = {
  import: 'Before importing records', restore: 'Before restoring a backup', coach: 'Before coach changes', recovery: 'Before journal recovery',
  schedule: 'Before a schedule change', program: 'Before a program change'
};
function pointLabel(key) {
  const [, at, reason] = key.split(':');
  return `<strong>${esc(reasons[reason] || 'Before a journal change')}</strong><span class="meta">${esc(dateTime(+at))}</span>`;
}
export async function recoveryPoints(C) {
  const d = modal('Recovery points',
    `<p class="meta">This device keeps up to ${POINT_LIMIT} copies before major changes. Export a backup to keep a copy elsewhere.</p><div class="backup-points"></div>`,
    () => {}, {submit:'Done'});
  d.querySelector('.modal-footer [data-close]').remove();
  const list = d.querySelector('.backup-points'),
    keys = (await recordKeys('state')).filter(isPoint).reverse();
  if (!list.isConnected || !d.open) return;
  list.innerHTML = keys.map((key, index) =>
    `<div><div>${pointLabel(key)}</div><button type="button" class="btn small" data-review="${index}">Review</button></div>`
  ).join('') || '<p>No copies yet. A restore, import or plan change will save one here.</p>';
  list.onclick = async e => {
    const b = e.target.closest('[data-review]');
    if (!b || b.disabled) return;
    b.disabled = true;
    const key = keys[b.dataset.review];
    const remove = () => C.confirm('Delete this recovery point?',
      'Your current journal will stay as it is. This copy will be lost.', async () => {
        await deleteRecord('state', key);
        await recoveryPoints(C);
      });
    try {
      const copy = await getRecord('state', key);
      if (!list.isConnected || !d.open) return;
      if (!copy) throw Error('This copy is no longer available.');
      const raw = copy.encrypted ? C.vault && await decryptWithVault(copy, C.vault) : copy;
      if (!list.isConnected || !d.open) return;
      if (!raw) throw Error('This copy needs its original passphrase.');
      const state = validateState(raw);
      modal('Review recovery point',
        `<div class="backup-point">${pointLabel(key)}</div>` + summary(state) +
        '<label class="check"><input type="checkbox" name="confirm" required>Replace the current journal and save it as a recovery point.</label>' +
        '<button type="button" class="btn small ghost" data-delete-point>Delete this copy</button>',
        async () => {
          await C.restore(state, C.vault, {point:'recovery'});
          toast('Journal recovered');
        }, {submit:'Recover', danger:true});
      d.querySelector('[data-delete-point]').onclick = remove;
    } catch (err) {
      if (list.isConnected && d.open) {
        const out = d.querySelector('.error');
        out.innerHTML = esc(err.message) + ' <button type="button" class="btn small" data-delete-point>Delete this copy</button>';
        out.querySelector('button').onclick = remove;
      }
    } finally {
      b.disabled = false;
    }
  };
}
