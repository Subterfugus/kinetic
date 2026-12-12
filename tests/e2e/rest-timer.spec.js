// The rest timer: the rest typed last is the one used, moving on ends it, and focus mode shows no timer controls when no rest runs.
import {test,expect,openApp,storedJournal,today} from './fixtures.js';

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
