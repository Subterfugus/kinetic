// Logging a recipe by servings or weight.
import {test,openApp,daysAgo,expect,storedJournal} from './fixtures.js';

const recipe={id:'r-1',date:daysAgo(3),name:'Chili',servings:4,cooked:1200,ingredients:[{name:'Beef',grams:500,kcal:1000,protein:100,fat:60}]};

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
