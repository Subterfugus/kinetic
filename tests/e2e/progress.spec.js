// Progress holds what Insights used to repeat: sets per muscle this week, and calories next to body weight.
import {test,expect,openApp,go,sampleJournal,daysAgo} from './fixtures.js';

const journal=()=>({...sampleJournal(),
 calories:Array.from({length:10},(_,i)=>({id:'c'+i,date:daysAgo(i+1),kcal:2000,description:'Food'})),calorieDays:Array.from({length:8},(_,i)=>daysAgo(i+1)),
 weights:Array.from({length:10},(_,i)=>({id:'w'+i,date:daysAgo(i*2),kg:80,note:''}))});

test('an old #insights link opens Progress, and the menu has no Insights',async({page})=>{
 await openApp(page,{journal:journal(),hash:'#insights'});
 await expect(page.locator('#main h1')).toHaveText('Progress');
 await expect(page).toHaveTitle('Kinetic · Progress');
 await expect(page.locator('.nav a[aria-current="page"]')).toHaveAttribute('href','#progress');
 await expect(page.locator('.nav a[href="#insights"]')).toHaveCount(0);
});

test('sets per muscle for the last 7 days count an assisting set as half',async({page})=>{
 await openApp(page,{journal:journal(),hash:'#progress'});
 const row=name=>page.locator('.volume-row').filter({hasText:name}).locator('.mono');
 await expect(row('Chest')).toHaveText('2');
 await expect(row('Triceps')).toHaveText('1');
 await expect(page.locator('#main')).not.toContainText(/hard set|direct set|primary set/i);
});

test('calories sit under body weight, from complete days only',async({page})=>{
 await openApp(page,{journal:journal(),hash:'#progress'});
 const card=page.locator('.card').filter({has:page.getByRole('heading',{name:'Body weight',exact:true})});
 await expect(card.locator('svg.progress-chart')).toHaveCount(2);
 await expect(card.locator('table').last().locator('tbody tr').last()).toContainText('2,000');
});

test('Body draws the same weight chart as Progress',async({page})=>{
 await openApp(page,{journal:journal(),hash:'#progress'});
 const legend=()=>page.locator('.card').filter({has:page.getByRole('heading',{name:/^(Body weight|Weight history)$/})}).locator('.chart-legend').first().innerText();
 const progress=await legend();
 await go(page,'body');await expect(page.locator('#main h1')).toHaveText('Body');
 expect(await legend()).toBe(progress);
});

test('weekly calorie tracks keep gaps, readable dates and accurate readouts at 200% text',async({page})=>{
 const data=journal();
 data.calories.push({id:'early',date:daysAgo(24),kcal:1800,description:'Food'});
 data.calorieDays=[daysAgo(24),daysAgo(1)];
 await openApp(page,{journal:data,hash:'#progress'});
 await page.addStyleTag({content:':root{font-size:32px!important}'});
 await page.locator('[data-action="progress-range:28"]').click();
 const block=page.locator('.pchart').filter({has:page.locator('svg[aria-label^="Calories a day"]')});
 await expect(block.locator('.track')).toHaveCount(4);
 await expect(block.locator('.bar')).toHaveCount(2);
 await expect(block.locator('tbody tr')).toHaveCount(2);
 const layout=await block.locator('svg').evaluate(svg=>{
  const tick=svg.querySelector('.gridline + text'),date=svg.querySelector('.bin-date');
  return {gap:date.getBoundingClientRect().top-tick.getBoundingClientRect().bottom,
   font:parseFloat(getComputedStyle(date).fontSize)*svg.getScreenCTM().a};
 });
 expect(layout.gap).toBeGreaterThanOrEqual(-1);
 expect(layout.font).toBeGreaterThan(23);
 await block.locator('.bar').first().click();
 await expect(block.locator('.chart-readout')).toContainText('1,800 kcal');
 await block.locator('svg').focus();
 await page.keyboard.press('ArrowRight');
 await expect(block.locator('.chart-readout')).toContainText('2,000 kcal');
});
