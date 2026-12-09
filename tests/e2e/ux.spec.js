// Fixes from the UX and accessibility review: routine editor order, focus after focus mode, labels and captions.
import {test,expect,openApp,go,storedJournal,sampleJournal,daysAgo,today} from './fixtures.js';

test('the routine editor lists the routine’s own exercises first, and saving unchanged keeps their order',async({page})=>{
 const journal={...sampleJournal(),routines:[{id:'r-1',name:'Leg day',restSeconds:120,exercises:[
  {exerciseId:'romanian-deadlift',sets:3,reps:8,duration:null,load:95},
  {exerciseId:'barbell-squat',sets:4,reps:5,duration:null,rir:2},
  {exerciseId:'plank',sets:2,reps:0,duration:40}]}]};
 await openApp(page,{journal,hash:'#training'});
 await page.locator('[data-action="routine-edit:r-1"]').first().click();
 const dialog=page.locator('#modal');
 const firstThree=await dialog.locator('#routine-list input[name=exercise]').evaluateAll(xs=>xs.slice(0,3).map(x=>({id:x.value,checked:x.checked})));
 expect(firstThree).toEqual([{id:'romanian-deadlift',checked:true},{id:'barbell-squat',checked:true},{id:'plank',checked:true}]);
 await dialog.locator('[type=submit]').click();
 await expect(page.locator('#toast')).toHaveText('Routine saved');
 const saved=(await storedJournal(page)).routines[0];
 expect(saved.exercises.map(e=>e.exerciseId)).toEqual(['romanian-deadlift','barbell-squat','plank']);
 expect(saved.exercises[0]).toMatchObject({sets:3,reps:8,load:95});
 expect(saved.exercises[1]).toMatchObject({sets:4,reps:5,rir:2});
 expect(saved.exercises[2]).toMatchObject({sets:2,duration:40});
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

test('the Sleep tile names the night by date, and charts caption their unit',async({page})=>{
 const journal={...sampleJournal(),wellbeing:[{id:'wb-1',date:daysAgo(3),sleep:7.5,steps:null,energy:null,soreness:null,recovery:null,note:''}],
  weights:[{id:'w-1',date:daysAgo(9),kg:82,note:''},{id:'w-2',date:daysAgo(5),kg:81.6,note:''},{id:'w-3',date:daysAgo(1),kg:81.4,note:''}]};
 await openApp(page,{journal,hash:'#cardio'});
 const label=await page.evaluate(async d=>(await import('/ui.js')).dateLabel(d),daysAgo(3));
 const tile=page.locator('.metric',{hasText:'Sleep · latest'});
 await expect(tile.locator('.metric-foot')).toContainText(label);
 await expect(tile).not.toContainText(daysAgo(3));
 await go(page,'body');
 await expect(page.locator('.chart-block .chart-unit').first()).toHaveText('kg');
});
