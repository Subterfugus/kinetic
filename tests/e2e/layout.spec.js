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
