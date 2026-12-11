// Fix round 3 (A): the Add calories dialog's servings and Log again chips, and the routine dialog's checks. Each test fails on
// the code before its fix.
import {test,expect,openApp,go,sampleJournal,storedJournal,today,daysAgo} from './fixtures.js';

const pasta={id:'f-pasta',date:today(),name:'Pasta',kcal:400,protein:14};

test.describe('Add calories with a My foods pick',()=>{
 test('an empty or zero servings amount is refused with a message, never saved as the last calculation',async({page})=>{
  await openApp(page,{journal:{...sampleJournal(),foods:[pasta]},hash:'#calories'});
  const before=(await storedJournal(page)).calories;
  await page.locator('#main').getByRole('button',{name:'Add calories'}).click();
  const d=page.locator('#modal'),servings=d.locator('[name=servings]');
  await d.getByRole('button',{name:'Pasta · 400 kcal'}).click();
  await servings.fill('2');
  await expect(d.getByLabel('Calories (kcal)')).toHaveValue('800');
  for(const bad of ['0','']){
   await servings.fill(bad);
   await d.getByRole('button',{name:'Save'}).click();
   await expect(d.locator('.error')).toContainText('Servings');
   await expect(d).toHaveJSProperty('open',true);
   await expect(servings).toBeFocused();
   await expect(servings).toHaveAttribute('aria-invalid','true');
   expect((await storedJournal(page)).calories).toEqual(before);
  }
  // Enter in the servings box saves too, with the amount typed.
  await servings.fill('1.5');
  await expect(servings).not.toHaveAttribute('aria-invalid','true');
  await expect(d.locator('.error')).toHaveText('');
  await expect(d.getByLabel('Calories (kcal)')).toHaveValue('600');
  await servings.press('Enter');
  await expect(d).toHaveJSProperty('open',false);
  const saved=(await storedJournal(page)).calories.filter(c=>c.description.startsWith('Pasta'));
  expect(saved.map(c=>[c.kcal,c.protein,c.description])).toEqual([[600,21,'Pasta × 1.5']]);
 });

 test('a servings amount over 20 is refused even though the box had a valid amount before',async({page})=>{
  await openApp(page,{journal:{foods:[pasta]},hash:'#calories'});
  await page.locator('#main').getByRole('button',{name:'Add calories'}).click();
  const d=page.locator('#modal'),servings=d.locator('[name=servings]');
  await d.getByRole('button',{name:'Pasta · 400 kcal'}).click();
  await servings.fill('3');await servings.fill('30');
  await d.getByRole('button',{name:'Save'}).click();
  await expect(d.locator('.error')).toContainText('0.1 to 20');
  expect((await storedJournal(page)).calories).toEqual([]);
 });
});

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

test.describe('Routine dialog checks',()=>{
 const open=async page=>{
  await openApp(page,{journal:sampleJournal(),hash:'#training'});
  await go(page,'training');
  await page.locator('#main [data-action="routine-new"]').first().click();
  const d=page.locator('#modal');await d.getByLabel('Routine name').fill('Pull');return d;
 };

 test('an unchosen exercise’s targets are disabled until it is ticked, so a stray value never blocks Save',async({page})=>{
  const d=await open(page),bench=d.locator('[name="sets-bench-press"]');
  await expect(bench).toBeDisabled();
  await d.locator('[name=exercise][value="bench-press"]').check();
  await expect(bench).toBeEnabled();
  await bench.fill('0');
  await d.locator('[name=exercise][value="bench-press"]').uncheck();
  await expect(bench).toBeDisabled();
  await d.getByLabel('Filter exercises').fill('lat pulldown');
  await d.locator('[name=exercise][value="lat-pulldown"]').check();
  await d.locator('[name="sets-lat-pulldown"]').fill('4');
  await d.getByRole('button',{name:'Save'}).click();
  await expect(d).toHaveJSProperty('open',false);
  expect((await storedJournal(page)).routines.map(r=>r.exercises.map(e=>[e.exerciseId,e.sets]))).toEqual([[['lat-pulldown',4]]]);
 });

 test('a chosen exercise with a bad target, hidden by the filter, is shown and focused',async({page})=>{
  const d=await open(page),bench=d.locator('[name="sets-bench-press"]');
  await d.locator('[name=exercise][value="bench-press"]').check();
  await bench.fill('0');
  const filter=d.getByLabel('Filter exercises');
  await filter.fill('lat pulldown');
  await expect(bench).toBeHidden();
  await d.getByRole('button',{name:'Save'}).click();
  await expect(bench).toBeVisible();
  await expect(bench).toBeFocused();
  await expect(bench).toHaveAttribute('aria-invalid','true');
  await expect(filter).toHaveValue('');
  await expect(d).toHaveJSProperty('open',true);
  expect((await storedJournal(page)).routines).toEqual([]);
 });
});
