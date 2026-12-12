// Shared fixtures for the Kinetic end-to-end suite.
// Every test imported from here fails if the page throws an uncaught error or logs console.error,
// and never reaches the internet: the daily GitHub update check is answered locally.
import {test as base,expect} from '@playwright/test';

export const PREFS_KEY='kinetic-device-prefs';
// Device preferences for a returning user: no first-run dialogs, no update check, no automatic focus mode, and the one-time
// switch of light journals to the dark look already done.
export const QUIET_PREFS={tourSeen:true,updateCheck:false,focusAuto:false,navyLook:true};

export const test=base.extend({
 // Opt-out list for console errors a test provokes on purpose: test.use({allowedConsoleErrors:[/regex/]}).
 allowedConsoleErrors:[[],{option:true}],
 // Answers any request that leaves the local server so runs are hermetic and offline-safe.
 context:async({context},use)=>{
  await context.route(url=>url.hostname!=='127.0.0.1',route=>{
   const u=new URL(route.request().url());
   if(u.hostname==='api.github.com')return route.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify({tag_name:'v0.0.1',name:'',body:'',html_url:'https://github.com/',assets:[]})});
   return route.fulfill({status:204,headers:{'access-control-allow-origin':'*'}});
  });
  await use(context);
 },
 // Collects page errors and console errors for every test automatically; asserted after the test body.
 pageErrors:[async({page,allowedConsoleErrors},use,testInfo)=>{
  const errors=[];
  page.on('pageerror',error=>errors.push('pageerror: '+error.message));
  page.on('console',msg=>{if(msg.type()==='error'&&!allowedConsoleErrors.some(re=>re.test(msg.text())))errors.push('console.error: '+msg.text())});
  await use(errors);
  if(testInfo.status==='passed')expect(errors,'page errors or console errors during the test').toEqual([]);
 },{auto:true}]
});
export {expect};

// The app is ready when the shell is rendered and a page heading is showing.
export async function ready(page){
 /* Up to 10 s: a busy machine can take more than the default 5 s to open a large journal. */await expect(page.locator('#main h1').first()).toBeVisible({timeout:10000});
 await expect(page.locator('#app main.locked')).toHaveCount(0);
}

// Opens the app as a returning user (no setup or tour) with an optional seeded journal.
// The journal is written with the app's own store.js (same database, store and key), starting from its initialState().
export async function openApp(page,{journal=null,prefs={},hash=''}={}){
 // favicon.svg is same-origin and runs no app code, so nothing races the seed.
 await page.goto('/favicon.svg');
 await page.evaluate(async ({journal,prefs,key})=>{
  localStorage.setItem(key,JSON.stringify(prefs));
  if(journal){const store=await import('/store.js');const base=store.initialState();await store.saveState({...base,...journal,profile:{...base.profile,...(journal.profile||{})}})}
 },{journal,prefs:{...QUIET_PREFS,...prefs},key:PREFS_KEY});
 await page.goto('/'+hash);
 await ready(page);
 if(hash==='#settings')await unfoldSettings(page);
}

// Settings is a list of closed fold-outs. Tests about what is inside them start with all of them open.
export async function unfoldSettings(page){
 await expect(page.locator('.settings-group').first()).toBeVisible();
 await page.locator('.settings-group').evaluateAll(groups=>groups.forEach(d=>{d.open=true}));
}

// Stops the page's clock (after page.clock.install) so a countdown reads the same however slow the machine is; page.clock.runFor moves it on.
export async function stopClock(page){await page.clock.pauseAt(await page.evaluate(()=>Date.now())+60_000)}

// Reads the stored journal straight from IndexedDB, as the app wrote it.
export function storedJournal(page){
 return page.evaluate(async()=>{const store=await import('/store.js');return store.getRecord('state','journal')});
}

export const today=()=>new Date().toLocaleDateString('en-CA');
export const daysAgo=n=>{const d=new Date();d.setDate(d.getDate()-n);return d.toLocaleDateString('en-CA')};

// A small journal with one of each common record, valid under dist/validation.js.
export function sampleJournal(){
 const set=(load,reps)=>({id:'set-'+load+'-'+reps,reps,load,duration:0,distance:0,resistance:'',rpe:null,rir:2,warmup:false,done:true});
 return {
  profile:{name:'Sam'},
  calories:[{id:'cal-1',date:today(),kcal:640,protein:42,description:'Chicken rice bowl'}],
  weights:[{id:'w-1',date:daysAgo(1),kg:81.4,note:''}],
  sessions:[{id:'s-1',name:'Seeded push day',date:daysAgo(2),startedAt:Date.now()-2*86400000,notes:'',restSeconds:120,durationMinutes:45,exercises:[{id:'i-1',exerciseId:'bench-press',sets:[set(60,8),set(60,8)],targetReps:8,targetDuration:null,superset:'',notes:''}]}]
 };
}

// Opens the Quick log (+) dialog and picks one entry.
export async function quickLog(page,label){
 await page.getByRole('button',{name:'Quick log'}).click();
 const dialog=page.locator('#modal');
 await expect(dialog.getByRole('heading',{name:'Quick log'})).toBeVisible();
 await dialog.getByRole('button',{name:new RegExp('^'+label)}).click();
 return dialog;
}

// Navigates via the hash router (works on both layouts, unlike the phone-only tab bar).
export async function go(page,route){
 await page.evaluate(r=>{location.hash=r},route);
 await expect(page.locator('#main')).toBeVisible();
 if(route==='settings')await unfoldSettings(page);
}
