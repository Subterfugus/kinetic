// Boot and routing: the app starts cleanly and every page in the main navigation renders.
import {test,expect,openApp,ready,go,sampleJournal} from './fixtures.js';

// Every route in app.js `nav`, with its page title (document.title is "Kinetic · <label>").
const ROUTES=[['overview','Today'],['training','Training'],['anatomy','Muscle atlas'],['plan','Plan'],['body','Body'],['calories','Calories'],['cardio','Cardio'],['progress','Progress'],['insights','Insights'],['goals','Goals'],['exercises','Exercises'],['evidence','Sources'],['settings','Settings']];

test('fresh journal boots without errors and shows first-run setup',async({page})=>{
 await page.goto('/');
 await expect(page.locator('#modal')).toHaveJSProperty('open',true);
 await expect(page.getByRole('heading',{name:'Set up Kinetic'})).toBeVisible();
 await expect(page).toHaveTitle('Kinetic · Today');
 await expect(page.locator('#main h1')).toHaveText('Today');
});

test('every main route renders on an empty journal',async({page})=>{
 await openApp(page);
 for(const [route,label] of ROUTES){
  await go(page,route);
  await expect(page,'title for #'+route).toHaveTitle('Kinetic · '+label);
  await expect(page.locator('#main h1').first(),'heading for #'+route).toBeVisible();
  await expect(page.locator('.nav a[aria-current="page"]')).toHaveAttribute('href','#'+route);
 }
});

test('every main route renders with records in the journal',async({page})=>{
 await openApp(page,{journal:sampleJournal()});
 for(const [route,label] of ROUTES){
  await go(page,route);
  await expect(page,'title for #'+route).toHaveTitle('Kinetic · '+label);
  await expect(page.locator('#main h1').first()).toBeVisible();
 }
 // The seeded records reach the pages that summarise them.
 await go(page,'training');
 await expect(page.getByText('Seeded push day')).toBeVisible();
 await go(page,'calories');
 await expect(page.getByText('Chicken rice bowl')).toBeVisible();
});

test('unknown routes fall back to Today',async({page})=>{
 await openApp(page,{hash:'#does-not-exist'});
 await expect(page).toHaveTitle('Kinetic · Today');
 await expect(page.locator('#main h1')).toHaveText('Today');
});

test('navigation links move between pages',async({page,isMobile})=>{
 await openApp(page);
 if(isMobile){
  // Phone: the bottom tab bar, then the More menu for the rest.
  await page.getByRole('navigation',{name:'Quick navigation'}).getByRole('link',{name:'Calories'}).click();
  await expect(page).toHaveTitle('Kinetic · Calories');
  await page.getByRole('button',{name:'More'}).click();
  await expect(page.locator('.menu-toggle')).toHaveAttribute('aria-expanded','true');
  await page.getByRole('navigation',{name:'Main navigation'}).getByRole('link',{name:'Settings'}).click();
 }else{
  await page.getByRole('navigation',{name:'Main navigation'}).getByRole('link',{name:'Calories'}).click();
  await expect(page).toHaveTitle('Kinetic · Calories');
  await page.getByRole('navigation',{name:'Main navigation'}).getByRole('link',{name:'Settings'}).click();
 }
 await expect(page).toHaveTitle('Kinetic · Settings');
 await ready(page);
});
