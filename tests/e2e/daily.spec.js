// Water and the eating-window timer: off by default, turned on in Settings, logged from Today, Quick log and their sheets,
// kept across reloads, and exported as CSV.
import fs from 'node:fs';
import {test,expect,openApp,go,quickLog,storedJournal,today,daysAgo} from './fixtures.js';

const HOUR=3600000;

test('both are off by default and appear on Today and in Quick log once turned on in Settings',async({page})=>{
 await openApp(page);
 await expect(page.locator('.water-card')).toHaveCount(0);await expect(page.locator('.fast-card')).toHaveCount(0);
 await page.getByRole('button',{name:'Quick log'}).click();
 await expect(page.locator('#modal').getByRole('button',{name:/^Water/})).toHaveCount(0);
 await page.keyboard.press('Escape');
 await go(page,'settings');
 const card=page.locator('#set-daily');
 await card.getByLabel('Track water').check();
 await expect(page.locator('#toast')).toHaveText('Water tracking on');
 await page.locator('#set-daily').getByLabel('Show the fasting timer (eating window)').check();
 await expect(page.locator('#toast')).toHaveText('Fasting timer on');
 await expect(page.locator('#set-daily')).toContainText('Not for everyone');
 expect((await storedJournal(page)).profile).toMatchObject({trackWater:true,trackFasting:true});
 await go(page,'overview');
 await expect(page.locator('.water-card')).toBeVisible();await expect(page.locator('.fast-card')).toBeVisible();
 await page.getByRole('button',{name:'Quick log'}).click();
 await expect(page.locator('#modal').getByRole('button',{name:/^Water/})).toBeVisible();
 await expect(page.locator('#modal').getByRole('button',{name:/^Fasting/})).toBeVisible();
});

test('water: one tap, undo, any amount, a target from the suggestion, and the history chart',async({page})=>{
 await openApp(page,{journal:{profile:{trackWater:true,sex:'female'},water:[{id:'old',date:daysAgo(1),ml:1800,at:Date.now()-86400000}]}});
 const card=page.locator('.water-card');
 await card.getByRole('button',{name:'Add a glass, 250 ml'}).click();
 await expect(page.locator('#toast')).toHaveText('Water added · 250 ml');
 await expect(page.locator('.water-card .large-number')).toContainText('250');
 await page.locator('.water-card').getByRole('button',{name:'Undo'}).click();
 await expect(page.locator('#toast')).toHaveText('Undone · 250 ml');
 await expect(page.locator('.water-card .large-number')).toContainText('0');
 await page.locator('.water-card').getByRole('button',{name:'Add a bottle, 500 ml'}).click();
 await expect(page.locator('#toast')).toHaveText('Water added · 500 ml');

 // The sheet: a custom amount, a tap that keeps the sheet open, and a removal.
 await page.locator('.water-card').getByRole('button',{name:'History'}).click();
 const sheet=page.locator('#modal');
 await expect(sheet.getByRole('heading',{name:'Water'})).toBeVisible();
 await sheet.getByLabel('Other amount (ml)').fill('330');
 await sheet.getByRole('button',{name:'Add',exact:true}).click();
 await expect(page.locator('#toast')).toHaveText('Water added · 330 ml');
 await expect(sheet).toHaveJSProperty('open',true);
 await sheet.getByRole('button',{name:'Add a glass, 250 ml'}).click();
 await expect(sheet.locator('.large-number')).toContainText('1,080');
 await expect(sheet.getByRole('button',{name:'Add a glass, 250 ml'})).toBeFocused();
 await sheet.getByRole('button',{name:/^Remove 330 ml/}).click();
 await expect(sheet.locator('.large-number')).toContainText('750');
 await expect(sheet.locator('svg.chart')).toBeVisible();
 await expect(sheet).toContainText('1,800 ml a day on average');

 // Target: the suggestion for a female body is 1,600 ml of drinks (EFSA's 2.0 L total less about a fifth from food).
 await sheet.getByRole('button',{name:/target and glass sizes/i}).click();
 await expect(sheet).toContainText('Suggested: 1,600 ml');
 await sheet.getByRole('button',{name:'Use 1,600 ml'}).click();
 await sheet.getByRole('button',{name:'Save'}).click();
 await expect(page.locator('#toast')).toHaveText('Water settings saved');
 await expect(sheet.getByRole('heading',{name:'Water'})).toBeVisible();
 await expect(sheet).toContainText('of 1,600 ml');
 const j=await storedJournal(page);
 expect(j.profile.waterTarget).toBe(1600);
 expect(j.water.filter(w=>w.date===today()).map(w=>w.ml).sort()).toEqual([250,500]);
});

test('water history adds, edits and removes drinks on earlier days without touching today',async({page})=>{
 const current={id:'today',date:today(),ml:600,at:Date.now()};
 await openApp(page,{journal:{profile:{trackWater:true,waterTarget:1000},water:[current]}});
 await page.locator('.water-card').getByRole('button',{name:'History'}).click();
 const sheet=page.locator('#modal'),date=sheet.getByLabel('Water date');
 await expect(sheet.getByRole('button',{name:'Next day'})).toBeDisabled();
 await sheet.getByRole('button',{name:'Previous day'}).click();
 await expect(date).toHaveValue(daysAgo(1));
 await sheet.getByRole('button',{name:'Add a glass, 250 ml'}).click();
 await expect(sheet.locator('.large-number')).toContainText('250');
 await sheet.getByLabel('Other amount (ml)').fill('330');
 await sheet.getByRole('button',{name:'Add',exact:true}).click();
 await expect(sheet.locator('.large-number')).toContainText('580');
 await expect(sheet).toContainText('580 ml a day on average');
 const added=(await storedJournal(page)).water[2];
 expect(added).toMatchObject({date:daysAgo(1),ml:330,at:null});
 await sheet.getByRole('button',{name:'Edit 330 ml'}).click();
 await sheet.getByLabel('Date',{exact:true}).fill(daysAgo(2));
 await sheet.getByLabel('Time · optional').fill('12:15');
 await sheet.getByLabel('Amount (ml)').fill('450');
 await sheet.getByRole('button',{name:'Save'}).click();
 await expect(date).toHaveValue(daysAgo(2));
 await expect(sheet.locator('.large-number')).toContainText('450');
 await expect(sheet).toContainText('350 ml a day on average');
 await sheet.getByRole('button',{name:'Next day'}).click();
 await expect(date).toHaveValue(daysAgo(1));
 await sheet.getByRole('button',{name:'Remove 250 ml'}).click();
 await expect(sheet.locator('.daily-list')).toHaveCount(0);
 await expect(date).toHaveValue(daysAgo(1));
 await sheet.getByRole('button',{name:'Today',exact:true}).click();
 await expect(sheet.locator('.large-number')).toContainText('600');
 await date.fill(daysAgo(2));
 await expect(sheet.locator('.large-number')).toContainText('450');
 expect((await storedJournal(page)).water).toEqual([current,{id:added.id,date:daysAgo(2),ml:450,at:new Date(daysAgo(2)+'T12:15').getTime()}]);
});

test('editing water preserves exact ml and time, and future dates cannot receive a drink',async({page})=>{
 const old={id:'old',date:daysAgo(1),ml:250,at:new Date(daysAgo(1)+'T09:23:45.678').getTime()};
 await openApp(page,{journal:{profile:{trackWater:true,units:'imperial'},water:[old]}});
 const d=await quickLog(page,'Water');
 await d.getByLabel('Water date').fill(daysAgo(-1));
 await d.getByRole('button',{name:'Add a glass, 8 fl oz'}).click();
 expect((await storedJournal(page)).water).toEqual([old]);
 await d.getByLabel('Water date').fill(old.date);
 await d.getByRole('button',{name:/^Edit 8.5 fl oz/}).click();
 await d.getByRole('button',{name:'Save'}).click();
 await expect(d.getByLabel('Water date')).toHaveValue(old.date);
 expect((await storedJournal(page)).water).toEqual([old]);
});

test('water in fluid ounces, from Quick log',async({page})=>{
 await openApp(page,{journal:{profile:{trackWater:true,units:'imperial'}}});
 const dialog=await quickLog(page,'Water');
 await dialog.getByRole('button',{name:'Add a glass, 8 fl oz'}).click();
 await expect(page.locator('#toast')).toHaveText('Water added · 8 fl oz');
 await dialog.getByLabel('Other amount (fl oz)').fill('12');
 await dialog.getByRole('button',{name:'Add',exact:true}).click();
 await expect(dialog.locator('.large-number')).toContainText('20');
 expect((await storedJournal(page)).water.map(w=>w.ml).sort()).toEqual([237,355]);
});

test('fasting: start, a timer that survives a reload, end, edit and delete',async({page})=>{
 await openApp(page,{journal:{profile:{trackFasting:true}}});
 const card=page.locator('.fast-card');
 await expect(card).toContainText('No fasts logged yet');
 await card.getByRole('button',{name:'Start 16:8 fast'}).click();
 await expect(page.locator('#toast')).toHaveText('Fast started · 16:8');
 await expect(page.locator('[data-fast-clock]')).toHaveText(/^0:00:0\d$/);

 // Move the start 15 hours back, as if the fast began last night, then reload: the clock picks up from the stored start.
 await page.evaluate(async h=>{const store=await import('/store.js');const s=await store.getRecord('state','journal');s.fasting[0].start-=15*h;await store.saveState(s)},HOUR);
 await page.reload();
 await expect(page.locator('[data-fast-clock]')).toHaveText(/^15:00:\d\d$/);
 await expect(page.locator('.fast-card')).toContainText('to go');
 const before=await page.locator('[data-fast-clock]').textContent();
 await expect(page.locator('[data-fast-clock]')).not.toHaveText(before);

 await page.locator('.fast-card').getByRole('button',{name:'End fast'}).click();
 await expect(page.locator('#toast')).toHaveText(/^Fast ended · 15 h/);
 await expect(page.locator('.fast-card')).toContainText('Last fast 15 h');
 let j=await storedJournal(page);expect(j.fasting).toHaveLength(1);expect(j.fasting[0].end-j.fasting[0].start).toBeGreaterThan(15*HOUR-60000);

 // Edit the finished fast to 17 hours by moving its start back: it now reaches its 16-hour target.
 await page.locator('.fast-card').getByRole('button',{name:'History'}).click();
 const sheet=page.locator('#modal');
 await sheet.locator('.daily-list').getByRole('button',{name:'Edit'}).click();
 const ended=await sheet.getByLabel(/First meal · fast ended/).inputValue(),start=toLocal(new Date(ended).getTime()-17*HOUR);
 await sheet.getByLabel('Last meal · fast started').fill(start);
 await sheet.getByRole('button',{name:'Save'}).click();
 await expect(page.locator('#toast')).toHaveText('Fast updated');
 await expect(sheet.getByRole('heading',{name:'Fasting'})).toBeVisible();
 await expect(sheet.locator('.daily-list')).toContainText('reached');

 // An overlapping fast is refused.
 await sheet.getByRole('button',{name:'Add a past fast'}).click();
 await sheet.getByLabel('Last meal · fast started').fill(start);
 await sheet.getByLabel(/First meal · fast ended/).fill(toLocal(new Date(start).getTime()+2*HOUR));
 await sheet.getByRole('button',{name:'Save'}).click();
 await expect(sheet.locator('.error')).toHaveText(/overlaps another fast/);
 await sheet.getByRole('button',{name:'Cancel'}).click();

 // Delete it.
 await page.locator('.fast-card').getByRole('button',{name:'History'}).click();
 await sheet.locator('.daily-list').getByRole('button',{name:'Edit'}).click();
 await sheet.getByRole('button',{name:'Delete this fast'}).click();
 await sheet.getByRole('button',{name:'Delete'}).click();
 await expect(page.locator('#toast')).toHaveText('Fast deleted');
 j=await storedJournal(page);expect(j.fasting).toHaveLength(0);
});

test('editing a fast note keeps exact timestamps and a just-missed target',async({page})=>{
 const end=new Date(daysAgo(1)+'T12:00:05.600').getTime();
 const fast={id:'f1',date:daysAgo(2),start:end-16*HOUR+45300,end,target:16,note:''};
 await openApp(page,{journal:{profile:{trackFasting:true},fasting:[fast]}});
 await page.locator('.fast-card').getByRole('button',{name:'History'}).click();
 const d=page.locator('#modal'),history=d.locator('.daily-list');
 await expect(history).toContainText('ended early');
 await history.getByRole('button',{name:/Edit/}).click();
 await d.getByLabel('Note · optional').fill('Meal out');
 await d.getByRole('button',{name:'Save'}).click();
 await expect(history).toContainText('ended early');
 expect((await storedJournal(page)).fasting).toEqual([{...fast,note:'Meal out'}]);
 await history.getByRole('button',{name:/Edit/}).click();
 await d.getByLabel(/First meal/).fill(toLocal(end+60000));
 await d.getByRole('button',{name:'Save'}).click();
 await expect(history).toContainText('reached');
 expect((await storedJournal(page)).fasting[0].start).toBe(fast.start);
});

test('fasting: presets, a streak from past fasts, and the caution',async({page})=>{
 const end=d=>{const x=new Date();x.setDate(x.getDate()-d);x.setHours(12,0,0,0);return x.getTime()};
 const fasting=[1,2,3].map(d=>({id:'f'+d,date:daysAgo(d+1),start:end(d)-16.5*HOUR,end:end(d),target:16,note:''}));
 await openApp(page,{journal:{profile:{trackFasting:true},fasting}});
 await expect(page.locator('.fast-card')).toContainText('3-day streak');
 await page.locator('.fast-card').getByRole('button',{name:'History'}).click();
 const sheet=page.locator('#modal');
 await expect(sheet).toContainText('3 days in a row');
 await expect(sheet).toContainText('Not for everyone');
 await sheet.getByRole('button',{name:'14:10',exact:true}).click();
 await expect(page.locator('#toast')).toHaveText('Fast length: 14:10');
 await expect(sheet.getByRole('button',{name:'14:10',exact:true})).toHaveAttribute('aria-pressed','true');
 await sheet.getByRole('button',{name:'Custom'}).click();
 await page.locator('#modal').getByLabel('Hours without food').fill('18');
 await page.locator('#modal').getByRole('button',{name:'Save'}).click();
 await expect(page.locator('#toast')).toHaveText('Fast length: 18 h');
 await expect(page.locator('#modal').getByRole('button',{name:'18 h · custom'})).toHaveAttribute('aria-pressed','true');
 await page.keyboard.press('Escape');
 await expect(page.locator('.fast-card')).toContainText('Start 18 h fast');
 expect((await storedJournal(page)).profile.fastTarget).toBe(18);
});

test('water and fasting export as readable CSV',async({page})=>{
 const start=Date.now()-20*HOUR;
 await openApp(page,{journal:{profile:{trackWater:true,trackFasting:true},water:[{id:'w1',date:today(),ml:500,at:Date.now()}],fasting:[{id:'f1',date:daysAgo(1),start,end:start+16*HOUR,target:16,note:'easy'}]},hash:'#settings'});
 for(const [label,head,row] of [['Water','date,time,amount_ml',/,"500"/],['Fasting','started,ended,hours,target_h,reached_target,note',/"16","16","true","easy"/]]){
  const downloading=page.waitForEvent('download');
  await page.locator('#set-backup').getByRole('button',{name:label,exact:true}).click();
  const raw=fs.readFileSync(await(await downloading).path(),'utf8');expect(raw.charCodeAt(0)).toBe(0xFEFF);const text=raw.slice(1);
  expect(text.split('\r\n')[0].replaceAll('"','')).toBe(head);expect(text).toMatch(row);
 }
});

function toLocal(ms){const d=new Date(ms),pad=n=>String(n).padStart(2,'0');return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())+'T'+pad(d.getHours())+':'+pad(d.getMinutes())}

test('ending a fast under a minute from the Fasting dialog offers Undo inside the dialog',async({page})=>{
 await openApp(page,{journal:{profile:{trackWater:true,trackFasting:true}}});
 await page.locator('.fast-card [data-action="fast-open"]').click();
 const dialog=page.locator('#modal');
 await dialog.locator('[data-action="fast-start"]').click();
 await expect(dialog.locator('[data-action="fast-end"]')).toBeVisible();
 await dialog.locator('[data-action="fast-end"]').click();
 const undo=dialog.getByRole('button',{name:'Undo'});
 await expect(dialog.locator('.fast-removed')).toContainText('Fast removed: it was under a minute');
 await expect(undo).toBeFocused();
 expect((await storedJournal(page)).fasting).toHaveLength(0);
 await page.keyboard.press('Enter');
 await expect(dialog).toHaveJSProperty('open',true);
 await expect(dialog.locator('[data-action="fast-end"]')).toBeVisible();
 const f=(await storedJournal(page)).fasting;
 expect(f).toHaveLength(1);expect(f[0].end==null).toBe(true);
});
