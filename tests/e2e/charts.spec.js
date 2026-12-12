// Charts on a phone: readable labels, the data table and comparison bars.
import {test,daysAgo,openApp,sampleJournal,expect} from './fixtures.js';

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

test('a chart’s data table fits a phone screen instead of scrolling sideways',async({page},info)=>{
 test.skip(info.project.name!=='phone','phone width only');
 await openApp(page,{journal:sampleJournal(),hash:'#body'});
 const details=page.locator('#main .chart-table').first();
 // Out of sight until the keyboard reaches it.
 await details.locator('summary').focus();
 await page.keyboard.press('Enter');
 const [table,wrap]=await details.evaluate(d=>[d.querySelector('table').scrollWidth,d.querySelector('.table-wrap').clientWidth]);
 expect(table).toBeLessThanOrEqual(wrap);
});

test('comparison bars share one track width, so their target ticks line up',async({page})=>{
 await openApp(page,{hash:'#overview'});
 const w=await page.evaluate(async()=>{const m=await import('/coach-blocks.js'),{initialState}=await import('/store.js');
  const p=m.parseCard({type:'chart',raw:JSON.stringify({title:'Sets',unit:'sets',bars:[{label:'Hamstrings',value:0,target:10},{label:'Chest',value:14.5,target:10},{label:'Calves',value:4.5,target:10}]})});
  const div=document.createElement('div');div.innerHTML=m.renderCard(p,'r',{state:initialState(),today:'2026-12-09'});document.querySelector('#main').prepend(div);
  return [...div.querySelectorAll('.coach-bar-track')].map(t=>Math.round(t.getBoundingClientRect().width))});
 expect(w).toHaveLength(3);
 expect(new Set(w).size).toBe(1);
});
