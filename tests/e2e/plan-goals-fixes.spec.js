// Plan, program and exercise atlas fixes from the 1.15.11 bug hunt.
import {test,expect,openApp,storedJournal} from './fixtures.js';

const routine={id:'r1',name:'Push day',restSeconds:120,exercises:[{exerciseId:'bench-press',sets:3,reps:8,duration:null}]};

test('saving the schedule just after midnight does not wipe the next week day the form never showed',async({page})=>{
 await page.clock.install({time:new Date('2026-12-09T23:59:40')});
 await openApp(page,{journal:{routines:[routine],schedule:[{id:'sc1',date:'2026-12-16',routineId:'r1'}]},hash:'#plan'});
 const pick=page.locator('#schedule-form [name="day-2026-12-12"]');
 await pick.selectOption('r1');
 await pick.focus();
 await page.clock.runFor(30*1000);// now 00:00:10 on Dec 10; the form still shows Dec 9-15
 await expect(page.locator('#schedule-form [name="day-2026-12-09"]')).toHaveCount(1);
 await page.locator('#schedule-form [type=submit]').click();
 await expect(page.locator('#toast')).toHaveText('Schedule saved');
 const s=(await storedJournal(page)).schedule.map(x=>x.date).sort();
 expect(s).toEqual(['2026-12-12','2026-12-16']);
});

const withProgram=(extra={})=>({profile:{equipment:['bodyweight','dumbbell','barbell','bench','rack','cable','machine','pullup'],experience:'intermediate',units:'metric',...extra},program:{templateId:'fb3',startedAt:'2026-12-01',next:0,completed:0,deloadUntil:null}});



test('a session skipped on Plan while a program workout is open stays skipped after Finish',async({page})=>{
 const j=withProgram();
 j.draft={id:'d1',name:'Full body A',date:'2026-12-09',startedAt:Date.now()-600000,notes:'',restSeconds:150,program:{templateId:'fb3',day:0,week:1,deload:false},
  exercises:[{id:'i1',exerciseId:'bench-press',targetReps:8,targetDuration:null,notes:'',superset:'',sets:[{id:'s1',reps:8,load:60,duration:0,distance:0,rpe:null,rir:2,warmup:false,done:true}]}]};
 await openApp(page,{journal:j,hash:'#plan'});
 const m=page.locator('#modal');
 // While doing A, skip B (the dialog names the session being skipped).
 await page.locator('[data-action="program-skip"]').click();
 await m.getByRole('button',{name:'Confirm'}).click();
 await expect(page.locator('#toast')).toHaveText('Moved to the next session');
 await page.locator('[data-action="program-skip"]').click();
 await expect(m).toContainText('Skip Full body B?');
 await m.getByRole('button',{name:'Confirm'}).click();
 await expect(page.locator('#toast')).toHaveText('Moved to the next session');
 expect((await storedJournal(page)).program.next).toBe(2);
 await page.evaluate(()=>{location.hash='training'});
 await page.locator('[data-action="finish-workout"]').first().click();
 await expect(page.locator('#toast')).toHaveText('Workout saved');
 const p=(await storedJournal(page)).program;
 expect(p.completed).toBe(1);
 expect(p.next,'Full body B was skipped, so C should be next').toBe(2);
});

test('atlas Previous from a muscle not on this side goes to the last muscle in the list',async({page,isMobile})=>{
 test.skip(!isMobile,'The Previous and Next buttons are in the phone layout.');
 await openApp(page,{journal:{},hash:'#anatomy'});
 const sel=page.locator('[name="atlas-muscle"]');
 await expect(sel).toBeVisible();
 // Pick a back-only muscle, then switch to the front view.
 const back=await page.evaluate(async()=>{const m=await (await fetch('/assets/muscle-map.json')).json();const f=new Set(m.views.front.muscles.map(x=>x.muscleId));const b=m.views.back.muscles.map(x=>x.muscleId).filter(x=>!f.has(x));const fl=[...new Map(m.views.front.muscles.map(x=>[x.muscleId,x.name])).entries()].sort((a,b)=>a[1].localeCompare(b[1]));return {back:b[0],lastFront:fl.at(-1)[0]}});
 await sel.selectOption(back.back);
 await page.locator('[data-action="atlas-step:-1"]').first().click();
 await expect(sel).toHaveValue(back.lastFront);
});
