// Edit saved meal: add a food from the search or by hand, change an amount or the figures, and remove one.
import {test,expect,openApp,storedJournal,daysAgo} from './fixtures.js';

const journal=()=>({savedMeals:[{id:'m1',date:daysAgo(5),name:'Usual breakfast',meal:'breakfast',items:[{description:'Eggs × 2',kcal:156,protein:12},{description:'Toast',kcal:90},{description:'Coffee',kcal:40}]}]});

test('foods can be added, resized, edited and removed, and the meal keeps its name',async({page})=>{
 await openApp(page,{journal:journal(),hash:'#calories'});
 const row=page.locator('.saved-meal-row');
 await row.getByRole('button',{name:'Edit Usual breakfast'}).click();
 const d=page.locator('#modal');
 await d.getByLabel('Amount of Eggs × 2').fill('1.5');
 await expect(d.locator('.meal-item').first()).toContainText('Eggs × 3');
 await d.getByRole('button',{name:'Edit Toast'}).click();
 await d.getByLabel('Food',{exact:true}).fill('Rye toast');
 await d.locator('[name=item-kcal]').fill('110');
 await d.getByRole('button',{name:'Done'}).click();
 await d.getByRole('button',{name:'Remove Coffee'}).click();
 await d.getByLabel('Add a food',{exact:true}).fill('banana');
 await d.locator('.food-result').filter({hasText:'Banana, raw'}).first().click();
 await d.getByRole('button',{name:'Add to meal'}).click();
 await d.getByText('Add a food by hand').click();
 await d.locator('[name=ri-name]').fill('Juice');await d.locator('[name=ri-kcal]').fill('80');
 await d.getByRole('button',{name:'Add food',exact:true}).click();
 await expect(d.locator('.meal-item')).toHaveCount(4);
 await d.getByRole('button',{name:'Save',exact:true}).click();
 await expect(d).toHaveJSProperty('open',false);
 const [m,...more]=(await storedJournal(page)).savedMeals;expect(more).toEqual([]);
 expect([m.id,m.name,m.meal]).toEqual(['m1','Usual breakfast','breakfast']);
 expect(m.items.map(i=>i.description)).toEqual(['Eggs × 3','Rye toast',expect.stringContaining('Banana, raw'),'Juice']);
 expect(m.items.map(i=>i.kcal)).toEqual([234,110,expect.any(Number),80]);
 await expect(row).toContainText('4 items');
});

test('a bad amount is refused and nothing changes',async({page})=>{
 await openApp(page,{journal:journal(),hash:'#calories'});
 await page.getByRole('button',{name:'Edit Usual breakfast'}).click();
 const d=page.locator('#modal');
 await d.getByLabel('Amount of Toast').fill('0');
 await d.getByRole('button',{name:'Save',exact:true}).click();
 await expect(d.locator('.error')).toHaveText('Toast: enter an amount from 0.1 to 20.');
 expect((await storedJournal(page)).savedMeals[0].items).toHaveLength(3);
});
