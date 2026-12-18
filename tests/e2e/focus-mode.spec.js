// Focus mode: one set at a time, the keyboard focus, supersets and rest.
import {test,openApp,ready,today,expect,storedJournal,sampleJournal} from './fixtures.js';

const set=(id,o={})=>({id,reps:8,load:60,duration:0,distance:0,resistance:'',rpe:null,rir:null,warmup:false,done:false,...o});

const item=(id,exerciseId)=>({id,exerciseId,sets:[set(id+'-a'),set(id+'-b')],targetReps:8,targetDuration:null,superset:'',notes:''});

const draft=()=>({id:'d-1',name:'Live',date:today(),startedAt:Date.now(),notes:'',restSeconds:120,exercises:[item('i-1','bench-press'),item('i-2','barbell-squat')]});

const active=page=>page.evaluate(()=>{const a=document.activeElement;return {tag:a?.tagName,f:a?.dataset?.f||'',inFocus:!!a?.closest('.focus')}});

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

const today2=()=>new Date().toLocaleDateString('en-CA');

const set2=(id,load,reps,o={})=>({id,reps,load,duration:0,distance:0,resistance:'',rpe:null,rir:null,warmup:false,done:false,...o});

const live=(sets=[set2('a',80,8),set2('b',80,8),set2('c',80,8)])=>({id:'d-1',name:'Live',date:today2(),startedAt:Date.now(),notes:'',restSeconds:120,exercises:[{id:'i-1',exerciseId:'bench-press',sets,targetReps:8,range:[6,10],targetRir:2,rest:210,targetLoad:80,targetDuration:null,superset:'',notes:''}]});

test('focus mode shows the plate line once a first load is typed',async({page})=>{
 await openApp(page,{journal:{draft:live([set2('a',null,8)])},hash:'#training'});
 await page.locator('[data-action="focus-open"]').click();
 await expect(page.locator('.focus-plates')).toHaveCount(0);
 const load=page.locator('.focus-num[data-key="load"]');
 await load.fill('100');await load.blur();
 await expect(page.locator('.focus-plates')).toHaveCount(1);
});

test('focus mode: the rest ring starts full after a warm-up set',async({page})=>{
 await openApp(page,{journal:{draft:live([set2('w',40,5,{warmup:true}),set2('a',80,8)])},prefs:{autoRest:true},hash:'#training'});
 await page.locator('[data-action="focus-open"]').click();
 await page.locator('.focus [data-f="done"]').click();
 const fill=page.locator('.focus-ring .fill');
 await expect(fill).toBeVisible();
 const [c,off]=await fill.evaluate(el=>[Number(el.getAttribute('stroke-dasharray')),Number(el.getAttribute('stroke-dashoffset'))]);
 expect(off/c).toBeLessThan(.1);
});

const today2b=()=>new Date().toLocaleDateString('en-CA');

const set2b=(id,load,reps,o={})=>({id,reps,load,duration:0,distance:0,resistance:'',rpe:null,rir:null,warmup:false,done:false,...o});

const item2=(id,exerciseId,sets,o={})=>({id,exerciseId,sets,targetReps:8,targetDuration:null,superset:'',notes:'',...o});

const live2=exercises=>({id:'d-1',name:'Live',date:today2b(),startedAt:Date.now(),notes:'',restSeconds:120,exercises});

const focus=page=>page.locator('.focus');

test('focus mode takes turns between exercises in a superset',async({page})=>{
 await openApp(page,{journal:{draft:live2([item2('i-1','bench-press',[set2b('a',80,8),set2b('b',80,8)],{superset:'A'}),item2('i-2','barbell-row',[set2b('c',60,8),set2b('d',60,8)],{superset:' a'}),item2('i-3','barbell-curl',[set2b('e',30,10)])])},hash:'#training'});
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
 await openApp(page,{journal:{draft:live2([item2('i-1','bench-press',[set2b('w1',40,6,{warmup:true}),set2b('w2',60,3,{warmup:true}),set2b('a',80,8),set2b('b',80,8)])])},hash:'#training'});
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
 await openApp(page,{journal:{draft:live2([item2('i-1','farmer-carry',[set2b('a',30,0),set2b('b',30,0)],{targetReps:0,targetDuration:40})])},hash:'#training'});
 await page.locator('[data-action="focus-open"]').click();
 await expect(focus(page).locator('.focus-dial .focus-label')).toHaveText(['Load','Seconds','Metres']);
 await focus(page).locator('.focus-num[data-key="load"]').fill('32');
 await focus(page).locator('.focus-num[data-key="distance"]').fill('40');
 await focus(page).locator('[data-f="done"]').click();
 await expect.poll(async()=>{const s=(await storedJournal(page)).draft.exercises[0].sets[0];return [s.done,s.load,s.duration,s.distance]}).toEqual([true,32,40,40]);
});

test('Undo in focus mode stops the rest that the undone set started',async({page})=>{
 await openApp(page,{journal:{draft:live2([item2('i-1','bench-press',[set2b('a',80,8),set2b('b',80,8)])])},prefs:{autoRest:true},hash:'#training'});
 await page.locator('[data-action="focus-open"]').click();
 await focus(page).locator('[data-f="done"]').click();
 await expect(focus(page).locator('[data-rest]')).not.toHaveText('—');
 await focus(page).locator('[data-f="undo"]').click();
 await expect.poll(async()=>(await storedJournal(page)).draft.exercises[0].sets[0].done).toBe(false);
 expect(await page.evaluate(()=>sessionStorage.getItem('kinetic-rest'))).toBeNull();
 await focus(page).locator('[data-f="close"]').first().click();
 await expect(page.locator('.timer')).toHaveCount(0);
});

test('correcting a load after Undo carries the correction to the blank sets',async({page})=>{
 const sets=['a','b','c'].map(id=>set2(id,null,8));
 await openApp(page,{journal:{draft:live(sets)},hash:'#training'});
 await page.locator('[data-action="focus-open"]').click();
 const load=focus(page).locator('.focus-num[data-key="load"]'),done=focus(page).locator('[data-f="done"]');
 await load.fill('100');
 await done.click();
 await expect(focus(page).locator('.focus-why')).toContainText('100 kg');
 await focus(page).locator('[data-f="undo"]').click();
 await expect(load).toHaveValue('100');
 expect((await storedJournal(page)).draft.exercises[0].sets.map(s=>s.load)).toEqual([100,null,null]);
 await load.fill('50');
 await done.click();
 await expect(focus(page).locator('[data-f="undo"]')).toBeVisible();
 expect((await storedJournal(page)).draft.exercises[0].sets.map(s=>s.load)).toEqual([50,50,50]);
});

test('focus Undo keeps a matching preset load and a weight changed in another tab',async({page,context})=>{
 const sets=[100,null,100,null].map((load,i)=>set2('s'+i,load,8));
 await openApp(page,{journal:{draft:live(sets)},hash:'#training'});
 await page.locator('[data-action="focus-open"]').click();
 await focus(page).locator('[data-f="done"]').click();
 await expect(focus(page).locator('.focus-why')).toContainText('100 kg');
 const other=await context.newPage();
 await other.goto('/#training');
 await ready(other);
 const load=other.locator('[data-set="s1"] [data-set-field="load"]');
 await load.fill('75');
 await load.blur();
 await expect(focus(page).locator('.focus-why')).toContainText('75 kg');
 await focus(page).locator('[data-f="undo"]').click();
 await expect(focus(page).locator('[data-f="done"]')).toBeVisible();
 expect((await storedJournal(page)).draft.exercises[0].sets.map(s=>s.load)).toEqual([100,75,100,null]);
});

test('closing focus mode returns keyboard focus to the Focus mode button',async({page})=>{
 const journal={...sampleJournal(),draft:{id:'d-1',name:'Push',date:today(),startedAt:Date.now(),notes:'',restSeconds:120,exercises:[{id:'i-1',exerciseId:'bench-press',sets:[{id:'s-1',reps:8,load:60,duration:0,distance:0,resistance:'',rpe:null,rir:2,warmup:false,done:false}],targetReps:8,targetDuration:null,superset:'',notes:''}]}};
 await openApp(page,{journal,hash:'#training'});
 const open=page.locator('[data-action="focus-open"]');
 await open.click();
 await expect(page.locator('body')).toHaveClass(/focus-open/);
 await page.keyboard.press('Escape');
 await expect(page.locator('body')).not.toHaveClass(/focus-open/);
 await expect(page.locator('[data-action="focus-open"]')).toBeFocused();
});
