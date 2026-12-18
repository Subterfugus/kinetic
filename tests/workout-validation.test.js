// What a workout, a set and a routine may hold.
import test from 'node:test';
import assert from 'node:assert/strict';
import {validateDraft,validateState} from '../dist/validation.js';
import {initialState} from '../dist/store.js';
import {itemFor} from '../dist/training.js';
import {workSets} from '../dist/science.js';

const set=o=>({id:'s',reps:8,load:60,duration:0,distance:0,rpe:null,rir:2,warmup:false,done:true,...o});

const draft=o=>({id:'d1',name:'Workout',date:'2026-10-01',startedAt:Date.now(),notes:'',restSeconds:120,exercises:[{id:'i1',exerciseId:'bench-press',notes:'',superset:'',targetReps:8,sets:[set({done:false})]}],...o});

test('Draft target fields must be numbers, and the edit marker a record id',()=>{
 assert.doesNotThrow(()=>validateDraft(draft(),{editing:true}));
 assert.throws(()=>validateDraft(draft({exercises:[{...draft().exercises[0],targetReps:'<img src=x onerror=alert(1)>'}]}),{editing:true}));
 assert.throws(()=>validateDraft(draft({exercises:[{...draft().exercises[0],targetDuration:'30"><script>'}]}),{editing:true}));
 assert.throws(()=>validateDraft(draft({editingId:'../bad id'}),{editing:true}));
 assert.throws(()=>validateDraft(draft({scheduleId:'../bad id'})));
 assert.doesNotThrow(()=>validateState({...initialState(),sessions:[draft({scheduleId:'removed-occurrence'})]}));
 assert.throws(()=>validateDraft(draft({startedAt:'yesterday'}),{editing:true}));
});

test('An RPE/RIR mismatch on a set that was never ticked does not block finishing',()=>{
 const d=draft({exercises:[{...draft().exercises[0],sets:[set({id:'a'}),set({id:'b',done:false,rpe:9,rir:4})]}]});
 assert.doesNotThrow(()=>validateDraft(d));
 const ticked=draft({exercises:[{...draft().exercises[0],sets:[set({id:'a',rpe:9,rir:4})]}]});
 assert.throws(()=>validateDraft(ticked),/effort and the reps left don’t match/);
});

test('routines may carry workout notes up to 1000 characters',()=>{
 const s=initialState(),r=notes=>({id:'r1',name:'Push',notes,restSeconds:90,exercises:[{exerciseId:'bench-press',sets:3,reps:8}]});
 s.routines=[r('Warm up the shoulders first')];
 assert.equal(validateState(s).routines[0].notes,'Warm up the shoulders first');
 s.routines=[r('x'.repeat(1001))];
 assert.throws(()=>validateState(s),/Routine notes/);
 s.routines=[r(42)];
 assert.throws(()=>validateState(s));
});

test('Static holds have no phantom repetitions and require actual duration',()=>{
 const item=itemFor('plank',2,10,60);
 assert.equal(item.targetDuration,60);assert.equal(item.sets[0].reps,0);assert.equal(item.sets[0].duration,0);assert.equal(item.sets[0].load,null);
 item.sets[0].done=true;
 const draft={id:'draft',name:'Hold',date:'2026-10-08',restSeconds:120,notes:'',exercises:[item]};
 assert.throws(()=>validateDraft(draft,{requireTracking:true}));assert.equal(workSets(item).length,0);
 item.sets[0].duration=45;validateDraft(draft,{requireTracking:true});assert.equal(workSets(item).length,1);
 assert.equal(itemFor('dead-bug',2,10).sets[0].reps,10);
});

const bareSet=overrides=>({id:'set',reps:7,load:60,duration:0,distance:0,rpe:null,rir:2,warmup:false,done:true,...overrides});

const session=(date,sets,targetReps=5)=>({id:date,name:'Regression fixture',date,notes:'',restSeconds:120,exercises:[{id:'item',exerciseId:'bench-press',targetReps,notes:'',superset:'',sets}]});

test('Partial draft effort edits remain restorable while completed sessions stay strict',()=>{
 const state=initialState();state.draft=session('2026-10-01',[bareSet({rpe:9,rir:0})]);validateState(state);
 assert.throws(()=>validateDraft(state.draft));state.sessions=[state.draft];state.draft=null;assert.throws(()=>validateState(state));
});
