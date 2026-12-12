// Integration review of the eleven merged branches (after 1.15.11): the new features against the visual sweep's rules
// (44 px touch targets, readable chart labels) and against Delete all.
import {test,expect,openApp,sampleJournal,storedJournal,daysAgo} from './fixtures.js';

const KEY='sk-ant-api03-'+'m'.repeat(40);
const cors={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'POST, OPTIONS'};
const ESTIMATE={is_food:true,name:'Eggs on toast',note:'',confidence:'medium',assumptions:[],questions:[],items:[
 {name:'Fried egg',portion:'2 large (100 g)',grams:100,kcal:180,kcal_low:150,kcal_high:220,protein:12.6,carbs:.8,fat:14,fiber:0,confidence:'medium'},
 {name:'Toast',portion:'2 slices (70 g)',grams:70,kcal:190,kcal_low:170,kcal_high:210,protein:6.5,carbs:34,fat:2.3,fiber:2.8,confidence:'medium'}]};
// One streamed text block holding `text`, as the Messages API sends it.
function sse(text,model){
 const ev=(type,data)=>`event: ${type}\ndata: ${JSON.stringify({type,...data})}\n\n`;
 return ev('message_start',{message:{id:'msg_r',type:'message',role:'assistant',model,content:[],stop_reason:null,stop_sequence:null,usage:{input_tokens:10,output_tokens:0,cache_creation_input_tokens:0,cache_read_input_tokens:0}}})
  +ev('content_block_start',{index:0,content_block:{type:'text',text:''}})+ev('content_block_delta',{index:0,delta:{type:'text_delta',text}})+ev('content_block_stop',{index:0})
  +ev('message_delta',{delta:{stop_reason:'end_turn',stop_sequence:null},usage:{output_tokens:20}})+ev('message_stop',{});
}
// Visible controls in `scope` shorter (or, for icon buttons, narrower) than 44 px. Checkboxes and inline text links are left out.
const smallTargets=(page,scope)=>page.locator(scope).evaluate(root=>[...root.querySelectorAll('button,input:not([type=hidden]):not([type=checkbox]):not([type=radio]),select,textarea')].filter(el=>{const b=el.getBoundingClientRect();return b.width&&b.height&&!el.closest('[hidden]')&&!el.classList.contains('text-link')&&(b.height<43.5||b.width<43.5)}).map(el=>`${el.className||el.tagName} ${el.getAttribute('aria-label')||el.textContent.trim().slice(0,20)} ${Math.round(el.getBoundingClientRect().width)}×${Math.round(el.getBoundingClientRect().height)}`));

test('on a touch screen, the recipe and meal-estimate controls reach 44 px like the rest of the app',async({page},info)=>{
 test.skip(info.project.name!=='phone','touch screens only');
 await page.route('https://api.anthropic.com/**',route=>{const req=route.request();if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:cors});const body=JSON.parse(req.postData()||'{}');return route.fulfill({status:200,headers:{...cors,'content-type':'text/event-stream'},body:sse(JSON.stringify(ESTIMATE),body.model)})});
 const recipe={id:'r-1',date:daysAgo(3),name:'Chili',servings:4,cooked:1200,ingredients:[{name:'Beef',grams:500,kcal:1000,protein:100,fat:60}]};
 await openApp(page,{journal:{...sampleJournal(),recipes:[recipe]},hash:'#calories'});
 // The recipe's unit picker sits beside 44 px buttons.
 expect(await smallTargets(page,'#recipes')).toEqual([]);
 await page.evaluate(async key=>{const ai=await import('/ai.js');await ai.saveSettings({provider:'anthropic',apiKey:key,model:'claude-opus-5-5',effort:'high'},null)},KEY);
 await page.reload();await expect(page.locator('#main h1').first()).toBeVisible();
 await page.locator('#main').getByRole('button',{name:'Estimate a meal'}).click();
 const d=page.locator('#modal'),jpeg=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=64;c.height=48;return c.toDataURL('image/jpeg').split(',')[1]});
 await d.locator('#meal-ai-files').setInputFiles([{name:'a.jpg',mimeType:'image/jpeg',buffer:Buffer.from(jpeg,'base64')}]);
 await expect(d.getByRole('button',{name:'Remove photo 1'})).toBeVisible();
 expect(await smallTargets(page,'#modal .meal-ai-photos')).toEqual([]);
 await d.getByLabel('What did you eat?').fill('2 eggs on toast');
 await d.getByRole('button',{name:'Estimate'}).click();
 await expect(d.locator('.meal-ai-item')).toHaveCount(2);
 // Each item's name, remove button and portion slider.
 expect(await smallTargets(page,'#modal .meal-ai-items')).toEqual([]);
});

test('on a phone, the recipe totals read as two short lines, not a label stretched by the row rule',async({page},info)=>{
 test.skip(info.project.name!=='phone','phone width only');
 const recipe={id:'r-1',date:daysAgo(3),name:'Chili',servings:4,cooked:1200,ingredients:[{name:'Beef',grams:500,kcal:1000,protein:100,fat:60}]};
 await openApp(page,{journal:{...sampleJournal(),recipes:[recipe]},hash:'#calories'});
 await page.locator('[data-action="recipe-edit:r-1"]').click();
 const rows=page.locator('#modal .recipe-totals .row');
 await expect(rows).toHaveCount(2);
 // The sweep's phone rule gave a row's first child a 9rem flex basis, which in these column rows made "Whole recipe" 144 px tall.
 for(const h of await rows.evaluateAll(rs=>rs.map(r=>r.firstElementChild.getBoundingClientRect().height)))expect(h).toBeLessThan(40);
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

test('a chart in a dialog has labels as readable as a chart on the page',async({page})=>{
 const water=Array.from({length:10},(_,i)=>({id:'w-'+i,date:daysAgo(i+1),ml:1500+i*50,at:null}));
 await openApp(page,{journal:{...sampleJournal(),water,profile:{name:'Sam',trackWater:true}},hash:'#overview'});
 await page.locator('#main [data-action="water-open"]').first().click();
 const chart=page.locator('#modal svg.chart');
 await expect(chart).toBeVisible();
 // Label size on screen: the CSS size in viewBox units times the chart's drawn-to-canvas ratio (as in layout.spec.js).
 const px=await chart.evaluate(s=>parseFloat(getComputedStyle(s.querySelector('text')).fontSize)*s.clientWidth/s.viewBox.baseVal.width);
 expect(px).toBeGreaterThanOrEqual(11);
});

test('Delete all also forgets the import memory: exercise-name choices and the last import',async({page})=>{
 await openApp(page,{journal:sampleJournal(),hash:'#settings'});
 await page.evaluate(async()=>{const s=await import('/store.js');await s.putRecord('state','import-memory',{map:{'bench press (barbell)':'bench-press'},last:{at:new Date().toISOString(),label:'Strong workouts',counts:{sessions:1},sessions:['s-1']}})});
 await page.locator('[data-action="reset-journal"]').click();
 await page.locator('#modal [name=confirm]').fill('DELETE');
 await page.locator('#modal [type=submit]').click();
 await expect(page.locator('#modal')).not.toBeVisible();
 await expect.poll(()=>page.evaluate(async()=>(await import('/store.js')).getRecord('state','import-memory'))).toBeUndefined();
});
