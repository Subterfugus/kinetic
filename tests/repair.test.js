// Salvaging a journal or backup with bad records.
import test from 'node:test';
import {initialState} from '../dist/store.js';
import assert from 'node:assert/strict';
import {validateState,repairState} from '../dist/validation.js';

test('repairState keeps every readable record and names what it leaves out',()=>{
 const s=initialState();
 s.weights=[{id:'a',date:'2026-01-01',kg:80},{id:'b',date:'2026-01-01',kg:81},{id:'c',date:'2026-01-02',kg:9999},{id:'d',date:'2026-01-03',kg:79}];
 s.calories=[{id:'x',date:'2026-01-01',kcal:500,description:'Lunch'},{id:'y',date:'not-a-date',kcal:1,description:''}];
 s.routines=[{id:'r1',name:'Empty',restSeconds:60,exercises:[]}];s.schedule=[{id:'s1',date:'2026-01-01',routineId:'r1'}];
 s.profile.age=5;s.fromNewerVersion=[1];s.draft={id:'broken'};
 assert.throws(()=>validateState(s));
 const {state,dropped,kept}=repairState(s);
 assert.deepEqual(state.weights.map(w=>w.id),['a','d'],'one weigh-in per date, and out-of-range readings left out');
 assert.deepEqual(state.calories.map(c=>c.id),['x']);
 assert.equal(state.schedule.length,0,'a schedule entry whose routine was left out goes too');
 assert.equal(state.profile.age,null,'an invalid setting falls back to its default');
 assert.equal(state.draft,null);
 assert.equal(kept,3);
 assert.ok(dropped.some(d=>d.includes('fromNewerVersion')));
 assert.ok(dropped.includes('2 weigh-in records'));
 assert.doesNotThrow(()=>validateState(state));
});

const set=o=>({id:'s',reps:8,load:60,duration:0,distance:0,rpe:null,rir:2,warmup:false,done:true,...o});

const session=(date,exerciseId,sets)=>({id:'w'+date.replaceAll('-',''),name:'Fixture',date,notes:'',restSeconds:120,exercises:[{id:'i'+date.replaceAll('-',''),exerciseId,targetReps:8,notes:'',superset:'',sets}]});

const reps=(date,exerciseId,load,list)=>session(date,exerciseId,list.map((r,i)=>set({id:'s'+i,reps:r,load})));

test('repairState leaves a valid journal unchanged',()=>{
 const s=initialState();s.weights=[{id:'a',date:'2026-01-01',kg:80}];s.sessions=[reps('2026-10-01','bench-press',60,[8,8])];
 const {state,dropped}=repairState(structuredClone(s));
 assert.deepEqual(dropped,[]);assert.deepEqual(state,validateState(s));
});

test('repair keeps an old journal’s target weight and calorie mode, and reports a profile it can’t read',()=>{
 const old={version:1,profile:{...initialState().profile,targetWeight:70,calorieTarget:1800,hrmax:300},weights:[{id:'w',date:'2026-01-01',kg:80}],calories:[]};
 for(const k of ['calorieMode','calorieModeChecked','goalWeightMoved'])delete old.profile[k];
 const {state,dropped}=repairState(old);
 assert.deepEqual(dropped,['1 profile setting']);
 assert.equal(state.profile.hrmax,null);
 assert.equal(state.profile.goalWeightMoved,false,'the target weight still moves to a goal');
 assert.equal(state.profile.calorieMode,'manual','a custom 1800 kcal target stays manual');
 assert.equal(state.profile.calorieTarget,1800);
 assert.deepEqual(repairState({version:1,profile:'oops'}).dropped,['the profile settings']);
 assert.deepEqual(repairState({version:1,profile:[]}).dropped,['the profile settings']);
});

test('repair keeps one running fast when a journal holds two, instead of failing the whole repair',()=>{
 const now=Date.UTC(2026,11,10,12),h=3600000,run=(id,start)=>({id,date:'2026-12-10',start,end:null,target:16,note:''});
 const s={...initialState(),fasting:[run('f1',now-5*h),run('f2',now-3*h),{id:'f0',date:'2026-12-08',start:now-60*h,end:now-44*h,target:16,note:''}]};
 assert.throws(()=>validateState(structuredClone(s)),/one fast/);
 const r=repairState(s);
 assert.deepEqual(r.state.fasting.map(f=>f.id),['f1','f0']);
 assert.ok(r.dropped.includes('1 fasting record'),r.dropped.join('; '));
});
