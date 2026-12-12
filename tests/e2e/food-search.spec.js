// Food search and recipes: the offline USDA database loads only when searching, a pick opens a portion picker that fills the
// entry, saved foods rank first next time, recipes log a serving or a weight, and Open Food Facts is asked only on request.
import fs from 'node:fs';
import {test,expect,openApp,ready,go,storedJournal,today,quickLog} from './fixtures.js';

const db=JSON.parse(fs.readFileSync(new URL('../../dist/assets/foods.json',import.meta.url),'utf8')).foods;
const food=name=>{const [n,kcal,protein,carbs,fat,fiber]=db.find(f=>f[0]===name);return {name:n,kcal,protein,carbs,fat,fiber}};
const r1=v=>Math.round(v*10)/10;

async function addCalories(page){
 await page.locator('#main').getByRole('button',{name:'Add calories'}).click();
 const dialog=page.locator('#modal');await expect(dialog.getByLabel('Search foods')).toBeVisible();return dialog}

test('search the database, pick a portion, fill the entry, and find the saved food first next time',async({page})=>{
 const asked=[];page.on('request',r=>{if(r.url().includes('/assets/foods.json'))asked.push(r.url())});
 await openApp(page,{hash:'#calories'});
 const dialog=await addCalories(page);
 // Nothing is fetched until the search box is used.
 expect(asked).toEqual([]);
 await dialog.getByLabel('Search foods').fill('oats');
 const oats=food('Oats, raw');
 await dialog.locator('.food-result').filter({hasText:'Oats, raw'}).first().click();
 expect(asked.length).toBe(1);
 const pick=dialog.locator('.food-pick');
 await expect(pick).toContainText(`Per 100 g: ${oats.kcal} kcal`);
 await expect(pick.locator('.food-total')).toHaveText(`80 g · ${Math.round(oats.kcal*.8)} kcal · ${r1(oats.protein*.8)} g protein · ${r1(oats.carbs*.8)} g carbs · ${r1(oats.fat*.8)} g fat · ${r1(oats.fiber*.8)} g fiber`);
 // Switching to grams keeps the amount (1 cup is 80 g); then 50 g.
 await pick.getByLabel('Unit',{exact:true}).selectOption({label:'g'});
 await expect(pick.getByLabel('Amount',{exact:true})).toHaveValue('80');
 await pick.getByLabel('Amount',{exact:true}).fill('50');
 await pick.getByRole('button',{name:'Use these values'}).click();
 await expect(dialog.getByLabel('Calories (kcal)')).toHaveValue(String(Math.round(oats.kcal/2)));
 await expect(dialog.getByLabel('Protein (g) · optional')).toHaveValue(String(r1(oats.protein/2)));
 await expect(dialog.getByLabel('Description · optional')).toHaveValue('Oats, raw · 50 g');
 await expect(dialog.locator('.food-status')).toHaveText('Filled in below: Oats, raw · 50 g.');
 await dialog.getByLabel('Save to My foods').check();
 await dialog.getByRole('button',{name:'Save'}).click();
 await expect(page.locator('#toast')).toHaveText('Calories saved for today and added to My foods');
 const j=await storedJournal(page);
 expect(j.calories.map(c=>[c.description,c.kcal,c.carbs])).toEqual([['Oats, raw · 50 g',Math.round(oats.kcal/2),r1(oats.carbs/2)]]);
 expect(j.foods.map(f=>f.name)).toEqual(['Oats, raw · 50 g']);

 // Next time the saved food leads, and the database entry says it was logged before.
 const again=await addCalories(page);
 await again.getByLabel('Search foods').fill('oat');
 await expect(again.locator('.food-group').first()).toHaveText('Recipes and My foods');
 await expect(again.locator('.food-result').first()).toContainText('Oats, raw · 50 g');
 await expect(again.locator('.food-result').filter({hasText:/^Oats, raw\d/})).toContainText('logged before');
 // Enter opens the first result; the saved food fills one serving.
 await again.getByLabel('Search foods').press('Enter');
 await again.locator('.food-pick').getByRole('button',{name:'Use these values'}).click();
 await expect(again.getByLabel('Calories (kcal)')).toHaveValue(String(Math.round(oats.kcal/2)));
 await expect(again.getByLabel('Description · optional')).toHaveValue('Oats, raw · 50 g');
});

test('typos and other spellings still find foods, and imperial units offer ounces before grams',async({page})=>{
 await openApp(page,{journal:{profile:{units:'imperial'}},hash:'#calories'});
 const dialog=await addCalories(page);
 await dialog.getByLabel('Search foods').fill('banannas');
 await expect(dialog.locator('.food-result').first()).toContainText('Banana');
 await dialog.getByLabel('Search foods').fill('yoghurt greek');
 await expect(dialog.locator('.food-result').first()).toContainText(/Greek/);
 await dialog.getByLabel('Search foods').fill('banana raw');
 await dialog.locator('.food-result').filter({hasText:/^Banana, raw/}).first().click();
 const unit=dialog.locator('.food-pick').getByLabel('Unit',{exact:true});
 const labels=await unit.locator('option').allTextContents();
 expect(labels[0]).toBe('1 banana');expect(labels.slice(-2)).toEqual(['oz','g']);
 // A portion button picks that portion; Back returns to the results.
 await dialog.locator('.food-portions').getByRole('button',{name:/^1 cup · 5.3 oz/}).click();
 await expect(dialog.locator('.food-total')).toContainText(`5.3 oz · ${Math.round(food('Banana, raw').kcal*1.5)} kcal`);
 await dialog.getByRole('button',{name:'Back'}).click();
 await expect(dialog.locator('.food-result').first()).toBeVisible();
 await dialog.getByLabel('Search foods').fill('zzqxv');
 await expect(dialog.locator('.food-status')).toContainText('No matches');
});

test('build a recipe from the database and by hand, log a serving and a weight, edit it, and delete it',async({page})=>{
 await openApp(page,{hash:'#calories'});
 await page.locator('#recipes').getByRole('button',{name:'New recipe'}).click();
 const dialog=page.locator('#modal');
 await dialog.getByLabel('Recipe name').fill('Bean chili');
 await dialog.getByLabel('Servings it makes').fill('4');
 await dialog.getByLabel('Cooked weight (g) · optional').fill('1000');
 await dialog.getByLabel('Add an ingredient').fill('kidney beans');
 await dialog.locator('.food-result').filter({hasText:/^Kidney beans\d/}).first().click();
 await dialog.locator('.food-pick').getByLabel('Unit',{exact:true}).selectOption({label:'g'});
 await dialog.locator('.food-pick').getByLabel('Amount',{exact:true}).fill('400');
 await dialog.getByRole('button',{name:'Add to recipe'}).click();
 // The search box is ready for the next ingredient.
 await expect(dialog.getByLabel('Add an ingredient')).toBeFocused();
 await dialog.getByText('Add an ingredient by hand').click();
 await dialog.getByLabel('Name',{exact:true}).fill('Olive oil and spices');
 await dialog.getByLabel('Calories (kcal)').fill('240');
 await dialog.getByLabel('Fat (g) · optional').fill('27');
 await dialog.getByRole('button',{name:'Add ingredient',exact:true}).click();
 const beans=food('Kidney beans'),kcal=Math.round(beans.kcal*4)+240;
 await expect(dialog.locator('.recipe-ing')).toHaveCount(2);
 await expect(dialog.locator('.recipe-totals')).toContainText(`Whole recipe${kcal.toLocaleString('en-US')} kcal`);
 await expect(dialog.locator('.recipe-totals')).toContainText(`Each of 4 servings (250 g)${Math.round(kcal/4)} kcal`);
 await dialog.getByRole('button',{name:'Save recipe'}).click();
 await expect(dialog).toHaveJSProperty('open',false);
 const row=page.locator('#recipes .recipe-row').filter({hasText:'Bean chili'});
 await expect(row).toContainText(`4 servings of 250 g · each ${Math.round(kcal/4)} kcal`);

 // One tap logs a serving; a weight logs that share of the dish.
 await row.getByRole('button',{name:'Log'}).click();
 await expect(page.locator('#toast')).toHaveText('Logged Bean chili for today');
 await row.getByLabel('Amount of Bean chili').fill('100');
 await row.getByLabel('Unit for Bean chili').selectOption('g');
 await row.getByRole('button',{name:'Log'}).click();
 await expect.poll(async()=>(await storedJournal(page)).calories.map(c=>[c.description,c.kcal,c.date])).toEqual([['Bean chili',Math.round(kcal/4),today()],['Bean chili · 100 g',Math.round(kcal/10),today()]]);

 // Editing: twice the beans.
 await row.getByRole('button',{name:'Edit'}).click();
 await dialog.getByLabel('Grams of Kidney beans').fill('800');
 await dialog.getByLabel('Grams of Kidney beans').press('Tab');
 const more=Math.round(beans.kcal*8)+240;
 await expect(dialog.locator('.recipe-totals')).toContainText(`Whole recipe${more.toLocaleString('en-US')} kcal`);
 await dialog.getByRole('button',{name:'Save recipe'}).click();
 await expect(dialog).toHaveJSProperty('open',false);
 const j=await storedJournal(page);
 expect(j.recipes).toEqual([expect.objectContaining({name:'Bean chili',servings:4,cooked:1000,ingredients:[expect.objectContaining({name:'Kidney beans',grams:800,fdcId:expect.any(Number)}),{name:'Olive oil and spices',kcal:240,fat:27}]})]);

 // Recipes are part of the journal after a reload, and deleting one keeps what was logged.
 await page.reload();await ready(page);await go(page,'calories');
 await page.locator('#recipes .recipe-row').filter({hasText:'Bean chili'}).getByRole('button',{name:'Edit'}).click();
 await dialog.getByRole('button',{name:'Delete recipe'}).click();
 await dialog.getByRole('button',{name:'Delete'}).click();
 await expect(page.locator('#recipes')).not.toContainText('Bean chili');
 const after=await storedJournal(page);expect(after.recipes).toEqual([]);expect(after.calories).toHaveLength(2);
});

test('a recipe can be found and logged from the calorie dialog search',async({page})=>{
 const recipe={id:'r-1',date:today(),name:'Overnight oats',servings:2,cooked:500,ingredients:[{name:'Oats',grams:160,kcal:606,protein:21.1},{name:'Milk',grams:340,kcal:207,protein:11.2}]};
 await openApp(page,{journal:{recipes:[recipe]},hash:'#calories'});
 const dialog=await addCalories(page);
 await dialog.getByLabel('Search foods').fill('overnight');
 await expect(dialog.locator('.food-result').first()).toContainText('Recipe · 407 kcal a serving');
 await dialog.locator('.food-result').first().click();
 const pick=dialog.locator('.food-pick');
 await expect(pick.locator('.food-total')).toHaveText('250 g · 407 kcal · 16.2 g protein');
 await pick.getByLabel('Unit',{exact:true}).selectOption({label:'g'});
 await expect(pick.getByLabel('Amount',{exact:true})).toHaveValue('250');
 await pick.getByLabel('Amount',{exact:true}).fill('100');
 await pick.getByRole('button',{name:'Use these values'}).click();
 await expect(dialog.getByLabel('Calories (kcal)')).toHaveValue('163');
 await expect(dialog.getByLabel('Description · optional')).toHaveValue('Overnight oats · 100 g');
});

test.describe('online search',()=>{
 // The aborted request in the failure test is logged by the browser itself.
 test.use({allowedConsoleErrors:[/net::ERR_FAILED/]});
 test('Open Food Facts is asked only after the button, with only the typed words, and its checks are shown',async({page})=>{
  const asked=[];
  await page.route('https://world.openfoodfacts.org/**',route=>{asked.push(route.request().url());return route.fulfill({json:{products:[{product_name:'Crunchy granola',brands:'Acme',serving_quantity:45,serving_size:'45 g',nutriments:{'energy-kcal_100g':450,proteins_100g:10,carbohydrates_100g:60,fat_100g:18,fiber_100g:6}},{product_name:'Odd bar',nutriments:{'energy-kcal_100g':100,proteins_100g:20,carbohydrates_100g:30,fat_100g:10}}]}})});
  await openApp(page,{hash:'#calories'});
  const dialog=await addCalories(page);
  await dialog.getByLabel('Search foods').fill('granola');
  await expect(dialog.locator('.food-result').first()).toBeVisible();
  expect(asked).toEqual([]);
  await expect(dialog.locator('.food-online')).toContainText('Data © Open Food Facts contributors (ODbL)');
  await dialog.getByRole('button',{name:'Search Open Food Facts online'}).click();
  await expect(dialog.locator('.food-result').filter({hasText:'Crunchy granola'})).toContainText('Acme · 450 kcal per 100 g · Open Food Facts');
  expect(asked).toHaveLength(1);expect(new URL(asked[0]).searchParams.get('search_terms')).toBe('granola');
  await dialog.locator('.food-result').filter({hasText:'Odd bar'}).click();
  await expect(dialog.locator('.food-pick .barcode-warning')).toContainText('add up to about 290 kcal');
  await dialog.getByRole('button',{name:'Back'}).click();
  await dialog.locator('.food-result').filter({hasText:'Crunchy granola'}).click();
  await expect(dialog.locator('.food-total')).toHaveText('45 g · 203 kcal · 4.5 g protein · 27 g carbs · 8.1 g fat · 2.7 g fiber');
  await dialog.getByRole('button',{name:'Use these values'}).click();
  await expect(dialog.getByLabel('Description · optional')).toHaveValue('Crunchy granola (Acme) · 45 g');
  await expect(dialog.getByLabel('Calories (kcal)')).toHaveValue('203');
 });
 test('a failed online search says so and the offline results stay',async({page})=>{
  await page.route('https://world.openfoodfacts.org/**',route=>route.abort());
  await openApp(page,{hash:'#calories'});
  const dialog=await addCalories(page);
  await dialog.getByLabel('Search foods').fill('granola');
  await dialog.getByRole('button',{name:'Search Open Food Facts online'}).click();
  await expect(dialog.locator('.food-online [role=alert]')).toContainText('Could not reach Open Food Facts');
  await expect(dialog.locator('.food-result').first()).toBeVisible();
 });
});

test.describe('offline',()=>{
 test.use({serviceWorkers:'allow'});
 test('the food database works offline after one online visit',async({page,context})=>{
  await openApp(page,{hash:'#calories'});
  await page.waitForFunction(()=>!!navigator.serviceWorker.controller,null,{timeout:15_000});
  await expect.poll(()=>page.evaluate(async()=>{const k=(await caches.keys()).find(x=>x.startsWith('kinetic-shell-'));return !!k&&!!(await (await caches.open(k)).match('/assets/foods.json'))})).toBe(true);
  await context.setOffline(true);
  await page.reload();await ready(page);
  const dialog=await addCalories(page);
  await dialog.getByLabel('Search foods').fill('broccoli');
  await expect(dialog.locator('.food-result').first()).toContainText('Broccoli');
  await context.setOffline(false);
 });
});

test('a typed amount starts the portion picker: "2 eggs" as two eggs, "150 g chicken breast" in grams',async({page})=>{
 await openApp(page,{hash:'#calories'});
 await page.locator('#main').getByRole('button',{name:'Add calories'}).click();
 const d=page.locator('#modal'),search=d.getByLabel('Search foods'),pick=d.locator('.food-pick');
 await search.fill('2 eggs');
 // Before the fix: "No matches".
 await expect(d.locator('.food-result').first()).toContainText(/^Eggs?\b/);
 await d.locator('.food-result').first().click();
 await expect(pick.getByLabel('Amount',{exact:true})).toHaveValue('2');
 const unit=await pick.getByLabel('Unit',{exact:true}).evaluate(s=>s.selectedOptions[0].textContent);
 expect(unit).toMatch(/egg/i);
 await pick.getByRole('button',{name:'Back'}).click();
 await search.fill('150 g chicken breast');
 // Wait for the new query's results: under load the previous list can still be showing, and a click on it gets replaced.
 await d.locator('.food-result').filter({hasText:/^Chicken breast/}).filter({hasText:'per 100 g'}).first().click();
 await expect(pick.getByLabel('Amount',{exact:true})).toHaveValue('150');
 await expect(pick.getByLabel('Unit',{exact:true})).toHaveValue(await pick.getByLabel('Unit',{exact:true}).evaluate(s=>String([...s.options].findIndex(o=>o.textContent==='g'))));
 await expect(pick.locator('.food-total')).toContainText(/^150 g · /);
});

test('imperial units show portion and total weights in ounces',async({page})=>{
 await openApp(page,{journal:{profile:{units:'imperial'}},hash:'#calories'});
 await page.locator('#main').getByRole('button',{name:'Add calories'}).click();
 const d=page.locator('#modal'),pick=d.locator('.food-pick');
 await d.getByLabel('Search foods').fill('5 oz chicken breast');
 await d.locator('.food-result').filter({hasText:'per 100 g'}).first().click();
 await expect(pick.getByLabel('Amount',{exact:true})).toHaveValue('5');
 // Before the fix: "142 g · …" for 5 oz, and portions such as "1 breast · 130 g".
 await expect(pick.locator('.food-total')).toContainText(/^5 oz · /);
 await expect(pick.locator('.food-portions button').first()).toContainText(/ oz$/);
});

test.describe('barcode',()=>{
 test('clearing the amount eaten no longer shows the old total as filled in',async({page})=>{
  await page.route('https://world.openfoodfacts.org/**',route=>route.fulfill({json:{status:1,product:{product_name:'Rolled oats',quantity:'500 g',nutriments:{'energy-kcal_100g':372,proteins_100g:13.5,carbohydrates_100g:58.7,fat_100g:7}}}}));
  await openApp(page);
  const d=await quickLog(page,'Calories');
  await d.getByText('Look up a barcode').click();
  await d.getByLabel('Barcode number').fill('4006381333931');
  await d.getByRole('button',{name:'Look up'}).click();
  await expect(d.locator('.barcode-total')).toHaveText('372 kcal for 100 g, filled in below.');
  await d.getByLabel('Amount eaten (g)').fill('');
  await expect(d.locator('.barcode-total')).toHaveText('Enter an amount above 0, up to 20,000.');
  await d.getByLabel('Amount eaten (g)').fill('50');
  await expect(d.locator('.barcode-total')).toHaveText('186 kcal for 50 g, filled in below.');
 });
});
