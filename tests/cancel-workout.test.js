// The cancel handler without a browser: what it clears, what Undo puts back, and when it asks first.
import test from 'node:test';
import assert from 'node:assert/strict';
import {trainingAction,cancelButton,tickedSets} from '../dist/training.js';

const draft=(done=[],o={})=>({id:'d-1',name:'Live',exercises:[{id:'i-1',exerciseId:'bench-press',sets:done.map((d,i)=>({id:'s'+i,done:d}))}],...o});
// A page with only a toast (its Undo button is kept) and a context that records what happens.
function setup(d){
 const toasts=[],asked=[],calls=[];let undo=null;
 const node=()=>({dataset:{},classList:{add(){},remove(){},toggle(){},contains:()=>false},setAttribute(){},append(){},contains:()=>false,querySelector:()=>null,addEventListener(type,fn){if(type==='click')undo=fn},set textContent(v){toasts.push(v)}});
 const t=node();globalThis.document={querySelector:s=>s==='#toast'?t:null,createElement:node,activeElement:null};globalThis.location={hash:'#overview'};
 const C={state:{draft:d},ui:{equipmentToday:['dumbbell']},save:async m=>{if(C.fail)throw Error('full');calls.push('save:'+m)},stopRest:()=>calls.push('stopRest'),
  confirm:(title,text,fn,opts)=>{const close={};asked.push({title,text,fn,opts,close});return {querySelector:()=>close}}};
 return {C,toasts,asked,calls,undo:()=>undo()};
}

test('nothing ticked: cancels at once, clears the equipment and the timer; Undo restores both',async()=>{
 const d=draft([false,false]),s=setup(d);
 await trainingAction('cancel-workout','',s.C);
 assert.equal(s.asked.length,0);assert.equal(s.C.state.draft,null);assert.equal(s.C.ui.equipmentToday,null);
 assert.ok(s.calls.includes('stopRest'));assert.ok(s.toasts.includes('Workout cancelled'));
 await s.undo();
 assert.equal(s.C.state.draft,d);assert.deepEqual(s.C.ui.equipmentToday,['dumbbell']);
});

test('Undo never replaces a workout started meanwhile',async()=>{
 const s=setup(draft([false])),next=draft([false],{id:'d-2'});
 await trainingAction('cancel-workout','',s.C);
 s.C.state.draft=next;await s.undo();
 assert.equal(s.C.state.draft,next);assert.match(s.toasts.at(-1),/Another workout is open/);
});

test('ticked sets, warm-ups included, are counted in one question',async()=>{
 const d=draft([true,true,false]),s=setup(d);assert.equal(tickedSets(d),2);
 await trainingAction('cancel-workout','',s.C);
 assert.equal(s.C.state.draft,d);assert.equal(s.asked.length,1);
 assert.equal(s.asked[0].text,'2 logged sets will be deleted.');assert.equal(s.asked[0].opts.submit,'Cancel workout');assert.equal(s.asked[0].close.textContent,'Keep workout');
 await s.asked[0].fn();assert.equal(s.C.state.draft,null);
});

test('an edit is named as one and says the saved session stays',async()=>{
 const s=setup(draft([true],{editingId:'s-1'}));
 assert.match(cancelButton(s.C.state.draft),/Cancel edit/);assert.match(cancelButton(draft()),/Cancel workout/);
 await trainingAction('cancel-workout','',s.C);
 assert.match(s.asked[0].text,/saved session stays/);assert.equal(s.asked[0].opts.submit,'Cancel edit');
 await s.asked[0].fn();assert.ok(s.toasts.includes('Edit cancelled. The saved session is unchanged.'));
});

test('with no workout open it does nothing',async()=>{
 const s=setup(null);assert.equal(await trainingAction('cancel-workout','',s.C),true);assert.deepEqual(s.calls,[]);
});
