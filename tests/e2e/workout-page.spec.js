// The workout page: exercises first, everything set once folded into Workout details, one line per set.
import {test,expect,openApp,storedJournal,today} from './fixtures.js';

const set=(id,o={})=>({id,reps:8,load:60,duration:0,distance:0,resistance:'',rpe:null,rir:null,warmup:false,done:false,...o});
const item=(id,exerciseId,sets)=>({id,exerciseId,sets,targetReps:8,targetDuration:null,superset:'',notes:''});
const live=(exercises=[item('i-1','bench-press',[set('a'),set('b')])])=>({id:'d-1',name:'Live',date:today(),startedAt:Date.now(),notes:'',restSeconds:120,exercises});

test('at 360 px the first sets are on screen, one line each, and the details are folded away',async({page})=>{
 await page.setViewportSize({width:360,height:780});
 await openApp(page,{journal:{draft:live()},hash:'#training'});
 await expect(page.getByLabel('Workout name')).toBeHidden();
 const row=await page.locator('[data-set="b"]').boundingBox(),input=await page.locator('[data-set="b"] [data-set-field="load"]').boundingBox(),box=await page.locator('[data-set="b"] .set-done').boundingBox();
 expect(row.y+row.height).toBeLessThan(720);expect(row.height).toBeLessThan(64);
 expect(Math.abs(input.y+input.height/2-box.y-box.height/2)).toBeLessThan(4);expect(box.width).toBeGreaterThanOrEqual(44);expect(box.height).toBeGreaterThanOrEqual(44);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(0);
 await page.locator('.workout-details>summary').click();
 for(const label of ['Workout name','Date','Rest between sets (seconds)','Notes'])await expect(page.locator('.workout-details').getByLabel(label,{exact:true})).toBeVisible();
});

test('Finish opens the details when the field it needs is folded away',async({page})=>{
 await openApp(page,{journal:{draft:live([item('i-1','bench-press',[set('a',{done:true})])])},hash:'#training'});
 await page.locator('.workout-details>summary').click();
 await page.getByLabel('Workout name').fill('');
 await page.locator('.workout-details>summary').click();
 await page.locator('[data-action="finish-workout"]').first().click();
 await expect(page.getByLabel('Workout name')).toBeFocused();
 expect((await storedJournal(page)).sessions).toEqual([]);
});

test('a set’s effort, warm-up and Remove open under its row',async({page})=>{
 await openApp(page,{journal:{draft:live()},hash:'#training'});
 const b=page.locator('[data-set="b"]');
 await expect(b.getByRole('button',{name:/^Remove/})).toBeHidden();
 await b.locator('summary').click();
 await b.getByLabel('Barbell bench press set 2 rir').fill('1');
 await b.getByRole('button',{name:'Remove Barbell bench press set 2'}).click();
 await expect.poll(async()=>(await storedJournal(page)).draft.exercises[0].sets.map(s=>s.id)).toEqual(['a']);
});

test('finishing shows the summary and no toast on top of it',async({page})=>{
 await openApp(page,{journal:{draft:live([item('i-1','bench-press',[set('a',{done:true})])])},hash:'#training'});
 await page.locator('[data-action="finish-workout"]').first().click();
 await expect(page.locator('#modal-title')).toHaveText('Workout complete');
 await expect(page.locator('#toast')).not.toHaveClass(/show/);
});
