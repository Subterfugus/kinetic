// Round 3 fixes (b): focus mode keeps a real focus after Skip/Previous, the rest timer's value is readable and changes are
// announced, a short fast's Undo works inside the Fasting dialog, a failed re-encryption is reported with a retry, locking
// clears the recap and toasts, and an oversized backup isn't counted.
import {test,expect,openApp,ready,go,storedJournal,sampleJournal,today,PREFS_KEY} from './fixtures.js';

const PASS='correct horse battery staple';
const set=(id,o={})=>({id,reps:8,load:60,duration:0,distance:0,resistance:'',rpe:null,rir:null,warmup:false,done:false,...o});
const item=(id,exerciseId)=>({id,exerciseId,sets:[set(id+'-a'),set(id+'-b')],targetReps:8,targetDuration:null,superset:'',notes:''});
const draft=()=>({id:'d-1',name:'Live',date:today(),startedAt:Date.now(),notes:'',restSeconds:120,exercises:[item('i-1','bench-press'),item('i-2','barbell-squat')]});
const active=page=>page.evaluate(()=>{const a=document.activeElement;return {tag:a?.tagName,f:a?.dataset?.f||'',inFocus:!!a?.closest('.focus')}});

async function enableLock(page){
 await go(page,'settings');
 await page.getByRole('button',{name:'Enable passphrase lock'}).click();
 const dialog=page.locator('#modal');
 await dialog.getByLabel('Passphrase',{exact:true}).fill(PASS);
 await dialog.getByLabel('Confirm passphrase').fill(PASS);
 await dialog.getByRole('button',{name:'Save'}).click();
 return dialog;
}

test.describe('focus mode keeps a usable focus',()=>{
 test('Skip to the last exercise and Previous to the first leave focus on Done, and Escape closes',async({page})=>{
  await openApp(page,{journal:{draft:draft()},hash:'#training'});
  await page.locator('[data-action="focus-open"]').click();
  await page.locator('.focus [data-f="skip"]').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.focus h1')).toHaveText(/squat/i);
  await expect(page.locator('.focus [data-f="skip"]')).toBeDisabled();
  await expect(page.locator('.focus [data-f="done"]')).toBeFocused();
  // Previous back to the first exercise: Previous is now disabled, so focus goes to Done again.
  await page.locator('.focus [data-f="prev"]').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.focus h1')).toHaveText(/bench/i);
  await expect(page.locator('.focus [data-f="prev"]')).toBeDisabled();
  await expect(page.locator('.focus [data-f="done"]')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('.focus')).toHaveCount(0);
 });

 test('Escape closes focus mode even when the focus is on the body, and Tab from the body goes back in',async({page})=>{
  await openApp(page,{journal:{draft:draft()},hash:'#training'});
  await page.locator('[data-action="focus-open"]').click();
  await page.evaluate(()=>document.activeElement.blur());
  expect((await active(page)).tag).toBe('BODY');
  await page.keyboard.press('Tab');
  expect((await active(page)).inFocus).toBe(true);
  await page.evaluate(()=>document.activeElement.blur());
  await page.keyboard.press('Escape');
  await expect(page.locator('.focus')).toHaveCount(0);
 });
});

test.describe('rest timer',()=>{
 test('the current time is readable, +30 s is announced once, and a restart is announced',async({page})=>{
  await page.clock.install();
  await openApp(page,{journal:{draft:draft()},prefs:{autoRest:true},hash:'#training'});
  await page.locator('[data-set="i-1-a"] [data-set-field="done"]').click();
  const timer=page.locator('.timer [role=timer]'),status=page.locator('.timer [role=status]');
  await expect(timer).toHaveAccessibleName(/^Rest timer, 2:00 left$/);
  await expect(status).toHaveText('Rest timer started, 2:00');
  await page.locator('.timer [data-action="timer-add:30"]').click();
  await expect(timer).toHaveAccessibleName(/^Rest timer, 2:(30|29) left$/);
  await expect(status).toHaveText(/^Rest extended to 2:(30|29)$/);
  // Each second updates the label, not the live region.
  await page.clock.runFor(3000);
  await expect(timer).toHaveAccessibleName(/^Rest timer, 2:2\d left$/);
  await expect(status).toHaveText(/^Rest extended to 2:(30|29)$/);
  // A new set restarts the rest, and that is said too.
  await page.locator('[data-set="i-1-b"] [data-set-field="done"]').click();
  await expect(status).toHaveText('Rest timer started, 2:00');
  await expect(timer).toHaveAccessibleName('Rest timer, 2:00 left');
 });
});

test('ending a fast under a minute from the Fasting dialog offers Undo inside the dialog',async({page})=>{
 await openApp(page,{journal:{profile:{trackWater:true,trackFasting:true}}});
 await page.locator('.fast-card [data-action="fast-open"]').click();
 const dialog=page.locator('#modal');
 await dialog.locator('[data-action="fast-start"]').click();
 await expect(dialog.locator('[data-action="fast-end"]')).toBeVisible();
 await dialog.locator('[data-action="fast-end"]').click();
 const undo=dialog.getByRole('button',{name:'Undo'});
 await expect(dialog.locator('.fast-removed')).toContainText('Fast removed: it was under a minute');
 await expect(undo).toBeFocused();
 expect((await storedJournal(page)).fasting).toHaveLength(0);
 await page.keyboard.press('Enter');
 await expect(dialog).toHaveJSProperty('open',true);
 await expect(dialog.locator('[data-action="fast-end"]')).toBeVisible();
 const f=(await storedJournal(page)).fasting;
 expect(f).toHaveLength(1);expect(f[0].end==null).toBe(true);
});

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
 const dialog=await enableLock(page);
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
 const dialog=await enableLock(other);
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
