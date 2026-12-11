// Extended nutrients (opt-in): off by default, switched on in Settings; optional fields in the calorie dialog; the database fills
// them from a second file fetched only while tracking is on; the collapsible Nutrients card shows coverage, labelled references,
// complete-day averages and the person's own limits; values survive edits with tracking off and reach the CSV.
import fs from 'node:fs';
import {test,expect,openApp,go,storedJournal,today,daysAgo} from './fixtures.js';

const foods=JSON.parse(fs.readFileSync(new URL('../../dist/assets/foods.json',import.meta.url),'utf8')),extra=JSON.parse(fs.readFileSync(new URL('../../dist/assets/foods-nutrients.json',import.meta.url),'utf8'));
const per100=(name,k)=>extra.rows[foods.foods.findIndex(f=>f[0]===name)][extra.fields.indexOf(k)];

async function addCalories(page){
 await page.locator('#main .page-head').getByRole('button',{name:'Add calories'}).click();
 const dialog=page.locator('#modal');await expect(dialog.getByLabel('Calories (kcal)')).toBeVisible();return dialog}
const card=page=>page.locator('#nutrients');

test('off by default; switched on in Settings it adds folded fields and a collapsible card with coverage',async({page})=>{
 await openApp(page,{hash:'#calories'});
 await expect(card(page)).toHaveCount(0);
 let dialog=await addCalories(page);
 await expect(dialog.getByText('More nutrients · optional')).toHaveCount(0);
 await dialog.getByRole('button',{name:'Cancel'}).click();

 await go(page,'settings');
 const box=page.locator('#set-nutrients').getByLabel('Track more nutrients');
 await expect(box).not.toBeChecked();
 await box.check();
 await expect(page.locator('#toast')).toHaveText('Nutrient tracking on');

 await go(page,'calories');
 await expect(card(page).locator('summary').first()).toContainText('Nothing logged today');
 dialog=await addCalories(page);
 await dialog.getByLabel('Calories (kcal)').fill('500');
 await dialog.getByLabel('Description · optional').fill('Ramen');
 await dialog.getByText('More nutrients · optional').click();
 await dialog.getByLabel('Sodium (mg)').fill('1900');
 await dialog.getByLabel('Saturated fat (g)').fill('6');
 await dialog.getByLabel('Calcium (mg)').fill('120');
 await dialog.getByRole('button',{name:'Save'}).click();
 await expect(page.locator('#toast')).toHaveText('Calories saved for today');
 dialog=await addCalories(page);
 await dialog.getByLabel('Calories (kcal)').fill('300');
 await dialog.getByLabel('Description · optional').fill('Toast');
 await dialog.getByRole('button',{name:'Save'}).click();
 await expect(page.locator('#toast')).toHaveText('Calories saved for today');

 // Folded until opened; then the day's totals say what they cover. A partial total under the limit is not called "under".
 await expect(card(page).locator('.nutrient-meters')).toBeHidden();
 await card(page).locator('summary').first().click();
 const sodium=card(page).locator('[data-nutrient=sodium]');
 await expect(sodium).toContainText('1,900 mg');
 await expect(sodium).toContainText('limit 2,000 mg');
 await expect(sodium).toContainText('Recorded for 1 of 2 entries, so the total may be higher.');
 await expect(sodium).not.toContainText('Under the limit');
 await expect(sodium.locator('.progress>span')).toHaveAttribute('style','width:95%');
 // Nutrients no entry recorded get no meter, just one line.
 await expect(card(page).locator('[data-nutrient=potassium]')).toHaveCount(0);
 await expect(card(page).locator('.nutrient-none').first()).toHaveText('Not recorded on any entry: Total sugars, added sugars, potassium, iron, vitamin D, vitamin C, vitamin B12.');

 // One more entry pushes sodium over the limit; that holds even for a partial total. The card stays open across the save.
 dialog=await addCalories(page);
 await dialog.getByLabel('Calories (kcal)').fill('200');
 await dialog.getByText('More nutrients · optional').click();
 await dialog.getByLabel('Sodium (mg)').fill('300');
 await dialog.getByRole('button',{name:'Save'}).click();
 await expect(sodium).toContainText('2,200 mg');
 await expect(sodium).toContainText('Over the limit');
 await expect(sodium.locator('.progress.over')).toHaveCount(1);
 const j=await storedJournal(page);
 expect(j.profile.trackNutrients).toBe(true);
 expect(j.calories.map(c=>[c.description,c.sodium??null,c.satFat??null,c.calcium??null])).toEqual([['Ramen',1900,6,120],['Toast',null,null,null],['',300,null,null]]);
});

test('database foods fill the nutrient fields from a second file that loads only while tracking is on',async({page})=>{
 const asked=[];page.on('request',r=>{if(r.url().includes('/assets/foods-nutrients.json'))asked.push(r.url())});
 await openApp(page,{hash:'#calories'});
 let dialog=await addCalories(page);
 await dialog.getByLabel('Search foods').fill('banana raw');
 await expect(dialog.locator('.food-result').filter({hasText:'Banana, raw'}).first()).toBeVisible();
 expect(asked).toEqual([]);
 await dialog.getByRole('button',{name:'Cancel'}).click();

 await openApp(page,{journal:{profile:{trackNutrients:true}},hash:'#calories'});
 dialog=await addCalories(page);
 await dialog.getByLabel('Search foods').fill('banana raw');
 await dialog.locator('.food-result').filter({hasText:'Banana, raw'}).first().click();
 expect(asked.length).toBe(1);
 const pick=dialog.locator('.food-pick');
 await pick.getByLabel('Unit',{exact:true}).selectOption({label:'g'});
 await pick.getByLabel('Amount',{exact:true}).fill('200');
 await pick.getByRole('button',{name:'Use these values'}).click();
 const k=Math.round(per100('Banana, raw','potassium')*2),c=Math.round(per100('Banana, raw','vitC')*2*10)/10;
 await expect(dialog.getByLabel('Potassium (mg)')).toHaveValue(String(k));
 await expect(dialog.getByLabel('Vitamin C (mg)')).toHaveValue(String(c));
 await expect(dialog.locator('.nutrient-row')).toHaveAttribute('open','');
 await dialog.getByRole('button',{name:'Save'}).click();
 await expect(page.locator('#toast')).toHaveText('Calories saved for today');
 const j=await storedJournal(page);
 expect(j.calories[0]).toEqual(expect.objectContaining({description:'Banana, raw · 200 g',potassium:k,vitC:c}));
});

test('averages use complete days only; references follow the profile; own limits replace them',async({page})=>{
 const y=daysAgo(1),two=daysAgo(2);
 await openApp(page,{journal:{profile:{trackNutrients:true,sex:'female',age:30,calorieTarget:2000,calorieMode:'manual'},calorieDays:[y,two],calories:[
  {id:'a',date:y,kcal:600,description:'Soup',sodium:1500,iron:4},{id:'b',date:y,kcal:400,description:'Bread',sodium:800,iron:2},
  {id:'c',date:two,kcal:900,description:'Pizza',sodium:1800},{id:'d',date:two,kcal:200,description:'Apple'}]},hash:'#calories'});
 await card(page).locator('summary').first().click();
 // Two days marked complete; only yesterday has sodium on every entry.
 await expect(card(page)).toContainText('2 days marked complete');
 const avg=card(page).locator('.row').filter({hasText:'Sodium'});
 await expect(avg).toContainText('2,300 mg');await expect(avg).toContainText('1 day');
 // Nothing logged today: no meters, and no "not recorded" line either.
 await expect(card(page).locator('.nutrient-meter')).toHaveCount(0);
 await expect(card(page).locator('.nutrient-none').last()).toHaveText('No complete day yet for: Total sugars, added sugars, saturated fat, potassium, calcium, vitamin D, vitamin C, vitamin B12.');

 await page.getByLabel('Date to inspect').fill(y);
 await page.getByLabel('Date to inspect').dispatchEvent('change');
 const sodium=card(page).locator('[data-nutrient=sodium]');
 await expect(sodium).toContainText('2,300 mg');await expect(sodium).toContainText('Over the limit');
 await expect(card(page).locator('[data-nutrient=iron]')).toContainText('RDA 18 mg');
 await expect(card(page).locator('[data-nutrient=iron]')).toContainText('Below the reference for the day');

 await card(page).getByText('Your own limits and targets').click();
 await card(page).getByLabel('Sodium limit (mg)').fill('2500');
 await card(page).getByRole('button',{name:'Save limits and targets'}).click();
 await expect(page.locator('#toast')).toHaveText('Nutrient limits and targets saved');
 await expect(sodium).toContainText('limit 2,500 mg');
 await expect(sodium).toContainText('Under the limit for the day');
 expect((await storedJournal(page)).profile.nutrientTargets).toEqual({sodium:2500});
});

test('editing an entry with tracking off keeps its nutrients, and the calorie CSV has their columns',async({page})=>{
 await openApp(page,{journal:{calories:[{id:'soup',date:today(),kcal:500,description:'Soup',sodium:1200,potassium:400}]},hash:'#calories'});
 await page.locator('#main .row').filter({hasText:'Soup'}).getByRole('button',{name:'Edit'}).click();
 const dialog=page.locator('#modal');
 await expect(dialog.getByText('More nutrients · optional')).toHaveCount(0);
 await dialog.getByLabel('Calories (kcal)').fill('520');
 await dialog.getByRole('button',{name:'Save'}).click();
 await expect(page.locator('#toast')).toHaveText('Calories saved for today');
 expect((await storedJournal(page)).calories[0]).toEqual(expect.objectContaining({kcal:520,sodium:1200,potassium:400}));

 await go(page,'settings');
 const downloading=page.waitForEvent('download');
 await page.locator('#set-backup').getByRole('button',{name:'Calories',exact:true}).click();
 const text=fs.readFileSync(await(await downloading).path(),'utf8').replace(/^\uFEFF/,''),[head,row]=text.split('\r\n');
 expect(head.replaceAll('"','')).toBe('date,description,kcal,protein_g,carbs_g,fat_g,fiber_g,meal,day_complete,sodium_mg,sugars_g,added_sugars_g,sat_fat_g,potassium_mg,calcium_mg,iron_mg,vitamin_d_ug,vitamin_c_mg,vitamin_b12_ug');
 expect(row).toContain('"1200","","","","400"');
});
