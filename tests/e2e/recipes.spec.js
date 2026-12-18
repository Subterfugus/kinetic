// Logging a recipe by servings or weight.
import {test,openApp,daysAgo,expect,storedJournal} from './fixtures.js';

const recipe={id:'r-1',date:daysAgo(3),name:'Chili',servings:4,cooked:1200,ingredients:[{name:'Beef',grams:500,kcal:1000,protein:100,fat:60}]};

test('changing an ingredient weight and changing it back preserves its original amounts and nutrients',async({page})=>{
 const oats={name:'Oats',amount:'1 scoop',grams:100,kcal:379,protein:13.2,fat:6.5,carbs:67.7,sodium:2};
 await openApp(page,{hash:'#calories',journal:{recipes:[{...recipe,name:'Oat bowl',ingredients:[oats]}]}});
 await page.locator('#recipes').getByRole('button',{name:'Edit Oat bowl'}).click();
 const d=page.locator('#modal'),grams=d.getByLabel('Grams of Oats');
 for(const value of ['1','100']){
  await grams.fill(value);
  await grams.press('Tab');
  await expect(grams).toHaveValue(value);
 }
 await d.getByRole('button',{name:'Save recipe'}).click();
 await expect(d).not.toBeVisible();
 expect((await storedJournal(page)).recipes[0].ingredients).toEqual([oats]);
});

test('a recipe used as an ingredient carries only nutrients known for the whole serving',async({page})=>{
 const stew={...recipe,name:'Base stew',servings:2,ingredients:[{name:'Broth',kcal:120,sodium:200,calcium:50},{name:'Rice',kcal:100,calcium:10}]};
 await openApp(page,{hash:'#calories',journal:{profile:{trackNutrients:true},recipes:[stew]}});
 const d=page.locator('#modal');
 await page.locator('#recipes').getByRole('button',{name:'New recipe'}).click();
 await d.getByLabel('Recipe name').fill('Nested stew');
 await d.getByLabel('Servings it makes').fill('1');
 await d.getByLabel('Add an ingredient').fill('Base stew');
 await d.locator('.food-result').filter({hasText:'Base stew'}).first().click();
 await d.getByRole('button',{name:'Add to recipe'}).click();
 await d.getByRole('button',{name:'Save recipe'}).click();
 await expect(d).not.toBeVisible();
 await page.locator('#recipes').getByRole('button',{name:'Log Nested stew'}).click();
 await expect(page.locator('#toast')).toContainText('Logged Nested stew');
 const j=await storedJournal(page);
 for(const record of [j.recipes[1].ingredients[0],j.calories[0]]){
  expect(record).toMatchObject({kcal:110,calcium:30});
  expect(record.sodium).toBeUndefined();
 }
});

test('a recipe with an empty or 0 amount is not logged, and switching to grams converts the amount',async({page})=>{
 await openApp(page,{journal:{recipes:[recipe]},hash:'#calories'});
 const card=page.locator('#recipes'),amount=card.locator('[name="recipe-amount-r-1"]');
 for(const v of ['','0']){
  await amount.fill(v);
  await card.locator('[data-action="recipe-log:r-1"]').click();
  await expect(page.locator('#toast')).toContainText('above 0');
 }
 expect((await storedJournal(page))?.calories??[]).toEqual([]);
 await amount.fill('1');
 await card.locator('[name="recipe-unit-r-1"]').selectOption('g');
 // One serving of a 1,200 g dish that makes 4 is 300 g.
 await expect(amount).toHaveValue('300');
 await card.locator('[data-action="recipe-log:r-1"]').click();
 await expect(page.locator('#toast')).toContainText('Logged Chili');
 const [entry]=(await storedJournal(page)).calories;
 expect(entry).toMatchObject({kcal:250,description:'Chili · 300 g'});
 // Back to servings converts again; a number typed before picking a unit is kept as typed.
 await card.locator('[name="recipe-unit-r-1"]').selectOption('serving');
 await expect(amount).toHaveValue('1');
 await amount.fill('150');
 await card.locator('[name="recipe-unit-r-1"]').selectOption('g');
 await expect(amount).toHaveValue('150');
});
