// Every way to log food uses the day open on Calories, otherwise today, and keeps a meal that was already chosen.
import {test,expect,openApp,go,quickLog,storedJournal,today,daysAgo} from './fixtures.js';

const KEY='sk-ant-api03-'+'d'.repeat(40);
const journal=()=>({foods:[{id:'f1',date:daysAgo(5),name:'Yogurt',kcal:130}],savedMeals:[{id:'m1',date:daysAgo(5),name:'Usual lunch',meal:'lunch',items:[{description:'Wrap',kcal:420}]}],
 calories:[{id:'a',date:daysAgo(2),kcal:300,description:'Oats',meal:'breakfast'},{id:'b',date:daysAgo(2),kcal:350,description:'Oats',meal:'snack'}]});
async function withCoach(page){await page.evaluate(async key=>{const ai=await import('/ai.js');await ai.saveSettings({provider:'anthropic',apiKey:key,model:'claude-opus-5-5',effort:'high'},null)},KEY);await page.reload();await expect(page.locator('#main h1').first()).toBeVisible()}
async function openDay(page,day){await go(page,'calories');await page.getByLabel('Date to inspect').fill(day);await expect(page.getByLabel('Date to inspect')).toHaveValue(day)}
const modal=page=>page.locator('#modal');
const close=async page=>{await modal(page).getByRole('button',{name:/Close|Cancel/}).first().click();await expect(modal(page)).toHaveJSProperty('open',false)};

test('with a past day open, every entry path starts on that day; from other pages it is today',async({page})=>{
 const day=daysAgo(1);
 await openApp(page,{journal:journal()});await withCoach(page);await openDay(page,day);
 await page.locator('#main').getByRole('button',{name:'Add calories'}).click();
 await expect(modal(page).locator('[name=date]')).toHaveValue(day);await close(page);
 await quickLog(page,'Calories');
 await expect(modal(page).locator('[name=date]')).toHaveValue(day);await close(page);
 await quickLog(page,'Estimate a meal');
 await expect(modal(page).locator('[name=mealDate]')).toHaveValue(day);await close(page);
 await page.getByRole('button',{name:'Quick log'}).click();
 await modal(page).locator('[data-action="quick-log:food:f1"]').click();
 await expect.poll(async()=>(await storedJournal(page)).calories.at(-1)).toMatchObject({description:'Yogurt',date:day});

 await go(page,'overview');
 await quickLog(page,'Calories');
 await expect(modal(page).locator('[name=date]')).toHaveValue(today());await close(page);
 await quickLog(page,'Estimate a meal');
 await expect(modal(page).locator('[name=mealDate]')).toHaveValue(today());
});

test('a chosen meal is kept on the way to Calories and Estimate',async({page})=>{
 await openApp(page,{journal:journal()});await withCoach(page);await openDay(page,today());
 for(const meal of ['Breakfast','Dinner']){
  await page.locator('#main').getByRole('button',{name:'Add calories'}).click();
  await modal(page).getByLabel('Meal · optional').selectOption({label:meal});
  await modal(page).getByRole('button',{name:'Estimate a meal'}).click();
  await expect(modal(page).locator('[name=meal]')).toHaveValue(meal.toLowerCase());await close(page);
  await page.getByRole('button',{name:'Quick log'}).click();
  await modal(page).getByRole('button',{name:meal,exact:true}).click();
  await modal(page).getByRole('button',{name:/^Calories/}).click();
  await expect(modal(page).getByRole('heading',{name:'Add calories'})).toBeVisible();
  await expect(modal(page).getByLabel('Meal · optional')).toHaveValue(meal.toLowerCase());await close(page)}
});

test('Log again and Recent fill the newest entry with its meal, and leave a chosen meal alone',async({page})=>{
 await openApp(page,{journal:journal(),hash:'#calories'});
 const open=()=>page.locator('#main').getByRole('button',{name:'Add calories'}).click(),meal=modal(page).getByLabel('Meal · optional'),kcal=modal(page).getByLabel('Calories (kcal)');
 const recent=async()=>{await modal(page).getByLabel('Search foods').fill('oats');await modal(page).locator('.food-result').filter({hasText:'350 kcal'}).first().click()};
 await open();await modal(page).locator('[data-fill]').first().click();
 await expect(kcal).toHaveValue('350');await expect(meal).toHaveValue('snack');await close(page);
 await open();await recent();
 await expect(kcal).toHaveValue('350');await expect(meal).toHaveValue('snack');await close(page);
 for(const pick of [()=>modal(page).locator('[data-fill]').first().click(),recent]){await open();await meal.selectOption('lunch');await pick();await expect(kcal).toHaveValue('350');await expect(meal).toHaveValue('lunch');await close(page)}
});
