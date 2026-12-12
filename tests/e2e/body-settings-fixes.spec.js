// Fixes from the Body, Settings, Today and Insights bug hunt: queued saves after a failure, units, maintenance without sex,
// Delete all with a running timer, the training tile and pace on Insights.
import {test,expect,openApp,storedJournal,go,today,daysAgo} from './fixtures.js';

// The next journal write stays open for 1.5 s, then aborts, so a second save queues behind it.
const slowFail=page=>page.evaluate(()=>{const put=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(...a){IDBObjectStore.prototype.put=put;const r=put.apply(this,a),t=this.transaction,end=Date.now()+1500,spin=()=>{if(Date.now()>end){t.abort();return}this.count().onsuccess=spin};spin();return r}});
const change=(page,name,value)=>page.evaluate(([n,v])=>{const el=document.querySelector('#profile-form [name="'+n+'"]');el.value=v;el.dispatchEvent(new Event('change',{bubbles:true}))},[name,value]);

test.describe('failed saves',()=>{
 test.use({allowedConsoleErrors:[/quota|QuotaExceeded|abort/i]});
 test('profile: a change saved behind a failing write is kept in memory',async({page})=>{
  await openApp(page,{journal:{profile:{name:'Sam',age:30}},hash:'#settings'});
  await slowFail(page);
  await change(page,'name','Alex');
  await change(page,'age','41');
  await page.waitForTimeout(2000);
  await expect.poll(async()=>(await storedJournal(page)).profile.age).toBe(41);
  // Memory vs storage
  await go(page,'body');await go(page,'settings');
  const shownAge=await page.locator('#profile-form [name=age]').inputValue();
  // Any unrelated save now writes memory back to storage.
  await page.evaluate(()=>document.querySelector('[data-action="theme"]')?.click());
  await page.waitForTimeout(300);
  const after=(await storedJournal(page)).profile;
  expect(shownAge).toBe('41');
  expect(after.age).toBe(41);
 });
});

test('units switch: target weight line follows the new unit',async({page})=>{
 await openApp(page,{journal:{profile:{targetWeight:80,goalWeightMoved:true},goals:[{id:'g1',date:today(),type:'weight',target:80,start:null,deadline:null,achieved:null,note:''}]},hash:'#settings'});
 await expect(page.locator('#set-profile')).toContainText('80 kg');
 await page.locator('#profile-form [name=units]').selectOption('imperial');
 await expect.poll(async()=>(await storedJournal(page)).profile.units).toBe('imperial');
 const text=await page.locator('#set-profile').innerText();
 expect(text).toContain('176.4 lb');
});

test('body page shows maintenance when sex is unset, like Calories does',async({page})=>{
 await openApp(page,{journal:{profile:{age:30,height:180,weight:80,sex:''}},hash:'#calories'});
 await go(page,'body');
 const body=await page.locator('#main').innerText();
 expect(body).not.toContain('Complete profile to estimate');
});

const live=()=>({id:'d-1',name:'Live',date:today(),startedAt:Date.now(),notes:'',restSeconds:120,exercises:[{id:'i-1',exerciseId:'bench-press',sets:[{id:'a',reps:8,load:80,duration:0,distance:0,resistance:'',rpe:null,rir:null,warmup:false,done:false}],targetReps:8,targetDuration:null,superset:'',notes:''}]});
test('delete all journal records stops a running rest timer',async({page})=>{
 await openApp(page,{journal:{draft:live()},prefs:{autoRest:true},hash:'#training'});
 await page.locator('[data-set="a"] [data-set-field="done"]').click();
 await expect(page.locator('.timer')).toBeVisible();
 await page.evaluate(()=>{location.hash='settings'});
 await page.locator('[data-action="reset-journal"]').click();
 await page.locator('#modal [name=confirm]').fill('DELETE');
 await page.locator('#modal [type=submit]').click();
 await expect.poll(async()=>(await storedJournal(page)).draft).toBeNull();
 await page.waitForTimeout(300);
 await expect(page.locator('.timer')).toBeHidden();
});

test.describe('failed saves 2',()=>{
 test.use({allowedConsoleErrors:[/quota|QuotaExceeded|abort/i]});
 test('calorie targets: a target saved behind a failing write stays in memory',async({page})=>{
  await openApp(page,{journal:{profile:{calorieTarget:2200,calorieMode:'manual'},calories:[{id:'c1',date:today(),kcal:500,description:'Lunch'}]},hash:'#calories'});
  await slowFail(page);
  await page.evaluate(()=>{const f=document.querySelector('#targets-form');f.querySelector('[name=target]').value='2500';f.requestSubmit();document.querySelector('[name="day-status"]').click()});
  await page.waitForTimeout(2000);
  const stored=(await storedJournal(page)).profile.calorieTarget;
  await page.evaluate(()=>{location.hash='overview'});await page.evaluate(()=>{location.hash='calories'});
  const shown=await page.locator('#targets-form [name=target]').inputValue();
  expect(shown).toBe(String(stored));
 });
});

test('today: the training tile says None in the last 7 days, not No workouts yet, when older workouts exist',async({page})=>{
 const s={id:'s1',name:'Old',date:daysAgo(20),startedAt:0,notes:'',restSeconds:120,durationMinutes:40,exercises:[{id:'x',exerciseId:'bench-press',sets:[{id:'a',reps:8,load:80,duration:0,distance:0,resistance:'',rpe:null,rir:2,warmup:false,done:true}],targetReps:8,targetDuration:null,superset:'',notes:''}]};
 await openApp(page,{journal:{sessions:[s]}});
 const tile=await page.locator('.metric',{hasText:'Training'}).innerText();
 expect(tile).toContain('None in the last 7 days');
});

test('the Insights pace chart shows m:ss like the Cardio page',async({page})=>{
 await openApp(page,{journal:{cardio:[{id:'c1',date:today(),type:'Running',duration:27,distance:5,intensity:'vigorous',hr:null,met:null,note:''}]},hash:'#cardio'});
 await page.evaluate(()=>{location.hash='insights'});
 await expect(page.locator('#main h1')).toHaveText('Insights');
 const tip=await page.locator('[data-chart-tip]').last().getAttribute('data-chart-tip');
 expect(tip).toContain('5:24');
});

