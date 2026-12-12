// A save that fails (storage full) never loses what is on the screen.
import {test,openApp,expect,storedJournal} from './fixtures.js';

const today=()=>new Date().toLocaleDateString('en-CA');

const set=(id,load,reps,o={})=>({id,reps,load,duration:0,distance:0,resistance:'',rpe:null,rir:null,warmup:false,done:false,...o});

const live=(sets=[set('a',80,8,{done:true,rir:2}),set('b',80,8)])=>({id:'d-1',name:'Live',date:today(),startedAt:Date.now(),notes:'',restSeconds:120,exercises:[{id:'i-1',exerciseId:'bench-press',sets,targetReps:8,range:[6,10],targetRir:2,rest:210,targetLoad:80,targetDuration:null,superset:'',notes:''}]});

test.describe('failed saves',()=>{
 test.use({allowedConsoleErrors:[/quota|QuotaExceeded/]});
 test('a failed Finish followed by a queued draft save keeps the workout',async({page})=>{
  await openApp(page,{journal:{draft:live()},hash:'#training'});
  // Journal write 1 (draft save from typing) is held open 1 s and succeeds; write 2 (Finish) fails; later writes are normal.
  // Only puts of the journal count: each save also writes its revision id ('journal-rev') in the same transaction.
  await page.evaluate(()=>{const put=IDBObjectStore.prototype.put;let n=0;IDBObjectStore.prototype.put=function(...a){if(a[1]!=='journal')return put.apply(this,a);n++;
   if(n===1){const r=put.apply(this,a),end=Date.now()+1000,spin=()=>{if(Date.now()>end)return;this.count().onsuccess=spin};spin();return r}
   if(n===2){IDBObjectStore.prototype.put=put;throw new DOMException('quota','QuotaExceededError')}
   return put.apply(this,a)}});
  const notes=page.locator('[data-draft-field="notes"]');
  await page.locator('.workout-details>summary').click();
  await notes.pressSequentially('ab',{delay:30});
  await page.locator('#main [data-action="finish-workout"]').first().click();
  await expect(page.locator('#toast')).toContainText('could not be saved');
  await page.waitForTimeout(1500);
  const j=await storedJournal(page);
  // Either the draft is still there, or the session was saved: the workout must not vanish.
  expect({draft:!!j.draft,sessions:j.sessions.length}).not.toEqual({draft:false,sessions:0});
 });
});

const failNextWrite=page=>page.evaluate(()=>{const put=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(){IDBObjectStore.prototype.put=put;throw new DOMException('quota','QuotaExceededError')}});

test.describe('failed saves while typing',()=>{
 test.use({allowedConsoleErrors:[/quota|QuotaExceeded/]});
 for(const [label,sel,open] of [['workout notes','[data-draft-field="notes"]',true],['exercise notes','[data-item-field="notes"]',true],['reps','[data-set="b"] [data-set-field="reps"]',false]]){
  test('focus stays in '+label+' after a failed save',async({page})=>{
   await openApp(page,{journal:{draft:live()},hash:'#training'});
   const f=page.locator(sel);
   if(open)await f.evaluate(el=>el.closest('details').open=true);
   await f.focus();
   await failNextWrite(page);
   await page.keyboard.type('9');
   await expect(page.locator('#toast')).toContainText('could not be saved');
   await expect(page.locator(sel)).toBeFocused();
  });
 }
});

const live2=(sets=[set('a',80,8),set('b',80,8),set('c',80,8)])=>({id:'d-1',name:'Live',date:today(),startedAt:Date.now(),notes:'',restSeconds:120,exercises:[{id:'i-1',exerciseId:'bench-press',sets,targetReps:8,range:[6,10],targetRir:2,rest:210,targetLoad:80,targetDuration:null,superset:'',notes:''}]});

const done=(page,id)=>page.locator(`[data-set="${id}"] [data-set-field="done"]`);

test.describe('failed saves',()=>{
 test.use({allowedConsoleErrors:[/quota|QuotaExceeded/]});
 test('after a failed tick the list shows what was saved, so Finish keeps what the screen shows',async({page})=>{
  await openApp(page,{journal:{draft:live2()},hash:'#training'});
  await failNextWrite(page);
  await done(page,'a').click(); // click, not check(): check() clicks again when the box ends up unticked
  await expect(page.locator('#toast')).toContainText('could not be saved');
  await expect(done(page,'a')).not.toBeChecked();
  await done(page,'b').click();
  await expect.poll(async()=>(await storedJournal(page)).draft.exercises[0].sets.map(s=>s.done)).toEqual([false,true,false]);
 });
 test('a save queued behind a failing one keeps both changes in memory and storage',async({page})=>{
  await openApp(page,{journal:{draft:live2()},hash:'#training'});
  // The next journal write stays open for 1.5 s, then fails, so a second save queues behind it.
  await page.evaluate(()=>{const put=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(...a){IDBObjectStore.prototype.put=put;const r=put.apply(this,a),t=this.transaction,end=Date.now()+1500,spin=()=>{if(Date.now()>end){t.abort();return}this.count().onsuccess=spin};spin();return r}});
  await done(page,'a').click();
  await done(page,'b').click();
  await expect(page.locator('#toast')).toContainText('could not be saved');
  await expect.poll(async()=>(await storedJournal(page)).draft.exercises[0].sets.map(s=>s.done)).toEqual([true,true,false]);
  await expect(done(page,'a')).toBeChecked();
  await expect(done(page,'b')).toBeChecked();
 });
 test('focus mode: Undo works again after its save fails',async({page})=>{
  await openApp(page,{journal:{draft:live2()},hash:'#training'});
  await page.locator('[data-action="focus-open"]').click();
  await page.locator('.focus [data-f="done"]').click();
  await expect.poll(async()=>(await storedJournal(page)).draft.exercises[0].sets[0].done).toBe(true);
  await failNextWrite(page);
  await page.locator('.focus [data-f="undo"]').click();
  await expect(page.locator('#toast')).toContainText('could not be saved');
  await page.locator('.focus [data-f="undo"]').click();
  await expect.poll(async()=>(await storedJournal(page)).draft.exercises[0].sets[0].done).toBe(false);
 });
});
