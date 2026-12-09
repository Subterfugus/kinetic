import {test,expect,openApp,storedJournal} from './fixtures.js';
const today=()=>new Date().toLocaleDateString('en-CA');
test('a food that already shares its name with another (from an older version) can still be edited',async({page})=>{
 await openApp(page,{journal:{foods:[{id:'f1',date:today(),name:'Oats',kcal:150,serving:''},{id:'f2',date:today(),name:'oats',kcal:300,serving:''}]},hash:'#calories'});
 await page.locator('[data-action="food-edit:f1"]').click();
 const d=page.locator('#modal');
 await d.locator('[name=kcal]').fill('160');
 await d.locator('[type=submit]').click();
 await expect(d.locator('.error')).toHaveText('');
 await expect.poll(async()=>(await storedJournal(page)).foods.find(f=>f.id==='f1').kcal).toBe(160);
});
