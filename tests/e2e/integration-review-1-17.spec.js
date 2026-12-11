// Integration review of the three features built side by side (extended nutrients, repeat logging, the Android widget): where
// one feature's toast, dialogs or records meet another's. Each test failed before its fix.
import fs from 'node:fs';
import {test,expect,openApp,go,storedJournal,today,daysAgo} from './fixtures.js';

// The Capacitor plugin as the Android shell injects it (see widget.spec.js): records calls, hands over a widget tap.
function mockNative(page){
 return page.addInitScript(()=>{const calls=[],listeners={};let pending=null;
  window.__native={calls,widget:()=>calls.filter(c=>c.method==='updateWidget').map(c=>c.options),tap:a=>{pending=a;for(const cb of listeners.widgetAction||[])cb({})}};
  window.Capacitor={isNativePlatform:()=>true,nativePromise:async(plugin,method,options)=>{calls.push({plugin,method,options:JSON.parse(JSON.stringify(options))});if(method==='takeWidgetAction'){const a=pending;pending=null;return {action:a}}return {}},addListener:(plugin,event,cb)=>{(listeners[event]||=[]).push(cb);return {remove:async()=>{}}}};
 });
}
const lastWidget=page=>page.evaluate(()=>window.__native.widget().at(-1));
const journal=()=>({profile:{calorieMode:'manual',calorieTarget:2300,proteinTarget:140,trackWater:true,waterTarget:2000,trackNutrients:true},
 calories:[{id:'c1',date:daysAgo(1),kcal:150,protein:12,sodium:140,b12:.25,meal:'breakfast',description:'Eggs'},{id:'c2',date:daysAgo(1),kcal:90,carbs:16,meal:'breakfast',description:'Toast'}],
 savedMeals:[{id:'m1',date:daysAgo(3),name:'Eggs on toast',meal:'breakfast',items:[{description:'Eggs',kcal:150,protein:12,sodium:140,b12:.25},{description:'Toast',kcal:90,carbs:16}]}],
 water:[]});
const undoButton=page=>page.locator('#toast').getByRole('button',{name:'Undo'});
const waterToday=async page=>(await storedJournal(page)).water.filter(w=>w.date===today()).length;

// Before: on Today the widget's + Water logged behind an open dialog, and the modal dialog left the toast's Undo inert.
test('+ Water from the widget closes a dialog open on Today, so Undo in the toast can be pressed',async({page})=>{
 await mockNative(page);
 await openApp(page,{journal:journal(),hash:'#overview'});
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
  await mockNative(page);
  await openApp(page,{journal:journal(),hash:'#overview'});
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

// Before: when the 8 s ran out, the toast lost its action layout in the same frame it started to fade, so the Undo button
// jumped under the text and the pill changed shape while still visible.
test('a toast with Undo fades out as it was shown',async({page})=>{
 await page.clock.install();
 await openApp(page,{journal:journal(),hash:'#calories'});
 await page.locator('#saved-meals').getByRole('button',{name:'Log Eggs on toast',exact:true}).click();
 await expect(undoButton(page)).toBeVisible();
 const toast=page.locator('#toast');
 await expect(toast).toHaveCSS('display','flex');
 await page.clock.runFor(8100);
 await expect(toast).not.toHaveClass(/\bshow\b/);
 await expect(toast).toHaveCSS('display','flex');
 // The next toast without a button is laid out as plain text again.
 await go(page,'settings');await go(page,'calories');
 await page.evaluate(async()=>(await import('/ui.js')).toast('Plain'));
 await expect(toast).toHaveText('Plain');
 await expect(toast).toHaveCSS('display','block');
});

// Before: the Saved meals CSV named nutrient columns after the fields ("b12", "sodium", "vitD"), without units and in a different
// order from the calories CSV; half a serving of 0.25 µg B12 logged 0.1 µg (My foods logs 0.13 µg).
test('saved meals export nutrients like the calories CSV, and servings scale them like My foods',async({page})=>{
 await openApp(page,{journal:journal(),hash:'#calories'});
 await page.locator('#saved-meals').getByRole('button',{name:'Adjust and log Eggs on toast'}).click();
 const dialog=page.locator('#modal');
 await dialog.getByLabel('Servings of Eggs').fill('0.5');
 await dialog.getByLabel('Servings of Toast').fill('0');
 await dialog.getByRole('button',{name:'Log 1 item'}).click();
 await expect(page.locator('#toast')).toHaveText(/^Logged Eggs on toast/);
 const logged=(await storedJournal(page)).calories.filter(c=>c.date===today());
 expect(logged).toEqual([{id:expect.any(String),date:today(),description:'Eggs × 0.5',kcal:75,protein:6,sodium:70,b12:.13,meal:'breakfast'}]);
 await go(page,'settings');
 const read=async name=>{const downloading=page.waitForEvent('download');await page.locator('#set-backup').getByRole('button',{name,exact:true}).click();return fs.readFileSync(await(await downloading).path(),'utf8').slice(1).split('\r\n')};
 const meals=await read('Saved meals'),calories=await read('Calories');
 const nutrientColumns=row=>row.split(',').slice(-10);
 expect(nutrientColumns(meals[0])).toEqual(nutrientColumns(calories[0].replace(',"meal","day_complete"','')));
 expect(meals[1]).toBe('"Eggs on toast","breakfast","Eggs","150","12","","","","140","","","","","","","","","0.25"');
});
