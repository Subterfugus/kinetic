// Fixes from the nutrition and body bug hunt (after 1.15.11). Each test fails on the code before its fix.
import {test,expect,openApp,storedJournal,quickLog,today,daysAgo} from './fixtures.js';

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
  await expect(d.locator('.barcode-total')).toHaveText('Enter the amount eaten to fill in the entry.');
  await d.getByLabel('Amount eaten (g)').fill('50');
  await expect(d.locator('.barcode-total')).toHaveText('186 kcal for 50 g, filled in below.');
 });
});

test('one activity in the last 7 days is not called "activities"',async({page})=>{
 await openApp(page,{journal:{cardio:[{id:'r1',date:today(),type:'Running',duration:25,distance:5,intensity:'vigorous',hr:null,met:null,note:''}]},hash:'#cardio'});
 await expect(page.locator('.metric').filter({hasText:'Activity · last 7 days'})).toContainText('1 recorded activity');
});

test('the protein shortcut names the reference weight when it uses one',async({page})=>{
 // 110 kg at 170 cm is a BMI of 38, so protein is worked out from 72 kg (BMI 25): 1.6 × 72.25 = 116 g.
 await openApp(page,{journal:{profile:{height:170,weight:110}},hash:'#calories'});
 await expect(page.getByRole('button',{name:'Use 116 g as protein target'})).toBeVisible();
 await expect(page.locator('.note-box').filter({hasText:'For you that is about 116 g'})).toContainText('worked out from 72 kg, your height at a BMI of 25');
});

// A 1 × 1 PNG.
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==','base64');
test('an upload made while the Side filter is on is a side photo, so it shows in that view',async({page})=>{
 await openApp(page,{hash:'#body'});
 await page.locator('[data-action="body-tab:photos"]').click();
 await page.locator('[data-action="photo-pose:side"]').click();
 await page.getByRole('button',{name:'Upload'}).click();
 const d=page.locator('#modal');
 await expect(d.getByLabel('View')).toHaveValue('side');
 await d.getByLabel('Photo').setInputFiles({name:'p.png',mimeType:'image/png',buffer:png});
 await d.getByRole('button',{name:'Save'}).click();
 await expect(d).toHaveJSProperty('open',false);
 await expect(page.locator('.photo-grid figure')).toHaveCount(1);
 expect((await storedJournal(page)).photos.map(p=>p.pose)).toEqual(['side']);
});

test('Today does not say "No weigh-ins yet" when the weigh-ins are just older than 30 days',async({page})=>{
 await openApp(page,{journal:{weights:[{id:'w1',date:daysAgo(45),kg:80,note:''}]}});
 const card=page.locator('.card').filter({has:page.getByRole('heading',{name:'Weight trend'})});
 await expect(card).toContainText('No weigh-ins in the last 30 days');
 await expect(card).not.toContainText('No weigh-ins yet');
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
