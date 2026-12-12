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
