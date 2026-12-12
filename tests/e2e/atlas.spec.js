// Muscle atlas: tapping (or keyboard-selecting) a muscle shows its details and logged work.
import {test,expect,openApp,sampleJournal} from './fixtures.js';

test('tapping a muscle shows its details',async({page})=>{
 await openApp(page,{journal:sampleJournal(),hash:'#anatomy'});
 const model=page.locator('#anatomy-model');
 await expect(model.locator('svg[role="group"]')).toBeVisible();
 const panel=page.locator('#muscle-panel');
 // The chest is selected by default.
 await expect(panel.locator('h2').first()).toHaveText('Pectoralis major');

 await model.getByRole('button',{name:'Rectus femoris · left'}).click();
 await expect(panel.locator('h2').first()).toHaveText('Rectus femoris');
 await expect(panel.getByRole('heading',{name:'Exercises'})).toBeVisible();
 await expect(page.getByLabel('Select a muscle')).toHaveValue('rectus-femoris');
 // The name shows once, not again in a summary under the figure.
 await expect(page.locator('#main').getByRole('heading',{name:'Rectus femoris'})).toHaveCount(1);
 // Nothing trains the quads in the seeded journal.
 await expect(panel.locator('.row').filter({hasText:'Last 7 days'}).first()).toContainText('0 sets');
});

test('a muscle can be chosen from the keyboard and reflects logged sets',async({page})=>{
 await openApp(page,{journal:sampleJournal(),hash:'#anatomy'});
 const model=page.locator('#anatomy-model');
 await model.getByRole('button',{name:'Rectus femoris · left'}).click();
 const chest=model.getByRole('button',{name:'Pectoralis major · left'});
 await chest.focus();
 await page.keyboard.press('Enter');
 const panel=page.locator('#muscle-panel');
 await expect(panel.locator('h2').first()).toHaveText('Pectoralis major');
 // Two completed bench-press sets two days ago count as two chest sets this week.
 await expect(panel.locator('.row').filter({hasText:'Last 7 days'}).first().locator('strong')).toHaveText('2 sets on 1 day');
 await expect(panel.getByText('Barbell bench press').first()).toBeVisible();
});

test('the back view swaps the figure',async({page})=>{
 await openApp(page,{hash:'#anatomy'});
 await page.getByRole('button',{name:'Back',exact:true}).click();
 await expect(page.getByRole('button',{name:'Back',exact:true})).toHaveAttribute('aria-pressed','true');
 await expect(page.locator('#anatomy-model svg')).toHaveAttribute('aria-label','back superficial musculature');
 await page.locator('#anatomy-model').getByRole('button',{name:'Latissimus dorsi · left'}).click();
 await expect(page.locator('#muscle-panel h2').first()).toHaveText('Latissimus dorsi');
});

test('a muscle that only assists counts half a set per set',async({page})=>{
 await openApp(page,{journal:sampleJournal(),hash:'#anatomy'});
 await page.getByLabel('Select a muscle').selectOption({label:'Triceps brachii · long head'});
 const panel=page.locator('#muscle-panel');
 await expect(panel.locator('.row').filter({hasText:'Last 7 days'}).locator('strong')).toHaveText('1 set on 1 day');
 await expect(panel).toContainText('1 set (assisting in 2)');
});

test('the figure moves and zooms from the keyboard',async({page})=>{
 await openApp(page,{hash:'#anatomy'});
 const stage=page.locator('#anatomy-stage'),model=page.locator('#anatomy-model'),style=()=>model.evaluate(m=>m.style.transform);
 await expect(model.locator('svg')).toBeVisible();
 await stage.focus();
 await page.keyboard.press('ArrowRight');await page.keyboard.press('ArrowDown');
 await expect.poll(style).toBe('translate(30px, 30px) scale(1)');
 await page.keyboard.press('0');
 await page.keyboard.press('+');
 await expect.poll(style).toContain('scale(1.2)');
 await page.keyboard.press('-');await page.keyboard.press('-');
 await expect.poll(style).toContain('scale(0.8)');
 await page.keyboard.press('0');
 await expect.poll(style).toBe('translate(0px, 0px) scale(1)');
});

test('Next keeps the focus and names the new muscle',async({page})=>{
 await openApp(page,{hash:'#anatomy'});
 const next=page.getByRole('button',{name:'Next muscle'}),name=page.locator('#muscle-name h2');
 await next.click();
 await expect(name).not.toHaveText('Pectoralis major');
 await expect(next).toBeFocused();
});

test('atlas Previous from a muscle not on this side goes to the last muscle in the list',async({page,isMobile})=>{
 test.skip(!isMobile,'The Previous and Next buttons are in the phone layout.');
 await openApp(page,{journal:{},hash:'#anatomy'});
 const sel=page.locator('[name="atlas-muscle"]');
 await expect(sel).toBeVisible();
 // Pick a back-only muscle, then switch to the front view.
 const back=await page.evaluate(async()=>{const m=await (await fetch('/assets/muscle-map.json')).json();const f=new Set(m.views.front.muscles.map(x=>x.muscleId));const b=m.views.back.muscles.map(x=>x.muscleId).filter(x=>!f.has(x));const fl=[...new Map(m.views.front.muscles.map(x=>[x.muscleId,x.name])).entries()].sort((a,b)=>a[1].localeCompare(b[1]));return {back:b[0],lastFront:fl.at(-1)[0]}});
 await sel.selectOption(back.back);
 await page.locator('[data-action="atlas-step:-1"]').first().click();
 await expect(sel).toHaveValue(back.lastFront);
});

test('the atlas legend uses the colours the overlay paints',async({page})=>{
 await openApp(page,{hash:'#anatomy'});
 await page.getByLabel('Overlay').selectOption('volume');
 const swatches=page.locator('.legend .swatch');
 await expect(page.locator('.legend')).toContainText('12+ sets');
 for(const [theme,none,full] of [['light','rgb(201, 210, 226)','rgb(26, 95, 208)'],['dark','rgb(72, 83, 105)','rgb(76, 154, 255)']]){
  await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);
  await expect(swatches.first()).toHaveCSS('background-color',none);
  await expect(swatches.last()).toHaveCSS('background-color',full);
  // With nothing logged, every mapped muscle is painted the legend's "0" colour.
  const fills=()=>page.locator('#anatomy-model [data-muscle]').evaluateAll(ns=>[...new Set(ns.map(n=>getComputedStyle(n).fill))]);
  await expect.poll(fills).toEqual([none]);
 }
});
