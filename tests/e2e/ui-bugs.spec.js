// Fixes from the browser-driven UI check (after 1.17.0): the page-level half. The logic half is tests/ui-bugs.test.js.
import {test,expect,openApp,go,sampleJournal,storedJournal,daysAgo,PREFS_KEY} from './fixtures.js';

test('after typing in the exercise search, the first click on a result opens it',async({page})=>{
 await openApp(page,{hash:'#exercises'});
 const search=page.getByLabel('Search exercises');
 await search.fill('bench');
 // The click blurs the box first; its change event must not rebuild the results under the pointer.
 await page.locator('#exercise-results .exercise-card').first().click();
 await expect(page.locator('#modal')).toHaveJSProperty('open',true);
 await expect(page.locator('#modal-title')).toContainText(/bench/i);
});

test('the routine dialog’s exercise filter hides the rows that do not match',async({page})=>{
 await openApp(page,{hash:'#training'});
 await page.locator('#main [data-action="routine-new"]').first().click();
 const d=page.locator('#modal');
 await d.getByLabel('Filter exercises').fill('pulldown');
 const rows=d.locator('[data-routine-name]');
 const shown=await rows.evaluateAll(rs=>rs.filter(r=>r.offsetParent!==null).map(r=>r.dataset.routineName));
 expect(shown.length).toBeGreaterThan(0);
 for(const n of shown)expect(n).toContain('pulldown');
 await expect(d.locator('[data-routine-name="barbell bench press"]')).toBeHidden();
});

test('the atlas legend uses the colours the overlay paints',async({page})=>{
 await openApp(page,{hash:'#anatomy'});
 await page.getByLabel('Overlay').selectOption('volume');
 const swatches=page.locator('.legend .swatch');
 await expect(swatches.first()).toHaveCSS('background-color','rgb(209, 216, 228)');
 await expect(swatches.last()).toHaveCSS('background-color','rgb(23, 85, 232)');
 await expect(page.locator('.legend')).toContainText('12+ primary sets');
 // With nothing logged, every mapped muscle is painted the legend's "0" colour.
 const fills=await page.locator('#anatomy-model [data-muscle]').evaluateAll(ns=>[...new Set(ns.map(n=>n.style.fill))]);
 expect(fills).toContain('rgb(209, 216, 228)');
 expect(fills).not.toContain('rgb(217, 72, 15)');
});

const recipe={id:'r-1',date:daysAgo(3),name:'Chili',servings:4,cooked:1200,ingredients:[{name:'Beef',grams:500,kcal:1000,protein:100,fat:60}]};

test('a recipe with an empty or 0 amount is not logged, and switching to grams converts the amount',async({page})=>{
 await openApp(page,{journal:{recipes:[recipe]},hash:'#calories'});
 const card=page.locator('#recipes'),amount=card.locator('[name="recipe-amount-r-1"]');
 for(const v of ['','0']){
  await amount.fill(v);
  await card.locator('[data-action="recipe-log:r-1"]').click();
  await expect(page.locator('#toast')).toContainText('above 0');
 }
 expect((await storedJournal(page))?.calories??[]).toEqual([]);
 await amount.fill('1');
 await card.locator('[name="recipe-unit-r-1"]').selectOption('g');
 // One serving of a 1,200 g dish that makes 4 is 300 g.
 await expect(amount).toHaveValue('300');
 await card.locator('[data-action="recipe-log:r-1"]').click();
 await expect(page.locator('#toast')).toContainText('Logged Chili');
 const [entry]=(await storedJournal(page)).calories;
 expect(entry).toMatchObject({kcal:250,description:'Chili · 300 g'});
 // Back to servings converts again; a number typed before picking a unit is kept as typed.
 await card.locator('[name="recipe-unit-r-1"]').selectOption('serving');
 await expect(amount).toHaveValue('1');
 await amount.fill('150');
 await card.locator('[name="recipe-unit-r-1"]').selectOption('g');
 await expect(amount).toHaveValue('150');
});

const oats={id:'f-1',date:daysAgo(3),name:'Oats',kcal:150,protein:5};

test('My foods: an empty servings box is refused, and the box has a visible label',async({page})=>{
 await openApp(page,{journal:{foods:[oats]},hash:'#calories'});
 const card=page.locator('#my-foods'),box=card.locator('[name="servings-f-1"]'),label=card.locator('label.servings',{has:page.locator('[name="servings-f-1"]')});
 await expect(label).toContainText('Servings');
 await expect(label).toBeVisible();
 await box.fill('');
 await card.locator('[data-action="food-log:f-1"]').click();
 await expect(page.locator('#toast')).toContainText('servings above 0');
 expect((await storedJournal(page))?.calories??[]).toEqual([]);
});

test('Log again copies the meal and leaves focus on the amount, not on Save',async({page})=>{
 await openApp(page,{journal:{calories:[{id:'c-1',date:daysAgo(1),kcal:420,protein:30,description:'Porridge',meal:'breakfast'}]},hash:'#calories'});
 await page.locator('#main [data-action="add-calories"]').first().click();
 const d=page.locator('#modal');
 await d.getByRole('button',{name:/^Porridge/}).click();
 await expect(d.locator('[name=meal]')).toHaveValue('breakfast');
 await expect(d.getByLabel('Calories (kcal)')).toHaveValue('420');
 await expect(d.getByLabel('Calories (kcal)')).toBeFocused();
});

test('closing setup part-way keeps the answers already given',async({page})=>{
 await page.goto('/');
 const setup=page.locator('#modal');
 await expect(setup.getByText('Step 1 of 4 · Units')).toBeVisible();
 // Closed before any answer: setup is offered again next time.
 await page.keyboard.press('Escape');
 await expect(setup).toHaveJSProperty('open',false);
 expect(JSON.parse(await page.evaluate(k=>localStorage.getItem(k),PREFS_KEY))?.tourSeen).toBeFalsy();
 await page.reload();
 await expect(setup.getByText('Step 1 of 4 · Units')).toBeVisible();
 await setup.getByRole('radio',{name:/^Imperial/}).check();
 await setup.getByRole('button',{name:'Next'}).click();
 await setup.getByRole('checkbox',{name:'Barbell'}).check();
 await setup.getByRole('button',{name:'Next'}).click();
 await expect(setup.getByText('Step 3 of 4 · Training days')).toBeVisible();
 await page.keyboard.press('Escape');
 await expect(setup).toHaveJSProperty('open',false);
 const saved=await storedJournal(page);
 expect(saved.profile.units).toBe('imperial');
 expect(saved.profile.equipment).toEqual(expect.arrayContaining(['bodyweight','barbell']));
});

test('body weight in lb: the error quotes limits that are really accepted; photo upload says Caption',async({page})=>{
 await openApp(page,{journal:{profile:{units:'imperial'}},hash:'#body'});
 await page.locator('#main [data-action="add-weight"]').first().click();
 const d=page.locator('#modal');
 await d.getByLabel('Weight (lb)').fill('55');
 await d.locator('[type=submit]').click();
 await expect(d.locator('.error')).toContainText('between 55.2 and 881.8 lb');
 await d.getByLabel('Weight (lb)').fill('55.2');
 await d.locator('[type=submit]').click();
 await expect(d).toHaveJSProperty('open',false);
 await page.locator('#main [data-action="body-tab:photos"]').click();
 await page.locator('#main [data-action="add-photo"]').first().click();
 await expect(page.locator('#modal').getByLabel('Caption (optional)')).toBeVisible();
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

test('the sidebar footer (theme, Lock) stays inside the window',async({page,isMobile})=>{
 await openApp(page,{journal:sampleJournal()});
 if(isMobile){await page.getByRole('button',{name:'More'}).click();await expect(page.locator('.menu-toggle')).toHaveAttribute('aria-expanded','true')}
 const theme=page.locator('.sidebar [data-action="theme"]');
 await expect(theme).toBeVisible();
 const box=await theme.boundingBox(),h=page.viewportSize().height;
 expect(box.y+box.height).toBeLessThanOrEqual(h);
 await expect(theme).toBeInViewport({ratio:1});
});

test('repeated row buttons name the item they act on',async({page})=>{
 await openApp(page,{journal:{...sampleJournal(),foods:[oats],recipes:[recipe]},hash:'#calories'});
 await expect(page.getByRole('button',{name:'Log Oats',exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'Delete Oats',exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'Edit Chili',exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'Edit Chicken rice bowl',exact:true})).toBeVisible();
 await go(page,'body');
 await expect(page.locator('#main').getByRole('button',{name:/^Delete weight, /})).toHaveCount(1);
});
