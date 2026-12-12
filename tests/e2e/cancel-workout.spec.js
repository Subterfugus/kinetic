// Cancel workout: in focus mode, on Training and on Today, with and without ticked sets, its Undo, and Cancel edit.
import {test,expect,openApp,storedJournal,sampleJournal,today} from './fixtures.js';

const set=(id,load,reps,o={})=>({id,reps,load,duration:0,distance:0,resistance:'',rpe:null,rir:null,warmup:false,done:false,...o});
const live=(sets=[set('a',80,8),set('b',80,8)],o={})=>({id:'d-1',name:'Live',date:today(),startedAt:Date.now(),notes:'',restSeconds:120,exercises:[{id:'i-1',exerciseId:'bench-press',sets,targetReps:8,range:[6,10],targetRir:2,rest:210,targetLoad:80,targetDuration:null,superset:'',notes:''}],...o});
const open=(page,draft,hash='#training')=>openApp(page,{journal:{draft},prefs:{autoRest:true},hash});
const focusMode=page=>page.locator('[data-action="focus-open"]').click();
const inFocus=page=>page.locator('.focus').getByRole('button',{name:'Cancel workout'});
const onPage=(page,name='Cancel workout')=>page.locator('#main').getByRole('button',{name,exact:true});
const draftOf=async page=>(await storedJournal(page)).draft;
// Nothing of the workout is left: the draft, focus mode, the rest timer, or an inert page.
const gone=async page=>{
 await expect.poll(()=>draftOf(page)).toBeNull();
 await expect(page.locator('.focus')).toHaveCount(0);
 await expect(page.locator('.timer')).toHaveCount(0);
 await expect(page.locator('body')).not.toHaveClass(/focus-open|has-timer/);
 expect(await page.evaluate(()=>[sessionStorage.getItem('kinetic-rest'),document.querySelector('#app').inert])).toEqual([null,false]);
};

test('focus mode, nothing ticked: cancels at once and Undo brings it back',async({page})=>{
 await open(page,live());const before=await draftOf(page);
 await focusMode(page);await inFocus(page).click();
 await expect(page.locator('#modal')).not.toBeVisible();
 await gone(page);
 await expect(page.locator('#toast')).toContainText('Workout cancelled');
 await page.locator('#toast').getByRole('button',{name:'Undo'}).click();
 await expect(page.locator('.focus h1')).toHaveText('Barbell bench press');
 expect(await draftOf(page)).toEqual(before);
});

test('focus mode, resting: asks once with the number of sets, keeps or deletes them',async({page})=>{
 await open(page,live());await focusMode(page);
 await page.locator('.focus [data-f="done"]').click();
 await expect(page.locator('.focus-ring')).toBeVisible();
 await inFocus(page).click();
 await expect(page.locator('#modal')).toContainText('1 logged set will be deleted.');
 await page.locator('#modal').getByRole('button',{name:'Keep workout'}).click();
 await expect(page.locator('.focus-ring')).toBeVisible();
 expect((await draftOf(page)).exercises[0].sets[0].done).toBe(true);
 await inFocus(page).click();
 await page.locator('#modal').getByRole('button',{name:'Cancel workout'}).click();
 await gone(page);
 expect((await storedJournal(page)).sessions).toHaveLength(0);
 await page.locator('#toast').getByRole('button',{name:'Undo'}).click();
 await expect.poll(async()=>(await draftOf(page))?.exercises[0].sets.map(s=>s.done)).toEqual([true,false]);
});

test('the button is there in focus mode with every set done, and on a workout with no exercises',async({page})=>{
 await open(page,live([set('a',80,8,{done:true}),set('b',80,8,{done:true})]));await focusMode(page);
 await inFocus(page).click();
 await expect(page.locator('#modal')).toContainText('2 logged sets will be deleted.');
 await page.locator('#modal').getByRole('button',{name:'Cancel workout'}).click();
 await gone(page);
 await open(page,live([],{exercises:[]}));
 await expect(page.locator('[data-action="focus-open"]')).toHaveCount(0);
 await onPage(page).click();
 await gone(page);
});

test('focus mode at 360 px: the button is on screen, big enough to tap and clear of Done',async({page})=>{
 await page.setViewportSize({width:360,height:640});
 await open(page,live());await focusMode(page);
 const cancel=await inFocus(page).boundingBox(),done=await page.locator('.focus-done').boundingBox();
 expect(cancel.y).toBeGreaterThanOrEqual(0);expect(cancel.x+cancel.width).toBeLessThanOrEqual(360);
 expect(done.y-(cancel.y+cancel.height)).toBeGreaterThan(200);
 expect(done.y+done.height).toBeLessThanOrEqual(640);
 expect(await page.locator('.focus').evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(0);
});

test('Training: one button beside Finish workout, with and without ticked sets',async({page})=>{
 await open(page,live());
 await expect(onPage(page)).toHaveCount(1);
 await expect(page.locator('.page-head').getByRole('button')).toHaveText(['Finish workout','Cancel workout','Focus mode','Add exercise']);
 await onPage(page).click();
 await expect(page.locator('#modal')).not.toBeVisible();
 await gone(page);
 // Undo from the list view stays in the list view.
 await page.locator('#toast').getByRole('button',{name:'Undo'}).click();
 await expect(onPage(page)).toBeVisible();
 await expect(page.locator('.focus')).toHaveCount(0);
 await page.locator('[data-set="a"] [data-set-field="done"]').check();
 await expect(page.locator('.timer')).toBeVisible();
 await onPage(page).click();
 await page.locator('#modal').getByRole('button',{name:'Cancel workout'}).click();
 await gone(page);
 await expect(page.locator('#main h1')).toHaveText('Training');
});

test('Today: an unfinished workout can be cancelled there',async({page})=>{
 await open(page,live(),'#overview');
 await onPage(page).click();
 await gone(page);
 await expect(page.locator('#main')).not.toContainText('unfinished workout');
 await expect(page).toHaveURL(/#overview$/);
});

test('Cancel edit drops the edits and leaves the saved session as it was',async({page})=>{
 await openApp(page,{journal:sampleJournal(),hash:'#training'});const before=(await storedJournal(page)).sessions;
 await page.locator('[data-action="session:s-1"]').click();
 await page.locator('[data-action="edit-session:s-1"]').click();
 const reps=page.locator('[data-set-field="reps"]').first();
 await reps.fill('3');await reps.blur();
 await expect.poll(async()=>(await draftOf(page)).exercises[0].sets[0].reps).toBe(3);
 await expect(onPage(page)).toHaveCount(0);
 await focusMode(page);
 await expect(page.locator('.focus').getByRole('button',{name:'Cancel edit'})).toBeVisible();
 await page.keyboard.press('Escape');
 await onPage(page,'Cancel edit').click();
 await expect(page.locator('#modal')).toContainText('The saved session stays as it was.');
 await page.locator('#modal').getByRole('button',{name:'Cancel edit'}).click();
 await gone(page);
 expect((await storedJournal(page)).sessions).toEqual(before);
 await page.locator('#toast').getByRole('button',{name:'Undo'}).click();
 await expect.poll(async()=>(await draftOf(page))?.exercises[0].sets[0].reps).toBe(3);
 expect((await storedJournal(page)).sessions).toEqual(before);
});

test.describe('failed save',()=>{
 test.use({allowedConsoleErrors:[/quota|QuotaExceeded/]});
 test('the workout is still there when cancelling could not be saved',async({page})=>{
  await open(page,live([set('a',80,8,{done:true}),set('b',80,8)]));await focusMode(page);
  await inFocus(page).click();
  await page.evaluate(()=>{const put=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(){IDBObjectStore.prototype.put=put;throw new DOMException('quota','QuotaExceededError')}});
  await page.locator('#modal').getByRole('button',{name:'Cancel workout'}).click();
  await expect(page.locator('#modal .error')).toContainText('could not be saved');
  expect((await draftOf(page)).exercises[0].sets[0].done).toBe(true);
  await page.locator('#modal').getByRole('button',{name:'Cancel workout'}).click();
  await gone(page);
 });
});
