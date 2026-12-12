// Program actions on Plan: retries after a failed save, a visible error when switching fails, and one toggle per press.
import {test,expect,openApp,storedJournal,today} from './fixtures.js';

const withProgram=()=>({profile:{equipment:['bodyweight','dumbbell','barbell'],experience:'intermediate'},program:{templateId:'fb3',startedAt:today(),next:0,completed:0,deloadUntil:null}});
const failNextWrite=page=>page.evaluate(()=>{const put=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(){IDBObjectStore.prototype.put=put;throw new DOMException('quota','QuotaExceededError')}});

test.describe('failed saves',()=>{
 test.use({allowedConsoleErrors:[/quota|QuotaExceeded/]});
 test('Skip this session and End program work when confirmed again after a failed save',async({page})=>{
  await openApp(page,{journal:withProgram(),hash:'#plan'});
  await page.locator('[data-action="program-skip"]').click();
  await failNextWrite(page);
  const dialog=page.locator('#modal');
  await dialog.getByRole('button',{name:'Confirm'}).click();
  await expect(dialog).toContainText('could not be saved');
  await dialog.getByRole('button',{name:'Confirm'}).click();
  await expect.poll(async()=>(await storedJournal(page)).program.next).toBe(1);await expect(dialog).not.toBeVisible();

  await page.locator('[data-action="program-end"]').click();
  await failNextWrite(page);
  await dialog.getByRole('button',{name:'Confirm'}).click();
  await expect(dialog).toContainText('could not be saved');
  await dialog.getByRole('button',{name:'Confirm'}).click();
  await expect.poll(async()=>(await storedJournal(page)).program).toBeNull();
 });

 test('a program switch that fails to save says so and keeps the dialog open',async({page})=>{
  await openApp(page,{journal:withProgram(),hash:'#plan'});
  await page.locator('[data-action="program-change"]').click();
  await page.locator('[data-action="program-preview:ul4"]').click();
  await page.locator('[data-action="program-start:ul4"]').click();
  const dialog=page.locator('#modal');
  await failNextWrite(page);
  await dialog.getByRole('button',{name:'Confirm'}).click();
  await expect(dialog).toBeVisible();await expect(dialog).toContainText('could not be saved');
  await dialog.getByRole('button',{name:'Confirm'}).click();
  await expect.poll(async()=>(await storedJournal(page)).program.templateId).toBe('ul4');
 });
});

test('a double press on Recovery week turns it on once',async({page})=>{
 await openApp(page,{journal:withProgram(),hash:'#plan'});
 await page.locator('[data-action="program-deload"]').dblclick();
 await expect(page.locator('[data-action="program-deload"]')).toHaveText(/End recovery week/);
 expect((await storedJournal(page)).program.deloadUntil).toBe(3);
});

const withProgram2=(extra={})=>({profile:{equipment:['bodyweight','dumbbell','barbell','bench','rack','cable','machine','pullup'],experience:'intermediate',units:'metric',...extra},program:{templateId:'fb3',startedAt:'2026-12-01',next:0,completed:0,deloadUntil:null}});

test('a session skipped on Plan while a program workout is open stays skipped after Finish',async({page})=>{
 const j=withProgram2();
 j.draft={id:'d1',name:'Full body A',date:'2026-12-09',startedAt:Date.now()-600000,notes:'',restSeconds:150,program:{templateId:'fb3',day:0,week:1,deload:false},
  exercises:[{id:'i1',exerciseId:'bench-press',targetReps:8,targetDuration:null,notes:'',superset:'',sets:[{id:'s1',reps:8,load:60,duration:0,distance:0,rpe:null,rir:2,warmup:false,done:true}]}]};
 await openApp(page,{journal:j,hash:'#plan'});
 const m=page.locator('#modal');
 // While doing A, skip B (the dialog names the session being skipped).
 await page.locator('[data-action="program-skip"]').click();
 await m.getByRole('button',{name:'Confirm'}).click();
 await expect.poll(async()=>(await storedJournal(page)).program.next).toBe(1);await expect(m).not.toBeVisible();
 await page.locator('[data-action="program-skip"]').click();
 await expect(m).toContainText('Skip Full body B?');
 await m.getByRole('button',{name:'Confirm'}).click();
 await expect.poll(async()=>(await storedJournal(page)).program.next).toBe(2);
 await page.evaluate(()=>{location.hash='training'});
 await page.locator('[data-action="finish-workout"]').first().click();
 await expect(page.locator('#modal')).toContainText('Full body A');
 const p=(await storedJournal(page)).program;
 expect(p.completed).toBe(1);
 expect(p.next,'Full body B was skipped, so C should be next').toBe(2);
});
