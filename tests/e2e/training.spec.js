import {test,expect,openApp,storedJournal,daysAgo} from './fixtures.js';

const set=(id,load,reps,o={})=>({id,reps,load,duration:0,distance:0,resistance:'',rpe:null,rir:2,warmup:false,done:true,...o});
const session=(id,date,exerciseId,sets)=>({id,name:'Old',date,startedAt:Date.now()-86400000,notes:'',restSeconds:120,durationMinutes:40,exercises:[{id:'i-'+id,exerciseId,sets,targetReps:8,targetDuration:null,superset:'',notes:''}]});
const today=()=>new Date().toLocaleDateString('en-CA');
const live=()=>({id:'d-1',name:'Live',date:today(),startedAt:Date.now(),notes:'',restSeconds:120,exercises:[{id:'i-1',exerciseId:'bench-press',sets:[set('a',80,8,{done:false,rir:null}),set('b',80,8,{done:false,rir:null}),set('c',80,8,{done:false,rir:null})],targetReps:8,range:[6,10],targetRir:2,rest:210,targetLoad:80,targetDuration:null,superset:'',notes:''}]});

for(const from of ['overview','plan'])test(`starting a scheduled routine from ${from==='overview'?'Today':'Plan'} still offers the step-up`,async({page})=>{
 await openApp(page,{journal:{schedule:[{id:'sc-1',date:today(),routineId:'r-1'}],routines:[{id:'r-1',name:'Bench day',restSeconds:120,exercises:[{exerciseId:'bench-press',sets:2,reps:8}]}],sessions:[session('s-1',daysAgo(3),'bench-press',[set('a',60,8),set('b',60,8)])]},hash:'#'+from});
 await page.getByRole('button',{name:/^Start Bench day/}).click();
 await expect(page).toHaveURL(/#training$/);
 // The route change used to close the popup at once, which dropped the suggestion.
 await expect(page.locator('#modal')).toBeVisible();
 await expect(page.locator('#modal-title')).toHaveText('Ready to step up?');
 await page.locator('#modal').getByRole('button',{name:'Use ticked'}).click();
 await expect.poll(async()=>(await storedJournal(page)).draft?.exercises[0].sets.map(s=>s.load)).toEqual([62.5,62.5]);
 expect((await storedJournal(page)).draft.scheduleId).toBe('sc-1');
});

test.describe('failed saves',()=>{
 test.use({allowedConsoleErrors:[/quota|QuotaExceeded/]});
 // One storage failure on the next journal write. save() then swaps in the last good journal while the dialog stays open.
 const failNextWrite=page=>page.evaluate(()=>{const put=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(...a){IDBObjectStore.prototype.put=put;throw new DOMException('quota','QuotaExceededError')}});
 test('adding, swapping and removing exercises work on the retry',async({page})=>{
  const d=live();d.exercises.push({...d.exercises[0],id:'i-2',exerciseId:'deadlift',sets:[set('x',100,5,{done:false})]});
  await openApp(page,{journal:{draft:d,profile:{equipment:['bodyweight','dumbbell','barbell']}},hash:'#training'});
  await page.locator('[data-action="pick-exercise"]').first().click();
  await page.locator('#exercise-search').fill('Barbell squat');
  await failNextWrite(page);
  await page.locator('[data-pick="barbell-squat"]').click();
  await expect(page.locator('#toast')).toContainText('could not be saved');
  await page.locator('[data-pick="barbell-squat"]').click();
  await expect.poll(async()=>(await storedJournal(page)).draft.exercises.map(e=>e.exerciseId)).toEqual(['bench-press','deadlift','barbell-squat']);
  await page.keyboard.press('Escape');

  await page.locator('[data-action="swap-exercise:i-1"]').click();
  const use=page.locator('[data-swap]').first(),to=await use.getAttribute('data-swap');
  await failNextWrite(page);
  await use.click();
  await expect(page.locator('#toast')).toContainText('could not be saved');
  await page.locator(`[data-swap="${to}"]`).click();
  await expect.poll(async()=>(await storedJournal(page)).draft.exercises[0].exerciseId).toBe(to);

  await page.locator('[data-action="remove-draft-exercise:i-2"]').click();
  await failNextWrite(page);
  await page.locator('#modal [type=submit]').click();
  await expect(page.locator('#modal .error')).toContainText('could not be saved');
  await page.locator('#modal [type=submit]').click();
  await expect.poll(async()=>(await storedJournal(page)).draft.exercises.map(e=>e.id)).not.toContain('i-2');
 });
});

test('warm-ups stay out of Save as routine and Swap, and the routine keeps the targets',async({page})=>{
 await openApp(page,{journal:{draft:live(),profile:{equipment:['bodyweight','dumbbell','barbell']}},hash:'#training'});
 await page.locator('[data-action="add-warmups:i-1"]').click();
 await expect.poll(async()=>(await storedJournal(page)).draft.exercises[0].sets.filter(s=>s.warmup).length).toBeGreaterThan(0);
 await page.locator('.workout-details>summary').click();
 await page.locator('[data-action="draft-to-routine"]').click();
 await expect(page.locator('#modal').getByLabel('Barbell bench press target sets')).toHaveValue('3');
 await page.locator('#modal [type=submit]').click();
 await expect.poll(async()=>(await storedJournal(page)).routines[0]?.exercises).toEqual([{exerciseId:'bench-press',sets:3,reps:8,duration:null,range:[6,10],rir:2,rest:210,load:80}]);
 await page.locator('[data-action="swap-exercise:i-1"]').click();
 await page.locator('[data-swap]').first().click();
 await expect.poll(async()=>(await storedJournal(page)).draft.exercises[0].sets.length).toBe(3);
});

test('a routine with no rest starts with no rest',async({page})=>{
 await openApp(page,{journal:{routines:[{id:'r-1',name:'Circuit',restSeconds:0,exercises:[{exerciseId:'push-up',sets:2,reps:10}]}]},hash:'#training'});
 await page.locator('[data-action="start-routine:r-1"]').click();
 await expect.poll(async()=>(await storedJournal(page)).draft?.restSeconds).toBe(0);
});

test('a workout with a long name can be repeated',async({page})=>{
 const name=('Push day A '.repeat(9)).slice(0,95);
 await openApp(page,{journal:{sessions:[{...session('s-1',daysAgo(1),'bench-press',[set('a',60,8)]),name}]},hash:'#training'});
 await page.locator('[data-action="session:s-1"]').click();
 await page.locator('[data-action="duplicate-session:s-1"]').click();
 await expect.poll(async()=>(await storedJournal(page)).draft?.name).toBe((name+' · repeat').slice(0,100));
});

test('typed numbers are saved after a pause, when the page is left, and when the workout is finished',async({page})=>{
 await openApp(page,{journal:{draft:live()},hash:'#training'});
 const load=page.getByLabel('Bench Press set 1 load'),reps=page.getByLabel('Bench Press set 1 reps');
 await load.fill('85');
 // Shown at once, saved after the pause.
 await expect(page.locator('[data-save-status]')).toHaveText('Saved');
 expect((await storedJournal(page)).draft.exercises[0].sets[0].load).toBe(85);
 // Leaving straight after typing still keeps it.
 await reps.fill('9');await page.reload();
 await expect.poll(async()=>(await storedJournal(page)).draft.exercises[0].sets[0].reps).toBe(9);
 // Typing then finishing keeps the typed value in the saved session.
 await page.getByLabel('Bench Press set 1 reps').fill('7');
 await page.getByLabel(/^Complete .*bench press set 1$/i).check();
 await page.locator('[data-action="finish-workout"]').last().click();
 // Either the workout saves at once (the summary dialog opens) or the unticked-sets question asks first; wait for one of them.
 const anyway=page.locator('#modal').getByRole('button',{name:'Save anyway'});
 await expect.poll(async()=>await anyway.isVisible()||(await storedJournal(page)).sessions.some(s=>s.name==='Live')).toBe(true);
 if(await anyway.isVisible())await anyway.click();
 await expect.poll(async()=>(await storedJournal(page)).sessions.at(-1)?.exercises[0].sets.map(s=>[s.load,s.reps])).toEqual([[85,7]]);
});

test('the recovery journal shows the latest 10 logs until Show all',async({page})=>{
 const wellbeing=Array.from({length:14},(_,i)=>({id:'w'+i,date:daysAgo(i),sleep:7,steps:null,energy:3,soreness:null,recovery:null,note:'Log '+i}));
 await openApp(page,{journal:{wellbeing,profile:{trackWellbeing:true}},hash:'#cardio'});
 await expect(page.getByText('Log 9',{exact:true})).toBeVisible();
 await expect(page.getByText('Log 10',{exact:true})).toHaveCount(0);
 await page.getByRole('button',{name:'Show all 14 recovery logs'}).click();
 await expect(page.getByText('Log 13',{exact:true})).toBeVisible();
});

test('sets added to make up for a swap count working sets, not warm-ups',async({page})=>{
 const d=live(),w=(id,load)=>set(id,load,10,{done:false,rir:null,warmup:true}),s=(id)=>set(id,20,10,{done:false,rir:null});
 d.exercises.push({id:'i-2',exerciseId:'overhead-triceps',sets:[w('w1',8),w('w2',14),s('t1'),s('t2'),s('t3')],targetReps:10,targetDuration:null,superset:'',notes:''});
 await openApp(page,{journal:{draft:d,profile:{equipment:['bodyweight','dumbbell','barbell','bench']}},hash:'#training'});
 await page.locator('[data-action="swap-exercise:i-1"]').click();
 // A fly trains the triceps less than bench press, so working triceps sets are added (warm-ups don't count toward the 3).
 await page.locator('#modal [data-browse]').click();
 await page.locator('#exercise-search').fill('Dumbbell chest fly');
 await page.locator('[data-pick="dumbbell-fly"]').click();
 await expect(page.locator('#toast')).toContainText('more set');
 const tri=(await storedJournal(page)).draft.exercises.find(e=>e.id==='i-2');
 expect(tri.sets.filter(x=>x.warmup)).toHaveLength(2);
 expect(tri.sets.filter(x=>!x.warmup).length).toBeGreaterThan(3);
 expect(tri.sets.at(-1).load).toBe(20);
});

const set2=(id,load,reps,o={})=>({id,reps,load,duration:0,distance:0,resistance:'',rpe:null,rir:null,warmup:false,done:false,...o});

const live2=(sets=[set2('a',80,8),set2('b',80,8),set2('c',80,8)])=>({id:'d-1',name:'Live',date:today(),startedAt:Date.now(),notes:'',restSeconds:120,exercises:[{id:'i-1',exerciseId:'bench-press',sets,targetReps:8,range:[6,10],targetRir:2,rest:210,targetLoad:80,targetDuration:null,superset:'',notes:''}]});

test('retyping the shown lb load keeps the stored kilograms exact',async({page})=>{
 await openApp(page,{journal:{draft:live2([set2('a',100,5)]),profile:{units:'imperial'}},hash:'#training'});
 const load=page.locator('[data-set="a"] [data-set-field="load"]'),reps=page.locator('[data-set="a"] [data-set-field="reps"]');
 await expect(load).toHaveValue('220.46');
 await reps.fill('6');await reps.blur();
 await load.fill('220.46');await load.blur();
 await expect.poll(async()=>(await storedJournal(page)).draft.exercises[0].sets[0].reps).toBe(6);
 expect((await storedJournal(page)).draft.exercises[0].sets[0].load).toBe(100);
});

test('a double tap on Finish workout saves once without an error',async({page})=>{
 await openApp(page,{journal:{draft:live2([set2('a',80,8,{done:true,rir:2})])},hash:'#training'});
 await page.evaluate(()=>{window.toasts=[];new MutationObserver(()=>window.toasts.push(document.querySelector('#toast').textContent)).observe(document.querySelector('#toast'),{childList:true,characterData:true,subtree:true})});
 await page.locator('#main [data-action="finish-workout"]').first().evaluate(b=>{b.click();b.click()});
 await expect.poll(async()=>(await storedJournal(page)).sessions.length).toBe(1);
 await page.waitForTimeout(200);
 expect((await page.evaluate(()=>window.toasts)).join(' | ')).not.toMatch(/Cannot read|null/);
});

test('the 1RM help text matches the 10-rep limit',async({page})=>{
 await openApp(page,{journal:{sessions:[{id:'s1',name:'Old',date:today(),startedAt:0,notes:'',restSeconds:120,durationMinutes:40,exercises:[{id:'x',exerciseId:'bench-press',sets:[set2('a',60,12,{done:true,rir:0})],targetReps:12,targetDuration:null,superset:'',notes:''}]}]},hash:'#training'});
 const text=await page.locator('#main').innerText();
 expect(text).not.toMatch(/12 or fewer|up to 12 in total/);
});

const set2b=(id,load,reps,o={})=>({id,reps,load,duration:0,distance:0,resistance:'',rpe:null,rir:null,warmup:false,done:false,...o});

const item=(id,exerciseId,sets,o={})=>({id,exerciseId,sets,targetReps:8,targetDuration:null,superset:'',notes:'',...o});

const live2b=exercises=>({id:'d-1',name:'Live',date:today(),startedAt:Date.now(),notes:'',restSeconds:120,exercises});

test('assisted machine: no warm-up ramp, and less assistance is the record',async({page})=>{
 const old={id:'s1',name:'Pull',date:'2026-11-01',startedAt:1,notes:'',restSeconds:120,durationMinutes:40,exercises:[item('x','assisted-pull-up-machine',[set2b('o1',30,8,{done:true}),set2b('o2',40,10,{done:true})])]};
 await openApp(page,{journal:{sessions:[old],draft:live2b([item('i-1','assisted-pull-up-machine',[set2b('a',45,8),set2b('b',25,8)])])},hash:'#training'});
 await expect(page.locator('[data-exercise-editor="i-1"] [data-action^="add-warmups"]')).toHaveCount(0);
 await page.locator('[data-set="a"] [data-set-field="done"]').click();
 await expect.poll(async()=>(await storedJournal(page)).draft.exercises[0].sets[0].done).toBe(true);
 await expect(page.locator('[data-set="a"]')).not.toHaveClass(/is-record/);
 await page.locator('[data-set="b"] [data-set-field="done"]').click();
 await expect(page.locator('#toast')).toContainText('25 kg × 8, least assistance yet');
 await expect(page.locator('[data-set="b"]')).toHaveClass(/is-record/);
});

test('a past workout’s set table shows a dash, not “— kg” or 0 reps, for timed sets',async({page})=>{
 const s={id:'s1',name:'Core',date:'2026-11-01',startedAt:1,notes:'',restSeconds:120,durationMinutes:20,exercises:[item('x','plank',[set2b('p',null,0,{duration:45,done:true})],{targetReps:0,targetDuration:45})]};
 await openApp(page,{journal:{sessions:[s]},hash:'#training'});
 await page.locator('[data-action="session:s1"]').click();
 const row=page.locator('#modal tbody tr').first();
 await expect(row.locator('td').nth(1)).toHaveText('—');
 await expect(row.locator('td').nth(2)).toHaveText('—');
 await expect(row.locator('td').nth(3)).toHaveText('45s');
});

test('after typing in the exercise search, the first click on a result opens it',async({page})=>{
 await openApp(page,{hash:'#exercises'});
 const search=page.getByLabel('Search exercises');
 await search.fill('bench');
 // The click blurs the box first; its change event must not rebuild the results under the pointer.
 await page.locator('#exercise-results .exercise-card').first().click();
 await expect(page.locator('#modal')).toHaveJSProperty('open',true);
 await expect(page.locator('#modal-title')).toContainText(/bench/i);
});
