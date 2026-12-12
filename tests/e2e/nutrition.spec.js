// Nutrition (1.15): an entry with macros and a meal, saved to My foods, then logged again from the quick log and from the Calories page.
import {test,expect,openApp,ready,go,quickLog,storedJournal,today,sampleJournal,daysAgo} from './fixtures.js';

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

test('the suggested protein follows the goal, and applies at once when no target is set',async({page})=>{
 const j=sampleJournal();j.profile={...j.profile,goal:'fat-loss'};
 await openApp(page,{journal:j,hash:'#calories'});
 // 81.4 kg × 2.0 g/kg with a fat-loss goal.
 await expect(page.locator('#targets')).toContainText('163 g protein');
 await page.getByRole('button',{name:'Use suggested targets'}).click();
 await expect.poll(async()=>(await storedJournal(page)).profile.proteinTarget).toBe(163);
});

// Barcode lookup: the number goes to Open Food Facts (mocked here), the label's per-100 g values fill the form for the amount eaten.
test.describe('barcode',()=>{
 test.use({allowedConsoleErrors:[/status of 404/]});
test('a barcode lookup fills calories and macros for the amount eaten, and a bad label is flagged',async({page})=>{
 const asked=[];
 await page.route('https://world.openfoodfacts.org/**',route=>{asked.push(route.request().url());const code=route.request().url().match(/product\/(\d+)/)[1];
  if(code==='4006381333931')return route.fulfill({json:{status:1,product:{product_name:'Rolled oats',brands:'Mill Co',quantity:'500 g',serving_size:'40 g',serving_quantity:40,nutriments:{'energy-kcal_100g':372,proteins_100g:13.5,carbohydrates_100g:58.7,fat_100g:7,fiber_100g:10.1}}}});
  if(code==='036000291452')return route.fulfill({json:{status:1,product:{product_name:'Mystery bar',nutriments:{'energy-kcal_100g':100,proteins_100g:20,carbohydrates_100g:30,fat_100g:10}}}});
  return route.fulfill({status:404,json:{status:0}})});
 await openApp(page);
 const dialog=await quickLog(page,'Calories');
 await dialog.getByText('Look up a barcode').click();
 const code=dialog.getByLabel('Barcode number');
 await code.fill('4006381333932');
 await dialog.getByRole('button',{name:'Look up'}).click();
 await expect(dialog.locator('.barcode-error')).toContainText('not a valid barcode');
 expect(asked).toEqual([]);

 await code.fill('4006381333931');
 await code.press('Enter');
 await expect(dialog.locator('.barcode-result')).toContainText('Per 100 g: 372 kcal · 13.5 g protein · 58.7 g carbs · 7 g fat · 10.1 g fiber');
 await expect(dialog).toHaveJSProperty('open',true);
 await expect(dialog.getByLabel('Calories (kcal)')).toHaveValue('149');
 await expect(dialog.getByLabel('Protein (g) · optional')).toHaveValue('5.4');
 await dialog.getByLabel('Amount eaten (g)').fill('60');
 await expect(dialog.getByLabel('Calories (kcal)')).toHaveValue('223');
 await expect(dialog.getByLabel('Description · optional')).toHaveValue('Rolled oats (Mill Co) · 60 g');
 await dialog.getByRole('button',{name:'Save'}).click();
 await expect(dialog).toHaveJSProperty('open',false);
 const j=await storedJournal(page);
 expect(j.calories.map(c=>[c.description,c.kcal,c.protein,c.carbs,c.fat,c.fiber])).toEqual([['Rolled oats (Mill Co) · 60 g',223,8.1,35.2,4.2,6.1]]);

 const again=await quickLog(page,'Calories');
 await again.getByText('Look up a barcode').click();
 await again.getByLabel('Barcode number').fill('0 36000 29145-2');
 await again.getByRole('button',{name:'Look up'}).click();
 await expect(again.locator('.barcode-warning')).toContainText('add up to about 290 kcal');
 await again.getByLabel('Barcode number').fill('96385074');
 await again.getByRole('button',{name:'Look up'}).click();
 await expect(again.locator('.barcode-error')).toContainText('Not found on Open Food Facts');
});

test('a slow earlier lookup never replaces a newer one, and a bad amount in a closed panel opens it and is refused',async({page})=>{
 await page.route('https://world.openfoodfacts.org/**',async route=>{const code=route.request().url().match(/product\/(\d+)/)[1];
  if(code==='4006381333931'){await new Promise(r=>{setTimeout(r,1500)});return route.fulfill({json:{status:1,product:{product_name:'Slow A',nutriments:{'energy-kcal_100g':500,proteins_100g:10,carbohydrates_100g:60,fat_100g:24}}}})}
  return route.fulfill({json:{status:1,product:{product_name:'Fast B',nutriments:{'energy-kcal_100g':100,proteins_100g:10,carbohydrates_100g:10,fat_100g:2}}}})});
 await openApp(page);
 const dialog=await quickLog(page,'Calories');
 await dialog.getByText('Look up a barcode').click();
 const code=dialog.getByLabel('Barcode number');
 await code.fill('4006381333931');await dialog.getByRole('button',{name:'Look up'}).click();
 await code.fill('036000291452');await dialog.getByRole('button',{name:'Look up'}).click();
 await expect(dialog.locator('.barcode-result')).toContainText('Fast B');
 await page.waitForTimeout(1800);
 await expect(dialog.locator('.barcode-result')).toContainText('Fast B');
 await expect(dialog.getByLabel('Calories (kcal)')).toHaveValue('100');
 await dialog.getByLabel('Amount eaten (g)').fill('-1');
 await dialog.getByText('Look up a barcode').click();
 await dialog.getByRole('button',{name:'Save'}).click();
 await expect(dialog.locator('.error')).toHaveText('Amount eaten: enter a number above 0, up to 20,000.');
 await expect(dialog.getByLabel('Amount eaten (g)')).toBeFocused();
 await dialog.getByLabel('Amount eaten (g)').fill('50');
 await dialog.getByRole('button',{name:'Save'}).click();
 await expect(dialog).toHaveJSProperty('open',false);
 expect((await storedJournal(page)).calories.map(c=>[c.description,c.kcal])).toEqual([['Fast B · 50 g',50]]);
});
});

test.describe('failed save',()=>{
 test.use({allowedConsoleErrors:[/disk full|QuotaExceeded/]});
test('a calorie entry retried after a failed save is really saved',async({page})=>{
 await openApp(page,{hash:'#calories'});
 // The next IndexedDB write fails once, as a full disk would. save() then swaps in the last good journal.
 await page.evaluate(()=>{const put=IDBObjectStore.prototype.put;let fail=1;IDBObjectStore.prototype.put=function(...a){if(fail-->0)throw new DOMException('disk full','QuotaExceededError');return put.apply(this,a)}});
 await page.getByRole('button',{name:'Add calories'}).first().click();
 const d=page.locator('#modal');
 await d.locator('[name=kcal]').fill('500');await d.locator('[name=description]').fill('Lunch');
 await d.locator('[type=submit]').click();
 await expect(d.locator('.error')).toContainText('could not be saved');
 await d.locator('[type=submit]').click();
 await expect(d).not.toBeVisible();
 await expect.poll(async()=>(await storedJournal(page)).calories.map(c=>c.description)).toEqual(['Lunch']);
 await expect(page.locator('#main')).toContainText('Lunch');
});
});

test('the day shows protein by meal',async({page})=>{
 const journal={...sampleJournal(),weights:[{id:'w-1',date:daysAgo(1),kg:80,note:''}],calories:[
  {id:'c1',date:today(),kcal:400,protein:20,meal:'breakfast',description:'Oats'},
  {id:'c2',date:today(),kcal:700,protein:45,meal:'lunch',description:'Bowl'},
  {id:'c3',date:today(),kcal:300,protein:10,description:'Bar'}]};
 await openApp(page,{journal,hash:'#calories'});
 const note=page.locator('.meal-protein');
 await expect(note).toHaveText('Protein by meal: Breakfast 20 g · Lunch 45 g');
});

test('adding an entry for another date keeps the selected day complete',async({page})=>{
 await openApp(page,{journal:{calories:[{id:'c1',date:today(),kcal:500,description:'Lunch'}],calorieDays:[today()]},hash:'#calories'});
 await page.locator('#main').getByRole('button',{name:'Add calories'}).click();
 const d=page.locator('#modal');
 await d.getByLabel('Date').fill(daysAgo(3));
 await d.getByLabel('Calories (kcal)').fill('300');
 await d.getByRole('button',{name:'Save'}).click();
 await expect(d).toHaveJSProperty('open',false);
 expect((await storedJournal(page)).calorieDays).toEqual([today()]);
});

test('a double tap on Mark day complete leaves the day complete, and focus stays on the button',async({page})=>{
 await openApp(page,{journal:{calories:[{id:'c1',date:today(),kcal:500,description:'Lunch'}]},hash:'#calories'});
 await page.getByRole('button',{name:'Mark day complete'}).dblclick();
 await expect(page.getByRole('button',{name:'Day marked complete · reopen'})).toBeVisible();
 await page.waitForTimeout(300);
 expect((await storedJournal(page)).calorieDays).toEqual([today()]);
 await page.getByRole('button',{name:'Day marked complete · reopen'}).focus();
 await page.keyboard.press('Enter');
 await expect(page.getByRole('button',{name:'Mark day complete'})).toBeFocused();
 expect((await storedJournal(page)).calorieDays).toEqual([]);
});

test('Use suggested targets stores what it shows and then goes away',async({page})=>{
 await openApp(page,{journal:{profile:{goal:'fat-loss',weight:115,height:null,calorieTarget:1200,calorieMode:'manual',calorieModeChecked:true}},hash:'#calories'});
 const b=page.getByRole('button',{name:'Use suggested targets'});
 await b.click();
 await expect(b).toHaveCount(0);
 expect((await storedJournal(page)).profile.carbTarget).toBe(10);
 await expect(page.getByLabel('Carbs (g)',{exact:true})).toHaveValue('10');
});
