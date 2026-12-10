// Fixes from the training bug hunt after 1.15.11: supersets and the "Next" line in focus mode, carries in focus mode,
// Undo and the rest timer, assisted-machine records and warm-ups, and the set table of a past workout.
import {test,expect,openApp,storedJournal} from './fixtures.js';

const today=()=>new Date().toLocaleDateString('en-CA');
const set=(id,load,reps,o={})=>({id,reps,load,duration:0,distance:0,resistance:'',rpe:null,rir:null,warmup:false,done:false,...o});
const item=(id,exerciseId,sets,o={})=>({id,exerciseId,sets,targetReps:8,targetDuration:null,superset:'',notes:'',...o});
const live=exercises=>({id:'d-1',name:'Live',date:today(),startedAt:Date.now(),notes:'',restSeconds:120,exercises});
const focus=page=>page.locator('.focus');

test('focus mode takes turns between exercises in a superset',async({page})=>{
 await openApp(page,{journal:{draft:live([item('i-1','bench-press',[set('a',80,8),set('b',80,8)],{superset:'A'}),item('i-2','barbell-row',[set('c',60,8),set('d',60,8)],{superset:' a'}),item('i-3','barbell-curl',[set('e',30,10)])])},hash:'#training'});
 await page.locator('[data-action="focus-open"]').click();
 await expect(focus(page).locator('h1')).toHaveText('Barbell bench press');
 await focus(page).locator('[data-f="done"]').click();
 await expect(focus(page).locator('.focus-why')).toHaveText('Next: Bent-over barbell row · set 1 of 2 · 60 kg');
 await focus(page).locator('[data-f="next"]').click();
 await expect(focus(page).locator('h1')).toHaveText('Bent-over barbell row');
 await focus(page).locator('[data-f="done"]').click();
 await expect(focus(page).locator('.focus-why')).toHaveText('Next: Barbell bench press · set 2 of 2 · 80 kg');
 await focus(page).locator('[data-f="next"]').click();
 await expect(focus(page).locator('h1')).toHaveText('Barbell bench press');
 await focus(page).locator('[data-f="done"]').click();
 await focus(page).locator('[data-f="next"]').click();
 await focus(page).locator('[data-f="done"]').click();
 // The superset is done: on to the next exercise.
 await expect(focus(page).locator('.focus-why')).toHaveText('Next: Barbell curl · set 1 of 1 · 30 kg');
});

test('the Next line counts working sets apart from warm-ups, like the set screen',async({page})=>{
 await openApp(page,{journal:{draft:live([item('i-1','bench-press',[set('w1',40,6,{warmup:true}),set('w2',60,3,{warmup:true}),set('a',80,8),set('b',80,8)])])},hash:'#training'});
 await page.locator('[data-action="focus-open"]').click();
 await focus(page).locator('[data-f="done"]').click();
 await expect(focus(page).locator('.focus-why')).toHaveText('Next: Barbell bench press · warm-up set · 60 kg');
 await focus(page).locator('[data-f="next"]').click();
 await focus(page).locator('[data-f="done"]').click();
 await expect(focus(page).locator('.focus-why')).toHaveText('Next: Barbell bench press · set 1 of 2 · 80 kg');
 await focus(page).locator('[data-f="next"]').click();
 await expect(focus(page).locator('.eyebrow').first()).toContainText('set 1 of 2');
});

test('focus mode records a carry’s weight, time and distance',async({page})=>{
 await openApp(page,{journal:{draft:live([item('i-1','farmer-carry',[set('a',30,0),set('b',30,0)],{targetReps:0,targetDuration:40})])},hash:'#training'});
 await page.locator('[data-action="focus-open"]').click();
 await expect(focus(page).locator('.focus-dial .focus-label')).toHaveText(['Load','Seconds','Metres']);
 await focus(page).locator('.focus-num[data-key="load"]').fill('32');
 await focus(page).locator('.focus-num[data-key="distance"]').fill('40');
 await focus(page).locator('[data-f="done"]').click();
 await expect.poll(async()=>{const s=(await storedJournal(page)).draft.exercises[0].sets[0];return [s.done,s.load,s.duration,s.distance]}).toEqual([true,32,40,40]);
});

test('Undo in focus mode stops the rest that the undone set started',async({page})=>{
 await openApp(page,{journal:{draft:live([item('i-1','bench-press',[set('a',80,8),set('b',80,8)])])},prefs:{autoRest:true},hash:'#training'});
 await page.locator('[data-action="focus-open"]').click();
 await focus(page).locator('[data-f="done"]').click();
 await expect(focus(page).locator('[data-rest]')).not.toHaveText('—');
 await focus(page).locator('[data-f="undo"]').click();
 await expect.poll(async()=>(await storedJournal(page)).draft.exercises[0].sets[0].done).toBe(false);
 expect(await page.evaluate(()=>sessionStorage.getItem('kinetic-rest'))).toBeNull();
 await focus(page).locator('[data-f="close"]').first().click();
 await expect(page.locator('.timer')).toHaveCount(0);
});

test('assisted machine: no warm-up ramp, and less assistance is the record',async({page})=>{
 const old={id:'s1',name:'Pull',date:'2026-11-01',startedAt:1,notes:'',restSeconds:120,durationMinutes:40,exercises:[item('x','assisted-pull-up-machine',[set('o1',30,8,{done:true}),set('o2',40,10,{done:true})])]};
 await openApp(page,{journal:{sessions:[old],draft:live([item('i-1','assisted-pull-up-machine',[set('a',45,8),set('b',25,8)])])},hash:'#training'});
 await expect(page.locator('[data-exercise-editor="i-1"] [data-action^="add-warmups"]')).toHaveCount(0);
 await page.locator('[data-set="a"] [data-set-field="done"]').click();
 await expect.poll(async()=>(await storedJournal(page)).draft.exercises[0].sets[0].done).toBe(true);
 await expect(page.locator('[data-set="a"]')).not.toHaveClass(/is-record/);
 await page.locator('[data-set="b"] [data-set-field="done"]').click();
 await expect(page.locator('#toast')).toContainText('25 kg × 8, least assistance yet');
 await expect(page.locator('[data-set="b"]')).toHaveClass(/is-record/);
});

test('a past workout’s set table shows a dash, not “— kg” or 0 reps, for timed sets',async({page})=>{
 const s={id:'s1',name:'Core',date:'2026-11-01',startedAt:1,notes:'',restSeconds:120,durationMinutes:20,exercises:[item('x','plank',[set('p',null,0,{duration:45,done:true})],{targetReps:0,targetDuration:45})]};
 await openApp(page,{journal:{sessions:[s]},hash:'#training'});
 await page.locator('[data-action="session:s1"]').click();
 const row=page.locator('#modal tbody tr').first();
 await expect(row.locator('td').nth(1)).toHaveText('—');
 await expect(row.locator('td').nth(2)).toHaveText('—');
 await expect(row.locator('td').nth(3)).toHaveText('45s');
});
