// Repeat logging: copy a meal or a day, yesterday's meals in one tap, saved meals, suggestions by meal, and Undo on every one-tap log.
import fs from 'node:fs';
import {test,expect,openApp,ready,go,storedJournal,today,daysAgo} from './fixtures.js';

let n=0;const e=(d,description,kcal,meal,more={})=>({id:'r'+(++n),date:daysAgo(d),description,kcal,...(meal?{meal}:{}),...more});
// Two days of meals; yesterday is marked complete. `sodium` stands for any nutrient field this feature doesn't know by name.
const history=()=>({calories:[e(1,'Eggs',150,'breakfast',{protein:12,sodium:140}),e(1,'Toast',90,'breakfast',{carbs:16}),e(1,'Soup',300,'lunch'),e(1,'Apple',80),e(2,'Eggs',150,'breakfast',{protein:12}),e(2,'Toast',90,'breakfast'),e(3,'Yogurt',180,'breakfast'),e(4,'Yogurt',180,'breakfast',{protein:15})],calorieDays:[daysAgo(1)]});
const undoButton=page=>page.locator('#toast').getByRole('button',{name:'Undo'});
async function pickDay(page,date){const input=page.locator('[name=calorie-date]');await input.fill(date);await input.dispatchEvent('change');await expect(page.locator('[name=calorie-date]')).toHaveValue(date)}

test('copy a past meal to today with a preview, keeping every field, then undo it',async({page})=>{
 await openApp(page,{journal:history(),hash:'#calories'});
 await pickDay(page,daysAgo(1));
 await page.getByRole('button',{name:'Copy breakfast to another day'}).click();
 const dialog=page.locator('#modal');
 await expect(dialog.getByRole('heading',{name:'Copy a meal'})).toBeVisible();
 await expect(dialog.getByLabel('Copy to date')).toHaveValue(today());
 await expect(dialog.getByLabel('As meal')).toHaveValue('breakfast');
 await expect(dialog.locator('.repeat-total')).toHaveText('2 entries · 240 kcal · 12 g protein · 16 g carbs');
 await dialog.getByRole('checkbox',{name:/Toast/}).uncheck();
 await expect(dialog.locator('.repeat-total')).toHaveText('1 entry · 150 kcal · 12 g protein');
 await dialog.getByLabel('As meal').selectOption('lunch');
 await dialog.getByRole('button',{name:'Copy 1 entry'}).click();
 await expect(dialog).toHaveJSProperty('open',false);
 await expect(page.locator('#toast')).toHaveText('Copied 1 entry to lunch today');
 let j=await storedJournal(page);const copy=j.calories.at(-1);
 expect(copy).toEqual({id:expect.any(String),date:today(),description:'Eggs',kcal:150,protein:12,sodium:140,meal:'lunch'});
 expect(j.calories.filter(c=>c.id===copy.id)).toHaveLength(1);expect(j.calories.some(c=>c!==copy&&c.id===copy.id)).toBe(false);
 // Copying never marks a day complete; the source day stays complete.
 expect(j.calorieDays).toEqual([daysAgo(1)]);
 await undoButton(page).click();
 await expect(page.locator('#toast')).toHaveText('Undone · removed 1 entry');
 j=await storedJournal(page);expect(j.calories).toHaveLength(8);
 // A whole day, keeping each entry's meal; the same day needs another meal.
 await page.getByRole('button',{name:/Copy the whole day \(4 entries\)/}).click();
 await expect(dialog.getByLabel('As meal')).toHaveValue('keep');
 await dialog.getByLabel('Copy to date').fill(daysAgo(1));
 await dialog.getByRole('button',{name:'Copy 4 entries'}).click();
 await expect(dialog.locator('.error')).toHaveText('These entries are already on that day. Choose another date or a meal.');
 await dialog.getByLabel('Copy to date').fill(today());
 await dialog.getByRole('button',{name:'Copy 4 entries'}).click();
 await expect(page.locator('#toast')).toHaveText('Copied 4 entries to today');
 j=await storedJournal(page);expect(j.calories.filter(c=>c.date===today()).map(c=>[c.description,c.meal??null])).toEqual([['Eggs','breakfast'],['Toast','breakfast'],['Soup','lunch'],['Apple',null]]);
});

test('from today, yesterday’s breakfast copies in one tap and Undo removes it',async({page})=>{
 await openApp(page,{journal:history(),hash:'#calories'});
 const shortcut=page.getByRole('button',{name:'Copy yesterday’s breakfast · 2 items · 240 kcal'});
 await expect(shortcut).toBeVisible();
 // Yesterday's lunch is offered too; there was no dinner.
 await expect(page.getByRole('button',{name:/Copy yesterday’s lunch/})).toBeVisible();
 await expect(page.getByRole('button',{name:/Copy yesterday’s dinner/})).toHaveCount(0);
 await shortcut.click();
 await expect(page.locator('#toast')).toHaveText('Copied yesterday’s breakfast to today (2 entries)');
 // Once today has breakfast, the shortcut goes.
 await expect(page.getByRole('button',{name:/Copy yesterday’s breakfast/})).toHaveCount(0);
 expect((await storedJournal(page)).calories.filter(c=>c.date===today()).map(c=>c.description)).toEqual(['Eggs','Toast']);
 await undoButton(page).click();
 await expect(page.locator('#toast')).toHaveText('Undone · removed 2 entries');
 await expect(page.getByRole('button',{name:/Copy yesterday’s breakfast/})).toBeVisible();
 expect((await storedJournal(page)).calories.filter(c=>c.date===today())).toEqual([]);
});

test('save a meal, log it in one tap or with servings, edit, export and delete it',async({page})=>{
 await openApp(page,{journal:history(),hash:'#calories'});
 await pickDay(page,daysAgo(1));
 await page.getByRole('button',{name:'Save breakfast as a meal'}).click();
 const dialog=page.locator('#modal');
 await expect(dialog.getByLabel('Meal name')).toHaveValue('Eggs and Toast');
 await dialog.getByLabel('Meal name').fill('Eggs on toast');
 await dialog.getByRole('button',{name:'Save meal'}).click();
 await expect(page.locator('#toast')).toHaveText('Saved Eggs on toast to Saved meals');
 const card=page.locator('#saved-meals');
 const row=card.locator('.saved-meal-row').filter({hasText:'Eggs on toast'});
 await expect(row).toContainText('Breakfast · 2 items: Eggs, Toast');
 await expect(row).toContainText('240 kcal · 12 g protein · 16 g carbs');

 // One tap logs every item to the day shown, as breakfast, with Undo.
 await pickDay(page,today());
 await row.getByRole('button',{name:'Log Eggs on toast',exact:true}).click();
 await expect(page.locator('#toast')).toHaveText('Logged Eggs on toast (2 items) for breakfast today');
 let j=await storedJournal(page);expect(j.calories.filter(c=>c.date===today()).map(c=>[c.description,c.meal,c.sodium??null])).toEqual([['Eggs','breakfast',140],['Toast','breakfast',null]]);
 await undoButton(page).click();await expect(page.locator('#toast')).toHaveText('Undone · removed 2 entries');

 // Adjust: two servings of eggs, no toast, as lunch.
 await row.getByRole('button',{name:'Adjust and log Eggs on toast'}).click();
 await expect(dialog.getByRole('heading',{name:'Log Eggs on toast'})).toBeVisible();
 await dialog.getByLabel('Servings of Eggs').fill('2');
 await dialog.getByLabel('Servings of Toast').fill('0');
 await dialog.getByLabel('Meal').selectOption('lunch');
 await expect(dialog.locator('.repeat-total')).toHaveText('1 item · 300 kcal · 24 g protein');
 await dialog.getByRole('button',{name:'Log 1 item'}).click();
 await expect(page.locator('#toast')).toHaveText('Logged Eggs on toast (1 item) for lunch today');
 j=await storedJournal(page);expect(j.calories.filter(c=>c.date===today()).map(c=>[c.description,c.kcal,c.protein,c.sodium,c.meal])).toEqual([['Eggs × 2',300,24,280,'lunch']]);

 // Edit: rename, remove an item.
 await row.getByRole('button',{name:'Edit Eggs on toast'}).click();
 await dialog.getByLabel('Meal name').fill('Just eggs');
 await dialog.getByRole('button',{name:'Remove Toast'}).click();
 await expect(dialog.locator('.repeat-total')).toHaveText('1 item · 150 kcal · 12 g protein');
 await dialog.getByRole('button',{name:'Save',exact:true}).click();
 await expect(row).toHaveCount(0);await expect(card).toContainText('Just eggs');
 j=await storedJournal(page);expect(j.savedMeals).toEqual([{id:expect.any(String),date:today(),name:'Just eggs',meal:'breakfast',items:[{description:'Eggs',kcal:150,protein:12,sodium:140}]}]);

 // In the readable CSV export, and kept after a reload.
 await page.reload();await ready(page);await go(page,'settings');
 const downloading=page.waitForEvent('download');
 await page.locator('#set-backup').getByRole('button',{name:'Saved meals',exact:true}).click();
 const text=fs.readFileSync(await(await downloading).path(),'utf8').slice(1);
 expect(text.split('\r\n')).toEqual(['"saved_meal","meal","item","kcal","protein_g","carbs_g","fat_g","fiber_g","sodium_mg","sugars_g","added_sugars_g","sat_fat_g","potassium_mg","calcium_mg","iron_mg","vitamin_d_ug","vitamin_c_mg","vitamin_b12_ug"','"Just eggs","breakfast","Eggs","150","12","","","","140","","","","","","","","",""']);

 await go(page,'calories');
 await page.locator('#saved-meals').getByRole('button',{name:'Edit Just eggs'}).click();
 await dialog.getByRole('button',{name:'Delete saved meal'}).click();
 await dialog.getByRole('button',{name:'Delete'}).click();
 await expect(page.locator('#saved-meals')).not.toContainText('Just eggs');
 j=await storedJournal(page);expect(j.savedMeals).toEqual([]);expect(j.calories.some(c=>c.description==='Eggs × 2')).toBe(true);
});

test('the calorie dialog suggests what you usually eat at a meal, explains why, and logs it in one tap',async({page})=>{
 const j=history();j.savedMeals=[{id:'m1',date:daysAgo(5),name:'Usual lunch',meal:'lunch',items:[{description:'Wrap',kcal:420,protein:25},{description:'Banana',kcal:100}]}];
 await openApp(page,{journal:j,hash:'#calories'});
 await page.locator('#main').getByRole('button',{name:'Add calories'}).click();
 const dialog=page.locator('#modal'),panel=dialog.locator('.suggest-panel');
 await panel.getByRole('button',{name:'Breakfast',exact:true}).click();
 await expect(panel.getByRole('button',{name:'Breakfast',exact:true})).toHaveAttribute('aria-pressed','true');
 await expect(panel.locator('.suggest-note')).toHaveText('One tap logs it as breakfast today.');
 // Yesterday's breakfast first, then Eggs (2 days; Toast counts the same, ties go by name), then Yogurt (2 older days).
 const picks=panel.locator('.suggest-pick');
 await expect(picks.nth(0)).toContainText('Yesterday’s breakfast');
 await expect(picks.nth(1)).toContainText('Eggs');await expect(picks.nth(1)).toContainText('2 days in the last 4 weeks · last yesterday');
 await expect(picks.filter({hasText:'Yogurt'})).toContainText('2 days in the last 4 weeks · last 3 days ago');
 // The meal select moves the panel; an unused saved meal shows for its own meal.
 await dialog.getByLabel('Meal · optional').selectOption('lunch');
 await expect(panel.getByRole('button',{name:'Lunch',exact:true})).toHaveAttribute('aria-pressed','true');
 await expect(picks.filter({hasText:'Usual lunch'})).toContainText('Saved meal · 2 items · 520 kcal');
 await expect(picks.filter({hasText:'Usual lunch'})).toContainText('Saved for lunch');
 await panel.getByRole('button',{name:'Breakfast',exact:true}).click();
 await picks.filter({hasText:'Yogurt'}).click();
 await expect(dialog).toHaveJSProperty('open',false);
 await expect(page.locator('#toast')).toHaveText('Logged Yogurt for breakfast today');
 // The copy is the latest Yogurt entry (3 days ago, logged without protein).
 const stored=await storedJournal(page);expect(stored.calories.at(-1)).toEqual({id:expect.any(String),date:today(),description:'Yogurt',kcal:180,meal:'breakfast'});
 await undoButton(page).click();
 await expect(page.locator('#toast')).toHaveText('Undone · removed 1 entry');
 expect((await storedJournal(page)).calories.filter(c=>c.date===today())).toEqual([]);
});

test('Quick log suggests for the meal and logs a saved meal in one tap; focus returns to the + button',async({page})=>{
 const j=history();j.savedMeals=[{id:'m1',date:daysAgo(5),name:'Usual lunch',meal:'lunch',items:[{description:'Wrap',kcal:420,protein:25},{description:'Banana',kcal:100}]}];
 await openApp(page,{journal:j});
 const plus=page.getByRole('button',{name:'Quick log'});await plus.click();
 const dialog=page.locator('#modal'),panel=dialog.locator('.suggest-panel');
 await expect(panel.getByRole('heading',{name:'Usually at this meal'})).toBeVisible();
 await panel.getByRole('button',{name:'Lunch',exact:true}).click();
 await panel.locator('.suggest-pick').filter({hasText:'Usual lunch'}).click();
 await expect(dialog).toHaveJSProperty('open',false);
 await expect(page.locator('#toast')).toHaveText('Logged Usual lunch (2 items) for lunch today');
await expect(plus).toBeFocused();
 const stored=await storedJournal(page);expect(stored.calories.filter(c=>c.date===today()).map(c=>[c.description,c.kcal,c.meal])).toEqual([['Wrap',420,'lunch'],['Banana',100,'lunch']]);
});

test('My foods and recipes offer Undo after a one-tap log',async({page})=>{
 await openApp(page,{journal:{calories:[{id:'c1',date:today(),description:'Tea',kcal:2}],calorieDays:[today()],foods:[{id:'f1',date:today(),name:'Protein bar',kcal:200,protein:20}],recipes:[{id:'rc1',date:today(),name:'Chili',servings:4,ingredients:[{name:'Beans',kcal:800}]}]},hash:'#calories'});
 await page.locator('#my-foods .food-row').filter({hasText:'Protein bar'}).getByRole('button',{name:'Log'}).click();
 await expect(page.locator('#toast')).toHaveText('Logged Protein bar for today');
 // Logging reopened the complete day; Undo marks it complete again.
 expect((await storedJournal(page)).calorieDays).toEqual([]);
 await undoButton(page).click();
 await expect(page.locator('#toast')).toHaveText('Undone · removed 1 entry');
 let s=await storedJournal(page);expect(s.calories.map(c=>c.description)).toEqual(['Tea']);expect(s.calorieDays).toEqual([today()]);
 await page.locator('#recipes .recipe-row').filter({hasText:'Chili'}).getByRole('button',{name:'Log'}).click();
 await expect(page.locator('#toast')).toHaveText('Logged Chili for today');
 await undoButton(page).click();
 await expect(page.locator('#toast')).toHaveText('Undone · removed 1 entry');
 s=await storedJournal(page);expect(s.calories.map(c=>c.description)).toEqual(['Tea']);
});

test('on a touch screen the suggestion, meal and Undo buttons are at least 44 px tall',async({page,isMobile})=>{
 test.skip(!isMobile,'touch sizes apply on the phone project');
 await openApp(page,{journal:history(),hash:'#calories'});
 await page.locator('#main').getByRole('button',{name:'Add calories'}).click();
 const panel=page.locator('#modal .suggest-panel');await panel.getByRole('button',{name:'Breakfast',exact:true}).click();
 // Polled: the sheet and the toast animate in, and a box measured mid-animation is scaled.
 const size=el=>el.evaluate(x=>{const r=x.getBoundingClientRect();return Math.min(r.width,r.height)});
 for(const el of [panel.getByRole('button',{name:'Breakfast',exact:true}),panel.locator('.suggest-pick').first()])await expect.poll(()=>size(el)).toBeGreaterThanOrEqual(44);
 await panel.locator('.suggest-pick').first().click();
 const undo=undoButton(page);await expect(undo).toBeVisible();
 await expect.poll(()=>size(undo)).toBeGreaterThanOrEqual(44);
 // Nothing on the page scrolls sideways.
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test.describe('failed save',()=>{
 test.use({allowedConsoleErrors:[/disk full|QuotaExceeded/]});
 test('an Undo whose save fails keeps the entries and can be pressed again',async({page})=>{
  await openApp(page,{journal:history(),hash:'#calories'});
  await page.getByRole('button',{name:'Copy yesterday’s breakfast · 2 items · 240 kcal'}).click();
  await expect(page.locator('#toast')).toHaveText('Copied yesterday’s breakfast to today (2 entries)');
  // The next IndexedDB write fails once, as a full disk would.
  await page.evaluate(()=>{const put=IDBObjectStore.prototype.put;let fail=1;IDBObjectStore.prototype.put=function(...a){if(fail-->0)throw new DOMException('disk full','QuotaExceededError');return put.apply(this,a)}});
  await undoButton(page).click();
  await expect(page.locator('#toast')).toContainText('could not be saved');
  expect((await storedJournal(page)).calories.filter(c=>c.date===today())).toHaveLength(2);
  await expect(page.locator('#main .row').filter({hasText:'Toast'}).first()).toBeVisible();
  await undoButton(page).click();
  await expect(page.locator('#toast')).toHaveText('Undone · removed 2 entries');
  expect((await storedJournal(page)).calories.filter(c=>c.date===today())).toEqual([]);
 });
});

const pasta={id:'f-pasta',date:today(),name:'Pasta',kcal:400,protein:14};

test.describe('Log again chips',()=>{
 const cereal=(id,date,meal)=>({id,date,kcal:300,protein:10,description:'Cereal',meal});

 test('a repeated food copies its newest entry, meal included',async({page})=>{
  // An older dinner and yesterday's breakfast of the same cereal: the chip must bring breakfast.
  await openApp(page,{journal:{calories:[cereal('c-old',daysAgo(4),'dinner'),cereal('c-new',daysAgo(1),'breakfast')]},hash:'#calories'});
  await page.locator('#main').getByRole('button',{name:'Add calories'}).click();
  const d=page.locator('#modal');
  await expect(d.locator('[data-fill]')).toHaveCount(1);
  await d.locator('[data-fill]').click();
  await expect(d.getByLabel('Meal · optional')).toHaveValue('breakfast');
  await d.getByRole('button',{name:'Save'}).click();
  await expect(d).toHaveJSProperty('open',false);
  expect((await storedJournal(page)).calories.find(c=>c.date===today())).toMatchObject({description:'Cereal',kcal:300,meal:'breakfast'});
 });

 test('switching to a source without a meal clears the meal the chip set, but not one the person chose',async({page})=>{
  await openApp(page,{journal:{calories:[cereal('c-1',daysAgo(1),'dinner')],foods:[pasta]},hash:'#calories'});
  await page.locator('#main').getByRole('button',{name:'Add calories'}).click();
  const d=page.locator('#modal'),meal=d.getByLabel('Meal · optional');
  await d.locator('[data-fill]').click();
  await expect(meal).toHaveValue('dinner');
  await d.getByRole('button',{name:'Pasta · 400 kcal'}).click();
  await expect(meal).toHaveValue('');
  await meal.selectOption('lunch');
  await d.getByRole('button',{name:'Pasta · 400 kcal'}).click();
  await expect(meal).toHaveValue('lunch');
 });
});

const journal=()=>({profile:{calorieMode:'manual',calorieTarget:2300,proteinTarget:140,trackWater:true,waterTarget:2000,trackNutrients:true},
 calories:[{id:'c1',date:daysAgo(1),kcal:150,protein:12,sodium:140,b12:.25,meal:'breakfast',description:'Eggs'},{id:'c2',date:daysAgo(1),kcal:90,carbs:16,meal:'breakfast',description:'Toast'}],
 savedMeals:[{id:'m1',date:daysAgo(3),name:'Eggs on toast',meal:'breakfast',items:[{description:'Eggs',kcal:150,protein:12,sodium:140,b12:.25},{description:'Toast',kcal:90,carbs:16}]}],
 water:[]});

// Before: the Saved meals CSV named nutrient columns after the fields ("b12", "sodium", "vitD"), without units and in a different
// order from the calories CSV; half a serving of 0.25 µg B12 logged 0.1 µg (My foods logs 0.13 µg).
test('saved meals export nutrients like the calories CSV, and servings scale them like My foods',async({page})=>{
 await openApp(page,{journal:journal(),hash:'#calories'});
 await page.locator('#saved-meals').getByRole('button',{name:'Adjust and log Eggs on toast'}).click();
 const dialog=page.locator('#modal');
 await dialog.getByLabel('Servings of Eggs').fill('0.5');
 await dialog.getByLabel('Servings of Toast').fill('0');
 await dialog.getByRole('button',{name:'Log 1 item'}).click();
 await expect(page.locator('#toast')).toHaveText(/^Logged Eggs on toast/);
 const logged=(await storedJournal(page)).calories.filter(c=>c.date===today());
 expect(logged).toEqual([{id:expect.any(String),date:today(),description:'Eggs × 0.5',kcal:75,protein:6,sodium:70,b12:.13,meal:'breakfast'}]);
 await go(page,'settings');
 const read=async name=>{const downloading=page.waitForEvent('download');await page.locator('#set-backup').getByRole('button',{name,exact:true}).click();return fs.readFileSync(await(await downloading).path(),'utf8').slice(1).split('\r\n')};
 const meals=await read('Saved meals'),calories=await read('Calories');
 const nutrientColumns=row=>row.split(',').slice(-10);
 expect(nutrientColumns(meals[0])).toEqual(nutrientColumns(calories[0].replace(',"meal","day_complete"','')));
 expect(meals[1]).toBe('"Eggs on toast","breakfast","Eggs","150","12","","","","140","","","","","","","","","0.25"');
});

test('Log again copies the meal and leaves focus on the amount, not on Save',async({page})=>{
 await openApp(page,{journal:{calories:[{id:'c-1',date:daysAgo(1),kcal:420,protein:30,description:'Porridge',meal:'breakfast'}]},hash:'#calories'});
 await page.locator('#main [data-action="add-calories"]').first().click();
 const d=page.locator('#modal');
 await d.getByRole('button',{name:/^Porridge/}).click();
 await expect(d.locator('[name=meal]')).toHaveValue('breakfast');
 await expect(d.getByLabel('Calories (kcal)')).toHaveValue('420');
 await expect(d.getByLabel('Calories (kcal)')).toBeFocused();
});
