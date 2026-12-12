// Cardio and recovery logs.
import {test,openApp,today,expect,sampleJournal,daysAgo,go} from './fixtures.js';

test('one activity in the last 7 days is not called "activities"',async({page})=>{
 await openApp(page,{journal:{cardio:[{id:'r1',date:today(),type:'Running',duration:25,distance:5,intensity:'vigorous',hr:null,met:null,note:''}]},hash:'#cardio'});
 await expect(page.locator('.metric').filter({hasText:'Last 7 days'})).toContainText('1 recorded activity');
});

test('the Sleep tile names the night by date, and charts caption their unit',async({page})=>{
 const journal={...sampleJournal(),wellbeing:[{id:'wb-1',date:daysAgo(3),sleep:7.5,steps:null,energy:null,soreness:null,recovery:null,note:''}],
  weights:[{id:'w-1',date:daysAgo(9),kg:82,note:''},{id:'w-2',date:daysAgo(5),kg:81.6,note:''},{id:'w-3',date:daysAgo(1),kg:81.4,note:''}]};
 await openApp(page,{journal,hash:'#cardio'});
 const label=await page.evaluate(async d=>(await import('/ui.js')).dateLabel(d),daysAgo(3));
 const tile=page.locator('.metric',{hasText:'Sleep · latest'});
 await expect(tile.locator('.metric-foot')).toContainText(label);
 await expect(tile).not.toContainText(daysAgo(3));
 await go(page,'body');
 await expect(page.locator('.chart-block .chart-unit').first()).toHaveText('kg');
});

test('cardio pace reads as minutes and seconds',async({page})=>{
 const journal={...sampleJournal(),cardio:[{id:'c-1',date:daysAgo(1),type:'Running',duration:27,distance:5,intensity:'moderate',hr:null,met:null,note:''}]};
 await openApp(page,{journal,hash:'#cardio'});
 await expect(page.locator('#main')).toContainText('5:24 /km');
});
