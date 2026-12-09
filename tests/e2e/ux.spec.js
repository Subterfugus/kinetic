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

test('a double tap on Log in My foods logs one entry',async({page})=>{
 const journal={...sampleJournal(),calories:[],foods:[{id:'f-1',date:daysAgo(3),name:'Oats',kcal:300,protein:10}]};
 await openApp(page,{journal,hash:'#calories'});
 await page.locator('[data-action="food-log:f-1"]').dblclick();
 await expect(page.locator('#toast')).toBeVisible();
 await page.waitForTimeout(300);
 expect((await storedJournal(page)).calories.filter(c=>c.description.startsWith('Oats'))).toHaveLength(1);
});

test('cardio pace reads as minutes and seconds',async({page})=>{
 const journal={...sampleJournal(),cardio:[{id:'c-1',date:daysAgo(1),type:'Running',duration:27,distance:5,intensity:'moderate',hr:null,met:null,note:''}]};
 await openApp(page,{journal,hash:'#cardio'});
 await expect(page.locator('#main')).toContainText('5:24 /km');
});

test('an app left open past midnight shows the new day',async({page})=>{
 await page.clock.install({time:new Date('2026-12-09T23:59:00')});
 const journal={...sampleJournal(),calories:[{id:'cal-1',date:'2026-12-09',kcal:1800,protein:90,description:'Dinner'}],weights:[],sessions:[]};
 await openApp(page,{journal,hash:'#overview'});
 await expect(page.locator('#main h1 + p')).toContainText('December 9');
 await page.clock.runFor(2*60*1000);
 await expect(page.locator('#main h1 + p')).toContainText('December 10');
});

test('picking a day that has a weigh-in fills it in pounds to 2 decimals, and saving keeps the stored kilograms',async({page})=>{
 await openApp(page,{journal:{weights:[{id:'w1',date:daysAgo(2),kg:81.4,note:''}],profile:{units:'imperial'}},hash:'#body'});
 await page.locator('#main [data-action="add-weight"]').first().click();
 await page.locator('#modal [name="date"]').fill(daysAgo(2));
 const w=page.locator('#modal [name="weight"]');
 await expect(w).toHaveValue('179.46');
 await page.locator('#modal [type=submit]').click();
 await expect(page.locator('#modal')).toHaveJSProperty('open',false);
 expect((await storedJournal(page)).weights[0].kg).toBe(81.4);
});

test('a chart’s data table fits a phone screen instead of scrolling sideways',async({page},info)=>{
 test.skip(info.project.name!=='phone','phone width only');
 await openApp(page,{journal:sampleJournal(),hash:'#body'});
 const details=page.locator('#main .chart-details').first();
 await details.locator('summary').click();
 const [table,wrap]=await details.evaluate(d=>[d.querySelector('table').scrollWidth,d.querySelector('.table-wrap').clientWidth]);
 expect(table).toBeLessThanOrEqual(wrap);
});

test('comparison bars share one track width, so their target ticks line up',async({page})=>{
 await openApp(page,{hash:'#overview'});
 const w=await page.evaluate(async()=>{const m=await import('/coach-blocks.js'),{initialState}=await import('/store.js');
  const p=m.parseCard({type:'chart',raw:JSON.stringify({title:'Sets',unit:'sets',bars:[{label:'Hamstrings',value:0,target:10},{label:'Chest',value:14.5,target:10},{label:'Calves',value:4.5,target:10}]})});
  const div=document.createElement('div');div.innerHTML=m.renderCard(p,'r',{state:initialState(),today:'2026-12-09'});document.querySelector('#main').prepend(div);
  return [...div.querySelectorAll('.coach-bar-track')].map(t=>Math.round(t.getBoundingClientRect().width))});
 expect(w).toHaveLength(3);
 expect(new Set(w).size).toBe(1);
});
