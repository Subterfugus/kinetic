// The Targets card on Calories, and Today and Calories without a target.
import {test,expect,openApp,storedJournal,today} from './fixtures.js';

const BODY={age:30,height:180,sex:'male',weight:80};
const profile=async page=>(await storedJournal(page)).profile;

test('without a target Today and Calories show none, and Set a target leads to the box',async({page})=>{
 await openApp(page,{journal:{calories:[{id:'c1',date:today(),kcal:640,description:'Bowl'}]}});
 const tile=page.locator('.metric').filter({hasText:'Calories today'});
 await expect(tile).toContainText('No target');await expect(tile).not.toContainText('remaining');
 await tile.getByRole('link').click();await page.locator('#main').getByRole('button',{name:'Set a target'}).click();
 await expect(page).toHaveURL(/#calories$/);
 const box=page.getByLabel('Calories (kcal)');
 await expect(box).toBeFocused();await expect(box).toHaveValue('');
 await expect(page.locator('#calorie-day')).not.toContainText('Left of');
 await box.fill('2100');
 await page.getByRole('button',{name:'Save targets'}).click();
 await expect(page.locator('#calorie-day')).toContainText('Left of 2,100');
 await expect(page.locator('#calorie-day')).toContainText('1,460 kcal');
 expect(await profile(page)).toMatchObject({calorieTarget:2100,calorieMode:'manual'});
});

test('one save keeps a calculated target automatic, and emptying a typed one goes back to it',async({page})=>{
 await openApp(page,{journal:{profile:BODY},hash:'#calories'});
 const box=page.getByLabel('Calories (kcal)'),save=page.getByRole('button',{name:'Save targets'});
 const auto=await box.inputValue();expect(Number(auto)).toBeGreaterThan(1500);
 await page.getByLabel('Protein (g)').fill('140');await page.getByLabel('Fiber (g)').fill('30');await save.click();
 await expect.poll(async()=>{const p=await profile(page);return [p.calorieMode,p.proteinTarget,p.fiberTarget]}).toEqual(['auto',140,30]);
 await box.fill('1900');await save.click();
 await expect(page.locator('#targets')).toContainText('Your own number.');
 await box.fill('');await save.click();
 await expect(box).toHaveValue(auto);
 expect((await profile(page)).calorieMode).toBe('auto');
});

test('suggested targets show what they replace before changing a typed one',async({page})=>{
 await openApp(page,{journal:{profile:{...BODY,proteinTarget:150}},hash:'#calories'});
 await page.getByRole('button',{name:'Use suggested targets'}).click();
 const dialog=page.locator('#modal');
 await expect(dialog).toContainText('Protein: 150 g → 128 g');
 await dialog.getByRole('button',{name:'Cancel'}).click();
 expect((await profile(page)).proteinTarget).toBe(150);
 await page.getByRole('button',{name:'Use suggested targets'}).click();
 await dialog.getByRole('button',{name:'Change',exact:true}).click();
 await expect(page.getByLabel('Protein (g)')).toHaveValue('128');
 expect((await profile(page)).proteinTarget).toBe(128);
});
