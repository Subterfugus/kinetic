// Fixes from the visual sweep: chart keyboard stops and label size, and pages that fit a phone at 200% text.
import {test,expect,openApp,go,sampleJournal,daysAgo} from './fixtures.js';

const weighIns=n=>Array.from({length:n},(_,i)=>({id:'w-'+i,date:daysAgo(n-1-i),kg:+(84-i*.05).toFixed(1),note:''}));

test('a chart is one tab stop, and the arrow keys move between its points',async({page})=>{
 await openApp(page,{journal:{...sampleJournal(),bodyfat:weighIns(60).map(w=>({id:w.id,date:w.date,percentage:+(w.kg/4).toFixed(1),method:'Bioimpedance scale',uncertainty:null,note:''}))},hash:'#body'});
 await page.getByRole('button',{name:'Body composition'}).click();
 const chart=page.locator('#main svg.chart').first(),points=chart.locator('[data-chart-tip][tabindex]');
 await expect(points).toHaveCount(60);
 await expect(chart.locator('[data-chart-tip][tabindex="0"]')).toHaveCount(1);
 await points.last().focus();
 await page.keyboard.press('ArrowLeft');
 await expect(points.nth(58)).toBeFocused();
 await expect(points.nth(58)).toHaveAttribute('tabindex','0');
 await expect(points.last()).toHaveAttribute('tabindex','-1');
 await page.keyboard.press('Home');
 await expect(points.first()).toBeFocused();
 await page.keyboard.press('End');
 await expect(points.last()).toBeFocused();
});

test('weekly charts keep unlogged dates empty and expose recorded values from the keyboard and track',async({page})=>{
 const journal=sampleJournal();
 journal.calories.push({...journal.calories[0],id:'earlier',date:daysAgo(3),kcal:1750,protein:110});
 journal.calorieDays=[daysAgo(3)];
 await openApp(page,{journal,hash:'#calories'});
 const week=page.locator('[data-action="calorie-period:7"]');
 await week.click();
 const history=page.locator('section.card').filter({has:week}).locator('.chart-block');
 await expect(history.locator('.track')).toHaveCount(7);
 await expect(history.locator('.bar')).toHaveCount(2);
 await expect(history.locator('.bar.partial')).toHaveCount(1);
 await expect(history.locator('.data-table tbody tr')).toHaveCount(2);
 const protein=page.locator('.week-average').filter({hasText:'Protein'});
 await expect(protein.locator('.bar[tabindex="0"]')).toHaveCount(1);
 await protein.locator('.bar').last().focus();
 await expect(protein.locator('.chart-readout')).toContainText('42 g · Partial');
 await page.keyboard.press('ArrowLeft');
 await expect(protein.locator('.chart-readout')).toContainText('110 g · Complete');
 await history.locator('.track').last().click({position:{x:5,y:8}});
 await expect(history.locator('.chart-readout')).toContainText('640 kcal/day · Partial');
 await page.locator('[data-action="calorie-period:30"]').click();
 await expect(history.locator('.track')).toHaveCount(0);
 await expect(history.locator('.bar[rx]')).toHaveCount(2);
});

test('chart labels render at a readable size on phones and desktops',async({page})=>{
 await openApp(page,{journal:{...sampleJournal(),weights:weighIns(30)},hash:'#body'});
 const sizes=await page.locator('#main svg.chart').evaluateAll(svgs=>svgs.filter(s=>s.clientWidth).map(s=>{const t=s.querySelector('text');return parseFloat(getComputedStyle(t).fontSize)*s.clientWidth/s.viewBox.baseVal.width}));
 expect(sizes.length).toBeGreaterThan(0);
 for(const px of sizes)expect(px).toBeGreaterThanOrEqual(11);
});

test('pages fit a phone screen at 200% text, with no sideways scroll',async({page},info)=>{
 test.skip(info.project.name!=='phone','phone width only');
 await openApp(page,{journal:{...sampleJournal(),weights:weighIns(30)},hash:'#overview'});
 await page.addStyleTag({content:':root{font-size:32px!important}'});
 for(const route of ['overview','plan','body','progress','settings']){
  await go(page,route);
  const [scroll,width]=await page.evaluate(()=>[document.scrollingElement.scrollWidth,document.scrollingElement.clientWidth]);
  expect(scroll,route).toBeLessThanOrEqual(width+1);
 }
});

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
