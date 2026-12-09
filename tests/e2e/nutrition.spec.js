// Nutrition (1.15): an entry with macros and a meal, saved to My foods, then logged again from the quick log and from the Calories page.
import {test,expect,openApp,ready,go,quickLog,storedJournal,today,sampleJournal} from './fixtures.js';

test('log an entry with macros, save it as a food, and log that food in one tap',async({page})=>{
 await openApp(page);
 const dialog=await quickLog(page,'Calories');
 await dialog.getByLabel('Calories (kcal)').fill('640');
 await dialog.getByLabel('Protein (g) · optional').fill('42');
 await dialog.getByLabel('Carbs (g)').fill('60');
 await dialog.getByLabel('Fat (g)').fill('20');
 await dialog.getByLabel('Fiber (g)').fill('8');
 await dialog.getByLabel('Meal · optional').selectOption('lunch');
 await dialog.getByLabel('Description · optional').fill('Chicken rice bowl');
 await dialog.getByLabel('Save to My foods').check();
 await dialog.getByRole('button',{name:'Save'}).click();
 await expect(dialog).toHaveJSProperty('open',false);
 await expect(page.locator('#toast')).toHaveText('Calories saved for today and added to My foods');

 // One tap in the quick log logs one serving of the saved food.
 await page.getByRole('button',{name:'Quick log'}).click();
 await page.locator('#modal').getByRole('button',{name:'Chicken rice bowl · 640 kcal'}).click();
 await expect(page.locator('#modal')).toHaveJSProperty('open',false);
 await expect(page.locator('#toast')).toHaveText('Logged Chicken rice bowl for today');

 // From the Calories page, with two servings.
 await go(page,'calories');
 const food=page.locator('#my-foods .food-row').filter({hasText:'Chicken rice bowl'});
 await expect(food).toContainText('640 kcal · 42 g protein · 60 g carbs · 20 g fat · 8 g fiber');
 await food.getByLabel('Servings of Chicken rice bowl').fill('2');
 await food.getByRole('button',{name:'Log'}).click();
 await expect(page.locator('#main .row').filter({hasText:'Chicken rice bowl × 2'})).toContainText('1,280 kcal · 84 g protein · 120 g carbs');

 await page.reload();
 await ready(page);
 await go(page,'calories');
 await expect(page.locator('#main .row').filter({hasText:'Lunch · 640 kcal'})).toContainText('Lunch · 640 kcal · 42 g protein · 60 g carbs · 20 g fat · 8 g fiber');
 await expect(page.locator('.macro-meter').filter({hasText:'Carbs'})).toContainText('240 g');
 const j=await storedJournal(page);
 expect(j.foods).toEqual([expect.objectContaining({name:'Chicken rice bowl',kcal:640,protein:42,carbs:60,fat:20,fiber:8})]);
 expect(j.calories.map(c=>[c.description,c.kcal,c.carbs,c.meal??null])).toEqual([['Chicken rice bowl',640,60,'lunch'],['Chicken rice bowl',640,60,null],['Chicken rice bowl × 2',1280,120,null]]);
 expect(j.calories.every(c=>c.date===today())).toBe(true);
});

test('the protein shortcut gives the same number as the macro suggestion for the goal',async({page})=>{
 const j=sampleJournal();j.profile={...j.profile,goal:'fat-loss'};
 await openApp(page,{journal:j,hash:'#calories'});
 // 81.4 kg × 2.0 g/kg with a fat-loss goal.
 await expect(page.getByRole('button',{name:'Use 163 g as protein target'})).toBeVisible();
 await expect(page.getByText('helps keep muscle in a deficit')).toBeVisible();
 await page.getByRole('button',{name:'Use 163 g as protein target'}).click();
 await expect.poll(async()=>(await storedJournal(page)).profile.proteinTarget).toBe(163);
});
