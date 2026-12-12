// Shared accessibility fixes: focus that survives redraws and deletes, dialog initial focus and options, form errors that
// are written out (not native bubbles), destructive confirm buttons, and the lock screen.
import {test,expect,openApp,ready,sampleJournal,today,daysAgo} from './fixtures.js';

const PASS='correct horse battery staple';
const focused=page=>page.evaluate(()=>{const a=document.activeElement;return {tag:a?.tagName,action:a?.dataset?.action||'',text:(a?.getAttribute('aria-label')||a?.textContent||'').trim(),name:a?.name||'',id:a?.id||''}});
const notBody=async page=>expect.poll(async()=>(await focused(page)).tag).not.toBe('BODY');
const set=(id,done=false)=>({id,reps:8,load:60,duration:0,distance:0,resistance:'',rpe:null,rir:null,warmup:false,done});
const live=()=>({id:'d-1',name:'Live',date:today(),startedAt:Date.now(),notes:'',restSeconds:90,exercises:[{id:'i-1',exerciseId:'bench-press',sets:[set('a'),set('b')],targetReps:8,targetDuration:null,superset:'',notes:''}]});

test.describe('focus after in-page redraws',()=>{
 test('Empty workout keeps the focus on the training page, not on <body>',async({page})=>{
  await openApp(page,{journal:sampleJournal(),hash:'#training'});
  await page.locator('.other-workouts>summary').click();
  await page.getByRole('button',{name:'Empty workout'}).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#main h1')).toHaveText('Workout');
  await notBody(page);
  expect(await page.evaluate(()=>document.querySelector('#main').contains(document.activeElement))).toBe(true);
 });

 test('dismissing the rest timer returns to the set that started it',async({page})=>{
  await openApp(page,{journal:{draft:live()},prefs:{autoRest:true},hash:'#training'});
  await page.locator('[data-set="a"] [data-set-field="done"]').click();
  const stop=page.locator('.timer [data-action="stop-timer"]');
  await expect(stop).toBeVisible();
  await stop.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.timer')).toHaveCount(0);
  await expect(page.locator('[data-set="a"] [data-set-field="done"]')).toBeFocused();
 });

 test('dismissing a timer started from a button with nothing to return to lands on the first unfinished set',async({page})=>{
  await openApp(page,{journal:{draft:live()},prefs:{autoRest:true},hash:'#training'});
  await page.locator('[data-set="a"] [data-set-field="done"]').click();
  await expect(page.locator('.timer')).toBeVisible();
  // The set that started the rest is gone.
  await page.evaluate(()=>document.querySelector('[data-set="a"]').remove());
  await page.locator('.timer [data-action="stop-timer"]').focus();
  await page.keyboard.press('Enter');
  await notBody(page);
  expect(await page.evaluate(()=>!!document.activeElement.closest('[data-set="b"]'))).toBe(true);
 });

 test('Atlas Next and Previous keep the focus',async({page,isMobile})=>{
  test.skip(!isMobile,'The Previous and Next buttons are in the phone layout.');
  await openApp(page,{journal:sampleJournal(),hash:'#anatomy'});
  for(const step of ['1','-1']){
   const b=page.locator('#main [data-action="atlas-step:'+step+'"]').first();
   await expect(b).toBeVisible();
   await b.focus();
   await page.keyboard.press('Enter');
   await expect.poll(async()=>(await focused(page)).action).toBe('atlas-step:'+step);
  }
 });

 test('Start fast moves the focus to End fast on the same card',async({page})=>{
  await openApp(page,{journal:{...sampleJournal(),profile:{name:'Sam',trackFasting:true}}});
  const start=page.locator('.fast-card [data-action="fast-start"]');
  await start.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.fast-card [data-action="fast-end"]')).toBeFocused();
 });

 test('a redraw that removes the focused control falls back to its card heading, then the page h1',async({page})=>{
  await openApp(page,{journal:{...sampleJournal(),profile:{name:'Sam',trackFasting:true}}});
  // A control with no counterpart after the redraw: its card's heading takes the focus.
  await page.evaluate(()=>{const card=document.querySelector('.fast-card'),b=document.createElement('button');b.dataset.action='nothing-like-it';b.textContent='Temp';card.append(b);b.focus();b.remove()});
  await expect.poll(async()=>(await focused(page)).text).toContain('Fasting');
  expect(await page.evaluate(()=>document.activeElement.matches('.fast-card h2')&&document.activeElement.tabIndex===-1)).toBe(true);
  // Outside any card: the page's h1.
  await page.evaluate(()=>{const b=document.createElement('button');b.textContent='Temp';document.querySelector('#main').append(b);b.focus();b.remove()});
  await expect(page.locator('#main h1')).toBeFocused();
 });

 test('a click on empty space is not treated as lost focus',async({page})=>{
  await openApp(page,{journal:sampleJournal()});
  await page.evaluate(()=>{const b=document.createElement('button');b.id='tmp';b.textContent='Temp';document.querySelector('#main').append(b);b.focus();b.blur()});
  await page.evaluate(()=>document.querySelector('#tmp').remove());
  await page.waitForTimeout(50);
  expect((await focused(page)).tag).toBe('BODY');
 });

 test('removing a recipe ingredient moves the focus to the next ingredient’s Remove',async({page})=>{
  const recipe={id:'r-1',date:today(),name:'Overnight oats',servings:2,cooked:500,ingredients:[{name:'Oats',grams:160,kcal:606,protein:21.1},{name:'Milk',grams:340,kcal:207,protein:11.2},{name:'Honey',grams:20,kcal:61,protein:0}]};
  await openApp(page,{journal:{recipes:[recipe]},hash:'#calories'});
  await page.locator('#recipes .recipe-row').filter({hasText:'Overnight oats'}).getByRole('button',{name:'Edit'}).click();
  const dialog=page.locator('#modal');
  await dialog.getByRole('button',{name:'Remove Oats'}).focus();
  await page.keyboard.press('Enter');
  await expect(dialog.getByRole('button',{name:'Remove Milk'})).toBeFocused();
  // The last one: the previous row's Remove.
  await dialog.getByRole('button',{name:'Remove Honey'}).focus();
  await page.keyboard.press('Enter');
  await expect(dialog.getByRole('button',{name:'Remove Milk'})).toBeFocused();
 });
});

test.describe('focus after a confirmed delete',()=>{
 const weights=()=>({weights:[1,2,3].map(n=>({id:'w-'+n,date:daysAgo(n),kg:80+n,note:''}))});
 test('lands on the next row’s Delete, else the previous row’s',async({page})=>{
  await openApp(page,{journal:weights(),hash:'#body'});
  const dialog=page.locator('#modal'),del=page.locator('#main [data-action^="delete-weight:"]');
  await expect(del).toHaveCount(3);
  await del.nth(1).focus();
  await page.keyboard.press('Enter');
  // Destructive confirm: named for its verb, drawn as danger, and Cancel (never the X) has the focus.
  const submit=dialog.locator('[type=submit]');
  await expect(submit).toHaveText('Delete');
  await expect(submit).toHaveClass(/danger/);
  await expect(dialog.locator('.modal-footer [data-close]')).toBeFocused();
  await submit.click();
  await expect(del).toHaveCount(2);
  await expect(del.nth(1)).toBeFocused();
  // Deleting the last row: the row before it.
  await del.nth(1).click();
  await dialog.locator('[type=submit]').click();
  await expect(del).toHaveCount(1);
  await expect(del.nth(0)).toBeFocused();
  // The list is gone with the last row: a heading, not <body>.
  await del.nth(0).click();
  await dialog.locator('[type=submit]').click();
  await expect(del).toHaveCount(0);
  // The list went with its last row: Log weight in the same card (a related action), not <body>.
  await expect.poll(async()=>(await focused(page)).action).toBe('add-weight');
 });
});

test.describe('dialogs',()=>{
 const open=(page,body,opts)=>page.evaluate(async([body,opts])=>{const ui=await import('/ui.js');ui.modal('Test dialog',body,async()=>{},opts||{})},[body,opts]);
 const activeIs=(page,sel)=>expect.poll(()=>page.evaluate(sel=>document.activeElement?.matches(sel)||false,sel)).toBe(true);

 test('initial focus: a date or file input counts, the X never does',async({page})=>{
  await openApp(page,{journal:sampleJournal()});
  await open(page,'<div class="field"><label for="t-d">Day</label><input id="t-d" name="day" type="date"></div>');
  await activeIs(page,'#modal [name=day]');
  await open(page,'<div class="field"><label for="t-f">File</label><input id="t-f" name="file" type="file"></div>');
  await activeIs(page,'#modal [name=file]');
  await open(page,'<div class="field"><label for="t-s">Pick</label><select id="t-s" name="pick"><option>a</option></select></div>');
  await activeIs(page,'#modal [name=pick]');
  // No fields: the first action in the dialog, never the header's close button.
  await open(page,'<p>Nothing to type.</p><button type="button" class="btn" data-action="noop">Do it</button>');
  await activeIs(page,'#modal [data-action=noop]');
  await open(page,'<p>Nothing to type.</p>');
  await activeIs(page,'#modal [type=submit]');
  await open(page,'<p>Nothing to type.</p>',{submit:'Wipe it',danger:true});
  await activeIs(page,'#modal .modal-footer [data-close]');
  await expect(page.locator('#modal [type=submit]')).toHaveText('Wipe it');
 });

 test('initial focus: the focus option, and a caller that focuses something itself, win',async({page})=>{
  await openApp(page,{journal:sampleJournal()});
  const body='<div class="field"><label for="t-a">A</label><input id="t-a" name="a"></div><button type="button" class="btn quick-item" data-action="noop">Item</button>';
  await open(page,body,{focus:'.quick-item'});
  await activeIs(page,'#modal .quick-item');
  await page.evaluate(async body=>{const ui=await import('/ui.js');const d=ui.modal('Test dialog',body,async()=>{});d.querySelector('.quick-item').focus()},body);
  await page.waitForTimeout(50);
  await activeIs(page,'#modal .quick-item');
 });

 test('an invalid form writes its error, marks the field and clears both once fixed',async({page})=>{
  await openApp(page,{journal:sampleJournal(),hash:'#calories'});
  await page.locator('#main .page-head').getByRole('button',{name:'Add calories'}).click();
  const dialog=page.locator('#modal'),kcal=dialog.getByLabel('Calories (kcal)'),error=dialog.locator('.error');
  await expect(dialog.locator('form')).toHaveAttribute('novalidate','');
  await kcal.fill('');
  await dialog.getByRole('button',{name:'Save'}).click();
  await expect(dialog).toHaveJSProperty('open',true);
  await expect(error).toContainText('Calories (kcal)');
  await expect(kcal).toHaveAttribute('aria-invalid','true');
  await expect(kcal).toHaveAttribute('aria-describedby',/modal-error/);
  await expect(kcal).toBeFocused();
  await kcal.fill('300');
  await expect(kcal).not.toHaveAttribute('aria-invalid','true');
  await expect(error).toHaveText('');
  await expect(kcal).not.toHaveAttribute('aria-describedby',/modal-error/);
 });

 test('a field’s data-error text is used for its message',async({page})=>{
  await openApp(page,{journal:sampleJournal()});
  await open(page,'<div class="field"><label for="t-n">Name</label><input id="t-n" name="n" required data-error="Give it a name."></div>');
  await page.locator('#modal [type=submit]').click();
  await expect(page.locator('#modal .error')).toHaveText('Name: Give it a name.');
 });

 test('Delete everything on this device is a destructive button, not Save',async({page})=>{
  await openApp(page,{journal:sampleJournal(),hash:'#settings'});
  await page.locator('[data-action="reset-journal"]').click();
  const submit=page.locator('#modal [type=submit]');
  await expect(submit).toHaveClass(/danger/);
  await expect(submit).not.toHaveText('Save');
 });
});

test.describe('lock screen',()=>{
 test.slow();// PBKDF2 with 600,000 iterations runs several times.
 test('passphrase hint, show/hide, autofocus, busy state, wrong passphrase, and focus after unlocking',async({page})=>{
  await openApp(page,{journal:sampleJournal(),hash:'#settings'});
  await page.getByRole('button',{name:'Enable passphrase lock'}).click();
  const dialog=page.locator('#modal'),box=dialog.getByLabel('Passphrase',{exact:true});
  await expect(dialog.locator('#help-passphrase')).toHaveText('At least 12 characters.');
  await expect(box).toHaveAttribute('aria-describedby',/help-passphrase/);
  await box.fill(PASS);
  const toggle=dialog.locator('[data-pass-toggle]').first();
  await toggle.click();
  await expect(box).toHaveAttribute('type','text');
  await expect(toggle).toHaveText('Hide');
  await toggle.click();
  await expect(box).toHaveAttribute('type','password');
  await dialog.getByLabel('Confirm passphrase').fill(PASS);
  await dialog.locator('[type=submit]').click();
  await expect(page.locator('#toast')).toHaveText('Passphrase lock on');

  await page.locator('#main [data-action="lock-journal"]').first().click();
  const form=page.locator('#unlock-form'),pass=form.getByLabel('Passphrase');
  await expect(pass).toBeFocused();
  await pass.fill('this is the wrong one');
  await page.keyboard.press('Enter');
  await expect(form.getByRole('alert')).toHaveText('That passphrase doesn’t unlock this journal. Check it and try again.');
  await expect(pass).toBeFocused();
  await expect(form.locator('[type=submit]')).toHaveText('Unlock journal');
  await expect(form.locator('[type=submit]')).toBeEnabled();
  await pass.fill(PASS);
  await form.locator('[type=submit]').click();
  // While the key is derived the button says so and can't be pressed again (it may already be gone on a fast machine).
  const busy=await form.locator('[type=submit]').evaluate(b=>({text:b.textContent,disabled:b.disabled})).catch(()=>null);
  if(busy)expect(busy).toEqual({text:'Unlocking…',disabled:true});
  await ready(page);
  await expect(page.locator('#main h1')).toBeFocused();
 });

 test('a too-short passphrase is reported in the form, not by a bubble',async({page})=>{
  await openApp(page,{journal:sampleJournal(),hash:'#settings'});
  await page.getByRole('button',{name:'Enable passphrase lock'}).click();
  const dialog=page.locator('#modal');
  await dialog.getByLabel('Passphrase',{exact:true}).fill('short');
  await dialog.getByLabel('Confirm passphrase').fill('short');
  await dialog.locator('[type=submit]').click();
  await expect(dialog.locator('.error')).toContainText('Passphrase');
  await expect(dialog.getByLabel('Passphrase',{exact:true})).toHaveAttribute('aria-invalid','true');
  await expect(dialog.getByLabel('Passphrase',{exact:true})).toBeFocused();
 });
});
