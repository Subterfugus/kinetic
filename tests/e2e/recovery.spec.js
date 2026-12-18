import {test,expect,openApp,storedJournal,sampleJournal,today,unfoldSettings} from './fixtures.js';

const backup = data => ({name:'backup.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({format:'kinetic-backup',version:1,data}))});
const button = (scope,name) => scope.getByRole('button',{name,exact:true});
async function restore(page,data){
 await button(page,'Restore a backup').click();
 const d=page.locator('#modal');
 await d.getByLabel('Kinetic backup file').setInputFiles(backup(data));
 await d.getByLabel('I understand this replaces the current journal.').check();
 await button(d,'Restore').click();
 await expect(d).not.toBeVisible();
 await expect(page.locator('#toast')).toHaveText('Backup restored');
}
const points = page => page.evaluate(async()=>{
 const store=await import('/store.js');
 return Promise.all((await store.recordKeys('state')).filter(store.isPoint).map(key=>store.getRecord('state',key)));
});

test('a restore in a second tab clears the first tab’s draft Undo',async({page,context})=>{
 const draft={id:'old',name:'Old journal workout',date:today(),startedAt:Date.now(),notes:'',restSeconds:120,exercises:[]};
 await openApp(page,{journal:{draft},hash:'#training'});
 await page.locator('#main [data-action="cancel-workout"]').first().click();
 const undo=button(page.locator('#toast'),'Undo');
 await expect(undo).toBeVisible();
 await undo.focus();
 const other=await context.newPage();
 await other.goto('/#settings');
 await unfoldSettings(other);
 const data=await storedJournal(other);
 data.sessions=sampleJournal().sessions;
 data.sessions[0].name='Different restored journal';
 await restore(other,data);
 await expect(page.locator('#main')).toContainText('Different restored journal');
 await expect(undo).toHaveCount(0);
 expect((await storedJournal(page)).draft).toBeNull();
});

test('recovery keeps the three previous journals, previews before replacing, and the replacement can be recovered too',async({page})=>{
 await openApp(page,{journal:sampleJournal(),hash:'#settings'});
 const data=await storedJournal(page);
 for(const kg of [71,72,73,74]){
  data.weights[0].kg=kg;
  await restore(page,data);
 }
 expect((await points(page)).map(j=>j.weights[0].kg)).toEqual([71,72,73]);
 await button(page,'Recovery points').click();
 const d=page.locator('#modal');
 await expect(button(d,'Review')).toHaveCount(3);
 await button(d,'Review').first().click();
 await expect(d.locator('.backup-counts')).toContainText('Workouts1');
 await button(d,'Recover').click();
 expect((await storedJournal(page)).weights[0].kg).toBe(74);
 await d.getByRole('checkbox').check();
 await button(d,'Recover').click();
 await expect(page.locator('#toast')).toHaveText('Journal recovered');
 expect((await storedJournal(page)).weights[0].kg).toBe(73);
 expect((await points(page)).map(j=>j.weights[0].kg)).toEqual([72,73,74]);
 await button(page,'Recovery points').click();
 await button(d,'Review').first().click();
 await button(d,'Delete this copy').click();
 await button(d,'Delete').click();
 await expect(button(d,'Review')).toHaveCount(2);
 await button(d,'Done').click();
 await page.locator('[data-action="reset-journal"]').click();
 await d.getByLabel('Type DELETE to confirm').fill('DELETE');
 await button(d,'Delete everything').click();
 await expect(page.locator('#toast')).toHaveText('Journal reset');
 expect(await points(page)).toEqual([]);
});

test('verification reads the exported file and rejects damaged records without modifying the journal',async({page})=>{
 await openApp(page,{journal:sampleJournal(),hash:'#settings'});
 const before=await storedJournal(page);
 const download=page.waitForEvent('download');
 await button(page,'Export full backup').click();
 const file=await (await download).path();
 await button(page,'Verify backup').click();
 const d=page.locator('#modal');
 await d.getByLabel('Kinetic backup file').setInputFiles(backup({...before,extra:true}));
 await button(d,'Verify').click();
 await expect(d.getByRole('alert')).toContainText('Unexpected backup field');
 await d.getByLabel('Kinetic backup file').setInputFiles(file);
 await button(d,'Verify').click();
 await expect(d.getByRole('heading')).toHaveText('Backup verified');
 await expect(d.locator('.backup-counts')).toContainText('Weigh-ins1');
 await button(d,'Done').click();
 expect(await storedJournal(page)).toEqual(before);
 expect(await points(page)).toEqual([]);
});

test('recovery copies follow the lock and verifying an encrypted export requires its passphrase',async({page})=>{
 await openApp(page,{journal:sampleJournal(),hash:'#settings'});
 await restore(page,{...await storedJournal(page),sessions:[]});
 const pass='a test backup phrase',d=page.locator('#modal');
 await button(page,'Enable passphrase lock').click();
 await d.getByLabel('Passphrase',{exact:true}).fill(pass);
 await d.getByLabel('Confirm passphrase').fill(pass);
 await button(d,'Save').click();
 await expect(page.locator('#toast')).toHaveText('Passphrase lock on');
 const before=await storedJournal(page);
 expect(await points(page)).toMatchObject([{encrypted:true,salt:before.salt}]);
 const download=page.waitForEvent('download');
 await button(page,'Export full backup').click();
 const file=await (await download).path();
 await button(page,'Verify backup').click();
 await d.getByLabel('Kinetic backup file').setInputFiles(file);
 await button(d,'Verify').click();
 await expect(d.getByRole('alert')).toContainText('encrypted');
 await d.getByLabel('Backup passphrase').fill(pass);
 await button(d,'Verify').click();
 await expect(d.getByRole('heading')).toHaveText('Backup verified');
 await expect(d.locator('.backup-counts')).not.toContainText('Workouts');
 await button(d,'Done').click();
 expect(await storedJournal(page)).toEqual(before);
 await button(page,'Recovery points').click();
 await button(d,'Review').click();
 await expect(d.locator('.backup-counts')).toContainText('Workouts1');
});
test('a failed replacement preserves the journal, import metadata and the oldest recovery point',async({page})=>{
 await openApp(page,{journal:sampleJournal(),hash:'#settings'});
 const data=await storedJournal(page);
 for(const kg of [71,72,73]){
  data.weights[0].kg=kg;
  await restore(page,data);
 }
 const copies=await points(page),before=await storedJournal(page);
 const memory={map:{bench:'bench-press'},last:{ids:{weights:['w-1']},at:new Date().toISOString()}};
 await page.evaluate(async memory=>{
  const store=await import('/store.js');
  await store.putRecord('state','import-memory',memory);
  const put=IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put=function(value,key){
   if(key==='import-memory'){
    IDBObjectStore.prototype.put=put;
    throw new DOMException('quota','QuotaExceededError');
   }
   return put.apply(this,arguments);
  };
 },memory);
 await button(page,'Restore a backup').click();
 const d=page.locator('#modal');
 await d.getByLabel('Kinetic backup file').setInputFiles(backup({...data,weights:[]}));
 await d.getByRole('checkbox').check();
 await button(d,'Restore').click();
 await expect(d.getByRole('alert')).toContainText('out of storage');
 expect(await points(page)).toEqual(copies);
 expect(await storedJournal(page)).toEqual(before);
 expect(await page.evaluate(async()=>(await import('/store.js')).getRecord('state','import-memory'))).toEqual(memory);
});
