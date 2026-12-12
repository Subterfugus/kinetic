// Body and Goals describe a goal weight with one calculation.
import {test,expect,openApp,go,daysAgo} from './fixtures.js';

const goal={id:'g1',date:daysAgo(80),type:'weight',target:78,start:84,deadline:null,achieved:null,note:''};
const weights=f=>Array.from({length:40},(_,i)=>({id:'w'+i,date:daysAgo(i*2),kg:+f(i*2).toFixed(1),note:''}));
const cases={
 'a steady loss':weights(d=>81+d*.04),
 // Down over 12 weeks but up in the last four: Body used to say it was not moving toward the target while Goals gave weeks.
 'a recent uptick':weights(d=>d<24?81.6-d*.03:81+(d-24)*.06),
 'the wrong way':weights(d=>84-d*.04)
};
for(const [name,w] of Object.entries(cases))test('Body and Goals agree: '+name,async({page})=>{
 await openApp(page,{journal:{weights:w,goals:[goal]},hash:'#goals'});
 const text=await page.locator('.goal-proj').innerText();
 await go(page,'body');
 await expect(page.locator('#main h1')).toHaveText('Body');
 await expect(page.locator('.goal-proj')).toHaveText(text);
 if(name==='the wrong way')expect(text).toContain('not moving toward');else expect(text).toContain('weeks');
});
