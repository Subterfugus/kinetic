// Fixes from the training bug hunt: failed saves in the list view and focus mode, discard with a running timer,
// lb round trips, double-tapped Finish, the plate line for a first load, and the 1RM help text.
import {test,expect,openApp,storedJournal} from './fixtures.js';

const today=()=>new Date().toLocaleDateString('en-CA');
const set=(id,load,reps,o={})=>({id,reps,load,duration:0,distance:0,resistance:'',rpe:null,rir:null,warmup:false,done:false,...o});
const live=(sets=[set('a',80,8),set('b',80,8),set('c',80,8)])=>({id:'d-1',name:'Live',date:today(),startedAt:Date.now(),notes:'',restSeconds:120,exercises:[{id:'i-1',exerciseId:'bench-press',sets,targetReps:8,range:[6,10],targetRir:2,rest:210,targetLoad:80,targetDuration:null,superset:'',notes:''}]});
const failNextWrite=page=>page.evaluate(()=>{const put=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(){IDBObjectStore.prototype.put=put;throw new DOMException('quota','QuotaExceededError')}});
const done=(page,id)=>page.locator(`[data-set="${id}"] [data-set-field="done"]`);

test.describe('failed saves',()=>{
 test.use({allowedConsoleErrors:[/quota|QuotaExceeded/]});
 test('after a failed tick the list shows what was saved, so Finish keeps what the screen shows',async({page})=>{
  await openApp(page,{journal:{draft:live()},hash:'#training'});
  await failNextWrite(page);
  await done(page,'a').click(); // click, not check(): check() clicks again when the box ends up unticked
  await expect(page.locator('#toast')).toContainText('could not be saved');
  await expect(done(page,'a')).not.toBeChecked();
  await done(page,'b').click();
  await expect.poll(async()=>(await storedJournal(page)).draft.exercises[0].sets.map(s=>s.done)).toEqual([false,true,false]);
 });
 test('a save queued behind a failing one keeps both changes in memory and storage',async({page})=>{
  await openApp(page,{journal:{draft:live()},hash:'#training'});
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
  await openApp(page,{journal:{draft:live()},hash:'#training'});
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

test('discarding a workout stops the rest timer',async({page})=>{
 await openApp(page,{journal:{draft:live()},prefs:{autoRest:true},hash:'#training'});
 await done(page,'a').check();
 await expect(page.locator('.timer')).toBeVisible();
 await page.locator('[data-action="discard-workout"]').click();
 await page.locator('#modal [type=submit]').click();
 await expect.poll(async()=>(await storedJournal(page)).draft).toBeNull();
 await expect(page.locator('.timer')).toBeHidden();
 expect(await page.evaluate(()=>sessionStorage.getItem('kinetic-rest'))).toBeNull();
});

test('retyping the shown lb load keeps the stored kilograms exact',async({page})=>{
 await openApp(page,{journal:{draft:live([set('a',100,5)]),profile:{units:'imperial'}},hash:'#training'});
 const load=page.locator('[data-set="a"] [data-set-field="load"]'),reps=page.locator('[data-set="a"] [data-set-field="reps"]');
 await expect(load).toHaveValue('220.46');
 await reps.fill('6');await reps.blur();
 await load.fill('220.46');await load.blur();
 await expect.poll(async()=>(await storedJournal(page)).draft.exercises[0].sets[0].reps).toBe(6);
 expect((await storedJournal(page)).draft.exercises[0].sets[0].load).toBe(100);
});

test('a double tap on Finish workout saves once without an error',async({page})=>{
 await openApp(page,{journal:{draft:live([set('a',80,8,{done:true,rir:2})])},hash:'#training'});
 await page.evaluate(()=>{window.toasts=[];new MutationObserver(()=>window.toasts.push(document.querySelector('#toast').textContent)).observe(document.querySelector('#toast'),{childList:true,characterData:true,subtree:true})});
 await page.locator('#main [data-action="finish-workout"]').first().evaluate(b=>{b.click();b.click()});
 await expect.poll(async()=>(await storedJournal(page)).sessions.length).toBe(1);
 await page.waitForTimeout(200);
 expect((await page.evaluate(()=>window.toasts)).join(' | ')).not.toMatch(/Cannot read|null/);
});

test('focus mode shows the plate line once a first load is typed',async({page})=>{
 await openApp(page,{journal:{draft:live([set('a',null,8)])},hash:'#training'});
 await page.locator('[data-action="focus-open"]').click();
 await expect(page.locator('.focus-plates')).toHaveCount(0);
 const load=page.locator('.focus-num[data-key="load"]');
 await load.fill('100');await load.blur();
 await expect(page.locator('.focus-plates')).toHaveCount(1);
});

test('the 1RM help text matches the 10-rep limit',async({page})=>{
 await openApp(page,{journal:{sessions:[{id:'s1',name:'Old',date:today(),startedAt:0,notes:'',restSeconds:120,durationMinutes:40,exercises:[{id:'x',exerciseId:'bench-press',sets:[set('a',60,12,{done:true,rir:0})],targetReps:12,targetDuration:null,superset:'',notes:''}]}]},hash:'#training'});
 const text=await page.locator('#main').innerText();
 expect(text).not.toMatch(/12 or fewer|up to 12 in total/);
});

test('focus mode: the rest ring starts full after a warm-up set',async({page})=>{
 await openApp(page,{journal:{draft:live([set('w',40,5,{warmup:true}),set('a',80,8)])},prefs:{autoRest:true},hash:'#training'});
 await page.locator('[data-action="focus-open"]').click();
 await page.locator('.focus [data-f="done"]').click();
 const fill=page.locator('.focus-ring .fill');
 await expect(fill).toBeVisible();
 const [c,off]=await fill.evaluate(el=>[Number(el.getAttribute('stroke-dasharray')),Number(el.getAttribute('stroke-dashoffset'))]);
 expect(off/c).toBeLessThan(.1);
});
