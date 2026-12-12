// The routine editor: exercises keep the order they were picked in, can be moved, and are found with the workout's exercise search.
import {test,expect,openApp,storedJournal,sampleJournal} from './fixtures.js';

const dialog=page=>page.locator('#modal');
const names=page=>dialog(page).locator('.routine-row strong').allTextContents();
async function openNew(page,name='Pull'){
 await openApp(page,{journal:sampleJournal(),hash:'#training'});
 await page.locator('#main [data-action="routine-new"]').first().click();
 await dialog(page).getByLabel('Routine name').fill(name);
}
async function add(page,...ids){
 await dialog(page).getByRole('button',{name:'Add exercise'}).click();
 for(const [search,id] of ids){await dialog(page).getByLabel('Search exercises').fill(search);await dialog(page).locator(`[data-pick="${id}"]`).click()}
 await dialog(page).getByRole('button',{name:'Done'}).click();
}

test('exercises are saved in the order they were picked, not in library order',async({page})=>{
 await openNew(page);
 await add(page,['push-up','push-up'],['barbell squat','barbell-squat']);
 await add(page,['plank','plank']);
 expect(await names(page)).toEqual(['Push-up','Barbell back squat','Forearm plank']);
 await dialog(page).getByLabel('Push-up target sets').fill('4');
 await dialog(page).getByLabel('Forearm plank target seconds').fill('45');
 await dialog(page).getByRole('button',{name:'Save'}).click();
 await expect(dialog(page)).toHaveJSProperty('open',false);
 expect((await storedJournal(page)).routines[0].exercises).toEqual([{exerciseId:'push-up',sets:4,reps:10,duration:null},{exerciseId:'barbell-squat',sets:3,reps:10,duration:null},{exerciseId:'plank',sets:3,reps:0,duration:45}]);
});

test('arrows move an exercise and keep the numbers typed for it; Remove takes it out',async({page})=>{
 await openNew(page);
 await add(page,['push-up','push-up'],['barbell squat','barbell-squat'],['plank','plank']);
 await dialog(page).getByLabel('Barbell back squat target reps').fill('5');
 await dialog(page).getByRole('button',{name:'Move Barbell back squat up'}).click();
 expect(await names(page)).toEqual(['Barbell back squat','Push-up','Forearm plank']);
 await expect(dialog(page).getByLabel('Barbell back squat target reps')).toHaveValue('5');
 await expect(dialog(page).getByRole('button',{name:'Move Barbell back squat up'})).toBeDisabled();
 await expect(dialog(page).getByRole('button',{name:'Move Barbell back squat down'})).toBeFocused();
 await dialog(page).getByRole('button',{name:'Remove Push-up'}).click();
 await dialog(page).getByRole('button',{name:'Save'}).click();
 await expect.poll(async()=>(await storedJournal(page)).routines[0]?.exercises.map(e=>[e.exerciseId,e.reps])).toEqual([['barbell-squat',5],['plank',0]]);
});

test('the search finds as many exercises as the one in a workout',async({page})=>{
 await openNew(page);
 await dialog(page).getByRole('button',{name:'Add exercise'}).click();
 await dialog(page).getByLabel('Search exercises').fill('RDL');
 const found=await dialog(page).locator('[data-pick]').evaluateAll(b=>b.map(x=>x.dataset.pick));
 expect(found.length).toBeGreaterThan(1);
 await page.evaluate(()=>document.querySelector('#modal').close());
 await page.locator('.other-workouts>summary').click();
 await page.getByRole('button',{name:'Empty workout'}).click();
 await page.locator('#main [data-action="pick-exercise"]').click();
 await dialog(page).getByLabel('Search exercises').fill('RDL');
 expect(await dialog(page).locator('[data-pick]').evaluateAll(b=>b.map(x=>x.dataset.pick))).toEqual(found);
});

test('Escape in the search goes back to the routine with the picked exercises kept',async({page})=>{
 await openNew(page);
 await dialog(page).getByRole('button',{name:'Add exercise'}).click();
 await dialog(page).getByLabel('Search exercises').fill('push-up');
 await dialog(page).locator('[data-pick="push-up"]').click();
 await page.keyboard.press('Escape');
 await expect(dialog(page)).toHaveJSProperty('open',true);
 await expect(dialog(page).getByLabel('Routine name')).toHaveValue('Pull');
 expect(await names(page)).toEqual(['Push-up']);
});

test('a target out of range is named and focused, and nothing is saved',async({page})=>{
 await openNew(page);
 await add(page,['barbell bench','bench-press']);
 const sets=dialog(page).getByLabel('Barbell bench press target sets');
 await sets.fill('0');
 await dialog(page).getByRole('button',{name:'Save'}).click();
 await expect(sets).toBeFocused();
 await expect(sets).toHaveAttribute('aria-invalid','true');
 expect((await storedJournal(page)).routines).toEqual([]);
});

const saved={id:'r-1',name:'Leg day',restSeconds:120,exercises:[
 {exerciseId:'romanian-deadlift',sets:3,reps:8,duration:null,load:95,rest:180},
 {exerciseId:'barbell-squat',sets:4,reps:5,duration:null,rir:2},
 {exerciseId:'plank',sets:2,reps:0,duration:40}]};
test('saving an untouched routine changes nothing in it',async({page})=>{
 await openApp(page,{journal:{...sampleJournal(),routines:[saved]},hash:'#training'});
 await page.locator('[data-action="routine-edit:r-1"]').click();
 await dialog(page).locator('[type=submit]').click();
 await expect(dialog(page)).toHaveJSProperty('open',false);
 expect((await storedJournal(page)).routines[0]).toEqual(saved);
});

test('a new rest time for the routine replaces the one an exercise had',async({page})=>{
 await openApp(page,{journal:{...sampleJournal(),routines:[saved]},hash:'#training'});
 await page.locator('[data-action="routine-edit:r-1"]').click();
 await dialog(page).getByLabel('Rest between sets (seconds)').fill('45');
 await dialog(page).locator('[type=submit]').click();
 await expect.poll(async()=>(await storedJournal(page)).routines[0].restSeconds).toBe(45);
 expect((await storedJournal(page)).routines[0].exercises.map(e=>e.rest)).toEqual([undefined,undefined,undefined]);
});
