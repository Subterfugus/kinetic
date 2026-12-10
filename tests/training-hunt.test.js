// Fixes from the training bug hunt after 1.15.11: suggested workouts, assisted-machine records and warm-ups, workout length.
import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState} from '../dist/store.js';
import {exerciseById} from '../dist/data.js';
import {FOCI,suggestWorkout} from '../dist/suggest.js';
import {setRecords,sessionRecords,recordTimeline,describeRecord,shortRecord} from '../dist/records.js';
import {warmupPlan,canWarmUp} from '../dist/warmup.js';
import {completedSession} from '../dist/training.js';

const set=(load,reps,o={})=>({id:Math.random().toString(36).slice(2),done:true,warmup:false,load,reps,rir:null,duration:0,distance:0,...o});
const C={loadUnit:()=>'kg',displayLoad:v=>v,prefs:{},state:{profile:{units:'metric'}}};

test('Suggested workouts only use exercises counted in reps, never timed holds or carries shown as reps',()=>{
 const s=initialState();s.profile.equipment=['barbell','dumbbell','kettlebell','bench','rack','cable','machine','band','bodyweight','pullup'];
 // Yesterday trained everything but the core, so the core is what's left to suggest.
 const trained=['barbell-squat','leg-curl','bench-press','barbell-row','pull-up','overhead-press','romanian-deadlift','barbell-curl','triceps-pushdown','standing-calf-raise','lateral-raise','face-pull','hip-thrust'];
 const yesterday={id:'y',name:'Full',date:'2026-12-09',startedAt:1,notes:'',restSeconds:120,durationMinutes:60,exercises:trained.map((exerciseId,i)=>({id:'i'+i,exerciseId,targetReps:8,targetDuration:null,superset:'',notes:'',sets:[set(50,8),set(50,8),set(50,8)]}))};
 for(const sessions of [[],[yesterday]])for(const experience of ['beginner','intermediate','advanced'])for(const [focus] of FOCI)for(let shuffle=0;shuffle<6;shuffle++){
  s.profile.experience=experience;s.sessions=sessions;
  for(const i of suggestWorkout(s,{focus,today:'2026-12-10',shuffle}).items)assert.equal(exerciseById(i.exerciseId).tracking,'reps-load',`${focus} ${shuffle}: ${i.exerciseId} is suggested as ${i.reps.join('–')} reps`);
 }
});

test('Machine-assisted pull-ups: less assistance is the record, more assistance never is',()=>{
 const id='assisted-pull-up-machine',prior=[set(30,8),set(40,12)];
 assert.deepEqual(setRecords(id,set(45,8),prior),[],'more assistance than ever is easier, not a heavier weight');
 const less=setRecords(id,set(25,6),prior);assert.deepEqual(less.map(r=>r.kind),['assist']);assert.equal(less[0].previous,30);
 assert.match(describeRecord({...less[0],set:set(25,6)},C),/least assistance \(was 30\)/);assert.match(shortRecord({...less[0],set:set(25,6)},C),/least assistance yet/);
 // More reps at 30 kg than ever at 30 kg or less: a rep record. The 12 reps at 40 kg had more help, so they don't count.
 const reps=setRecords(id,set(30,10),prior);assert.deepEqual(reps.map(r=>r.kind),['reps']);assert.equal(reps[0].previous,8);
 assert.match(describeRecord(reps[0],C),/most reps at this assistance \(was 8\)/);
 assert.deepEqual(setRecords(id,set(40,12),prior),[]);
 // No assistance at all is the least.
 assert.deepEqual(setRecords(id,set(0,3),prior).map(r=>r.kind),['assist']);
 const old={id:'a',date:'2026-12-01',startedAt:1,exercises:[{id:'x',exerciseId:id,sets:prior}]},now={id:'b',date:'2026-12-08',startedAt:2,exercises:[{id:'y',exerciseId:id,sets:[set(50,10),set(25,5),set(20,4)]}]};
 const best=sessionRecords([old,now],now)[0].kinds;assert.deepEqual(best.map(k=>k.kind),['assist']);assert.equal(best[0].value,20,'the least help in the workout is the one named');
 assert.deepEqual(recordTimeline([old,now])[0].kinds,['assist']);
});

test('Assisted machines get no warm-up ramp: a lighter number there means less help, not an easier set',()=>{
 assert.equal(canWarmUp({exerciseId:'assisted-pull-up-machine',sets:[]}),false);
 assert.deepEqual(warmupPlan('assisted-pull-up-machine',40),[]);
 assert.ok(warmupPlan('lat-pulldown',60).length,'other machines still warm up');
});

test('A workout left open for hours is saved without a made-up duration',()=>{
 const d=start=>({id:'d',name:'W',date:'2026-12-09',startedAt:start,notes:'',restSeconds:120,exercises:[{id:'i',exerciseId:'bench-press',targetReps:8,notes:'',superset:'',sets:[set(80,8)]}]});
 const now=Date.parse('2026-12-10T08:00:00');
 assert.equal(completedSession(d(now-75*60000),now).durationMinutes,75);
 assert.equal(completedSession(d(now-14*3600000),now).durationMinutes,null,'finished the next morning: 14 h is not how long the workout took');
});
