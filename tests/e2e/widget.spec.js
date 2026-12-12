// The Android home-screen widget's bridge, with the Capacitor plugin mocked the way the Android shell injects it: the summary pushed
// on start and after saves, the locked state, the opt-in, + Water with Undo, + Food, a tap waiting for the unlock, and Delete all.
import {test,expect,openApp,ready,go,storedJournal,today,daysAgo} from './fixtures.js';

const PASS='correct horse battery staple';

// Stands in for KineticNativePlugin: records every call, hands over a pending widget action once, and lets a test fire plugin events.
function mockNative(page,{action=null}={}){
 // Like the plugin, the launch tap is handed over once: a reload (a new page, same tab) finds nothing pending.
 return page.addInitScript(first=>{const calls=[],listeners={};let pending=sessionStorage.getItem('mock-tap-taken')?null:first;
  window.__native={calls,widget:()=>calls.filter(c=>c.method==='updateWidget').map(c=>c.options),tap:a=>{pending=a;for(const cb of listeners.widgetAction||[])cb({})},fire:e=>{for(const cb of listeners[e]||[])cb({})}};
  window.Capacitor={isNativePlatform:()=>true,nativePromise:async(plugin,method,options)=>{calls.push({plugin,method,options:JSON.parse(JSON.stringify(options))});if(method==='takeWidgetAction'){const a=pending;pending=null;if(a)sessionStorage.setItem('mock-tap-taken','1');return {action:a}}return {}},addListener:(plugin,event,cb)=>{(listeners[event]||=[]).push(cb);return {remove:async()=>{}}}};
 },action);
}
const lastWidget=page=>page.evaluate(()=>window.__native.widget().at(-1));
const journal=()=>({profile:{calorieMode:'manual',calorieTarget:2300,proteinTarget:140,trackWater:true,waterTarget:2000},calories:[{id:'c1',date:today(),kcal:640,protein:42,description:'Chicken rice bowl'},{id:'c2',date:daysAgo(1),kcal:900,description:'Yesterday'}],water:[{id:'w1',date:today(),ml:500,at:Date.now()-3600000}]});
// A journal stored encrypted, as the passphrase lock leaves it.
async function openLocked(page,data){
 await page.goto('/favicon.svg');
 await page.evaluate(async({data,pass})=>{localStorage.setItem('kinetic-device-prefs',JSON.stringify({tourSeen:true,updateCheck:false,focusAuto:false}));const store=await import('/store.js'),vault=await import('/vault.js');const base=store.initialState(),s={...base,...data,profile:{...base.profile,...data.profile}};await store.saveState(await vault.encryptState(s,await vault.createVault(pass)))},{data,pass:PASS});
 await page.goto('/');
 await expect(page.getByRole('heading',{name:'Unlock journal'})).toBeVisible();
}
async function unlock(page){await page.locator('#unlock-form').getByLabel('Passphrase').fill(PASS);await page.getByRole('button',{name:'Unlock journal'}).click();await ready(page)}

test('today’s totals reach the widget on start and after each save, and nothing else does',async({page})=>{
 await mockNative(page);
 await openApp(page,{journal:journal()});
 await expect.poll(()=>lastWidget(page)).toEqual({date:today(),locked:false,kcal:640,kcalTarget:2300,protein:42,proteinTarget:140,waterOn:true,water:500,waterTarget:2000,units:'metric'});
 const before=await page.evaluate(()=>window.__native.widget().length);
 await page.locator('[data-action="water-add:glass"]').click();
 await expect(page.locator('#toast')).toContainText('Water added');
 await expect.poll(()=>lastWidget(page)).toMatchObject({water:750,kcal:640});
 // Unchanged summaries are not sent again: moving between pages pushes nothing new.
 const after=await page.evaluate(()=>window.__native.widget().length);
 await go(page,'training');await go(page,'overview');await page.evaluate(()=>window.__native.fire('resume'));
 await page.waitForTimeout(100);
 expect(await page.evaluate(()=>window.__native.widget().length)).toBe(after);
 expect(after).toBe(before+1);
 const all=JSON.stringify(await page.evaluate(()=>window.__native.calls));
 expect(all).not.toContain('Chicken');
});

test('+ Water from the widget logs one glass on Today, and Undo in the toast takes it back',async({page})=>{
 await mockNative(page,{action:'water'});
 await openApp(page,{journal:journal(),hash:'#training'});
 await expect(page).toHaveURL(/#overview$/);
 const toast=page.locator('#toast');
 await expect(toast).toContainText('Water added · 250 ml');
 await expect.poll(async()=>(await storedJournal(page)).water.filter(w=>w.date===today()).length).toBe(2);
 await expect.poll(()=>lastWidget(page)).toMatchObject({water:750});
 await toast.getByRole('button',{name:'Undo'}).click();
 await expect(toast).toContainText('Undone · 250 ml');
 await expect.poll(async()=>(await storedJournal(page)).water.map(w=>w.id)).toEqual(['w1']);
 await expect.poll(()=>lastWidget(page)).toMatchObject({water:500});
 // The tap is handed over once: a reload does not log another glass.
 await page.reload();await ready(page);
 await page.waitForTimeout(200);
 expect((await storedJournal(page)).water).toHaveLength(1);
});

test('+ Food while the app is open goes to Today and opens Add calories',async({page})=>{
 await mockNative(page);
 await openApp(page,{journal:journal(),hash:'#training'});
 await page.evaluate(()=>window.__native.tap('food'));
 await expect(page).toHaveURL(/#overview$/);
 await expect(page.locator('#modal')).toHaveJSProperty('open',true);
 await expect(page.locator('#modal-title')).toHaveText(/calories/i);
 // A tap on the widget itself only opens Today.
 await page.locator('#modal').evaluate(d=>d.close());
 await go(page,'body');
 await page.evaluate(()=>window.__native.tap('today'));
 await expect(page).toHaveURL(/#overview$/);
 await expect(page.locator('#modal')).toHaveJSProperty('open',false);
});

test('with the passphrase lock the widget shows “locked” until this device opts in; a tap waits for the unlock',async({page})=>{
 test.slow();// PBKDF2 with 600,000 iterations.
 await mockNative(page,{action:'water'});
 await openLocked(page,journal());
 await expect.poll(()=>lastWidget(page)).toEqual({date:today(),locked:true});
 expect((await storedJournal(page)).encrypted).toBe(true);
 await unlock(page);
 // The + Water tap that opened the app is logged once the journal is open.
 await expect(page.locator('#toast')).toContainText('Water added · 250 ml');
 await expect.poll(()=>page.evaluate(()=>window.__native.widget().some(w=>!w.locked))).toBe(false);
 await expect.poll(()=>lastWidget(page)).toEqual({date:today(),locked:true});
 // Settings → Storage and lock: the opt-in says what becomes readable.
 await go(page,'settings');
 const optIn=page.getByLabel('Show today’s totals on the home-screen widget');
 await expect(optIn).not.toBeChecked();
 await expect(page.locator('#set-storage')).toContainText('kept unencrypted on this phone');
 await optIn.check();
 await expect.poll(()=>lastWidget(page)).toMatchObject({locked:false,kcal:640,water:750});
 await optIn.uncheck();
 await expect.poll(()=>lastWidget(page)).toEqual({date:today(),locked:true});
});

test('Delete all clears the widget before the empty journal’s summary',async({page})=>{
 await mockNative(page);
 await openApp(page,{journal:journal()});
 await expect.poll(()=>lastWidget(page)).toMatchObject({kcal:640});
 await go(page,'settings');
 await page.locator('[data-action="reset-journal"]').click();
 await page.locator('#modal [name=confirm]').fill('DELETE');
 await page.locator('#modal').getByRole('button',{name:'Delete everything'}).click();
 await expect(page.locator('#toast')).toHaveText('Journal reset');
 const calls=await page.evaluate(()=>window.__native.calls.map(c=>c.method));
 const clear=calls.lastIndexOf('clearWidget');
 expect(clear).toBeGreaterThan(-1);
 expect(calls.slice(clear+1)).toContain('updateWidget');
 await expect.poll(()=>lastWidget(page)).toMatchObject({kcal:0,protein:0,water:0,waterOn:false});
});

test('in a browser nothing is sent and there is no widget switch',async({page})=>{
 await openApp(page,{journal:journal()});
 await go(page,'settings');
 await expect(page.locator('[data-widget-locked]')).toHaveCount(0);
 expect(await page.evaluate(()=>typeof window.Capacitor)).toBe('undefined');
});

// The Capacitor plugin as the Android shell injects it (see widget.spec.js): records calls, hands over a widget tap.
function mockNative2(page){
 return page.addInitScript(()=>{const calls=[],listeners={};let pending=null;
  window.__native={calls,widget:()=>calls.filter(c=>c.method==='updateWidget').map(c=>c.options),tap:a=>{pending=a;for(const cb of listeners.widgetAction||[])cb({})}};
  window.Capacitor={isNativePlatform:()=>true,nativePromise:async(plugin,method,options)=>{calls.push({plugin,method,options:JSON.parse(JSON.stringify(options))});if(method==='takeWidgetAction'){const a=pending;pending=null;return {action:a}}return {}},addListener:(plugin,event,cb)=>{(listeners[event]||=[]).push(cb);return {remove:async()=>{}}}};
 });
}

const journal2=()=>({profile:{calorieMode:'manual',calorieTarget:2300,proteinTarget:140,trackWater:true,waterTarget:2000,trackNutrients:true},
 calories:[{id:'c1',date:daysAgo(1),kcal:150,protein:12,sodium:140,b12:.25,meal:'breakfast',description:'Eggs'},{id:'c2',date:daysAgo(1),kcal:90,carbs:16,meal:'breakfast',description:'Toast'}],
 savedMeals:[{id:'m1',date:daysAgo(3),name:'Eggs on toast',meal:'breakfast',items:[{description:'Eggs',kcal:150,protein:12,sodium:140,b12:.25},{description:'Toast',kcal:90,carbs:16}]}],
 water:[]});

const undoButton=page=>page.locator('#toast').getByRole('button',{name:'Undo'});

const waterToday=async page=>(await storedJournal(page)).water.filter(w=>w.date===today()).length;

// Before: on Today the widget's + Water logged behind an open dialog, and the modal dialog left the toast's Undo inert.
test('+ Water from the widget closes a dialog open on Today, so Undo in the toast can be pressed',async({page})=>{
 await mockNative2(page);
 await openApp(page,{journal:journal2(),hash:'#overview'});
 await page.locator('#main').getByRole('button',{name:'Quick log'}).or(page.getByRole('button',{name:'Quick log'})).first().click();
 await expect(page.locator('#modal')).toHaveJSProperty('open',true);
 await page.evaluate(()=>window.__native.tap('water'));
 await expect(page.locator('#toast')).toContainText('Water added · 250 ml');
 await expect(page.locator('#modal')).toHaveJSProperty('open',false);
 await expect.poll(()=>waterToday(page)).toBe(1);
 await undoButton(page).click({timeout:3000});
 await expect(page.locator('#toast')).toHaveText('Undone · 250 ml');
 await expect.poll(()=>waterToday(page)).toBe(0);
 await expect.poll(()=>lastWidget(page)).toMatchObject({water:0});
});

// Before: pressing Undo from the keyboard left the focus on the removed button (the page body); the widget's water Undo gave up
// after a failed save, while logged food offered Undo again.
test.describe('failed save',()=>{
 test.use({allowedConsoleErrors:[/disk full|QuotaExceeded/]});
 test('the widget’s water Undo keeps the keyboard focus, and a failed Undo save offers it again',async({page})=>{
  await mockNative2(page);
  await openApp(page,{journal:journal2(),hash:'#overview'});
  await page.evaluate(()=>window.__native.tap('water'));
  await expect(page.locator('#toast')).toContainText('Water added');
  await expect.poll(()=>waterToday(page)).toBe(1);
  await page.evaluate(()=>{const put=IDBObjectStore.prototype.put;let fail=1;IDBObjectStore.prototype.put=function(...a){if(fail-->0)throw new DOMException('disk full','QuotaExceededError');return put.apply(this,a)}});
  await undoButton(page).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#toast')).toContainText('could not be saved');
  // Offered again, with the focus on the new button.
  await expect(undoButton(page)).toBeFocused();
  expect(await waterToday(page)).toBe(1);
  await page.keyboard.press('Enter');
  await expect(page.locator('#toast')).toHaveText('Undone · 250 ml');
  await expect(page.locator('#main')).toBeFocused();
  expect(await waterToday(page)).toBe(0);
 });
});
