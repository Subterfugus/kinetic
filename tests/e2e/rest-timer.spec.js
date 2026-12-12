// The rest timer: the rest typed last is the one used, moving on ends it, and focus mode shows no timer controls when no rest runs.
import {test,expect,openApp,storedJournal,today,go,stopClock} from './fixtures.js';

const set=(id,o={})=>({id,reps:8,load:60,duration:0,distance:0,resistance:'',rpe:null,rir:null,warmup:false,done:false,...o});
const item=(id,exerciseId,sets,o={})=>({id,exerciseId,sets,targetReps:8,targetDuration:null,superset:'',notes:'',...o});
const live=(o={})=>({id:'d-1',name:'Live',date:today(),startedAt:Date.now(),notes:'',restSeconds:150,exercises:[item('i-1','bench-press',[set('a'),set('b'),set('c')],{rest:150}),item('i-2','barbell-row',[set('d'),set('e')],{rest:90})],...o});
const open=(page,prefs={},draft=live())=>openApp(page,{journal:{draft},prefs:{autoRest:true,...prefs},hash:'#training'});
const done=(page,id)=>page.locator(`[data-set="${id}"] [data-set-field="done"]`).check();
const running=page=>page.evaluate(()=>sessionStorage.getItem('kinetic-rest'));

test('a rest typed for the workout counts for every exercise',async({page})=>{
 await open(page);
 await page.locator('.workout-details>summary').click();
 await page.getByLabel('Rest between sets (seconds)').fill('45');
 await expect(page.locator('.set-buttons [data-action^="timer:"]')).toHaveText(['Rest 45s','Rest 45s']);
 await done(page,'a');
 await expect(page.locator('.timer strong')).toHaveText(/^0:4\d$/);
 await expect.poll(async()=>(await storedJournal(page)).draft.exercises.map(e=>e.rest)).toEqual([undefined,undefined]);
});

test('with no change, an exercise keeps its own rest, and a rest of 0 hides its button and ends the countdown',async({page})=>{
 await open(page);
 await done(page,'d');
 await expect(page.locator('.timer strong')).toHaveText(/^1:(30|2\d)$/);
 await page.locator('.workout-details>summary').click();
 await page.getByLabel('Rest between sets (seconds)').fill('0');
 await expect(page.locator('.set-buttons [data-action^="timer:"]')).toHaveCount(0);
 await done(page,'a');
 await expect(page.locator('.timer')).toHaveCount(0);
});

test('focus mode: Start next set ends the countdown',async({page})=>{
 await open(page);
 await page.locator('[data-action="focus-open"]').click();
 await page.locator('[data-f="done"]').click();
 await expect(page.locator('.focus-ring')).toContainText(/2:(30|2\d)/);
 expect(await running(page)).not.toBeNull();
 await page.locator('[data-f="next"]').click();
 expect(await running(page)).toBeNull();
 await page.locator('[data-f="close"]').click();
 await expect(page.locator('.timer')).toHaveCount(0);
});

test('focus mode with automatic rest off shows no ring and no +30 s',async({page})=>{
 await open(page,{autoRest:false});
 await page.locator('[data-action="focus-open"]').click();
 await page.locator('[data-f="done"]').click();
 await expect(page.locator('[data-f="next"]')).toBeVisible();
 await expect(page.locator('.focus-ring')).toHaveCount(0);
 await expect(page.locator('.focus [data-action="timer-add:30"]')).toHaveCount(0);
});

test('focus mode has one way out, and Skip says briefly what was left',async({page})=>{
 await open(page);
 await page.locator('[data-action="focus-open"]').click();
 await expect(page.locator('.focus [data-f="close"]')).toHaveCount(1);
 await page.locator('[data-f="skip"]').click();
 await expect(page.locator('#toast')).toHaveText('Skipped with 3 sets not done');
 await expect(page.locator('.focus h1')).toHaveText('Bent-over barbell row');
});

const live2=()=>({id:'d-1',name:'Live',date:today(),startedAt:Date.now(),notes:'',restSeconds:120,exercises:[{id:'i-1',exerciseId:'bench-press',sets:[{id:'a',reps:8,load:80,duration:0,distance:0,resistance:'',rpe:null,rir:null,warmup:false,done:false}],targetReps:8,targetDuration:null,superset:'',notes:''}]});

test('delete all journal records stops a running rest timer',async({page})=>{
 await openApp(page,{journal:{draft:live2()},prefs:{autoRest:true},hash:'#training'});
 await page.locator('[data-set="a"] [data-set-field="done"]').click();
 await expect(page.locator('.timer')).toBeVisible();
 await go(page,'settings');
 await page.locator('[data-action="reset-journal"]').click();
 await page.locator('#modal [name=confirm]').fill('DELETE');
 await page.locator('#modal [type=submit]').click();
 await expect.poll(async()=>(await storedJournal(page)).draft).toBeNull();
 await page.waitForTimeout(300);
 await expect(page.locator('.timer')).toBeHidden();
});

const item2=(id,exerciseId)=>({id,exerciseId,sets:[set(id+'-a'),set(id+'-b')],targetReps:8,targetDuration:null,superset:'',notes:''});

const draft=()=>({id:'d-1',name:'Live',date:today(),startedAt:Date.now(),notes:'',restSeconds:120,exercises:[item2('i-1','bench-press'),item2('i-2','barbell-squat')]});

test.describe('rest timer',()=>{
 test('the current time is readable, +30 s is announced once, and a restart is announced',async({page})=>{
  await page.clock.install();
  await openApp(page,{journal:{draft:draft()},prefs:{autoRest:true},hash:'#training'});
  await stopClock(page);
  await page.locator('[data-set="i-1-a"] [data-set-field="done"]').click();
  const timer=page.locator('.timer [role=timer]'),status=page.locator('.timer [role=status]');
  await expect(timer).toHaveAccessibleName('Rest timer, 2:00 left');
  // The announcement follows a moment after the timer shows.
  await page.clock.runFor(200);
  await expect(status).toHaveText('Rest timer started, 2:00');
  await page.locator('.timer [data-action="timer-add:30"]').click();
  await page.clock.runFor(200);
  await expect(timer).toHaveAccessibleName('Rest timer, 2:30 left');
  await expect(status).toHaveText('Rest extended to 2:30');
  // Each second updates the label, not the live region.
  await page.clock.runFor(3000);
  await expect(timer).toHaveAccessibleName('Rest timer, 2:27 left');
  await expect(status).toHaveText('Rest extended to 2:30');
  // A new set restarts the rest, and that is said too.
  await page.locator('[data-set="i-1-b"] [data-set-field="done"]').click();
  await expect(timer).toHaveAccessibleName('Rest timer, 2:00 left');
  await page.clock.runFor(200);
  await expect(status).toHaveText('Rest timer started, 2:00');
 });
});

const today2=()=>new Date().toLocaleDateString('en-CA');

const set2=(id,load,reps,o={})=>({id,reps,load,duration:0,distance:0,resistance:'',rpe:null,rir:null,warmup:false,done:false,...o});

const live2b=(sets=[set2('a',80,8),set2('b',80,8),set2('c',80,8)])=>({id:'d-1',name:'Live',date:today2(),startedAt:Date.now(),notes:'',restSeconds:120,exercises:[{id:'i-1',exerciseId:'bench-press',sets,targetReps:8,range:[6,10],targetRir:2,rest:210,targetLoad:80,targetDuration:null,superset:'',notes:''}]});

const done2=(page,id)=>page.locator(`[data-set="${id}"] [data-set-field="done"]`);

test('cancelling a workout stops the rest timer',async({page})=>{
 await openApp(page,{journal:{draft:live2b()},prefs:{autoRest:true},hash:'#training'});
 await done2(page,'a').check();
 await expect(page.locator('.timer')).toBeVisible();
 await page.locator('[data-action="cancel-workout"]').click();
 await page.locator('#modal [type=submit]').click();
 await expect.poll(async()=>(await storedJournal(page)).draft).toBeNull();
 await expect(page.locator('.timer')).toBeHidden();
 expect(await page.evaluate(()=>sessionStorage.getItem('kinetic-rest'))).toBeNull();
});
