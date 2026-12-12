// My foods: saving, editing and logging a saved food.
import {test,openApp,sampleJournal,today,storedJournal,expect,daysAgo} from './fixtures.js';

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

const oats={id:'f1',date:today(),name:'Oats',kcal:150,protein:5,serving:'40 g'};

test('Add a food with the name of a saved food is refused instead of replacing it',async({page})=>{
 await openApp(page,{journal:{foods:[oats]},hash:'#calories'});
 await page.getByRole('button',{name:'Add food'}).click();
 const d=page.locator('#modal');
 await d.getByLabel('Name').fill('oats');
 await d.getByLabel('Calories (kcal)').fill('300');
 await d.getByRole('button',{name:'Save'}).click();
 await expect(d.locator('.error')).toHaveText('You already have a food called Oats. Edit it in My foods, or use another name.');
 await expect(d).toHaveJSProperty('open',true);
 expect((await storedJournal(page)).foods).toEqual([oats]);
});

test('logging a saved food with Save to My foods ticked keeps its serving',async({page})=>{
 await openApp(page,{journal:{foods:[oats]},hash:'#calories'});
 await page.locator('#main').getByRole('button',{name:'Add calories'}).click();
 const d=page.locator('#modal');
 await d.getByRole('button',{name:'Oats · 150 kcal'}).click();
 await d.getByLabel('Save to My foods').check();
 await d.getByRole('button',{name:'Save'}).click();
 await expect(d).toHaveJSProperty('open',false);
 expect((await storedJournal(page)).foods).toEqual([oats]);
});

test('Save to My foods with a description over 100 characters says what to shorten',async({page})=>{
 await openApp(page,{hash:'#calories'});
 await page.locator('#main').getByRole('button',{name:'Add calories'}).click();
 const d=page.locator('#modal');
 await d.getByLabel('Calories (kcal)').fill('300');
 await d.getByLabel('Description · optional').fill('x'.repeat(120));
 await d.getByLabel('Save to My foods').check();
 await d.getByRole('button',{name:'Save'}).click();
 await expect(d.locator('.error')).toHaveText('To save it to My foods, keep the description to 100 characters (it becomes the food’s name).');
});

test('a servings value left out of range does not block saving an entry typed by hand',async({page})=>{
 await openApp(page,{journal:{foods:[oats]},hash:'#calories'});
 await page.locator('#main').getByRole('button',{name:'Add calories'}).click();
 const d=page.locator('#modal');
 await d.getByLabel('Calories (kcal)').fill('300');
 await d.getByLabel('Servings').fill('0');
 await d.getByRole('button',{name:'Save'}).click();
 await expect(d).toHaveJSProperty('open',false);
 expect((await storedJournal(page)).calories.map(c=>c.kcal)).toEqual([300]);
});

const today2=()=>new Date().toLocaleDateString('en-CA');

test('a food that already shares its name with another (from an older version) can still be edited',async({page})=>{
 await openApp(page,{journal:{foods:[{id:'f1',date:today2(),name:'Oats',kcal:150,serving:''},{id:'f2',date:today2(),name:'oats',kcal:300,serving:''}]},hash:'#calories'});
 await page.locator('[data-action="food-edit:f1"]').click();
 const d=page.locator('#modal');
 await d.locator('[name=kcal]').fill('160');
 await d.locator('[type=submit]').click();
 await expect(d.locator('.error')).toHaveText('');
 await expect.poll(async()=>(await storedJournal(page)).foods.find(f=>f.id==='f1').kcal).toBe(160);
});

const oats2={id:'f-1',date:daysAgo(3),name:'Oats',kcal:150,protein:5};

test('My foods: an empty servings box is refused, and the box has a visible label',async({page})=>{
 await openApp(page,{journal:{foods:[oats2]},hash:'#calories'});
 const card=page.locator('#my-foods'),box=card.locator('[name="servings-f-1"]'),label=card.locator('label.servings',{has:page.locator('[name="servings-f-1"]')});
 await expect(label).toContainText('Servings');
 await expect(label).toBeVisible();
 await box.fill('');
 await card.locator('[data-action="food-log:f-1"]').click();
 await expect(page.locator('#toast')).toContainText('servings above 0');
 expect((await storedJournal(page))?.calories??[]).toEqual([]);
});

test('a double tap on Log in My foods logs one entry',async({page})=>{
 const journal={...sampleJournal(),calories:[],foods:[{id:'f-1',date:daysAgo(3),name:'Oats',kcal:300,protein:10}]};
 await openApp(page,{journal,hash:'#calories'});
 await page.locator('[data-action="food-log:f-1"]').dblclick();
 await expect(page.locator('#toast')).toBeVisible();
 await page.waitForTimeout(300);
 expect((await storedJournal(page)).calories.filter(c=>c.description.startsWith('Oats'))).toHaveLength(1);
});
