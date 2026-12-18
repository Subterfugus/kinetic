// Passphrase vault: the journal is encrypted at rest, locked after a reload, and opens only with the right passphrase.
import fs from 'node:fs';
import {test,expect,openApp,ready,go,storedJournal,sampleJournal} from './fixtures.js';

const PASS='correct horse battery staple';

async function enableLock(page){
 await go(page,'settings');
 await page.getByRole('button',{name:'Enable passphrase lock'}).click();
 const dialog=page.locator('#modal');
 await expect(dialog.getByRole('heading',{name:'Set a passphrase lock'})).toBeVisible();
 await dialog.getByLabel('Passphrase',{exact:true}).fill(PASS);
 await dialog.getByLabel('Confirm passphrase').fill(PASS);
 await dialog.getByRole('button',{name:'Save'}).click();
 await expect(dialog).toHaveJSProperty('open',false);
 await expect(page.locator('#toast')).toHaveText('Passphrase lock on');
 await expect(page.locator('#set-storage summary .meta')).toHaveText('On');
}

test('enabling the lock encrypts the journal; reload shows the lock screen; wrong passphrase fails, right one opens',async({page})=>{
 test.slow();// PBKDF2 with 600,000 iterations runs several times.
 await openApp(page,{journal:sampleJournal()});
 await enableLock(page);

 const stored=await storedJournal(page);
 expect(stored).toMatchObject({encrypted:true,algorithm:'AES-GCM-256/PBKDF2-SHA256'});
 expect(JSON.stringify(stored)).not.toContain('Chicken rice bowl');

 await page.reload();
 await expect(page.getByRole('heading',{name:'Unlock journal'})).toBeVisible();
 // No journal content is on the page while locked.
 await expect(page.locator('.shell')).toHaveCount(0);
 await expect(page.getByRole('button',{name:'Quick log'})).toHaveCount(0);

 const box=page.locator('#unlock-form').getByLabel('Passphrase');
 await box.fill('this is the wrong one');
 await page.getByRole('button',{name:'Unlock journal'}).click();
 await expect(page.locator('#unlock-form').getByRole('alert')).toHaveText('That passphrase doesn’t unlock this journal. Check it and try again.');
 await expect(page.getByRole('heading',{name:'Unlock journal'})).toBeVisible();

 await box.fill(PASS);
 await page.getByRole('button',{name:'Unlock journal'}).click();
 await ready(page);
 // Unlocking returns to the page that was open.
 await expect(page.locator('#main h1')).toHaveText('Settings');
 await go(page,'overview');
 await expect(page.locator('.metric').filter({hasText:'Calories today'})).toContainText('640');

 // New records keep being written encrypted.
 await go(page,'calories');
 await page.locator('#main').getByRole('button',{name:'Add calories'}).click();
 await page.locator('#modal').getByLabel('Calories (kcal)').fill('300');
 await page.locator('#modal').getByLabel('Description · optional').fill('Yogurt');
 await page.locator('#modal').getByRole('button',{name:'Save'}).click();
 await expect(page.locator('#main').getByText('Yogurt')).toBeVisible();
 const after=await storedJournal(page);
 expect(after.encrypted).toBe(true);
 expect(JSON.stringify(after)).not.toContain('Yogurt');
});

test('Lock journal locks without a reload, and a too-short passphrase is refused',async({page})=>{
 test.slow();
 await openApp(page,{journal:sampleJournal()});
 await enableLock(page);
 await page.getByRole('button',{name:'Lock journal'}).click();
 await expect(page.getByRole('heading',{name:'Unlock journal'})).toBeVisible();
 const box=page.locator('#unlock-form').getByLabel('Passphrase');
 // minlength=12 stops the form before any decryption is tried.
 await box.fill('short');
 await page.getByRole('button',{name:'Unlock journal'}).click();
 expect(await box.evaluate(el=>el.validity.tooShort)).toBe(true);
 await expect(page.getByRole('heading',{name:'Unlock journal'})).toBeVisible();
 await box.fill(PASS);
 await page.getByRole('button',{name:'Unlock journal'}).click();
 await ready(page);
});

test('mismatched passphrases do not enable the lock',async({page})=>{
 await openApp(page,{hash:'#settings'});
 await page.getByRole('button',{name:'Enable passphrase lock'}).click();
 const dialog=page.locator('#modal');
 await dialog.getByLabel('Passphrase',{exact:true}).fill(PASS);
 await dialog.getByLabel('Confirm passphrase').fill(PASS+'!');
 await dialog.getByRole('button',{name:'Save'}).click();
 await expect(dialog.locator('.error')).toHaveText('The passphrases do not match.');
 await dialog.getByRole('button',{name:'Cancel'}).click();
 expect((await storedJournal(page))?.encrypted).toBeFalsy();
});

test('locking keeps import Undo, and a restore clears it only if the encrypted journal is replaced',async({page})=>{
 test.slow();
 await openApp(page,{journal:sampleJournal()});
 const data=await storedJournal(page),map={'russian twist':'crunch'};
 const last={at:new Date().toISOString(),label:'weigh-ins',ids:{weights:[data.weights[0].id]},days:[]};
 await page.evaluate(async mem=>(await import('/store.js')).putRecord('state','import-memory',mem),{map,last});
 await enableLock(page);
 const memory=()=>page.evaluate(async pass=>{
  const raw=await (await import('/store.js')).getRecord('state','import-memory');
  return (await (await import('/vault.js')).decryptState(raw,pass)).state;
 },PASS);
 expect(await memory()).toEqual({map,last});
 const before=await storedJournal(page);
 data.weights[0].kg=90;
 const backup=JSON.stringify({format:'kinetic-backup',version:1,data});
 await page.getByRole('button',{name:'Restore a backup'}).click();
 const dialog=page.locator('#modal'),restore=dialog.getByRole('button',{name:'Restore',exact:true});
 await dialog.getByLabel('Kinetic backup file').setInputFiles({name:'backup.json',mimeType:'application/json',buffer:Buffer.from(backup)});
 await dialog.getByLabel('I understand this replaces the current journal.').check();
 // Fail just the import-memory write. Neither record should change.
 await page.evaluate(()=>{
  const put=IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put=function(value,key){
   if(key==='import-memory'){IDBObjectStore.prototype.put=put;throw new DOMException('quota','QuotaExceededError')}
   return put.call(this,value,key);
  };
 });
 await restore.click();
 await expect(dialog.locator('.error')).toContainText('out of storage');
 expect(await storedJournal(page)).toEqual(before);
 expect(await memory()).toEqual({map,last});
 await restore.click();
 await expect(page.locator('#toast')).toHaveText('Backup restored');
 expect(await memory()).toEqual({map,last:null});
});

test('an encrypted backup needs its passphrase to restore',async({page})=>{
 test.slow();
 await openApp(page,{journal:sampleJournal()});
 await enableLock(page);
 const downloading=page.waitForEvent('download');
 await page.getByRole('button',{name:'Export full backup'}).click();
 const file=await (await downloading).path();
 const backup=JSON.parse(fs.readFileSync(file,'utf8'));
 expect(backup.data.encrypted).toBe(true);
 expect(JSON.stringify(backup)).not.toContain('Chicken rice bowl');

 // Remove the lock and wipe, then restore the encrypted file.
 await page.getByRole('button',{name:'Remove lock'}).click();
 await page.locator('#modal').getByRole('button',{name:'Remove'}).click();
 await expect(page.locator('#toast')).toHaveText('Passphrase lock removed');
 await page.locator('[data-action="reset-journal"]').click();
 await page.locator('#modal').getByLabel('Type DELETE to confirm').fill('DELETE');
 await page.locator('#modal').getByRole('button',{name:'Delete everything'}).click();
 await expect(page.locator('#toast')).toHaveText('Journal reset');

 await page.getByRole('button',{name:'Restore a backup'}).click();
 const dialog=page.locator('#modal');
 await dialog.getByLabel('Kinetic backup file').setInputFiles(file);
 await dialog.getByLabel('I understand this replaces the current journal.').check();
 await dialog.getByLabel('Backup passphrase · only if encrypted').fill('not the passphrase');
 await dialog.getByRole('button',{name:'Restore',exact:true}).click();
 await expect(dialog.locator('.error')).toHaveText('The passphrase is incorrect or this backup is damaged.');
 expect((await storedJournal(page)).calories).toEqual([]);

 await dialog.getByLabel('Backup passphrase · only if encrypted').fill(PASS);
 await dialog.getByRole('button',{name:'Restore',exact:true}).click();
 await expect(page.locator('#toast')).toHaveText('Backup restored. The journal is now locked with the backup’s passphrase.');
 // Restoring an encrypted backup brings its lock back with it.
 expect((await storedJournal(page)).encrypted).toBe(true);
 await page.reload();
 await expect(page.getByRole('heading',{name:'Unlock journal'})).toBeVisible();
});

async function enableLock2(page){
 await go(page,'settings');
 await page.getByRole('button',{name:'Enable passphrase lock'}).click();
 const dialog=page.locator('#modal');
 await dialog.getByLabel('Passphrase',{exact:true}).fill(PASS);
 await dialog.getByLabel('Confirm passphrase').fill(PASS);
 await dialog.getByRole('button',{name:'Save'}).click();
 return dialog;
}

test('a copy that fails to re-encrypt is named, the lock is not reported as on, and Try again finishes it',async({page})=>{
 test.slow();
 await openApp(page,{journal:sampleJournal()});
 await page.evaluate(async()=>{
  const s=await import('/store.js');
  await s.putRecord('state','ai-chats',{version:1,chats:[]});
  await s.putRecord('state','import-memory',{names:{}});
  // Writes of the chats record fail, as on a full or blocked storage.
  const put=IDBObjectStore.prototype.put;window.__put=put;
  IDBObjectStore.prototype.put=function(value,key){if(key==='ai-chats')throw new DOMException('Quota exceeded','QuotaExceededError');return put.call(this,value,key)};
 });
 const dialog=await enableLock2(page);
 await expect(dialog.getByRole('heading',{name:'Some data is still unencrypted'})).toBeVisible();
 await expect(dialog.locator('[data-relock-failed]')).toContainText('coach chats');
 await expect(dialog.locator('[data-relock-failed]')).not.toContainText('import history');
 await expect(page.locator('#toast')).not.toHaveText('Passphrase lock on');
 const read=key=>page.evaluate(async k=>{const s=await import('/store.js');return s.getRecord('state',k)},key);
 expect((await read('ai-chats')).encrypted).toBeFalsy();
 expect((await read('import-memory')).encrypted).toBe(true);
 // Still failing: the dialog stays and says so.
 await dialog.getByRole('button',{name:'Try again'}).click();
 await expect(dialog.locator('#modal-error')).toContainText('Still not encrypted: coach chats');
 // Storage works again.
 await page.evaluate(()=>{IDBObjectStore.prototype.put=window.__put});
 await dialog.getByRole('button',{name:'Try again'}).click();
 await expect(dialog).toHaveJSProperty('open',false);
 await expect(page.locator('#toast')).toHaveText('Passphrase lock on. Everything is encrypted.');
 expect((await read('ai-chats')).encrypted).toBe(true);
 expect((await storedJournal(page)).encrypted).toBe(true);
});

test('locking from another tab or with Lock journal closes the recap and clears toasts',async({page,context})=>{
 test.slow();
 await openApp(page,{journal:sampleJournal(),hash:'#progress'});
 await page.locator('[data-action^="open-recap"]').first().click();
 await expect(page.locator('.recap')).toBeVisible();
 await page.evaluate(async()=>{const ui=await import('/ui.js');ui.toast('Logged Chicken rice bowl',()=>{})});
 await expect(page.locator('#toast')).toContainText('Chicken rice bowl');

 const other=await context.newPage();
 await other.goto('/');await ready(other);
 const dialog=await enableLock2(other);
 await expect(dialog).toHaveJSProperty('open',false);

 await expect(page.getByRole('heading',{name:'Unlock journal'})).toBeVisible();
 await expect(page.locator('.recap')).toHaveCount(0);
 await expect(page.locator('#toast')).toBeHidden();
 await expect(page.locator('#toast')).toHaveText('');
 await page.keyboard.press('ArrowRight');
 await expect(page.locator('.recap')).toHaveCount(0);
 expect(await page.evaluate(()=>document.body.classList.contains('recap-open'))).toBe(false);

 // Lock journal in the other tab: its toast and Undo go too.
 await other.evaluate(async()=>{const ui=await import('/ui.js');ui.toast('Logged Chicken rice bowl',()=>{})});
 await other.getByRole('button',{name:'Lock journal'}).click();
 await expect(other.getByRole('heading',{name:'Unlock journal'})).toBeVisible();
 await expect(other.locator('#toast')).toHaveText('');
 await expect(other.locator('#toast .toast-action')).toHaveCount(0);
});
