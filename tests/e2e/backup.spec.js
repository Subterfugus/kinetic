// Backups: a full export restores into an emptied journal, and a bad file never replaces the journal.
import fs from 'node:fs';
import {test,expect,openApp,ready,go,storedJournal,sampleJournal,today,PREFS_KEY} from './fixtures.js';

async function exportBackup(page){
 await go(page,'settings');
 const downloading=page.waitForEvent('download');
 await page.getByRole('button',{name:'Export full backup'}).click();
 const download=await downloading;
 expect(download.suggestedFilename()).toBe('kinetic-backup-'+today()+'.json');
 const file=await download.path();
 return {file,backup:JSON.parse(fs.readFileSync(file,'utf8'))};
}

async function openRestore(page){
 await go(page,'settings');
 await page.getByRole('button',{name:'Restore a backup'}).click();
 const dialog=page.locator('#modal');
 await expect(dialog.getByRole('heading',{name:'Restore a full backup'})).toBeVisible();
 return dialog;
}

test('full backup round-trip: export, delete the journal, restore',async({page})=>{
 await openApp(page,{journal:sampleJournal()});
 const {file,backup}=await exportBackup(page);
 expect(backup).toMatchObject({format:'kinetic-backup',version:1});
 expect(backup.data.calories[0]).toMatchObject({kcal:640,protein:42});
 expect(backup.data.sessions[0].name).toBe('Seeded push day');
 await expect(page.locator('#toast')).toHaveText('Backup downloaded');
 const short=new Date().toLocaleDateString('en-US',{month:'short',day:'numeric'});
 await expect(page.locator('#set-backup summary')).toContainText('Last backup: '+short);

 // Wipe the journal through Settings → Delete this device's journal.
 await page.locator('[data-action="reset-journal"]').click();
 const confirm=page.locator('#modal');
 await confirm.getByLabel('Type DELETE to confirm').fill('DELETE');
 await confirm.getByRole('button',{name:'Delete everything'}).click();
 await expect(page.locator('#toast')).toHaveText('Journal reset');
 const wiped=await storedJournal(page);
 expect([wiped.calories.length,wiped.sessions.length,wiped.weights.length]).toEqual([0,0,0]);

 const dialog=await openRestore(page);
 await dialog.getByLabel('Kinetic backup file').setInputFiles(file);
 await dialog.getByLabel('I understand this replaces the current journal.').check();
 await dialog.getByRole('button',{name:'Restore',exact:true}).click();
 await expect(dialog).toHaveJSProperty('open',false);
 await expect(page.locator('#toast')).toHaveText('Backup restored');

 // The restore is on disk, not only in memory.
 await page.reload();
 await ready(page);
 const restored=await storedJournal(page);
 expect(restored.calories).toEqual(backup.data.calories);
 expect(restored.weights).toEqual(backup.data.weights);
 expect(restored.sessions).toEqual(backup.data.sessions);
 await go(page,'calories');
 await expect(page.getByText('Chicken rice bowl')).toBeVisible();
 await go(page,'training');
 await expect(page.getByText('Seeded push day')).toBeVisible();
});

test('a backup restores into a brand-new browser profile',async({page,browser},testInfo)=>{
 await openApp(page,{journal:sampleJournal()});
 const {file}=await exportBackup(page);

 // A second, empty context: a different device as far as storage is concerned.
 const {viewport,deviceScaleFactor,isMobile,hasTouch,userAgent}=testInfo.project.use;
 const other=await browser.newContext({baseURL:testInfo.project.use.baseURL,viewport,deviceScaleFactor,isMobile,hasTouch,userAgent,serviceWorkers:'block'});
 // Turn the daily update check off so nothing tries to reach the internet.
 await other.addInitScript(key=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify({updateCheck:false}))},PREFS_KEY);
 const fresh=await other.newPage();
 const errors=[];fresh.on('pageerror',e=>errors.push(e.message));fresh.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
 try{
  await fresh.goto('/');
  // First-run setup appears on the empty profile; skip it, then restore.
  await fresh.getByRole('button',{name:'Skip setup'}).click();
  const dialog=await openRestore(fresh);
  await dialog.getByLabel('Kinetic backup file').setInputFiles(file);
  await dialog.getByLabel('I understand this replaces the current journal.').check();
  await dialog.getByRole('button',{name:'Restore',exact:true}).click();
  await expect(fresh.locator('#toast')).toHaveText('Backup restored');
  await go(fresh,'overview');
  await expect(fresh.locator('.metric').filter({hasText:'Calories today'})).toContainText('640');
  await expect(fresh.locator('.metric').filter({hasText:'Latest weight'})).toContainText('81.4');
  expect(errors).toEqual([]);
 }finally{await other.close()}
});

test('invalid backup files are rejected and the journal is left untouched',async({page})=>{
 await openApp(page,{journal:sampleJournal()});
 const before=await storedJournal(page);
 const valid={format:'kinetic-backup',version:1,exportedAt:new Date().toISOString(),data:before};
 const cases=[
  ['not-json.json','{ this is not json','This is not valid JSON.'],
  ['other-app.json',JSON.stringify({format:'someone-else',version:1,data:{}}),'This is not a supported Kinetic backup.'],
  // A file holding only null once showed "Cannot read properties of null".
  ['null.json','null','This is not a supported Kinetic backup.'],
  ['future.json',JSON.stringify({...valid,data:{...before,version:2}}),'Unsupported backup version.'],
  ['prototype.json','{"format":"kinetic-backup","version":1,"data":{"version":1,"__proto__":{"polluted":true}}}','Unsafe backup key.']
 ];
 const dialog=await openRestore(page);
 await dialog.getByLabel('I understand this replaces the current journal.').check();
 for(const [name,body,message] of cases){
  await dialog.getByLabel('Kinetic backup file').setInputFiles({name,mimeType:'application/json',buffer:Buffer.from(body)});
  await dialog.getByRole('button',{name:'Restore',exact:true}).click();
  await expect(dialog.locator('.error'),name).toHaveText(message);
  await expect(dialog).toHaveJSProperty('open',true);
 }
 await dialog.getByRole('button',{name:'Cancel'}).click();
 // A backup with records this version can't read is never restored silently: it asks first, naming what it would leave out.
 const partial=[
  ['bad-record.json',JSON.stringify({...valid,data:{...before,calories:[{id:'x',date:today(),kcal:-5,description:''}]}}),'Calories is outside the allowed range.'],
  ['extra-field.json',JSON.stringify({...valid,data:{...before,evil:true}}),'Unexpected backup field.'],
 ];
 for(const [name,body,message] of partial){
  const restore=await openRestore(page);
  await restore.getByLabel('I understand this replaces the current journal.').check();
  await restore.getByLabel('Kinetic backup file').setInputFiles({name,mimeType:'application/json',buffer:Buffer.from(body)});
  await restore.getByRole('button',{name:'Restore',exact:true}).click();
  const ask=page.locator('#modal');
  await expect(ask.getByRole('heading',{name:'Restore the readable part of this backup?'}),name).toBeVisible();
  await expect(ask,name).toContainText(message);
  await ask.getByRole('button',{name:'Cancel'}).click();
 }
 expect(await storedJournal(page)).toEqual(before);
 expect(await page.evaluate(()=>({}).polluted)).toBeUndefined();
 await page.reload();
 await ready(page);
 await go(page,'calories');
 await expect(page.getByText('Chicken rice bowl')).toBeVisible();
});

test('a backup over the restore limit is saved but not counted, with a clear warning',async({page})=>{
 await openApp(page,{journal:sampleJournal()});
 await go(page,'settings');
 await page.evaluate(()=>{const real=Object.getOwnPropertyDescriptor(Blob.prototype,'size');Object.defineProperty(Blob.prototype,'size',{configurable:true,get(){return this.type===''?300*1024*1024:real.get.call(this)}})});
 const downloading=page.waitForEvent('download');
 await page.getByRole('button',{name:'Export full backup'}).click();
 await downloading;
 await expect(page.locator('#toast')).toContainText('over the 200 MB that Restore accepts');
 const prefs=await page.evaluate(k=>JSON.parse(localStorage.getItem(k)),PREFS_KEY);
 expect(prefs.lastBackup??null).toBeNull();
});
