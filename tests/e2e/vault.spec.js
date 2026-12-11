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
 await expect(page.locator('#set-storage .row').filter({hasText:'Passphrase lock'})).toContainText('Enabled');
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
 await page.locator('#main .page-head').getByRole('button',{name:'Add calories'}).click();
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
