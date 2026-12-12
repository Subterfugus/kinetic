// Core logging through the UI: calories with protein, a weigh-in and a full workout, each persisting across a reload.
import {test,expect,openApp,ready,go,quickLog,storedJournal,today} from './fixtures.js';

const metricValue=(page,title)=>page.locator('.metric').filter({hasText:title}).locator('.metric-value');

test('quick log adds calories with protein and they survive a reload',async({page,isMobile})=>{
 await openApp(page);
 const dialog=await quickLog(page,'Calories');
 await expect(dialog.getByRole('heading',{name:'Add calories'})).toBeVisible();
 // With a keyboard the calorie box is ready to type in. On a phone it isn't focused, so no number pad covers the search and barcode.
 await expect(isMobile?dialog.getByRole('heading',{name:'Add calories'}):dialog.getByLabel('Calories (kcal)')).toBeFocused();
 await dialog.getByLabel('Calories (kcal)').fill('640');
 await dialog.getByLabel('Protein (g) · optional').fill('42');
 await dialog.getByLabel('Description · optional').fill('Chicken rice bowl');
 await dialog.getByRole('button',{name:'Save'}).click();
 await expect(dialog).toHaveJSProperty('open',false);
 // Today shows the new total, so no message repeats it.
 await expect(metricValue(page,'Calories today')).toContainText('640');
 await expect(page.locator('#toast')).toHaveText('');

 await page.reload();
 await ready(page);
 await expect(metricValue(page,'Calories today')).toContainText('640');
 await go(page,'calories');
 const entry=page.locator('#main .row').filter({hasText:'Chicken rice bowl'});
 await expect(entry).toContainText('640 kcal · 42 g protein');
 await expect(page.locator('.protein-meter')).toContainText('42 g');
 expect((await storedJournal(page)).calories).toEqual([expect.objectContaining({date:today(),kcal:640,protein:42,description:'Chicken rice bowl'})]);
});

test('calorie entry rejects an out-of-range value and keeps the dialog open',async({page})=>{
 await openApp(page);
 const dialog=await quickLog(page,'Calories');
 await dialog.getByLabel('Calories (kcal)').fill('25000');
 await dialog.getByRole('button',{name:'Save'}).click();
 // Native constraint validation (max=20000) blocks the submit.
 await expect(dialog).toHaveJSProperty('open',true);
 expect(await dialog.getByLabel('Calories (kcal)').evaluate(el=>el.validity.rangeOverflow)).toBe(true);
 expect((await storedJournal(page))?.calories??[]).toEqual([]);
});

test('quick log adds a weigh-in that shows on Today and Body after a reload',async({page})=>{
 await openApp(page);
 const dialog=await quickLog(page,'Weight');
 await expect(dialog.getByRole('heading',{name:'Log a weigh-in'})).toBeVisible();
 await dialog.getByLabel('Weight (kg)').fill('81.4');
 await dialog.getByRole('button',{name:'Save'}).click();
 await expect(dialog).toHaveJSProperty('open',false);
 await expect(metricValue(page,'Latest weight')).toContainText('81.4');

 await page.reload();
 await ready(page);
 await expect(metricValue(page,'Latest weight')).toContainText('81.4');
 await go(page,'body');
 await expect(metricValue(page,'Latest weigh-in')).toContainText('81.4');
 expect((await storedJournal(page)).weights).toEqual([expect.objectContaining({date:today(),kg:81.4})]);
});

test('a workout: start, add an exercise, complete a set, finish, and find it in history after a reload',async({page})=>{
 await openApp(page,{hash:'#training'});
 await page.locator('.other-workouts>summary').click();
 await page.getByRole('button',{name:'Empty workout'}).click();
 await expect(page.locator('#main h1')).toHaveText('Workout');
 await page.locator('.workout-details>summary').click();
 await page.getByLabel('Workout name').fill('Push day test');

 await page.locator('#main').getByRole('button',{name:'Add exercise'}).click();
 const picker=page.locator('#modal');
 await expect(picker.getByRole('heading',{name:'Choose an exercise'})).toBeVisible();
 await picker.getByLabel('Search exercises').fill('barbell bench');
 await picker.locator('.row').filter({has:page.getByText('Barbell bench press',{exact:true})}).getByRole('button',{name:'Choose'}).click();
 await expect(picker).toHaveJSProperty('open',false);

 const editor=page.locator('[data-exercise-editor]').filter({hasText:'Barbell bench press'});
 await expect(editor).toBeVisible();
 await expect(editor.locator('[data-set-count]')).toHaveText('0/3 sets complete');
 await editor.getByLabel('Barbell bench press set 1 load').fill('60');
 await editor.getByLabel('Barbell bench press set 1 reps').fill('8');
 await editor.getByLabel('Complete Barbell bench press set 1').check();
 await expect(editor.locator('[data-set-count]')).toHaveText('1/3 sets complete');
 // Completing a set starts the rest timer.
 await expect(page.locator('.timer')).toContainText('Rest timer');
 await expect(page.locator('[data-save-status]')).toHaveText('Saved');

 // The unfinished workout is itself persisted, so a reload mid-workout loses nothing.
 await page.reload();
 await ready(page);
 await expect(page.locator('#main h1')).toHaveText('Workout');
 await expect(page.getByLabel('Complete Barbell bench press set 1')).toBeChecked();

 await page.locator('#main .page-head').getByRole('button',{name:'Finish workout'}).click();
 await expect(page.locator('#modal-title')).toHaveText('Workout complete');
 await expect(page.locator('#main h1')).toHaveText('Training');

 await page.reload();
 await ready(page);
 const history=page.locator('section.card').filter({has:page.getByRole('heading',{name:'History'})});
 await expect(history.getByText('1 workout',{exact:true})).toBeVisible();
 const row=history.locator('.row').filter({hasText:'Push day test'});
 await expect(row).toContainText('1 set · 1 exercise');
 await row.getByRole('button',{name:'View'}).click();
 const details=page.locator('#modal');
 await expect(details.getByRole('heading',{name:'Push day test'})).toBeVisible();
 await expect(details.getByRole('cell',{name:'60 kg'})).toBeVisible();

 const saved=await storedJournal(page);
 expect(saved.draft).toBeNull();
 expect(saved.sessions).toHaveLength(1);
 // Only the ticked set is kept.
 expect(saved.sessions[0].exercises[0].sets).toEqual([expect.objectContaining({load:60,reps:8,done:true})]);
});

test('finishing with no completed sets is refused',async({page})=>{
 await openApp(page,{hash:'#training'});
 await page.locator('.other-workouts>summary').click();
 await page.getByRole('button',{name:'Empty workout'}).click();
 await page.locator('#main').getByRole('button',{name:'Add exercise'}).click();
 await page.locator('#modal [data-pick="bench-press"]').click();
 await page.locator('#main .page-head').getByRole('button',{name:'Finish workout'}).click();
 await expect(page.locator('#toast')).toHaveText(/Tick Done on the sets you did/);
 expect((await storedJournal(page)).sessions).toEqual([]);
});

test('quick log "A set" starts a workout in focus mode',async({page})=>{
 await openApp(page,{prefs:{focusAuto:true}});
 const picker=await quickLog(page,'A set');
 await picker.getByLabel('Search exercises').fill('barbell bench');
 await picker.locator('[data-pick="bench-press"]').click();
 await expect(page).toHaveTitle('Kinetic · Training');
 await expect(page.locator('.focus')).toBeVisible();
 await expect(page.locator('.focus')).toContainText('Barbell bench press');
 expect((await storedJournal(page)).draft.exercises.map(e=>e.exerciseId)).toEqual(['bench-press']);
});
