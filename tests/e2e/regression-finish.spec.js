import {test,expect,openApp,storedJournal} from './fixtures.js';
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
