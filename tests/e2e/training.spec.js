import {test,expect,openApp,storedJournal,daysAgo} from './fixtures.js';

const set=(id,load,reps,o={})=>({id,reps,load,duration:0,distance:0,resistance:'',rpe:null,rir:2,warmup:false,done:true,...o});
const session=(id,date,exerciseId,sets)=>({id,name:'Old',date,startedAt:Date.now()-86400000,notes:'',restSeconds:120,durationMinutes:40,exercises:[{id:'i-'+id,exerciseId,sets,targetReps:8,targetDuration:null,superset:'',notes:''}]});
const today=()=>new Date().toLocaleDateString('en-CA');
const live=()=>({id:'d-1',name:'Live',date:today(),startedAt:Date.now(),notes:'',restSeconds:120,exercises:[{id:'i-1',exerciseId:'bench-press',sets:[set('a',80,8,{done:false,rir:null}),set('b',80,8,{done:false,rir:null}),set('c',80,8,{done:false,rir:null})],targetReps:8,range:[6,10],targetRir:2,rest:210,targetLoad:80,targetDuration:null,superset:'',notes:''}]});

for(const from of ['overview','plan'])test(`starting a scheduled routine from ${from==='overview'?'Today':'Plan'} still offers the step-up`,async({page})=>{
 await openApp(page,{journal:{schedule:[{id:'sc-1',date:today(),routineId:'r-1'}],routines:[{id:'r-1',name:'Bench day',restSeconds:120,exercises:[{exerciseId:'bench-press',sets:2,reps:8}]}],sessions:[session('s-1',daysAgo(3),'bench-press',[set('a',60,8),set('b',60,8)])]},hash:'#'+from});
 await page.locator('[data-action="start-routine:r-1"]').first().click();
 await expect(page).toHaveURL(/#training$/);
 // The route change used to close the popup at once, which dropped the suggestion.
 await expect(page.locator('#modal')).toBeVisible();
 await expect(page.locator('#modal-title')).toHaveText('Ready to step up?');
 await page.locator('#modal').getByRole('button',{name:'Use ticked'}).click();
 await expect.poll(async()=>(await storedJournal(page)).draft?.exercises[0].sets.map(s=>s.load)).toEqual([62.5,62.5]);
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
 await page.locator('[data-action="draft-to-routine"]').click();
 await expect(page.locator('#modal [name="sets-bench-press"]')).toHaveValue('3');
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
