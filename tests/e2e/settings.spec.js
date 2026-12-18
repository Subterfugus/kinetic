// Settings: six fold-out sections whose fields save as they change.
import {test,openApp,expect,storedJournal,go,today,sampleJournal} from './fixtures.js';

// The next journal write stays open for 1.5 s, then aborts, so a second save queues behind it.
const slowFail=page=>page.evaluate(()=>{const put=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(...a){IDBObjectStore.prototype.put=put;const r=put.apply(this,a),t=this.transaction,end=Date.now()+1500,spin=()=>{if(Date.now()>end){t.abort();return}this.count().onsuccess=spin};spin();return r}});

const change=(page,name,value)=>page.evaluate(([n,v])=>{const el=document.querySelector('#profile-form [name="'+n+'"]');el.value=v;el.dispatchEvent(new Event('change',{bubbles:true}))},[name,value]);

const newerRelease={status:200,headers:{'access-control-allow-origin':'*'},json:{tag_name:'v99.0.0',body:'New release'}};

test('a manual check still shows release notes when Settings is active',async({page})=>{
 await openApp(page,{hash:'#settings'});
 await page.route('https://api.github.com/**',route=>route.fulfill(newerRelease));
 await page.getByRole('button',{name:'Check now'}).click();
 await expect(page.getByRole('dialog')).toContainText('New release');
});

test('a slow update check leaves an open form intact and keeps the release notes available',async({page})=>{
 await openApp(page,{hash:'#settings'});
 let answer;
 const request=new Promise(resolve=>{answer=resolve});
 await page.route('https://api.github.com/**',route=>answer(route));
 await page.getByRole('button',{name:'Check now'}).click();
 const route=await request;
 await page.getByRole('button',{name:'Enable passphrase lock'}).click();
 const dialog=page.locator('#modal'),input=dialog.getByLabel('Passphrase',{exact:true});
 await input.fill('work in progress');
 await route.fulfill(newerRelease);
 await expect(page.locator('#update-state')).toContainText('99.0.0 is available');
 await expect(input).toHaveValue('work in progress');
 await dialog.getByRole('button',{name:'Cancel'}).click();
 await page.getByRole('button',{name:'What’s new'}).click();
 await expect(dialog).toContainText('New release');
});

test.describe('failed saves',()=>{
 test.use({allowedConsoleErrors:[/quota|QuotaExceeded|abort/i]});
 test('profile: a change saved behind a failing write is kept in memory',async({page})=>{
  await openApp(page,{journal:{profile:{name:'Sam',age:30}},hash:'#settings'});
  await slowFail(page);
  await change(page,'name','Alex');
  await change(page,'age','41');
  await page.waitForTimeout(2000);
  await expect.poll(async()=>(await storedJournal(page)).profile.age).toBe(41);
  // Memory vs storage
  await go(page,'body');await go(page,'settings');
  const shownAge=await page.locator('#profile-form [name=age]').inputValue();
  // Any unrelated save now writes memory back to storage.
  await page.evaluate(()=>document.querySelector('[data-action="theme"]')?.click());
  expect(shownAge).toBe('41');
  await expect.poll(async()=>{const p=(await storedJournal(page)).profile;return [p.theme,p.age]}).toEqual(['light',41]);
 });
});

test('units switch: target weight line follows the new unit',async({page})=>{
 await openApp(page,{journal:{profile:{targetWeight:80,goalWeightMoved:true},goals:[{id:'g1',date:today(),type:'weight',target:80,start:null,deadline:null,achieved:null,note:''}]},hash:'#settings'});
 await expect(page.locator('#set-profile')).toContainText('80 kg');
 await page.locator('#profile-form [name=units]').selectOption('imperial');
 await expect.poll(async()=>(await storedJournal(page)).profile.units).toBe('imperial');
 const text=await page.locator('#set-profile').innerText();
 expect(text).toContain('176.4 lb');
});

test('Settings opens as a short list of closed sections, and one stays open through a redraw',async({page})=>{
 await openApp(page,{journal:sampleJournal()});
 await page.evaluate(()=>{location.hash='settings'});
 const groups=page.locator('.settings-group');
 await expect(groups).toHaveCount(6);
 await expect(page.locator('.settings-group[open]')).toHaveCount(0);
 await page.getByText('What to track',{exact:true}).click();
 await page.locator('#set-daily').getByLabel('Track water').check();
 await expect(page.locator('#set-daily').getByRole('button',{name:'Water target and sizes'})).toBeVisible();
 // Leaving the page closes them again.
 await page.evaluate(()=>{location.hash='overview'});
 await expect(page.locator('#main h1')).toHaveText('Today');
 await page.evaluate(()=>{location.hash='settings'});
 await expect(groups).toHaveCount(6);
 await expect(page.locator('.settings-group[open]')).toHaveCount(0);
});

test('a Settings button on another page opens the section it is about',async({page})=>{
 await openApp(page,{hash:'#calories'});
 await page.getByRole('button',{name:'Open Settings'}).click();
 await expect(page.locator('#set-profile')).toHaveAttribute('open','');
 await expect(page.locator('.settings-group[open]')).toHaveCount(1);
 await expect(page.locator('#set-profile').getByLabel(/^Age/)).toBeInViewport();
});

test('the recovery-log switch saves though it sits outside the profile form',async({page})=>{
 await openApp(page,{hash:'#settings'});
 await page.getByLabel('Show sleep, steps, and recovery logs').uncheck();
 await expect.poll(async()=>(await storedJournal(page)).profile.trackWellbeing).toBe(false);
});

test('switching water tracking on from the keyboard keeps focus on the switch after the page redraws',async({page})=>{
 await openApp(page,{journal:sampleJournal(),hash:'#settings'});
 const water=page.locator('#set-daily').getByLabel('Track water');
 await water.focus();
 await page.keyboard.press('Space');
 await expect(page.locator('#set-daily').getByRole('button',{name:'Water target and sizes'})).toBeVisible();
 await expect(page.locator('#set-daily').getByLabel('Track water')).toBeChecked();
 await expect(page.locator('#set-daily').getByLabel('Track water')).toBeFocused();
});

test('Settings shows a converted body weight to one decimal after the page redraws, and keeps the exact value',async({page})=>{
 await openApp(page,{journal:{profile:{weight:80,height:180}},hash:'#settings'});
 const form=page.locator('#profile-form');
 await form.locator('[name=units]').selectOption('imperial');
 await expect.poll(async()=>(await storedJournal(page)).profile.units).toBe('imperial');
 // The save redraws the form: still 176.4, not 176.37.
 await expect(form.locator('[name=weight]')).toHaveValue('176.4');
 await expect(form.locator('[name=height]')).toHaveValue('70.9');
 // Saving another field leaves the weight exact.
 await form.locator('[name=age]').fill('30');
 await form.locator('[name=age]').press('Tab');
 await expect.poll(async()=>(await storedJournal(page)).profile.age).toBe(30);
 expect((await storedJournal(page)).profile).toMatchObject({weight:80,height:180});
});
