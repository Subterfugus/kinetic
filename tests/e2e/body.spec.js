// Body: weigh-ins, the maintenance figure and progress photos.
import {test,openApp,go,expect,storedJournal,daysAgo} from './fixtures.js';

test('body page shows maintenance when sex is unset, like Calories does',async({page})=>{
 await openApp(page,{journal:{profile:{age:30,height:180,weight:80,sex:''}},hash:'#calories'});
 await go(page,'body');
 const body=await page.locator('#main').innerText();
 expect(body).not.toContain('Add your age, height and weight in Settings');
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

test('Today shows the latest weight and its date when the weigh-ins are older than 30 days',async({page})=>{
 await openApp(page,{journal:{weights:[{id:'w1',date:daysAgo(45),kg:80,note:''}]}});
 const card=page.locator('.metric').filter({hasText:'Latest weight'});
 await expect(card).toContainText('80');
 await expect(card).not.toContainText('No weigh-ins yet');
});

test('body weight in lb: the error quotes limits that are really accepted; photo upload says Caption',async({page})=>{
 await openApp(page,{journal:{profile:{units:'imperial'}},hash:'#body'});
 await page.locator('#main [data-action="add-weight"]').first().click();
 const d=page.locator('#modal');
 await d.getByLabel('Weight (lb)').fill('55');
 await d.locator('[type=submit]').click();
 await expect(d.locator('.error')).toContainText('between 55.2 and 881.8 lb');
 await d.getByLabel('Weight (lb)').fill('55.2');
 await d.locator('[type=submit]').click();
 await expect(d).toHaveJSProperty('open',false);
 await page.locator('#main [data-action="body-tab:photos"]').click();
 await page.locator('#main [data-action="add-photo"]').first().click();
 await expect(page.locator('#modal').getByLabel('Caption (optional)')).toBeVisible();
});

test('picking a day that has a weigh-in fills it in pounds to 2 decimals, and saving keeps the stored kilograms',async({page})=>{
 await openApp(page,{journal:{weights:[{id:'w1',date:daysAgo(2),kg:81.4,note:''}],profile:{units:'imperial'}},hash:'#body'});
 await page.locator('#main [data-action="add-weight"]').first().click();
 await page.locator('#modal [name="date"]').fill(daysAgo(2));
 const w=page.locator('#modal [name="weight"]');
 await expect(w).toHaveValue('179.46');
 await page.locator('#modal [type=submit]').click();
 await expect(page.locator('#modal')).toHaveJSProperty('open',false);
 expect((await storedJournal(page)).weights[0].kg).toBe(81.4);
});
