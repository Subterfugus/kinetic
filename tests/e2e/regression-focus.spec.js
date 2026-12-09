import {test,expect,openApp} from './fixtures.js';
const today=()=>new Date().toLocaleDateString('en-CA');
const set=(id,load,reps,o={})=>({id,reps,load,duration:0,distance:0,resistance:'',rpe:null,rir:null,warmup:false,done:false,...o});
const live=(sets=[set('a',80,8,{done:true,rir:2}),set('b',80,8)])=>({id:'d-1',name:'Live',date:today(),startedAt:Date.now(),notes:'',restSeconds:120,exercises:[{id:'i-1',exerciseId:'bench-press',sets,targetReps:8,range:[6,10],targetRir:2,rest:210,targetLoad:80,targetDuration:null,superset:'',notes:''}]});
const failNextWrite=page=>page.evaluate(()=>{const put=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(){IDBObjectStore.prototype.put=put;throw new DOMException('quota','QuotaExceededError')}});
test.describe('failed saves while typing',()=>{
 test.use({allowedConsoleErrors:[/quota|QuotaExceeded/]});
 for(const [label,sel,open] of [['session notes','[data-draft-field="notes"]',false],['exercise notes','[data-item-field="notes"]',true],['reps','[data-set="b"] [data-set-field="reps"]',false]]){
  test('focus stays in '+label+' after a failed save',async({page})=>{
   await openApp(page,{journal:{draft:live()},hash:'#training'});
   const f=page.locator(sel);
   if(open)await f.evaluate(el=>el.closest('details').open=true);
   await f.focus();
   await failNextWrite(page);
   await page.keyboard.type('9');
   await expect(page.locator('#toast')).toContainText('could not be saved');
   await expect(page.locator(sel)).toBeFocused();
  });
 }
});
